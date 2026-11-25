import test from 'node:test';
import assert from 'node:assert/strict';
import {createApplication} from '../server/main.mjs';
import {portals,ensurePortalDemoAccounts} from '../server/portals.mjs';

test('five original actors have separate pages, credentials and server-enforced sessions',async()=>{
 const app=createApplication({databasePath:':memory:'});await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+app.server.address().port;
 const request=async(path,{body,portal,cookie,token}={})=>{const res=await fetch(base+path,{method:body?'POST':'GET',headers:{...(body?{'Content-Type':'application/json'}:{}),...(portal?{'X-ADC-Portal':portal}:{}),...(cookie?{cookie}:{}),...(token?{authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined});return {status:res.status,cookie:res.headers.get('set-cookie')?.split(';')[0],data:await res.json()};};
 try{
  const index=await request('/api/portals');assert.equal(index.data.portals.length,5);assert.equal(new Set(index.data.portals.map(p=>p.demoAccount.password)).size,5);
  const sessions=[];
  for(const p of portals){
   for(const path of ['/'+p.id,'/'+p.id+'/']){const page=await fetch(base+path);assert.equal(page.status,200);assert.ok((await page.text()).includes('/app.mjs'));}
   const count=app.store.one('SELECT COUNT(*) n FROM 访问授权').n;
   const wrong=await request('/api/auth/login',{body:{login:'patient1',password:'Demo@12345',audience:'patient',portal:p.id}});assert.equal(wrong.status,403);assert.equal(app.store.one('SELECT COUNT(*) n FROM 访问授权').n,count);
   if(p.id!=='reception'){const mismatch=await request('/api/auth/login',{body:{login:'reception.web',password:'Reception@12345',audience:'staff',portal:p.id}});assert.equal(mismatch.status,403);assert.equal(app.store.one('SELECT COUNT(*) n FROM 访问授权').n,count);}
   const signed=await request('/api/auth/login',{body:{login:p.login,password:p.password,audience:'staff',portal:p.id}});assert.equal(signed.status,200,JSON.stringify(signed.data));assert.ok(signed.cookie.startsWith('adc_session_'+p.id+'='));
   sessions.push({...p,cookie:signed.cookie,token:signed.data.token});
   assert.deepEqual(signed.data.user.roles,[p.role]);
   const view=await request('/api/workspaces/'+p.home,{portal:p.id,cookie:signed.cookie});assert.equal(view.status,200);assert.equal(view.data.mode,'authorized');
  }
  const cookies=sessions.map(x=>x.cookie).join('; ');
  for(const p of sessions){const me=await request('/api/auth/me',{portal:p.id,cookie:cookies});assert.equal(me.status,200);assert.equal(me.data.login,p.login);}
  const doctor=sessions[0],reception=sessions[1];
  assert.equal((await request('/api/auth/me',{portal:doctor.id,cookie:reception.cookie})).status,401);
  assert.equal((await request('/api/auth/me',{portal:doctor.id,token:reception.token})).status,403);
  assert.equal((await request('/api/auth/me',{portal:'bad',cookie:cookies})).status,400);
  const logout=await request('/api/auth/logout',{portal:doctor.id,cookie:cookies,body:{}});assert.equal(logout.status,200);assert.ok(logout.cookie.startsWith('adc_session_doctor='));
  assert.equal((await request('/api/auth/me',{portal:doctor.id,cookie:cookies})).status,401);
  assert.equal((await request('/api/auth/me',{portal:reception.id,cookie:cookies})).status,200);
  const before=app.store.one('SELECT COUNT(*) n FROM 账号').n;ensurePortalDemoAccounts(app.store);assert.equal(app.store.one('SELECT COUNT(*) n FROM 账号').n,before);
 }finally{await app.close();}
});
test('non-demo mode does not publish demo passwords',async()=>{
 const app=createApplication({databasePath:':memory:',seedDemo:false});await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
 try{const response=await fetch('http://127.0.0.1:'+app.server.address().port+'/api/portals'),data=await response.json();assert.equal(data.demo,false);assert.ok(data.portals.every(p=>!p.demoAccount));assert.equal(app.store.one('SELECT COUNT(*) n FROM 账号').n,0);}finally{await app.close();}
});
test('multi-role accounts use only the selected role and its clinic scope in a portal',async()=>{
 const app=createApplication({databasePath:':memory:'});
 const account=app.store.one('SELECT * FROM 账号 WHERE 登录名=?','doctor.web');
 const headquarters=app.store.one('SELECT * FROM 角色 WHERE 名称=?','总部管理人员');
 app.store.insert('账号角色',{账号ID:account.账号ID,角色ID:headquarters.角色ID});
 await new Promise(r=>app.server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+app.server.address().port;
 try{
  const r=await fetch(base+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({login:'doctor.web',password:'Doctor@12345',audience:'staff',portal:'doctor'})});const signed=await r.json();assert.equal(r.status,200);assert.deepEqual(signed.user.roles,['医生']);assert.deepEqual(signed.user.clinicIds,[1,2]);
  const headers={'X-ADC-Portal':'doctor',authorization:'Bearer '+signed.token};
  const spec=await (await fetch(base+'/api/spec',{headers})).json();assert.ok(!spec.usecases.some(x=>x.用例编号==='UC18'));
  const denied=await fetch(base+'/api/uc/UC18',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({request_id:'portal-multirole-denied'})});assert.equal(denied.status,403);
  const general=await (await fetch(base+'/api/auth/me',{headers:{authorization:'Bearer '+signed.token}})).json();assert.ok(general.roles.includes('总部管理人员'));assert.equal(general.clinicIds,'all');
 }finally{await app.close();}
});
