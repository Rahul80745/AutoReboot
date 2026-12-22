import { SignJWT, importPKCS8 } from 'jose';

// Supply a dedicated FCM sender service account only in Railway secrets.
let cached, pending;
export function firebaseProject() {
  try {
    const {project_id,client_email,private_key} = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '{}');
    return client_email && private_key && /^[a-z][a-z0-9-]{4,29}$/.test(project_id) ? project_id : '';
  } catch { return ''; }
}

async function authorize() {
  const account = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
  const endpoint = 'https://oauth2.googleapis.com/token';
  const key = await importPKCS8(account.private_key,'RS256');
  const assertion = await new SignJWT({scope:'https://www.googleapis.com/auth/firebase.messaging'})
    .setProtectedHeader({alg:'RS256', typ:'JWT'}).setIssuer(account.client_email)
    .setAudience(endpoint).setIssuedAt().setExpirationTime('55m').sign(key);
  const res = await fetch(endpoint,{method:'POST',signal:AbortSignal.timeout(8000),
    body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion})});
  if (!res.ok) throw Error('FCM authorization failed');
  const data = await res.json();
  if (!data.access_token) throw Error('Missing access token');
  cached = {token:data.access_token,until:Date.now()+(data.expires_in-120)*1000};
  return cached.token;
}
function accessToken() {
  if (cached?.until>Date.now()) return cached.token;
  return pending ||= authorize().finally(()=>{pending=null;});
}
export async function sendAndroid(db, token) {
  const project = firebaseProject();
  if (!project) return;
  const auth = await accessToken();
  const res = await fetch('https://fcm.googleapis.com/v1/projects/'+project+'/messages:send',{
    method:'POST',signal:AbortSignal.timeout(8000),
    headers:{Authorization:'Bearer '+auth,'Content-Type':'application/json'},
    body:JSON.stringify({message:{token,
      notification:{title:'AutoReboot',body:'You have a new notification'},
      data:{screen:'notifications'},
      android:{priority:'high',ttl:'300s',notification:{channel_id:'updates',sound:'default',visibility:'PRIVATE'}}
    }})
  });
  if (res.status===401) cached=null;
  if (!res.ok) {
    const data=await res.json();
    if (data.error?.details?.some(d=>d.errorCode==='UNREGISTERED'))
      db.prepare('DELETE FROM push_devices WHERE token=?').run('fcm:'+token);
    else console.warn('FCM message rejected',res.status);
  }
}
