import { generateKeyPairSync, createPrivateKey } from 'node:crypto';
import { SignJWT } from 'jose';

// Empty Web Push messages carry no customer data. The worker opens the
// authenticated inbox. Only accept push-service URLs and never follow redirects.
export function pushEndpoint(raw) {
  if (typeof raw !== 'string' || raw.length > 2048) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.port || url.username || url.password || url.hash) return null;
    const h = url.hostname;
    if (h === 'fcm.googleapis.com' && /^\/(fcm|wp)\/[^/]+/.test(url.pathname)) return url.href;
    if (h === 'updates.push.services.mozilla.com' && url.pathname.startsWith('/wpush/')) return url.href;
    if ((h === 'web.push.apple.com' || h.endsWith('.push.apple.com')) && url.pathname.length > 8) return url.href;
    if (h.endsWith('.notify.windows.com') && url.pathname.startsWith('/w/')) return url.href;
  } catch {}
  return null;
}

export function browserPush(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS browser_push (
    endpoint TEXT PRIMARY KEY,
    session_hash TEXT UNIQUE NOT NULL REFERENCES sessions(token_hash) ON DELETE CASCADE
  )`);
  const read = db.prepare("SELECT value FROM settings WHERE key='browser_vapid_v1'");
  if (!read.get()) {
    const { privateKey } = generateKeyPairSync('ec', { namedCurve:'prime256v1' });
    db.prepare("INSERT OR IGNORE INTO settings(key,value) VALUES ('browser_vapid_v1',?)")
      .run(JSON.stringify(privateKey.export({format:'jwk'})));
  }
  const jwk = JSON.parse(read.get().value);
  const key = createPrivateKey({key:jwk,format:'jwk'});
  const publicKey = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x,'base64url'), Buffer.from(jwk.y,'base64url')]).toString('base64url');
  async function send({endpoint,session_hash}) {
    if (!pushEndpoint(endpoint)) return;
    const jwt = await new SignJWT({sub:'mailto:Autoreboot01@gmail.com'})
      .setProtectedHeader({typ:'JWT',alg:'ES256'})
      .setAudience(new URL(endpoint).origin).setExpirationTime('6h').sign(key);
    const response = await fetch(endpoint, {
      method:'POST', redirect:'error', signal:AbortSignal.timeout(8000),
      headers:{Authorization:'vapid t='+jwt+', k='+publicKey, TTL:'300', Urgency:'high'}
    });
    if ([404,410].includes(response.status)) {
      db.prepare('DELETE FROM browser_push WHERE endpoint=? AND session_hash=?').run(endpoint,session_hash);
    } else if (!response.ok) console.warn('Browser notification rejected',response.status);
    await response.body?.cancel();
  }
  return {
    publicKey,
    notify(userId) {
      const rows = db.prepare('SELECT endpoint,session_hash FROM browser_push JOIN sessions ON token_hash=session_hash WHERE user_id=? AND expires_at>? LIMIT 20').all(userId,Date.now());
      for (const row of rows) send(row).catch(()=>console.warn('Browser push unavailable'));
    }
  };
}
