import test from 'node:test';
import assert from 'node:assert/strict';
import { pushEndpoint, browserPush } from '../server/browser-push.js';
import { DatabaseSync } from 'node:sqlite';

test('Only push provider endpoints are accepted',()=>{
  for(const endpoint of ['https://fcm.googleapis.com/fcm/send/abc','https://updates.push.services.mozilla.com/wpush/v2/foo','https://web.push.apple.com/exampletoken'])
    assert.equal(pushEndpoint(endpoint),endpoint);
  for(const endpoint of ['http://fcm.googleapis.com/fcm/send/a','https://fcm.googleapis.com.invalid/fcm/send/a','https://localhost/','https://fcm.googleapis.com:1234/fcm/send/a','https://fcm.googleapis.com/send',null])
    assert.equal(pushEndpoint(endpoint),null);
});
test('Browser key survives restart and logout removes subscriptions',()=>{
  const db=new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys=ON; CREATE TABLE settings(key TEXT PRIMARY KEY,value TEXT); CREATE TABLE sessions(token_hash TEXT PRIMARY KEY);');
  const key=browserPush(db).publicKey;
  assert.equal(Buffer.from(key,'base64url').length,65);
  assert.equal(browserPush(db).publicKey,key);
  db.exec("INSERT INTO sessions VALUES ('session1'); INSERT INTO browser_push VALUES ('test','session1'); DELETE FROM sessions;");
  assert.equal(db.prepare("SELECT count(*) AS n FROM browser_push").get().n,0);
  db.close();
});
