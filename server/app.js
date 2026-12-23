import { firebaseProject } from './android-push.js';
import { pushEndpoint } from './browser-push.js';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  db, webPush, tx, uid, notify, ensureFormFields, allFormFields, publicBanners, allBanners, getSetting, setSetting, userRow, publicUserRow, listingRow, chatRow, messageRow, notificationRow, financeRow,
} from './db.js';
import {
  COOKIE, hashPassword, verifyPassword, newSalt, createSession, destroySession, destroyUserSessions,
  userForToken, parseCookies, setSessionCookie, clearSessionCookie, rateLimit,
} from './security.js';
import { scheduleBotReply } from './bot.js';
import { subscribe, publish } from './realtime.js';
import { verifyGoogleIdToken } from './google.js';
import { createMailer, detailsEmail } from './mailer.js';
import { LAYOUT_BLOCKS, LAYOUT_KEYS } from './layout-defaults.js';
import {
  CATEGORY_IDS, CAT_PREFIX, SPEC_DEFAULTS, STATES, subById,
} from './catalog.js';
import { GROUPS, CUSTOM_TYPES, REQUIRABLE } from './form-defaults.js';

const appleKeys = createRemoteJWKSet(new URL('https://appleid.apple.com/auth/keys'));

// Native clients keep their own session in the OS keychain. Browser sessions stay HttpOnly.
function startSession(req, res, id) {
  const token = createSession(id);
  if (req.get('X-AutoReboot-Client') === 'native' && !req.get('Origin')) {
    res.set('Cache-Control', 'no-store').set('X-AutoReboot-Session', token);
  } else setSessionCookie(req, res, token);
}
const here = path.dirname(fileURLToPath(import.meta.url));
const AVATAR_COLORS = ['#E5194D', '#2563EB', '#138A43', '#7C3AED', '#D97706', '#0891B2', '#DB2777'];

class HttpError extends Error {
  constructor(status, message, field) { super(message); this.status = status; this.field = field; }
}
const bad = (message, field) => new HttpError(400, message, field);

const str = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const crypto_sha = (t) => crypto.createHash('sha256').update(t || '').digest('hex');
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/* ------------------------------ validation ------------------------------ */
const support = { phone: '+91 99630 82782', email: 'Autoreboot01@gmail.com' };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^[6-9]\d{9}$/;
const DATA_IMG_RE = /^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/;
const MAX_IMG_CHARS = 2_000_000; // ~1.5 MB per image after base64

function cleanImages(arr, max, allowArt = false) {
  if (!Array.isArray(arr)) return [];
  const out = [];
  for (const x of arr.slice(0, max)) {
    if (typeof x !== 'string') continue;
    if (allowArt && /^art:[A-Z0-9]+:[a-z]+$/.test(x)) { out.push(x); continue; }
    if (x.length > MAX_IMG_CHARS || !DATA_IMG_RE.test(x)) throw bad('One of the images is not a supported format or is too large');
    out.push(x);
  }
  return out;
}

const SELECT_DEFAULTS = { emission: 'BS-VI', fuel: 'Diesel', transmission: 'Manual' };
const TEXT_KEYS = ['regNo', 'engine', 'power', 'load', 'body'];
const TEXT_MAX = { regNo: 20, engine: 40, power: 40, load: 60, body: 80 };

/** Validate + normalise a listing payload against the owner-configured form. `prev` = existing listing (edits). */
function validateListing(d, fields, prev = null) {
  const F = Object.fromEntries(fields.map((f) => [f.key, f]));
  const on = (k) => F[k] && F[k].enabled;
  const label = (k, fallback) => (F[k] ? F[k].label : fallback);
  const out = {};

  // identity fields are always required
  if (!CATEGORY_IDS.includes(d.category)) throw bad('Choose a vehicle type', 'category');
  out.category = d.category;
  if (d.category === 'trucks') {
    if (!subById(d.subtype)) throw bad(`Choose a ${label('subtype', 'truck type').toLowerCase()}`, 'subtype');
    out.subtype = d.subtype;
  } else out.subtype = null;
  out.brand = str(d.brand, 60); if (!out.brand) throw bad(`Choose a ${label('brand', 'brand').toLowerCase()}`, 'brand');
  out.model = str(d.model, 80);
  if (on('model') && F.model.required && !out.model) throw bad(`${F.model.label} is required`, 'model');
  out.city = str(d.city, 80); if (!out.city) throw bad('Enter the city', 'city');
  out.state = str(d.state, 60); if (!STATES.includes(out.state)) throw bad('Choose a state', 'state');
  const now = new Date().getFullYear();
  out.year = Math.trunc(+d.year);
  if (!(out.year >= 1990 && out.year <= now)) throw bad(`Enter a year between 1990 and ${now}`, 'year');
  out.price = Math.trunc(+d.price);
  if (!(out.price >= 10000 && out.price <= 5_000_000_000)) throw bad('Enter a price of at least ₹10,000', 'price');
  if (d.km === '' || d.km === null || d.km === undefined || !(+d.km >= 0 && +d.km <= 10_000_000)) throw bad('Enter the distance or hours used', 'km');
  out.km = Math.trunc(+d.km);

  const required = (k, empty) => { if (on(k) && F[k].required && empty) throw bad(`${F[k].label} is required`, k); };
  const sp = SPEC_DEFAULTS[d.category === 'trucks' ? d.subtype : d.category];

  out.tyres = Math.min(30, Math.max(0, Math.trunc(+d.tyres) || 0));
  required('tyres', !out.tyres && !['tractors', 'construction', 'farm'].includes(d.category));

  for (const k of Object.keys(SELECT_DEFAULTS)) {
    const opts = F[k]?.options || [];
    let v = str(d[k], 40);
    if (on(k) && opts.length && !opts.includes(v) && v !== prev?.[k]) v = '';
    if (!v) { required(k, true); v = opts.includes(SELECT_DEFAULTS[k]) ? SELECT_DEFAULTS[k] : (opts[0] || ''); }
    out[k] = v;
  }
  for (const k of TEXT_KEYS) {
    let v = str(d[k], TEXT_MAX[k]);
    if (k === 'regNo') v = v.toUpperCase();
    if (on(k)) { required(k, !v); if (!v && k !== 'regNo') v = sp[k === 'body' ? 'body' : k]; }
    out[k] = v;
  }
  out.negotiable = d.negotiable === undefined ? 1 : d.negotiable ? 1 : 0;
  out.description = str(d.description, 1200); required('description', !out.description);
  out.highlights = (Array.isArray(d.highlights) ? d.highlights : []).slice(0, 30).map((h) => str(h, 80)).filter(Boolean);
  required('highlights', !out.highlights.length);
  out.color = /^#[0-9a-fA-F]{6}$/.test(d.color || '') ? d.color : '#F3F4F7';
  out.photos = cleanImages(d.photos, 8); required('photos', !out.photos.length);
  out.ownership = ['1st Owner', '2nd Owner', '3rd Owner', '4th Owner or more'].includes(d.ownership) ? d.ownership : '1st Owner';

  // owner-defined custom fields
  const given = d.extras && typeof d.extras === 'object' ? d.extras : {};
  out.extras = {};
  for (const f of fields.filter((x) => !x.builtin)) {
    const raw = given[f.key];
    let v;
    if (f.type === 'toggle') v = raw === undefined || raw === '' ? undefined : !!raw;
    else if (f.type === 'number') v = raw === '' || raw == null || !Number.isFinite(+raw) ? undefined : +raw;
    else if (f.type === 'select') v = typeof raw === 'string' && (f.options.includes(raw) || (!f.enabled && raw)) ? raw.slice(0, 80) : undefined;
    else v = raw == null ? undefined : str(raw, f.type === 'textarea' ? 1000 : 200) || undefined;
    if (f.enabled && f.required && f.type !== 'toggle' && v === undefined) throw bad(`${f.label} is required`, f.key);
    if (v !== undefined) out.extras[f.key] = v;
  }
  // Ad title: shown as the listing's title. Falls back to "Brand Model" when optional and left empty.
  const autoOf = (b, m) => `${b} ${m}`.trim().replace(/^Tata Tata/, 'Tata');
  const adTitle = str(d.title, 100);
  required('title', !adTitle);
  out.title = !adTitle || (prev && adTitle === prev.title && prev.title === autoOf(prev.brand, prev.model)) ? autoOf(out.brand, out.model) : adTitle;
  return out;
}

/* -------------------------------- app ---------------------------------- */
export function createApp({ demo = true, googleVerifier = verifyGoogleIdToken, mailer = createMailer() } = {}) {
  ensureFormFields();
  const app = express();
  app.disable('x-powered-by');
  // Behind a platform proxy (Railway, Render, …) the real client IP / protocol come from X-Forwarded-*.
  const trustProxy = process.env.TRUST_PROXY ?? (process.env.RAILWAY_ENVIRONMENT ? 'true' : '');
  if (trustProxy) app.set('trust proxy', trustProxy === 'true' ? 1 : trustProxy);
  const isProd = process.env.NODE_ENV === 'production';

  if (isProd) { // one JSON line per request for the platform's log viewer
    app.use((req, res, next) => {
      const t0 = process.hrtime.bigint(); const url = req.originalUrl.split('?')[0];
      res.on('finish', () => {
        if (url === '/healthz' || url === '/api/events') return;
        console.log(JSON.stringify({ t: new Date().toISOString(), m: req.method, p: url, s: res.statusCode, ms: Math.round(Number(process.hrtime.bigint() - t0) / 1e6), ip: req.ip }));
      });
      next();
    });
  }

  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      // Google Identity Services checks the site origin on its cross-origin button request.
      'Referrer-Policy': process.env.GOOGLE_CLIENT_ID ? 'strict-origin-when-cross-origin' : 'same-origin',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
      ...(isProd && (req.secure || req.headers['x-forwarded-proto'] === 'https') ? { 'Strict-Transport-Security': 'max-age=31536000; includeSubDomains' } : {}),
      'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob: https://*.googleusercontent.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://accounts.google.com; font-src 'self' https://fonts.gstatic.com; script-src 'self' 'unsafe-inline' https://accounts.google.com; frame-src https://accounts.google.com; connect-src 'self' https://accounts.google.com; frame-ancestors 'none'",
    });
    next();
  });
  app.get('/favicon.ico', (req, res) => res.sendFile(path.join(here, '..', 'public', 'brand', 'favicon.png')));
  // index.html is templated so the share-preview image gets an absolute URL for this host
  const indexHtml = fs.readFileSync(path.join(here, '..', 'public', 'index.html'), 'utf8');
  app.get(['/', '/index.html'], (req, res) => {
    res.set({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
    res.send(indexHtml.replaceAll('__ORIGIN__', `${req.protocol}://${req.get('host')}`));
  });
  app.get('/healthz', (req, res) => { db.prepare('SELECT 1').get(); res.json({ ok: true }); }); // used by hosting health checks
  // private entry point for the owner; it is not linked from anywhere in the public site
  app.get(['/owner', '/owner/'], (req, res) => res.redirect(302, '/#/owner/login'));
  app.use(express.json({ limit: '12mb' }));
  // broad abuse guard on the whole API (the realtime stream and auth have their own limits)
  app.use('/api', rateLimit({ windowMs: 60_000, max: 900, key: (req) => `api|${req.ip}`, message: 'Too many requests. Slow down and try again in a minute.' }));

  // CSRF defence in depth: state-changing API calls must be same-origin JSON.
  app.use('/api', (req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const origin = req.headers.origin;
    if (origin) {
      try { if (new URL(origin).host !== req.headers.host) return res.status(403).json({ error: 'Cross-origin request blocked' }); }
      catch { return res.status(403).json({ error: 'Bad origin' }); }
    }
    if (req.headers['content-length'] !== '0' && req.body && !req.is('application/json') && Object.keys(req.body).length) {
      return res.status(415).json({ error: 'Expected JSON' });
    }
    next();
  });

  app.use((req, res, next) => {
    const token = req.headers.authorization
      ? /^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization)?.[1]
      : parseCookies(req.headers.cookie)[COOKIE];
    req.token = token;
    req.user = userForToken(token);
    next();
  });

  const needAuth = (req, res, next) => (req.user ? next() : next(new HttpError(401, 'Please log in to continue')));
  const needUser = (req, res, next) => {
    if (!req.user) return next(new HttpError(401, 'Please log in to continue'));
    if (req.user.role !== 'user') return next(new HttpError(403, 'This action is only available to user accounts'));
    next();
  };
  const needOwner = (req, res, next) => {
    if (!req.user) return next(new HttpError(401, 'Please log in to continue'));
    if (req.user.role !== 'owner') return next(new HttpError(403, 'Owner access only'));
    next();
  };

  const api = express.Router();
  app.use('/api', api);

  /* ------------------------------- auth -------------------------------- */
  const authLimiter = rateLimit({ windowMs: 15 * 60_000, max: 12 });
  const DUMMY_SALT = newSalt();

  api.post('/auth/register', authLimiter, wrap(async (req, res) => {
    const name = str(req.body.name, 80);
    const email = str(req.body.email, 120).toLowerCase();
    const phone = String(req.body.phone || '').replace(/\D/g, '');
    const password = String(req.body.password || '');
    if (name.length < 2) throw bad('Enter your full name', 'name');
    if (!EMAIL_RE.test(email)) throw bad('Enter a valid email address', 'email');
    if (!PHONE_RE.test(phone)) throw bad('Enter a valid 10 digit mobile number', 'phone');
    if (password.length < 8) throw bad('Password must be at least 8 characters', 'password');
    if (password.length > 200) throw bad('Password is too long', 'password');
    if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) throw bad('An account with this email already exists', 'email');
    if (db.prepare('SELECT 1 FROM users WHERE phone = ?').get(phone)) throw bad('This mobile number is already registered', 'phone');
    const state = STATES.includes(req.body.state) ? req.body.state : '';
    const salt = newSalt();
    const hash = await hashPassword(password, salt);
    const count = db.prepare('SELECT COUNT(*) c FROM users').get().c;
    const id = uid('u_');
    db.prepare(`INSERT INTO users (id,role,name,email,phone,salt,pass_hash,city,state,color,created_at,last_login)
                VALUES (?, 'user', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, name, email, phone, salt, hash, str(req.body.city, 80), state, AVATAR_COLORS[count % AVATAR_COLORS.length], Date.now(), Date.now());
    notify(id, { title: 'Welcome to Autoreboot', body: 'Your account is ready. Browse verified commercial vehicles or list your own.', link: '#/', icon: 'sparkle' });
    startSession(req, res, id);
    res.status(201).json({ user: userRow(db.prepare('SELECT * FROM users WHERE id = ?').get(id)) });
  }));

  api.post('/auth/login', authLimiter, wrap(async (req, res) => {
    const as = req.body.as === 'owner' ? 'owner' : 'user';
    const key = str(req.body.id, 120).toLowerCase();
    const password = String(req.body.password || '');
    const phone = key.replace(/\D/g, '');
    let u;
    if (as === 'owner') u = db.prepare("SELECT * FROM users WHERE email = ? AND role = 'owner'").get(key);
    else u = db.prepare("SELECT * FROM users WHERE role = 'user' AND is_bot = 0 AND (email = ? OR (? != '' AND length(?) = 10 AND phone = ?))").get(key, phone, phone, phone);
    const ok = await verifyPassword(password, u ? u.salt : DUMMY_SALT, u ? u.pass_hash : '!');
    if (!u || !ok) {
      throw new HttpError(401, as === 'owner' ? 'Incorrect owner email or password' : 'Incorrect email / mobile number or password', 'password');
    }
    if (u.status !== 'active') throw new HttpError(403, 'This account has been suspended. Contact support.');
    db.prepare('UPDATE users SET last_login = ? WHERE id = ?').run(Date.now(), u.id);
    startSession(req, res, u.id);
    res.json({ user: userRow(u) });
  }));

  // "Continue with Google": works for both sign-up (creates the account) and sign-in (finds / links it by verified e-mail)
  api.post('/auth/google', authLimiter, wrap(async (req, res) => {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    if (!clientId) throw new HttpError(503, 'Google sign-in is not set up on this site');
    let g;
    try { g = await googleVerifier(String(req.body.credential || ''), { clientId }); }
    catch { throw new HttpError(401, 'Google sign-in failed. Please try again.'); }
    let u = db.prepare('SELECT * FROM users WHERE google_sub = ?').get(g.sub) || db.prepare('SELECT * FROM users WHERE email = ?').get(g.email);
    if (u && (u.role !== 'user' || u.is_bot)) throw new HttpError(403, 'This account cannot sign in with Google');
    if (u) {
      if (u.status !== 'active') throw new HttpError(403, 'This account has been suspended. Contact support.');
      if (!u.google_sub) db.prepare('UPDATE users SET google_sub = ? WHERE id = ?').run(g.sub, u.id);
      db.prepare('UPDATE users SET last_login = ? WHERE id = ?').run(Date.now(), u.id);
    } else {
      const id = uid('u_'); const count = db.prepare('SELECT COUNT(*) c FROM users').get().c; const now = Date.now();
      db.prepare(`INSERT INTO users (id,role,name,email,phone,salt,pass_hash,color,verified,created_at,last_login,google_sub)
                  VALUES (?, 'user', ?, ?, NULL, '', '!', ?, 0, ?, ?, ?)`).run(id, str(g.name, 80) || 'Autoreboot user', g.email, AVATAR_COLORS[count % AVATAR_COLORS.length], now, now, g.sub);
      notify(id, { title: 'Welcome to Autoreboot', body: 'Your account is ready. Add your mobile number in Profile → Edit profile so buyers and our finance team can reach you.', link: '#/profile/edit', icon: 'sparkle' });
      u = { id };
    }
    startSession(req, res, u.id);
    res.json({ user: userRow(db.prepare('SELECT * FROM users WHERE id = ?').get(u.id)) });
  }));

  api.post('/auth/apple', authLimiter, wrap(async (req, res) => {
    const audience = process.env.APPLE_BUNDLE_ID;
    if (!audience) throw new HttpError(503, 'Apple sign-in is not configured');
    let claims;
    try {
      const result = await jwtVerify(req.body.identityToken, appleKeys, {
        issuer: 'https://appleid.apple.com', audience, algorithms: ['RS256'],
        requiredClaims: ['exp','sub','iat'], maxTokenAge: '10m'
      });
      claims = result.payload;
    } catch { throw new HttpError(401, 'Please sign in with Apple again.'); }
    let u = db.prepare('SELECT * FROM users WHERE apple_sub = ?').get(claims.sub);
    if (!u) {
      const email = str(claims.email, 120).toLowerCase();
      if (!EMAIL_RE.test(email) || ![true, 'true'].includes(claims.email_verified)) throw bad('A verified Apple email is required.');
      if (db.prepare('SELECT id FROM users WHERE email = ?').get(email)) throw bad('This email already has an account. Use your original sign-in method.');
      const id = uid('u_');
      db.prepare("INSERT INTO users (id,role,name,email,phone,salt,pass_hash,color,created_at,apple_sub) VALUES (?, 'user', ?, ?, NULL, '', '!', ?, ?, ?)").run(
        id, str(req.body.name,80) || 'AutoReboot user', email, AVATAR_COLORS[0], Date.now(), claims.sub);
      u = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    }
    if (u.status !== 'active' || u.role !== 'user' || u.is_bot) throw new HttpError(403, 'Account unavailable');
    db.prepare('UPDATE users SET last_login = ? WHERE id = ?').run(Date.now(), u.id);
    startSession(req, res, u.id);
    res.json({ user: userRow(u) });
  }));

  api.get('/browser-push', needAuth, (req, res) => {
    const row = db.prepare('SELECT endpoint FROM browser_push WHERE session_hash=?').get(crypto_sha(req.token));
    res.set('Cache-Control','no-store').json({ publicKey:webPush.publicKey, enabled:!!row });
  });
  api.put('/browser-push', needAuth, (req, res) => {
    const session = crypto_sha(req.token);
    if (req.body?.endpoint === null) {
      db.prepare('DELETE FROM browser_push WHERE session_hash=?').run(session);
    } else {
      const endpoint = pushEndpoint(req.body?.endpoint);
      if (!endpoint) return res.status(400).json({error:'Unsupported browser push service'});
      db.prepare('INSERT OR REPLACE INTO browser_push(endpoint, session_hash) VALUES (?, ?)').run(endpoint,session);
    }
    res.json({ok:true});
  });

  api.put('/devices', needAuth, (req, res) => {
    let token = req.body?.token;
    const session = crypto_sha(req.token);
    if (token === null) db.prepare('DELETE FROM push_devices WHERE session_hash=?').run(session);
    else {
      if (req.body?.platform === 'fcm') {
        if (typeof token !== 'string' || !/^[A-Za-z0-9_:-]{32,4096}$/.test(token))
          return res.status(400).json({error:'Invalid Android token'});
        const project = firebaseProject();
        if (!project) return res.status(503).json({error:'Android push is not configured'});
        if (req.body.project !== project) return res.status(400).json({error:'Android project mismatch'});
        token = 'fcm:' + token;
      } else if (typeof token !== 'string' || !/^(Expo|Exponent)PushToken\[[a-zA-Z0-9_-]{10,160}\]$/.test(token)) {
        return res.status(400).json({error:'Invalid device'});
      }
      db.prepare('INSERT OR REPLACE INTO push_devices (token, session_hash) VALUES (?, ?)').run(token, session);
    }
    res.json({ok:true});
  });

  api.post('/auth/logout', (req, res) => {
    destroySession(req.token);
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  api.get('/auth/me', (req, res) => res.json({ user: req.user ? userRow(req.user) : null }));

  // Keep photo bytes out of the recurring bootstrap and public seller data.
  api.get('/auth/me/photo', needUser, (req, res) => {
    const photo = db.prepare('SELECT jpeg FROM profile_photos WHERE user_id = ?').get(req.user.id);
    if (!photo) return res.sendStatus(404);
    res.set('Cache-Control', 'private, no-store').type('image/jpeg').send(Buffer.from(photo.jpeg));
  });

  api.put('/auth/me/photo', needUser, wrap(async (req, res) => {
    const image = req.body?.image;
    if (typeof image !== 'string' || image.length > 350000 || !image.startsWith('data:image/jpeg;base64,') || !DATA_IMG_RE.test(image))
      throw bad('Select a smaller JPEG photo.');
    const jpeg = Buffer.from(image.split(',')[1], 'base64');
    if (jpeg.length < 32 || jpeg.readUIntBE(0, 3) !== 0xffd8ff || jpeg.readUInt16BE(jpeg.length-2) !== 0xffd9)
      throw bad('Invalid profile photo.');
    const photoVersion = uid('pic_');
    tx(() => {
      db.prepare('INSERT OR REPLACE INTO profile_photos (user_id, jpeg) VALUES (?, ?)').run(req.user.id, jpeg);
      db.prepare('UPDATE users SET photo_version = ? WHERE id = ?').run(photoVersion, req.user.id);
    });
    res.json({ photoVersion });
  }));

  api.patch('/auth/me', needAuth, wrap(async (req, res) => {
    const u = req.user; const b = req.body; const set = {};
    if (b.name !== undefined) { set.name = str(b.name, 80); if (set.name.length < 2) throw bad('Enter your full name', 'name'); }
    if (b.phone !== undefined && u.role === 'user') {
      const p = String(b.phone).replace(/\D/g, '');
      if (p && !PHONE_RE.test(p)) throw bad('Enter a valid 10 digit mobile number', 'phone');
      if (p && db.prepare('SELECT 1 FROM users WHERE phone = ? AND id != ?').get(p, u.id)) throw bad('This mobile number is already registered', 'phone');
      set.phone = p || null; // Google sign-ups start without a number
    }
    if (b.city !== undefined) set.city = str(b.city, 80);
    if (b.business !== undefined) set.business = str(b.business, 100);
    if (b.state !== undefined) set.state = STATES.includes(b.state) ? b.state : '';
    const keys = Object.keys(set);
    if (keys.length) db.prepare(`UPDATE users SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).run(...keys.map((k) => set[k]), u.id);
    res.json({ user: userRow(db.prepare('SELECT * FROM users WHERE id = ?').get(u.id)) });
  }));

  api.post('/auth/password', needAuth, authLimiter, wrap(async (req, res) => {
    const u = req.user;
    if (!(await verifyPassword(String(req.body.old || ''), u.salt, u.pass_hash))) throw bad('Current password is incorrect', 'old');
    const next = String(req.body.new || '');
    if (next.length < 8) throw bad('New password must be at least 8 characters', 'new');
    if (next.length > 200) throw bad('Password is too long', 'new');
    const salt = newSalt();
    db.prepare('UPDATE users SET salt = ?, pass_hash = ? WHERE id = ?').run(salt, await hashPassword(next, salt), u.id);
    // sign out every other device
    db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').run(u.id, crypto_sha(req.token));
    res.json({ ok: true });
  }));

  /* ------------------------- snapshot / sync ---------------------------- */
  api.get('/bootstrap', (req, res) => {
    res.set('Cache-Control','private, no-store');
    const me = req.user;
    const lsince = Math.max(0, +req.query.ls || 0);
    const msince = Math.max(0, +req.query.ms || 0);
    const meId = me ? me.id : '';
    const visible = me && me.role === 'owner' ? `(1 = 1 OR l.seller_id = ?)` : `((l.status IN ('active','sold') AND u.status = 'active') OR l.seller_id = ?)`;
    const ids = db.prepare(`SELECT l.id FROM listings l JOIN users u ON u.id = l.seller_id WHERE ${visible}`).all(meId).map((r) => r.id);
    const changed = db.prepare(`SELECT l.* FROM listings l JOIN users u ON u.id = l.seller_id WHERE ${visible} AND l.updated_at >= ?`)
      .all(meId, lsince).map(listingRow);

    const out = { now: Date.now(), demo, support, appleBundleId: process.env.APPLE_BUNDLE_ID || '', googleClientId: process.env.GOOGLE_CLIENT_ID || '', user: me ? userRow(me) : null, listings: changed, listingIds: ids, formFields: allFormFields(), banners: publicBanners(), layoutHidden: getSetting('detail_layout_hidden', []) };
    if (me && me.role === 'owner') out.ownerCounts = { pending: db.prepare("SELECT COUNT(*) c FROM listings WHERE pending_review=1").get().c, financeNew: db.prepare("SELECT COUNT(*) c FROM finance_requests WHERE status = 'new'").get().c };
    const userIds = new Set(db.prepare(`SELECT DISTINCT l.seller_id id FROM listings l JOIN users u ON u.id = l.seller_id WHERE ${visible}`).all(meId).map((r) => r.id));
    if (me) {
      const chats = db.prepare(`SELECT * FROM chats WHERE ((buyer_id = ? AND buyer_hidden = 0) OR (seller_id = ? AND seller_hidden = 0))
        AND (? != 'owner' OR listing_id IS NULL) ORDER BY updated_at DESC`).all(meId, meId, me.role);
      out.chats = chats.map((c) => ({ ...chatRow(c), lastRead: c.buyer_id === meId ? c.buyer_read : c.seller_read, otherRead: c.buyer_id === meId ? c.seller_read : c.buyer_read }));
      const chatIds = chats.map((c) => c.id);
      out.messages = chatIds.length
        ? db.prepare(`SELECT * FROM messages WHERE chat_id IN (${chatIds.map(() => '?').join(',')}) AND created_at >= ? ORDER BY created_at`).all(...chatIds, msince).map(messageRow)
        : [];
      chats.forEach((c) => { userIds.add(c.buyer_id); userIds.add(c.seller_id); });
    }
    if (me && me.role === 'user') {
      out.favorites = db.prepare('SELECT listing_id FROM favorites WHERE user_id = ?').all(meId).map((r) => r.listing_id);
      out.notifications = db.prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 200').all(meId).map(notificationRow);
      out.finance = db.prepare('SELECT * FROM finance_requests WHERE user_id = ? ORDER BY created_at DESC').all(meId).map(financeRow);
    }
    if (me) userIds.add(meId);
    const idList = [...userIds];
    out.users = idList.length
      ? db.prepare(`SELECT * FROM users WHERE id IN (${idList.map(() => '?').join(',')})`).all(...idList).map((u) => (u.id === meId ? userRow(u) : publicUserRow(u)))
      : [];
    res.json(out);
  });

  api.get('/banners/:id/image', (req, res) => {
    const r = db.prepare('SELECT image FROM banners WHERE id = ?').get(req.params.id);
    const m = r && /^data:(image\/[a-z]+);base64,(.*)$/s.exec(r.image);
    if (!m) return res.status(404).end();
    res.set({ 'Content-Type': m[1], 'Cache-Control': 'public, max-age=31536000, immutable' });
    res.send(Buffer.from(m[2], 'base64'));
  });

  /* ------------------------------ listings ------------------------------ */
  function nextListingId(d) {
    const pre = d.category === 'trucks' ? subById(d.subtype).prefix : CAT_PREFIX[d.category];
    let id;
    do { id = pre + String(Math.floor(100000 + Math.random() * 899999)); } while (db.prepare('SELECT 1 FROM listings WHERE id = ?').get(id));
    return id;
  }
  const L_COLS = ['category', 'subtype', 'brand', 'model', 'title', 'year', 'tyres', 'emission', 'fuel', 'transmission', 'km', 'engine', 'power', 'load', 'ownership', 'reg_no', 'body', 'city', 'state', 'price', 'negotiable', 'description', 'highlights', 'color', 'photos', 'extras'];
  const lVals = (v) => [v.category, v.subtype, v.brand, v.model, v.title, v.year, v.tyres, v.emission, v.fuel, v.transmission, v.km, v.engine, v.power, v.load, v.ownership, v.regNo, v.body, v.city, v.state, v.price, v.negotiable, v.description, JSON.stringify(v.highlights), v.color, JSON.stringify(v.photos), JSON.stringify(v.extras)];

  const listingLimiter = rateLimit({ windowMs: 3600_000, max: 30, key: (req) => `lst|${req.user?.id || req.ip}`, message: 'You are posting too quickly. Please try again later.' });
  function requestReview(sellerId, id, title) {
    notify(sellerId, { title: 'Pending review', body: title + ' will appear after owner approval.', link: '#/v/' + id, icon: 'info' });
    for (const o of db.prepare("SELECT id FROM users WHERE role='owner' AND status='active'").all()) {
      notify(o.id, { title: 'Vehicle awaiting review', body: title, link: '#/v/' + id, icon: 'info' });
    }
  }

  api.post('/listings', needUser, listingLimiter, wrap(async (req, res) => {
    const v = validateListing(req.body, allFormFields());
    const id = nextListingId(v); const now = Date.now();
    db.prepare(`INSERT INTO listings (id,seller_id,${L_COLS.join(',')},status,pending_review,views,created_at,updated_at) VALUES (?,?,${L_COLS.map(() => '?').join(',')},'removed',1,0,?,?)`)
      .run(id, req.user.id, ...lVals(v), now, now);
    requestReview(req.user.id, id, v.title);
    res.status(201).json({ listing: listingRow(db.prepare('SELECT * FROM listings WHERE id = ?').get(id)) });
  }));

  const ownListing = (req) => {
    const l = db.prepare('SELECT * FROM listings WHERE id = ?').get(req.params.id);
    if (!l || l.seller_id !== req.user.id) throw new HttpError(403, 'You can only change your own listings');
    return l;
  };

  api.patch('/listings/:id', needUser, wrap(async (req, res) => {
    const cur = ownListing(req);
    if (cur.status === 'removed' && !cur.pending_review) throw new HttpError(403, 'This listing was removed by the Autoreboot team');
    const prev = listingRow(cur);
    const v = validateListing({ ...prev, ...req.body }, allFormFields(), prev);
    db.prepare(`UPDATE listings SET ${L_COLS.map((c) => `${c} = ?`).join(', ')}, status = 'removed', pending_review = 1, updated_at = ? WHERE id = ?`).run(...lVals(v), Math.max(Date.now(), cur.updated_at + 1), cur.id);
    requestReview(req.user.id, cur.id, v.title);
    res.json({ listing: listingRow(db.prepare('SELECT * FROM listings WHERE id = ?').get(cur.id)) });
  }));

  api.post('/listings/:id/status', needUser, wrap(async (req, res) => {
    const cur = ownListing(req);
    if (cur.pending_review) throw new HttpError(403, 'Waiting for owner approval');
    if (cur.status === 'removed') throw new HttpError(403, 'This listing was removed by the Autoreboot team');
    if (!['active', 'sold'].includes(req.body.status)) throw bad('Invalid status');
    db.prepare('UPDATE listings SET status = ?, updated_at = ? WHERE id = ?').run(req.body.status, Date.now(), cur.id);
    res.json({ listing: listingRow(db.prepare('SELECT * FROM listings WHERE id = ?').get(cur.id)) });
  }));

  api.delete('/listings/:id', needUser, wrap(async (req, res) => {
    const cur = ownListing(req);
    db.prepare('DELETE FROM listings WHERE id = ?').run(cur.id);
    res.json({ ok: true });
  }));

  api.post('/listings/:id/view', (req, res) => {
    db.prepare("UPDATE listings SET views = views + 1 WHERE id = ? AND status != 'removed'").run(req.params.id);
    res.json({ ok: true });
  });

  /* ------------------------ favourites / notifications ------------------- */
  api.post('/favorites/:id/toggle', needUser, (req, res) => {
    const l = db.prepare("SELECT id FROM listings WHERE id = ? AND status != 'removed'").get(req.params.id);
    if (!l) throw new HttpError(404, 'This vehicle is no longer available');
    const has = db.prepare('SELECT 1 FROM favorites WHERE user_id = ? AND listing_id = ?').get(req.user.id, l.id);
    if (has) db.prepare('DELETE FROM favorites WHERE user_id = ? AND listing_id = ?').run(req.user.id, l.id);
    else db.prepare('INSERT INTO favorites (user_id,listing_id,created_at) VALUES (?,?,?)').run(req.user.id, l.id, Date.now());
    res.json({ on: !has });
  });

  api.post('/notifications/read-all', needUser, (req, res) => {
    db.prepare('UPDATE notifications SET read = 1 WHERE user_id = ?').run(req.user.id);
    res.json({ ok: true });
  });
  api.post('/notifications/:id/read', needUser, (req, res) => {
    db.prepare('UPDATE notifications SET read = 1 WHERE id = ? AND user_id = ?').run(req.params.id, req.user.id);
    res.json({ ok: true });
  });

  /* -------------------------------- chats -------------------------------- */
  const myChat = (req) => {
    const c = db.prepare('SELECT * FROM chats WHERE id = ?').get(req.params.id);
    if (!c || (req.user.role === 'owner' && c.listing_id !== null) || (c.buyer_id !== req.user.id && c.seller_id !== req.user.id)) throw new HttpError(404, 'Conversation not found');
    return c;
  };

  // The server chooses the recipient. Never accept an owner ID from a client.
  api.post('/support/chat', needUser, (req, res) => {
    const owner = db.prepare("SELECT id FROM users WHERE role='owner' AND status='active' ORDER BY created_at, id LIMIT 1").get();
    if (!owner) throw new HttpError(503, 'Support is unavailable. Please use WhatsApp or email.');
    const now = Date.now();
    const thread = db.prepare(`INSERT INTO chats(id,listing_id,buyer_id,seller_id,created_at,updated_at,seller_hidden)
      VALUES (?, NULL, ?, ?, ?, ?, 1)
      ON CONFLICT(buyer_id,seller_id) WHERE listing_id IS NULL DO UPDATE SET buyer_hidden=0
      RETURNING id`).get(uid('c_'), req.user.id, owner.id, now, now);
    res.json(thread);
  });

  api.post('/chats', needUser, (req, res) => {
    const l = db.prepare("SELECT * FROM listings WHERE id = ? AND status != 'removed'").get(str(req.body.listingId, 30));
    if (!l) throw new HttpError(404, 'This vehicle is no longer available');
    if (l.seller_id === req.user.id) throw bad('This is your own listing');
    let c = db.prepare('SELECT * FROM chats WHERE listing_id = ? AND buyer_id = ?').get(l.id, req.user.id);
    if (!c) {
      const id = uid('c_'); const now = Date.now();
      db.prepare('INSERT INTO chats (id,listing_id,buyer_id,seller_id,created_at,updated_at) VALUES (?,?,?,?,?,?)').run(id, l.id, req.user.id, l.seller_id, now, now);
      c = { id };
    } else db.prepare('UPDATE chats SET buyer_hidden = 0 WHERE id = ?').run(c.id);
    res.json({ id: c.id });
  });

  const messageLimiter = rateLimit({ windowMs: 60_000, max: 60, key: (req) => `msg|${req.user?.id || req.ip}`, message: 'You are sending messages too fast. Wait a moment.' });
  api.post('/chats/:id/messages', needAuth, messageLimiter, wrap(async (req, res) => {
    const c = myChat(req);
    const text = String(req.body.text ?? '').trim();
    const images = cleanImages(req.body.images, 4);
    if (!text && !images.length) throw bad('Write a message first');
    if (text.length > 1000) throw bad('Messages can be up to 1000 characters');
    const other = c.buyer_id === req.user.id ? c.seller_id : c.buyer_id;
    const otherUser = db.prepare('SELECT * FROM users WHERE id = ?').get(other);
    if (!otherUser) throw new HttpError(404, 'This user no longer exists');
    const m = { id: uid('m_'), created_at: Date.now() };
    tx(() => {
      db.prepare('INSERT INTO messages (id,chat_id,sender_id,text,images,created_at) VALUES (?,?,?,?,?,?)').run(m.id, c.id, req.user.id, text, JSON.stringify(images), m.created_at);
      const mine = c.buyer_id === req.user.id ? 'buyer_read' : 'seller_read';
      db.prepare(`UPDATE chats SET updated_at = ?, ${mine} = ?, buyer_hidden = 0, seller_hidden = 0 WHERE id = ?`).run(m.created_at, m.created_at, c.id);
      if (otherUser.is_bot) db.prepare(`UPDATE chats SET ${c.buyer_id === req.user.id ? 'seller_read' : 'buyer_read'} = ? WHERE id = ?`).run(m.created_at, c.id);
      else notify(other, { title: !c.listing_id && req.user.role === 'owner' ? 'AutoReboot support replied' : `New message from ${req.user.name}`, body: text || 'Sent photos', link: '#/chat/' + c.id, icon: 'msg' });
    });
    publish(req.user.id, 'sync'); // keep the sender's other tabs / devices in step
    if (otherUser.is_bot) scheduleBotReply(c, { text, images });
    res.status(201).json({ message: messageRow(db.prepare('SELECT * FROM messages WHERE id = ?').get(m.id)) });
  }));

  api.post('/chats/:id/read', needAuth, (req, res) => {
    const c = myChat(req);
    db.prepare(`UPDATE chats SET ${c.buyer_id === req.user.id ? 'buyer_read' : 'seller_read'} = ? WHERE id = ?`).run(Date.now(), c.id);
    publish(c.buyer_id === req.user.id ? c.seller_id : c.buyer_id, 'sync'); // the other side sees "seen" ticks
    res.json({ ok: true });
  });

  // "typing…" indicator: ephemeral, never stored
  api.post('/chats/:id/typing', needAuth, rateLimit({ windowMs: 10_000, max: 8, key: (req) => `typ|${req.user?.id || req.ip}` }), (req, res) => {
    const c = myChat(req);
    publish(c.buyer_id === req.user.id ? c.seller_id : c.buyer_id, 'typing', { chatId: c.id });
    res.json({ ok: true });
  });

  // realtime stream (Server-Sent Events): the browser re-syncs the moment something arrives
  api.get('/events', needAuth, (req, res) => {
    res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.flushHeaders();
    res.write('retry: 3000\nevent: hello\ndata: {}\n\n');
    subscribe(req.user.id, res);
  });

  api.delete('/chats/:id', needAuth, (req, res) => {
    const c = myChat(req);
    db.prepare(`UPDATE chats SET ${c.buyer_id === req.user.id ? 'buyer_hidden' : 'seller_hidden'} = 1 WHERE id = ?`).run(c.id);
    res.json({ ok: true });
  });

  /* ------------------------------- finance ------------------------------- */
  api.post('/finance', needUser, wrap(async (req, res) => {
    const b = req.body;
    const name = str(b.name, 80), age = +b.age, mobile = String(b.mobile || '').replace(/\D/g, ''), city = str(b.city, 80), pin = str(b.pincode, 6);
    if (name.length < 2) throw bad('Enter your full name', 'name');
    if (!(age >= 18 && age <= 75)) throw bad('Age must be between 18 and 75', 'age');
    if (!PHONE_RE.test(mobile)) throw bad('Enter a valid 10 digit mobile number', 'mobile');
    if (city.length < 2) throw bad('Enter your city', 'city');
    if (!STATES.includes(b.state)) throw bad('Select your state', 'state');
    if (!/^[1-9]\d{5}$/.test(pin)) throw bad('Enter a valid 6 digit pincode', 'pincode');
    const email = str(b.email, 120).toLowerCase();
    if (!EMAIL_RE.test(email)) throw bad('Enter a valid email address', 'email');
    const l = db.prepare("SELECT id,title,price FROM listings WHERE id = ? AND status != 'removed'").get(str(b.listingId, 30));
    if (!l) throw new HttpError(404, 'This vehicle is no longer available');
    if (db.prepare('SELECT 1 FROM finance_requests WHERE user_id = ? AND listing_id = ? AND created_at > ?').get(req.user.id, l.id, Date.now() - 864e5)) {
      throw bad('You already requested finance for this vehicle today. Our team will call you soon.');
    }
    const id = uid('f_');
    db.prepare(`INSERT INTO finance_requests (id,user_id,listing_id,name,age,mobile,city,state,pincode,email,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
      .run(id, req.user.id, l.id, name, Math.trunc(age), mobile, city, b.state, pin, email, Date.now());
    notify(req.user.id, { title: 'Finance request received', body: `For ${l.title}. Our finance team will call you within 24 hours.`, link: '#/profile/finance', icon: 'bank' });
    // show up live on every owner dashboard, then e-mail the details (never blocks or fails the request)
    for (const o of db.prepare("SELECT id FROM users WHERE role = 'owner' AND status = 'active'").all()) publish(o.id, 'sync');
    sendFinanceMails({ id, name, age: Math.trunc(age), mobile, email, city, state: b.state, pincode: pin }, l, `${req.protocol}://${req.get('host')}`);
    res.status(201).json({ request: financeRow(db.prepare('SELECT * FROM finance_requests WHERE id = ?').get(id)) });
  }));

  /** Who gets the "new finance request" e-mail: NOTIFY_EMAIL (comma separated) or any owner login that is a real address. */
  const ownerRecipients = () => {
    const configured = String(process.env.NOTIFY_EMAIL || '').split(',').map((e) => e.trim()).filter((e) => EMAIL_RE.test(e));
    if (configured.length) return configured;
    return db.prepare("SELECT email FROM users WHERE role = 'owner'").all().map((r) => r.email).filter((e) => EMAIL_RE.test(e));
  };
  async function sendFinanceMails(r, listing, origin) {
    const when = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }) + ' IST';
    const rows = [
      ['Name', r.name], ['Age', String(r.age)], ['Mobile', r.mobile], ['Email', r.email], ['City', `${r.city}, ${r.state}`], ['Pincode', r.pincode],
      ['Vehicle', `${listing.title} (${listing.id})`], ['Listed price', '₹' + Number(listing.price).toLocaleString('en-IN')],
      ['Vehicle link', `${origin}/#/v/${listing.id}`], ['Submitted', when],
    ];
    let status = 'skipped';
    try {
      const to = ownerRecipients();
      if (mailer.enabled && to.length) {
        const m = detailsEmail('New finance request', `${r.name} asked for finance help on ${listing.title}.`, rows, `Manage it in the owner dashboard → Finance requests: ${origin}/owner`);
        status = await mailer.send({ to, subject: `New finance request: ${listing.title} (${listing.id})`, replyTo: r.email, ...m });
      }
    } catch (e) { status = 'failed'; console.error('finance e-mail to owner failed:', e.message); }
    try { db.prepare('UPDATE finance_requests SET mail_status = ? WHERE id = ?').run(status, r.id); } catch { /* row may be gone */ }
    try { // confirmation copy for the customer
      if (mailer.enabled) {
        const c = detailsEmail('We received your finance request', 'Thank you! Our finance team will call you within 24 hours. This is what you sent us:', rows, `Questions? Call Autoreboot at ${support.phone} or email ${support.email}.`);
        await mailer.send({ to: r.email, replyTo: support.email, subject: `Your finance request for ${listing.title}`, ...c });
      }
    } catch (e) { console.error('finance confirmation e-mail failed:', e.message); }
  }

  /* -------------------------------- owner -------------------------------- */
  const owner = express.Router();
  api.use('/owner', needOwner, owner);

  owner.get('/overview', (req, res) => {
    const one = (sql, ...p) => db.prepare(sql).get(...p).c;
    const DAY = 864e5;
    res.json({
      users: one("SELECT COUNT(*) c FROM users WHERE role='user' AND is_bot=0"),
      newUsers7d: one("SELECT COUNT(*) c FROM users WHERE role='user' AND is_bot=0 AND created_at > ?", Date.now() - 7 * DAY),
      suspended: one("SELECT COUNT(*) c FROM users WHERE status='suspended'"),
      listingsActive: one("SELECT COUNT(*) c FROM listings WHERE status='active'"),
      listingsSold: one("SELECT COUNT(*) c FROM listings WHERE status='sold'"),
      listingsRemoved: one("SELECT COUNT(*) c FROM listings WHERE status='removed' AND pending_review=0"),
      chats: one('SELECT COUNT(*) c FROM chats'),
      messages: one('SELECT COUNT(*) c FROM messages'),
      financeNew: one("SELECT COUNT(*) c FROM finance_requests WHERE status='new'"),
      financeTotal: one('SELECT COUNT(*) c FROM finance_requests'),
      inventoryValue: one("SELECT COALESCE(SUM(price),0) c FROM listings WHERE status='active'"),
      recentUsers: db.prepare("SELECT * FROM users WHERE role='user' AND is_bot=0 ORDER BY created_at DESC LIMIT 6").all().map(userRow),
      recentListings: db.prepare("SELECT l.id,l.title,l.price,CASE WHEN l.pending_review THEN 'pending' ELSE l.status END AS status,l.created_at,u.name seller FROM listings l JOIN users u ON u.id=l.seller_id ORDER BY l.created_at DESC LIMIT 6").all()
        .map((r) => ({ id: r.id, title: r.title, price: r.price, status: r.status, createdAt: r.created_at, seller: r.seller })),
    });
  });

  const like = (q) => `%${String(q || '').trim().replace(/[%_\\]/g, '\\$&')}%`;

  owner.get('/users', (req, res) => {
    const q = like(req.query.q);
    const rows = db.prepare(`SELECT u.*, (SELECT COUNT(*) FROM listings l WHERE l.seller_id = u.id) AS listing_count
      FROM users u WHERE u.role = 'user' AND u.is_bot = 0 AND (u.name LIKE ? ESCAPE '\\' OR u.email LIKE ? ESCAPE '\\' OR u.phone LIKE ? ESCAPE '\\')
      ORDER BY u.created_at DESC LIMIT 300`).all(q, q, q);
    res.json({ users: rows.map((u) => ({ ...userRow(u), listingCount: u.listing_count, lastLogin: u.last_login })) });
  });

  const targetUser = (req) => {
    const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
    if (!u) throw new HttpError(404, 'User not found');
    if (u.role === 'owner') throw new HttpError(403, 'Owner accounts cannot be changed here');
    return u;
  };

  owner.patch('/users/:id', (req, res) => {
    const u = targetUser(req);
    tx(() => {
      if (req.body.verified !== undefined) db.prepare('UPDATE users SET verified = ? WHERE id = ?').run(req.body.verified ? 1 : 0, u.id);
      if (req.body.status !== undefined) {
        if (!['active', 'suspended'].includes(req.body.status)) throw bad('Invalid status');
        db.prepare('UPDATE users SET status = ? WHERE id = ?').run(req.body.status, u.id);
        if (req.body.status === 'suspended') destroyUserSessions(u.id);
        // listings of suspended sellers are hidden; bump so clients re-sync them
        db.prepare('UPDATE listings SET updated_at = ? WHERE seller_id = ?').run(Date.now(), u.id);
      }
    });
    res.json({ user: userRow(db.prepare('SELECT * FROM users WHERE id = ?').get(u.id)) });
  });

  owner.delete('/users/:id', (req, res) => {
    const u = targetUser(req);
    db.prepare('DELETE FROM users WHERE id = ?').run(u.id);
    res.json({ ok: true });
  });

  owner.get('/listings', (req, res) => {
    const q = like(req.query.q);
    const status = ['active', 'sold', 'removed', 'pending'].includes(req.query.status) ? req.query.status : null;
    const rows = db.prepare(`SELECT l.id,l.title,l.price,CASE WHEN l.pending_review THEN 'pending' ELSE l.status END AS status,l.city,l.state,l.views,l.created_at,l.category,l.subtype,l.seller_id,u.name seller_name
      FROM listings l JOIN users u ON u.id = l.seller_id
      WHERE (l.title LIKE ? ESCAPE '\\' OR l.id LIKE ? ESCAPE '\\' OR u.name LIKE ? ESCAPE '\\' OR l.city LIKE ? ESCAPE '\\') AND (? IS NULL OR (CASE WHEN l.pending_review THEN 'pending' ELSE l.status END) = ?)
      ORDER BY l.created_at DESC LIMIT 300`).all(q, q, q, q, status, status);
    res.json({ listings: rows.map((r) => ({ id: r.id, title: r.title, price: r.price, status: r.status, city: r.city, state: r.state, views: r.views, createdAt: r.created_at, category: r.category, subtype: r.subtype, sellerId: r.seller_id, sellerName: r.seller_name })) });
  });

  owner.patch('/listings/:id', (req, res) => {
    const l = db.prepare('SELECT * FROM listings WHERE id = ?').get(req.params.id);
    if (!l) throw new HttpError(404, 'Listing not found');
    if (l.pending_review) {
      if (!['active','removed'].includes(req.body.status)) throw bad('Approve or remove this submission');
      if (req.body.reviewedAt !== l.updated_at) throw new HttpError(409, 'Listing changed. Refresh and review the latest details.');
      const approved = req.body.status === 'active';
      const result = db.prepare('UPDATE listings SET status=?, pending_review=0, updated_at=? WHERE id=? AND pending_review=1 AND updated_at=?')
        .run(req.body.status, Math.max(Date.now(), l.updated_at+1), l.id, l.updated_at);
      if (!result.changes) throw new HttpError(409, 'Please refresh the review queue');
      notify(l.seller_id, approved
        ? { title:'Listing approved', body:l.title + ' is now visible to buyers.', link:'#/v/'+l.id, icon:'checkCircle' }
        : { title:'Listing not approved', body:l.title + ' was removed during review.', link:'#/profile/listings', icon:'info' });
      return res.json({ok:true});
    }
    if (req.body.reviewedAt !== undefined) throw new HttpError(409, 'This submission has already been reviewed');
    if (!['active', 'sold', 'removed'].includes(req.body.status)) throw bad('Invalid status');
    db.prepare('UPDATE listings SET status = ?, updated_at = ? WHERE id = ?').run(req.body.status, Date.now(), l.id);
    const seller = db.prepare('SELECT id,is_bot FROM users WHERE id = ?').get(l.seller_id);
    if (seller && !seller.is_bot && req.body.status !== l.status && (req.body.status === 'removed' || l.status === 'removed')) {
      notify(l.seller_id, req.body.status === 'removed'
        ? { title: 'Listing removed', body: `${l.title} (${l.id}) was removed by the Autoreboot team because it did not meet our listing guidelines.`, link: '#/profile/listings', icon: 'info' }
        : { title: 'Listing restored', body: `${l.title} (${l.id}) is visible to buyers again.`, link: '#/v/' + l.id, icon: 'checkCircle' });
    }
    res.json({ ok: true });
  });

  owner.delete('/listings/:id', (req, res) => {
    db.prepare('DELETE FROM listings WHERE id = ?').run(req.params.id);
    res.json({ ok: true });
  });

  owner.get('/finance', (req, res) => {
    const rows = db.prepare(`SELECT f.*, l.title listing_title, u.email user_email FROM finance_requests f
      LEFT JOIN listings l ON l.id = f.listing_id JOIN users u ON u.id = f.user_id ORDER BY f.created_at DESC LIMIT 300`).all();
    res.json({ requests: rows.map((r) => ({ ...financeRow(r), listingTitle: r.listing_title || 'Vehicle removed', userEmail: r.user_email })) });
  });

  owner.patch('/finance/:id', (req, res) => {
    const r = db.prepare('SELECT * FROM finance_requests WHERE id = ?').get(req.params.id);
    if (!r) throw new HttpError(404, 'Request not found');
    if (!['new', 'contacted', 'closed'].includes(req.body.status)) throw bad('Invalid status');
    db.prepare('UPDATE finance_requests SET status = ? WHERE id = ?').run(req.body.status, r.id);
    if (req.body.status === 'contacted' && r.status !== 'contacted') {
      const l = db.prepare('SELECT title FROM listings WHERE id = ?').get(r.listing_id);
      notify(r.user_id, { title: 'Finance team has reached out', body: `Update on your request for ${l ? l.title : 'your vehicle'}. Expect a call from our finance team.`, link: '#/profile/finance', icon: 'bank' });
    }
    res.json({ ok: true });
  });


  /* ---- owner: which blocks of the vehicle page are shown ---- */
  owner.get('/layout', (req, res) => res.json({ blocks: LAYOUT_BLOCKS, hidden: getSetting('detail_layout_hidden', []) }));
  owner.put('/layout', (req, res) => {
    const hidden = [...new Set((Array.isArray(req.body.hidden) ? req.body.hidden : []).map(String))];
    if (hidden.some((k) => !LAYOUT_KEYS.has(k))) throw bad('Unknown layout option');
    setSetting('detail_layout_hidden', hidden);
    res.json({ blocks: LAYOUT_BLOCKS, hidden });
  });

  /* ---- owner: home-page banner (hero) ads ---- */
  const cleanLink = (v) => {
    const l = str(v, 300);
    if (!l) return '';
    if (/^#\//.test(l) || /^https?:\/\/[^\s]+$/i.test(l)) return l;
    throw bad('Link must start with #/ (a page in this app) or https://', 'link');
  };
  const cleanBannerImage = (v) => {
    if (typeof v !== 'string' || !v) return '';
    if (v.length > 3_000_000 || !DATA_IMG_RE.test(v)) throw bad('That image is not supported or is too large. Use a JPG or PNG under 2 MB.', 'image');
    return v;
  };

  owner.get('/banners', (req, res) => res.json({ banners: allBanners() }));

  owner.post('/banners', (req, res) => {
    const b = req.body;
    const title = str(b.title, 80);
    if (title.length < 2) throw bad('Enter a banner title', 'title');
    if (db.prepare('SELECT COUNT(*) c FROM banners').get().c >= 10) throw bad('You can have up to 10 banners. Delete one first.');
    const now = Date.now(); const id = uid('b_');
    const sort = db.prepare('SELECT COALESCE(MAX(sort),0) m FROM banners').get().m + 10;
    db.prepare('INSERT INTO banners (id,title,description,image,button_text,link,enabled,sort,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run(id, title, str(b.description, 160), cleanBannerImage(b.image), str(b.buttonText, 24), cleanLink(b.link), b.enabled === false ? 0 : 1, sort, now, now);
    res.status(201).json({ banners: allBanners() });
  });

  owner.patch('/banners/:id', (req, res) => {
    const cur = db.prepare('SELECT id FROM banners WHERE id = ?').get(req.params.id);
    if (!cur) throw new HttpError(404, 'Banner not found');
    const b = req.body; const set = {};
    if (b.title !== undefined) { set.title = str(b.title, 80); if (set.title.length < 2) throw bad('Enter a banner title', 'title'); }
    if (b.description !== undefined) set.description = str(b.description, 160);
    if (b.buttonText !== undefined) set.button_text = str(b.buttonText, 24);
    if (b.link !== undefined) set.link = cleanLink(b.link);
    if (b.image !== undefined) set.image = cleanBannerImage(b.image); // '' removes the photo
    if (b.enabled !== undefined) set.enabled = b.enabled ? 1 : 0;
    set.updated_at = Date.now();
    const keys = Object.keys(set);
    db.prepare(`UPDATE banners SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).run(...keys.map((k) => set[k]), cur.id);
    res.json({ banners: allBanners() });
  });

  owner.post('/banners/:id/move', (req, res) => {
    const rows = db.prepare('SELECT id,sort FROM banners ORDER BY sort, created_at').all();
    const i = rows.findIndex((r) => r.id === req.params.id); const j = i + (+req.body.dir < 0 ? -1 : 1);
    if (i < 0) throw new HttpError(404, 'Banner not found');
    if (j >= 0 && j < rows.length) {
      tx(() => {
        const up = db.prepare('UPDATE banners SET sort = ?, updated_at = ? WHERE id = ?'); const now = Date.now();
        up.run(-1, now, rows[i].id); up.run(rows[i].sort, now, rows[j].id); up.run(rows[j].sort, now, rows[i].id);
      });
    }
    res.json({ banners: allBanners() });
  });

  owner.delete('/banners/:id', (req, res) => {
    db.prepare('DELETE FROM banners WHERE id = ?').run(req.params.id);
    res.json({ banners: allBanners() });
  });

  /* ---- owner: edit the "Sell your vehicle" form ---- */
  const fieldByKey = (key) => {
    const f = db.prepare('SELECT * FROM form_fields WHERE key = ?').get(key);
    if (!f) throw new HttpError(404, 'Field not found');
    return f;
  };
  const cleanOptions = (arr, min = 1) => {
    const seen = new Set();
    const opts = (Array.isArray(arr) ? arr : []).map((o) => str(o, 60)).filter((o) => o && !seen.has(o) && seen.add(o)).slice(0, 40);
    if (opts.length < min) throw bad(min > 1 ? `Add at least ${min} options` : 'Add at least one option', 'options');
    return opts;
  };

  owner.get('/form-fields', (req, res) => res.json({ fields: allFormFields() }));

  owner.post('/form-fields', (req, res) => {
    const label = str(req.body.label, 60);
    if (label.length < 2) throw bad('Enter a field name', 'label');
    const type = req.body.type;
    if (!CUSTOM_TYPES.includes(type)) throw bad('Choose a field type', 'type');
    const group = GROUPS.includes(req.body.group) && ['details', 'pricing'].includes(req.body.group) ? req.body.group : 'details';
    const options = type === 'select' ? cleanOptions(req.body.options, 2) : [];
    const sort = db.prepare('SELECT COALESCE(MAX(sort),0) m FROM form_fields').get().m + 10;
    const key = 'x_' + uid('').slice(-10);
    db.prepare('INSERT INTO form_fields (key,label,type,grp,required,enabled,locked,builtin,placeholder,options,sort) VALUES (?,?,?,?,?,1,0,0,?,?,?)')
      .run(key, label, type, group, REQUIRABLE.includes(type) && req.body.required ? 1 : 0, str(req.body.placeholder, 80), JSON.stringify(options), sort);
    res.status(201).json({ fields: allFormFields() });
  });

  owner.patch('/form-fields/:key', (req, res) => {
    const f = fieldByKey(req.params.key); const b = req.body; const set = {};
    if (b.label !== undefined) { set.label = str(b.label, 60); if (set.label.length < 2) throw bad('Enter a field name', 'label'); }
    if (b.placeholder !== undefined) set.placeholder = str(b.placeholder, 80);
    if (b.options !== undefined && ['select', 'checks'].includes(f.type)) set.options = JSON.stringify(cleanOptions(b.options, f.type === 'select' ? 2 : 1));
    if (b.group !== undefined && !f.builtin && ['details', 'pricing'].includes(b.group)) set.grp = b.group;
    if (b.enabled !== undefined) {
      if (f.locked && !b.enabled) throw new HttpError(403, 'This field is needed for every listing and cannot be hidden');
      set.enabled = b.enabled ? 1 : 0;
    }
    if (b.required !== undefined) {
      if (f.locked && !b.required) throw new HttpError(403, 'This field is always required');
      set.required = REQUIRABLE.includes(f.type) && b.required ? 1 : 0;
    }
    const keys = Object.keys(set);
    if (keys.length) db.prepare(`UPDATE form_fields SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE key = ?`).run(...keys.map((k) => set[k]), f.key);
    res.json({ fields: allFormFields() });
  });

  owner.post('/form-fields/:key/move', (req, res) => {
    const f = fieldByKey(req.params.key);
    const dir = +req.body.dir < 0 ? -1 : 1;
    const peers = db.prepare('SELECT key,sort FROM form_fields WHERE grp = ? ORDER BY sort, key').all(f.grp);
    const i = peers.findIndex((p) => p.key === f.key); const j = i + dir;
    if (j >= 0 && j < peers.length) {
      tx(() => {
        const up = db.prepare('UPDATE form_fields SET sort = ? WHERE key = ?');
        up.run(-1, peers[i].key); up.run(peers[i].sort, peers[j].key); up.run(peers[j].sort, peers[i].key);
      });
    }
    res.json({ fields: allFormFields() });
  });

  owner.delete('/form-fields/:key', (req, res) => {
    const f = fieldByKey(req.params.key);
    if (f.builtin) throw new HttpError(403, 'Built-in fields can be hidden but not deleted');
    db.prepare('DELETE FROM form_fields WHERE key = ?').run(f.key);
    res.json({ fields: allFormFields() });
  });

  api.use((req, res) => res.status(404).json({ error: 'Not found' }));

  /* ------------------------------ static + errors ------------------------ */
  app.use(express.static(path.join(here, '..', 'public'), {
    extensions: ['html'], index: 'index.html',
    // the app shell must always revalidate so deploys show up; logos and icons can be cached for a day
    setHeaders: (res, file) => res.set('Cache-Control', /\.(png|webp|svg|ico)$/.test(file) ? 'public, max-age=86400' : 'no-cache'),
  }));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'That upload is too large. Try fewer or smaller photos.' });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Malformed request' });
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, field: err.field });
    if (String(err.message).includes('UNIQUE constraint')) return res.status(409).json({ error: 'That value is already in use' });
    console.error(err);
    res.status(500).json({ error: 'Something went wrong on our side. Please try again.' });
  });

  return app;
}
