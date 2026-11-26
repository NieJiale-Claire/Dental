import test from 'node:test';
import assert from 'node:assert/strict';
import {createApplication} from '../server/main.mjs';
import {now} from '../server/db.mjs';

test('doctor plan publication, patient confirmation and real bills enforce ownership',async()=>{
 const app=createApplication({databasePath:':memory:'});
 await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+app.server.address().port,tokens={};let seq=0;
 async function call(role,path,body){
  const r=await fetch(base+path,{method:body?'POST':'GET',headers:{'content-type':'application/json',authorization:'Bearer '+(tokens[role]||'')},body:body?JSON.stringify(body):undefined});
  return {status:r.status,data:await r.json()};
 }
 async function command(role,uc,p){const r=await call(role,'/api/uc/'+uc,{...p,request_id:'care-test-'+(++seq)});assert.equal(r.status,200,JSON.stringify(r.data));return r.data.result;}
 try{
  for(const role of ['doctor','doctor2','reception','patient1','patient2']){
   const r=await call(role,'/api/auth/login',{login:role,password:'Demo@12345',audience:role.startsWith('patient')?'patient':'staff'});assert.equal(r.status,200);tokens[role]=r.data.token;
  }
  const visit=(await command('reception','UC10',{预约ID:1,核验患者ID:1,签到时间:now(),核验依据:'虚构患者本人核验'})).就诊ID;
  const input={visitId:visit,title:'检查后治疗方案',explanation:'先检查，再按具体情况实施。',items:[{itemId:1,quantity:'1',price:'80.00'}]};
  assert.equal((await call('patient1','/api/care/plans',input)).status,403);
  assert.equal((await call('doctor2','/api/care/plans',input)).status,403);
  const created=await call('doctor','/api/care/plans',input);assert.equal(created.status,201);const id=created.data.id;
  assert.equal((await call('patient1','/api/care/plans')).data.rows.length,0);
  assert.equal((await call('patient1','/api/care/plans/'+id+'/confirm',{})).status,404);
  assert.equal((await call('doctor','/api/care/plans/'+id+'/publish',{})).status,200);
  assert.equal((await call('doctor2','/api/care/plans/'+id+'/publish',{})).status,404);
  assert.equal((await call('patient1','/api/care/plans')).data.rows[0].total,'80.00');
  assert.equal((await call('patient2','/api/care/plans')).data.rows.length,0);
  assert.equal((await call('patient2','/api/care/plans/'+id+'/confirm',{})).status,404);
  const first=await call('patient1','/api/care/plans/'+id+'/confirm',{}),repeat=await call('patient1','/api/care/plans/'+id+'/confirm',{});
  assert.deepEqual(first,repeat);assert.equal(app.store.one('SELECT COUNT(*) n FROM care_confirmations').n,1);
  assert.equal(app.store.one('SELECT COUNT(*) n FROM 治疗').n,0);
  await command('doctor','UC12',{就诊ID:visit,治疗项目ID:1,单位数量:'1',实施时间:now(),临床说明:'虚构实际检查'});
  await command('doctor','UC13',{就诊ID:visit,确认完整:true});
  const bills=await call('patient1','/api/care/bills');assert.equal(bills.data.rows.length,1);assert.equal(bills.data.rows[0].items[0].subtotal,'80.00');assert.equal(bills.data.rows[0].balance.可收余额,'80.00');
  assert.equal((await call('patient2','/api/care/bills')).data.rows.length,0);
  assert.equal((await call('doctor','/api/care/bills')).status,403);
 }finally{await app.close();}
});
