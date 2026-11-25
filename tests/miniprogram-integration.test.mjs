import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createApplication} from '../server/main.mjs';
import {ROOT,now} from '../server/db.mjs';

test('native page logic talks to the actual backend (not a WeChat compiler test)',async()=>{
 const app=createApplication({databasePath:':memory:'});await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+app.server.address().port,storage=new Map(),routes=[],errors=[];
 const wx={getStorageSync:k=>storage.get(k),setStorageSync:(k,v)=>storage.set(k,v),removeStorageSync:k=>storage.delete(k),switchTab:o=>routes.push(o.url),navigateTo:o=>routes.push(o.url),showToast(){},showModal:o=>{errors.push(o.content);if(o.success)o.success({confirm:true});},
  request(o){fetch(o.url,{method:o.method,headers:o.header,body:o.method==='POST'?JSON.stringify(o.data):undefined}).then(async r=>o.success({statusCode:r.status,data:await r.json()})).catch(o.fail);}};
 const ctx=vm.createContext({wx,getApp:()=>({globalData:{apiBase:base}}),Promise,Date,Math,String,Error,console});
 const module={exports:{}};ctx.module=module;ctx.exports=module.exports;
 vm.runInContext(readFileSync(resolve(ROOT,'miniprogram/utils/api.js'),'utf8'),ctx);
 ctx.require=()=>module.exports;
 const load=name=>{let definition;ctx.Page=o=>definition=o;vm.runInContext('(function(){'+readFileSync(resolve(ROOT,'miniprogram/pages/'+name+'/index.js'),'utf8')+'\n})()',ctx);const p={...definition,data:structuredClone(definition.data),setData(v){Object.assign(this.data,v);}};return p;};
 try{
  const login=load('login');login.input({currentTarget:{dataset:{field:'login'}},detail:{value:'patient1'}});login.input({currentTarget:{dataset:{field:'password'}},detail:{value:'Demo@12345'}});await login.loginTap();assert.ok(storage.get('adc_token'));assert.equal(errors.length,0);
  const booking=load('booking');await booking.onShow();assert.ok(booking.data.intentOptions.length);booking.intentChange({detail:{value:0}});assert.equal(booking.data.intent,booking.data.intentOptions[0].value);const dt=new Date();dt.setDate(dt.getDate()+3);booking.setData({date:now(dt).slice(0,10),intent:'口腔检查'});await booking.search();assert.ok(booking.data.slots.length>0);assert.equal(booking.data.slots[0].time,booking.data.slots[0].预约时间);assert.equal(booking.data.slots[0].doctor,booking.data.slots[0].医生);assert.ok(booking.data.slots[0].key);
  const validDate=booking.data.date;
  booking.dateChange({detail:{value:'2099-01-01'}});
  assert.equal(booking.data.searched,false);
  await booking.search();
  assert.equal(booking.data.searched,true);assert.equal(booking.data.searching,false);assert.equal(booking.data.slots.length,0);
  booking.dateChange({detail:{value:validDate}});
  assert.equal(booking.data.searched,false);
  await booking.search();assert.ok(booking.data.slots.length>0);
  booking.filterDoctor({detail:{value:1}});assert.ok(booking.data.slots.every(s=>s.doctor===booking.data.doctors[1]));booking.filterDoctor({detail:{value:0}});
  const countBeforeReview=app.store.one('SELECT COUNT(*) n FROM 预约').n;
  await booking.submit();assert.equal(app.store.one('SELECT COUNT(*) n FROM 预约').n,countBeforeReview);assert.match(errors.pop(),/核对/);
  booking.select({currentTarget:{dataset:{index:0}}});booking.review();assert.equal(booking.data.reviewing,true);assert.ok(booking.data.chosen.clock);await booking.submit();assert.equal(errors.length,0);
  const appointments=load('appointments');await appointments.onShow();assert.ok(appointments.data.rows.some(r=>r.治疗意向==='口腔检查'&&r.intent===r.治疗意向&&r.id===r.预约ID));
  const home=load('home');await home.onShow();assert.ok(home.data.name);if(home.data.next){assert.equal(home.data.next.start,home.data.next.预约时间);assert.ok(home.data.next.start>=module.exports.localNow());}
  await module.exports.uc('UC43',{操作:'提交',类型:'访问',请求范围:'本人资料'});
  assert.ok(appointments.data.visibleRows.every(r=>r.upcoming));appointments.setFilter({currentTarget:{dataset:{filter:'all'}}});assert.equal(appointments.data.visibleRows.length,appointments.data.rows.length);
  const target=appointments.data.rows.find(r=>r.intent==='口腔检查');
  storage.set('adc_amend',target.id);await booking.onShow();assert.equal(booking.data.original.id,target.id);assert.equal(booking.data.intent,target.intent);await booking.search();booking.select({currentTarget:{dataset:{index:0}}});booking.review();assert.match(errors.pop(),/改约原因/);booking.cancelAmend();assert.equal(booking.data.original,null);appointments.cancel({currentTarget:{dataset:{id:target.id}}});await appointments.confirmCancel();assert.match(errors.at(-1),/取消原因/);errors.pop();appointments.cancelReasonInput({detail:{value:'页面取消原因验收'}});await appointments.confirmCancel();assert.ok(appointments.data.rows.some(r=>r.id===target.id&&r.status==='已取消'&&r.explanation==='页面取消原因验收'));
  const profile=load('profile');await profile.onShow();assert.equal(profile.data.me.login,'patient1');const access=profile.data.requests.find(r=>r.type==='访问');assert.equal(access.id,access.资料请求ID);assert.equal(access.canView,false);
  const resultPath='/api/uc/UC43/results/'+access.id, headers=token=>({authorization:'Bearer '+token,'content-type':'application/json'});
  const loginAs=async(login,audience)=>{const r=await fetch(base+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({login,audience,password:'Demo@12345'})});assert.equal(r.status,200);return (await r.json()).token;};
  const read=token=>fetch(base+resultPath,{headers:headers(token)});
  assert.equal((await read(storage.get('adc_token'))).status,409);
  const reception=await loginAs('reception','staff'),other=await loginAs('patient2','patient');
  assert.equal((await read(other)).status,404);assert.equal((await read(reception)).status,403);
  const processRequest=async(body,suffix)=>fetch(base+'/api/uc/UC47',{method:'POST',headers:headers(reception),body:JSON.stringify({资料请求ID:access.id,request_id:'native-publication-'+suffix,...body})});
  assert.equal((await processRequest({操作:'待补充核验',可提供范围:'尚未确认本人身份'},'pending')).status,200);
  assert.equal((await read(storage.get('adc_token'))).status,409);
  const approval={操作:'办理',可提供范围:'基本资料、预约',保留说明:'保留诊疗历史',核验依据:'演示本人已核验'};
  assert.equal((await processRequest({...approval,可提供范围:'本人资料、预约'},'ambiguous')).status,400);
  const processed=await processRequest(approval,'approved');assert.equal(processed.status,200);assert.equal((await processed.json()).result.导出,null);
  assert.equal((await processRequest({...approval,可提供范围:'本人资料'},'repeat')).status,200);
  assert.equal((await read(other)).status,404);
  await profile.onShow();assert.equal(profile.data.requests.find(r=>r.id===access.id).canView,true);
  await profile.openPublication({currentTarget:{dataset:{id:access.id}}});
  assert.deepEqual(Array.from(profile.data.publication,g=>g.title),['基本资料','预约记录']);
  assert.ok(profile.data.publication[0].rows[0].fields.some(f=>f.label==='姓名'&&f.value===profile.data.me.name));
  assert.ok(!profile.data.publication[0].rows[0].fields.some(f=>/紧急|密码/.test(f.label)));
  assert.ok(profile.data.publication[1].rows.some(row=>row.fields.some(f=>f.value==='口腔检查')));
  profile.onHide();assert.equal(profile.data.publication.length,0);
  profile.apply();profile.typeInput({detail:{value:1}});profile.scopeInput({detail:{value:'本人预约记录'}});profile.reviewApplication();await profile.submitApplication();assert.ok(profile.data.requests.some(r=>r.type==='导出'&&r.请求范围==='本人预约记录'));await profile.logout();assert.ok(!storage.get('adc_token'));assert.ok(routes.includes('/pages/appointments/index'));
  const guestBooking=load('booking');await guestBooking.onShow();assert.ok(guestBooking.data.clinics.length);guestBooking.setData({date:validDate,intent:'口腔检查'});await guestBooking.search();assert.ok(guestBooking.data.slots.length);guestBooking.select({currentTarget:{dataset:{index:0}}});const before=app.store.one('SELECT COUNT(*) n FROM 预约').n;await guestBooking.submit();assert.equal(app.store.one('SELECT COUNT(*) n FROM 预约').n,before);assert.ok(routes.includes('/pages/login/index'));

 }finally{await app.close();}
});
