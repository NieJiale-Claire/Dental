import test from 'node:test';
import assert from 'node:assert/strict';
import {createApplication} from '../server/main.mjs';
import {now} from '../server/db.mjs';

test('UC35 previews scope without writes and recomputes all impacts atomically',async()=>{
 const app=createApplication({databasePath:':memory:'});await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+app.server.address().port;const tokens={};let n=0;
 async function call(path,role,body){const res=await fetch(base+path,{method:body?'POST':'GET',headers:{'content-type':'application/json',...(tokens[role]?{authorization:'Bearer '+tokens[role]}:{})},body:body?JSON.stringify(body):undefined});return {status:res.status,data:await res.json()};}
 async function cmd(uc,role,p){return call('/api/uc/'+uc,role,{...p,request_id:'closure-test-'+(++n)});}
 try{
  for(const role of ['manager','doctor','patient1','patient2']){const r=await call('/api/auth/login',role,{login:role,password:'Demo@12345',audience:role.startsWith('patient')?'patient':'staff'});assert.equal(r.status,200);tokens[role]=r.data.token;}
  const date=now(new Date(Date.now()+2*86400000)).slice(0,10);
  const slots=(await cmd('UC23','patient1',{诊所ID:1,日期:date})).data.result;
  const first=(await cmd('UC24','patient1',{...slots[0],治疗意向:'口腔检查'})).data.result.预约ID;
  const query='/api/scheduling/impact?'+new URLSearchParams({诊所ID:1,例外日期:date,休息:'true'});
  const counts=()=>['预约','营业规则','通知','审计轨迹'].map(t=>app.store.one('SELECT COUNT(*) n FROM "'+t+'"').n);
  const before=counts(),preview=await call(query,'manager');assert.equal(preview.status,200,JSON.stringify(preview.data));assert.equal(preview.data.预约[0].预约ID,first);assert.ok(preview.data.班次.length);assert.ok(preview.data.预约[0].患者姓名);assert.deepEqual(counts(),before);
  assert.equal((await call(query,'doctor')).status,403);assert.equal((await call('/api/scheduling/impact?'+new URLSearchParams({诊所ID:15,例外日期:date,休息:'true'}),'manager')).status,403);
  assert.equal((await call('/api/scheduling/impact?诊所ID=1&例外日期=2026-02-30&休息=true','manager')).status,400);
  const second=(await cmd('UC24','patient2',{...slots[1],治疗意向:'口腔检查'})).data.result.预约ID;
  const beforeCommit=counts();const payload={诊所ID:1,例外日期:date,休息:true,最终确认:true,受影响处理:[{预约ID:first,操作:'取消',原因:'临时停诊验收'}]};
  const missing=await cmd('UC35','manager',payload);assert.equal(missing.status,400);assert.match(missing.data.error,/未处理/);assert.deepEqual(counts(),beforeCommit);assert.equal(app.store.get('预约',first).当前状态,'已预约');
  const committed=await cmd('UC35','manager',{...payload,受影响处理:[...payload.受影响处理,{预约ID:second,操作:'取消',原因:'临时停诊验收'}]});assert.equal(committed.status,200,JSON.stringify(committed.data));assert.equal(committed.data.result.处理预约数,2);const weekly=await call('/api/uc/UC33','manager'),special=await call('/api/uc/UC35','manager');assert.ok(weekly.data.rows.every(x=>x.例外日期===null));assert.ok(special.data.rows.every(x=>x.例外日期!==null));assert.equal(app.store.get('预约',first).当前状态,'已取消');assert.equal(app.store.get('预约',second).当前状态,'已取消');
 }finally{await app.close();}
});
