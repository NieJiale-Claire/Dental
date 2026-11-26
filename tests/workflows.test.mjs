import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createApplication,canonical} from '../server/main.mjs';
import {day,now,scaled,decimal,lineCents,cost4} from '../server/db.mjs';
const tomorrow=(offset=1)=>{const d=new Date();d.setDate(d.getDate()+offset);return now(d).slice(0,10);};
test('source-driven HTTP workflows and security',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'adc-test-')),path=join(dir,'db.sqlite');let app=createApplication({databasePath:path});
 await new Promise(r=>app.server.listen(0,'127.0.0.1',r));let base='http://127.0.0.1:'+app.server.address().port;
 let seq=0;const sessions={};
 async function call(path,body,role='headquarters'){
  const res=await fetch(base+path,{method:body?'POST':'GET',headers:{'content-type':'application/json',...(sessions[role]?{authorization:'Bearer '+sessions[role]}:{})},body:body?JSON.stringify(body):undefined});return {status:res.status,data:await res.json()};
 }
 async function cmd(uc,p,role='headquarters',request=null){return call('/api/uc/'+uc,{...p,request_id:request||'test-request-'+(++seq)},role);}
 const ok=x=>{assert.equal(x.status,200,JSON.stringify(x.data));return x.data.result;};
 try{
 await t.test('38 business tables, 46 core usecases and logins',async()=>{
  assert.equal(app.store.one("SELECT COUNT(*) n FROM sqlite_master WHERE type='table' AND substr(name,1,1)!='_'").n,38);
  for(const role of ['headquarters','manager','reception','finance','doctor','doctor2','patient1','patient2']){const r=await call('/api/auth/login',{login:role,password:'Demo@12345',audience:role.startsWith('patient')?'patient':'staff'},role);assert.equal(r.status,200,JSON.stringify(r.data));sessions[role]=r.data.token;}
  assert.equal((await call('/api/spec')).data.totalUsecases,46);
 });
 await t.test('invalid fields roll back and roles cannot impersonate',async()=>{
  assert.equal((await cmd('UC01',{操作:'新增',地址:'X',主管姓名:'Y',电话:'1',邮箱:'x@y.test',面积:'-1'})).status,400);
  assert.equal((await cmd('UC15',{结算ID:1,金额:'1.00'},'doctor')).status,403);
  assert.equal((await call('/api/dashboard',null,'none')).status,401);
 });
 await t.test('patient registration has complete required data and explicit demo verification',async()=>{
  const phone='13855550000',challenge=await call('/api/contact-challenge',{电话:phone},'none');assert.equal(challenge.status,200);
  const payload={登录名:'registered.patient',密码:'Patient@12345',姓名:'新患者测试',出生日期:'1997-01-02',账单地址:'虚构地址',电话:phone,紧急联系人姓名:'家属',紧急联系电话:'13955550000',challengeId:challenge.data.challengeId,联系验证码:challenge.data.demoCode};
  const incomplete=await call('/api/register',{...payload,账单地址:''},'none');assert.equal(incomplete.status,400);
  const done=await call('/api/register',payload,'none');assert.equal(done.status,201,JSON.stringify(done.data));assert.ok(done.data.mode.includes('演示'));
 });
 await t.test('patient available slots, successful self reschedule and cancel',async()=>{
  const dt=tomorrow(2),available=ok(await cmd('UC23',{诊所ID:1,日期:dt},'patient1'));assert.ok(available.length>=2);
  const first=available[0],second=available[1];const id=ok(await cmd('UC24',{...first,治疗意向:'口腔检查'},'patient1')).预约ID;
  ok(await cmd('UC25',{...second,预约ID:id,原因:'患者改约验收'},'patient1'));assert.equal(app.store.get('预约',id).预约时间,second.预约时间);
  ok(await cmd('UC26',{预约ID:id,原因:'患者取消验收'},'patient1'));assert.equal(app.store.get('预约',id).当前状态,'已取消');
 });
 let appt,visit,treatment,bill,receipt;
 await t.test('appointment transaction, duplicate idempotency and failed reschedule',async()=>{
  const shifts=app.store.all('SELECT * FROM 班次 WHERE 诊所ID=1 AND 开始时间 LIKE ?',tomorrow()+'%');const sh=shifts[0];assert.ok(sh);
  const p={班次ID:sh.班次ID,预约时间:tomorrow()+'T14:00:00',预计结束时间:tomorrow()+'T14:30:00',治疗意向:'口腔检查'};
  appt=ok(await cmd('UC24',p,'patient1','booking-idempotent')).预约ID;
  assert.equal(ok(await cmd('UC24',p,'patient1','booking-idempotent')).预约ID,appt);
  assert.equal((await cmd('UC24',{...p,特殊需求:'different'},'patient1','booking-idempotent')).status,409);
  const race=await Promise.all([cmd('UC24',{...p,预约时间:tomorrow()+'T15:00:00',预计结束时间:tomorrow()+'T15:30:00'},'patient1'),cmd('UC24',{...p,预约时间:tomorrow()+'T15:00:00',预计结束时间:tomorrow()+'T15:30:00'},'patient2')]);
  assert.equal(race.filter(x=>x.status===200).length,1);assert.equal(race.filter(x=>x.status===409).length,1);
  const old=app.store.get('预约',appt);assert.equal((await cmd('UC25',{...p,预约ID:appt,预约时间:tomorrow()+'T15:00:00',预计结束时间:tomorrow()+'T15:30:00',原因:'改约'},'patient1')).status,409);assert.equal(app.store.get('预约',appt).预约时间,old.预约时间);
  assert.equal((await cmd('UC26',{预约ID:appt,原因:'越权'},'patient2')).status,403);
 });
 await t.test('checkin, treatment pricing snapshot, complete and partial receipt',async()=>{
  visit=ok(await cmd('UC10',{预约ID:appt,核验患者ID:1,签到时间:now(),核验依据:'本人到场演示'},'reception')).就诊ID;
  assert.equal(ok(await cmd('UC10',{预约ID:appt,核验患者ID:1,签到时间:now(),核验依据:'核验'},'reception')).就诊ID,visit);
  assert.equal((await cmd('UC13',{就诊ID:visit,确认完整:true},'doctor')).status,400);
  assert.equal((await call('/api/dashboard',null,'doctor')).data.待接诊,1);
  treatment=ok(await cmd('UC12',{就诊ID:visit,治疗项目ID:1,单位数量:'1.0000',实施时间:now(),临床说明:'课程虚构检查记录'},'doctor')).治疗ID;
  ok(await cmd('UC16',{治疗ID:treatment,材料ID:1,实际用量:'0.5000',发生时间:now(),核验依据:'实际材料登记'},'doctor'));
  bill=ok(await cmd('UC13',{就诊ID:visit,确认完整:true},'doctor')).结算ID;
  const printable=ok(await cmd('UC14',{结算ID:bill,操作:'生成打印内容'},'reception'));assert.equal(printable.治疗明细.length,1);assert.equal(printable.治疗明细[0].项目小计,'80.00');
  assert.equal((await cmd('UC14',{结算ID:bill,操作:'登记输出结果',输出结果:'未经确认'},'reception')).status,400);
  const failed=ok(await cmd('UC14',{结算ID:bill,操作:'登记输出结果',输出状态:'失败',输出结果:'虚构设备离线'},'reception'));assert.equal(failed.输出状态,'失败');assert.equal(failed.应收净额,'80.00');
  const printed=ok(await cmd('UC14',{结算ID:bill,操作:'登记输出结果',输出状态:'成功',输出结果:'课程PDF输出核对'},'reception'));assert.equal(printed.结算ID,bill);assert.equal(app.store.one('SELECT COUNT(*) n FROM 结算').n,1);
  assert.equal((await call('/api/dashboard',null,'doctor')).data.待接诊,0);
  assert.equal(ok(await cmd('UC13',{就诊ID:visit,确认完整:true},'doctor')).结算ID,bill);
  const pay={结算ID:bill,金额:'30.00',方式:'现金',实际发生时间:now(),凭据编号:'PAY-1'};
  receipt=ok(await cmd('UC15',pay,'finance','receipt-repeat')).收款ID;
  assert.equal(ok(await cmd('UC15',pay,'finance','receipt-repeat')).可收余额,'50.00');
  assert.equal((await cmd('UC15',{...pay,凭据编号:'PAY-2',金额:'60.00'},'finance')).status,400);
  assert.equal(ok(await cmd('UC15',pay,'finance')).收款ID,receipt);
  assert.equal(app.service.balance(bill).已收净额,'30.00');
 });
 await t.test('signed records only append, refunds require actual facts',async()=>{
  ok(await cmd('UC40',{就诊ID:visit,操作:'签署'},'doctor'));
  assert.equal((await cmd('UC12',{就诊ID:visit,治疗项目ID:1,单位数量:1,实施时间:now(),临床说明:'覆盖'},'doctor')).status,400);
  ok(await cmd('UC40',{就诊ID:visit,操作:'追加更正',追加内容:'补充说明',原因:'复核'},'doctor'));
  const pending=ok(await cmd('UC41',{结算ID:bill,收款ID:receipt,操作:'登记待退',金额:'10.00',原因:'调整',凭据编号:'RF-P',核验依据:'已核准'},'finance'));
  assert.equal(app.service.balance(bill).已收净额,'30.00');
  ok(await cmd('UC41',{结算ID:bill,收款ID:receipt,退款ID:pending.退款ID,操作:'执行退款',金额:'10.00',实际退款时间:now(),原因:'调整已退',凭据编号:'RF-E',核验依据:'实际已退凭据'},'finance'));
  assert.equal(app.service.balance(bill).已收净额,'20.00');
  assert.equal((await cmd('UC41',{结算ID:bill,收款ID:receipt,操作:'执行退款',金额:'25.00',实际退款时间:now(),原因:'超额',凭据编号:'RF-X',核验依据:'核验'},'finance')).status,400);
 });
 await t.test('business center HTTP views preserve real clinical and financial context',async()=>{
  assert.equal((await call('/api/workspaces',null,'none')).status,401);
  const doctor=await call('/api/workspaces/clinical?visitId='+visit,null,'doctor');assert.equal(doctor.status,200,JSON.stringify(doctor.data));
  assert.equal(doctor.data.context.visit.就诊ID,visit);assert.equal(doctor.data.context.materials.length,1);assert.equal(doctor.data.context.visit.更正.length,1);
  const other=await call('/api/workspaces/clinical?visitId='+visit,null,'doctor2');assert.equal(other.status,200);assert.equal(other.data.context,null);
  const finance=await call('/api/workspaces/finance?billId='+bill,null,'finance');assert.equal(finance.status,200,JSON.stringify(finance.data));assert.equal(finance.data.context.bill.已收净额,'20.00');assert.equal(finance.data.context.refunds.length,1);
  const patient=await call('/api/workspaces/finance?billId='+bill,null,'patient1');assert.equal(patient.data.mode,'collaboration');assert.equal(patient.data.context,null);
  const reception=await call('/api/workspaces/patients?patientId=1',null,'reception');assert.equal(reception.status,200,JSON.stringify(reception.data));assert.equal(reception.data.context.patient.患者ID,1);
  const own=await call('/api/workspaces/appointments?date='+tomorrow(),null,'patient1');assert.ok(own.data.datasets[0].rows.length);assert.ok(own.data.datasets[0].rows.every(r=>r.患者ID===1));
 });
 await t.test('offline reconciliation can resolve a previously pending difference',async()=>{
  const prior=ok(await cmd('UC45',{操作:'登记',故障开始:tomorrow(-1)+'T09:00',故障结束:tomorrow(-1)+'T12:00',实际发生时间:tomorrow(-1)+'T10:00',凭据说明:'OFFLINE-VERIFY',核对差异:'待核对正式记录'},'reception'));
  const resolved=ok(await cmd('UC45',{操作:'核对',故障补录ID:prior.故障补录ID,就诊ID:visit,已核验:true},'reception'));assert.equal(resolved.状态,'已核对');
 });
 await t.test('monthly allocation, quarter draft and company fund',async()=>{
  const month=day().slice(0,7),q=month.slice(0,4)+'-Q'+Math.ceil(+month.slice(5)/3);
  ok(await cmd('UC18',{季度:q,操作:'建立草稿'}));
  for(const clinic of [1,2]){ok(await cmd('UC17',{诊所ID:clinic,月份:month,类别:'场地',金额:'100.01',凭据来源:'cost-'+clinic},'finance'));const allocation=ok(await cmd('UC29',{诊所ID:clinic,月份:month,医生ID列表:String(clinic),核验依据:'参与名单已确认'},'finance'));assert.equal(allocation.核对合计,'100.01');}
  const calc=ok(await cmd('UC18',{季度:q,操作:'计算',确认资料完整:true}));assert.equal(calc.公司净利润,'-132.02');assert.ok(calc.说明.includes('负利润'));
  assert.equal((await cmd('UC18',{季度:q,操作:'发布',确认资料完整:true,基金口径确认:false})).status,400);
 });
 await t.test('cross-clinic doctor shifts and published weekly limits',async()=>{
  assert.equal((await cmd('UC06',{医生ID:1,诊所ID:2,开始时间:tomorrow()+'T10:00',结束时间:tomorrow()+'T11:00'},'manager')).status,409);
  assert.equal((await cmd('UC34',{诊所ID:1,例外日期:tomorrow(),休息:true,最终确认:true},'manager')).status,409);
 });
 await t.test('notification acceptance is not delivery',async()=>{
  const n=app.store.one('SELECT * FROM 通知 WHERE 预约ID=?',appt);
  ok(await cmd('UC42',{通知ID:n.通知ID,操作:'受理无回执',联系或回执依据:'受理号DEMO'},'reception'));assert.equal(app.store.get('通知',n.通知ID).当前状态,'待确认');
  ok(await cmd('UC42',{通知ID:n.通知ID,操作:'人工已联系',联系或回执依据:'电话核对安排，演示记录'},'reception'));assert.equal(app.store.get('通知',n.通知ID).当前状态,'已送达');
 });
 await t.test('privacy request separate handling, patient data stays on withdrawal',async()=>{
  const r=ok(await cmd('UC43',{操作:'提交',类型:'导出',请求范围:'本人资料'},'patient1'));
  const exportResult=ok(await cmd('UC47',{资料请求ID:r.资料请求ID,操作:'办理',可提供范围:'本人资料',保留说明:'医疗历史保留',核验依据:'本人身份核验'},'reception'));
  assert.equal(exportResult.导出.患者.患者ID,1);assert.ok(!JSON.stringify(exportResult.导出).includes('密码'));
  const p2=ok(await cmd('UC43',{操作:'提交',类型:'注销'},'patient2'));
  ok(await cmd('UC47',{资料请求ID:p2.资料请求ID,操作:'办理',可提供范围:'账号访问',保留说明:'保留必要历史',核验依据:'本人核验'},'reception'));
  assert.equal((await call('/api/dashboard',null,'patient2')).status,401);assert.ok(app.store.get('患者',2));
 });
 await t.test('queries never expose password digests',async()=>{
  const r=await call('/api/uc/UC02');assert.equal(r.status,200);assert.ok(!JSON.stringify(r.data).includes('密码摘要'));
  const r2=await call('/api/catalog',null,'patient1');assert.ok(!r2.data.patients);assert.ok(!r2.data.employees);
 });
 await t.test('restart persists clinical and financial facts',async()=>{
  await app.close();app=createApplication({databasePath:path});await new Promise(r=>app.server.listen(0,'127.0.0.1',r));base='http://127.0.0.1:'+app.server.address().port;
  assert.equal(app.store.get('预约',appt).已就诊,1);assert.equal(app.service.balance(bill).已收净额,'20.00');
  assert.equal((await call('/api/auth/me',null,'doctor')).status,200);
 });
 } finally {await app.close();rmSync(dir,{recursive:true,force:true});}
});
test('scaled decimal arithmetic',()=>{
 assert.equal(lineCents('0.1000','0.1000'),1n);assert.equal(cost4('0.3333','3.0000'),9999n);assert.equal(decimal(scaled('24.5000')),'24.5000');
 assert.notEqual(canonical({nested:[{操作:'取消'}]}),canonical({nested:[{操作:'改约'}]}));
});
