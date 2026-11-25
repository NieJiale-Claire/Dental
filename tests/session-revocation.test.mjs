import test from 'node:test';
import assert from 'node:assert/strict';
import {Store,seed,now} from '../server/db.mjs';
import {login,authenticate,logout} from '../server/auth.mjs';

test('logout in the same second revokes immediately without violating original validity interval',t=>{
 t.mock.timers.enable({apis:['Date'],now:Date.parse('2026-11-01T04:00:00Z')});
 const s=new Store(':memory:');
 try{
  seed(s);const signed=s.tx(()=>login(s,{login:'patient1',password:'Demo@12345',audience:'patient'}));
  const user=authenticate(s,signed.token),before=s.get('访问授权',user.sessionId);
  assert.equal(before.有效开始,now());
  s.tx(()=>logout(s,user));
  const after=s.get('访问授权',user.sessionId);
  assert.equal(after.当前状态,'已撤销');assert.equal(after.有效结束,before.有效结束);
  assert.throws(()=>authenticate(s,signed.token),e=>e.status===401);
  assert.equal(s.all('PRAGMA foreign_key_check').length,0);
 }finally{s.close();t.mock.timers.reset();}
});
