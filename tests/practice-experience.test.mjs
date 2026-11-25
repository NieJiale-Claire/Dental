import test from 'node:test';
import assert from 'node:assert/strict';
import {createApplication} from '../server/main.mjs';
import {enhanceScenario,scenarioSummary} from '../server/scenario.mjs';
import {now,cents} from '../server/db.mjs';
import {centerView} from '../server/workspaces.mjs';
const role=(name,id=1)=>({id:1,employeeId:id,roles:[name],clinicIds:[1,2]});
test('洗牙 and 洁牙 resolve to valid oral skills; unknown intent stays rejected',()=>{
 const app=createApplication({databasePath:':memory:'});try{
  const dt=now(new Date(Date.now()+2*86400000)).slice(0,10);
  for(const intent of ['洗牙','洁牙','超声洗牙','超声洁牙','洗牙咨询']){const slots=app.service.slots({patientId:1,clinicIds:[]},{诊所ID:1,日期:dt,治疗意向:intent});assert.ok(slots.length,intent);}
  assert.deepEqual(app.service.slots({patientId:1,clinicIds:[]},{诊所ID:1,日期:dt,治疗意向:'不存在的专科'}),[]);
 }finally{app.store.close();}
});
test('scenario import is repeatable, preserves accounts, closes bills and populates real workspaces',()=>{
 const app=createApplication({databasePath:':memory:'});try{
  const beforeAccounts=app.store.all('SELECT 账号ID,登录名,密码摘要 FROM 账号');const summary=enhanceScenario(app.store,app.service);
  assert.equal(summary.患者,96);assert.equal(summary.医生,20);assert.ok(summary.结算>=140);assert.equal(summary.已结清,summary.结算);
  assert.deepEqual(app.store.all('SELECT 账号ID,登录名,密码摘要 FROM 账号'),beforeAccounts);
  assert.ok(app.store.all('SELECT 姓名 FROM 患者').every(p=>!/[演示虚构验收]/.test(p.姓名)));
  const second=enhanceScenario(app.store,app.service);assert.equal(second.alreadyApplied,true);const {alreadyApplied,...counts}=second;assert.deepEqual(counts,scenarioSummary(app.store,app.service));
  const clinical=centerView(app.service,role('医生'),'clinical',{});assert.ok(clinical.datasets[0].rows.length>1);assert.ok(clinical.datasets[0].rows.some(v=>v.当前状态==='接诊中'));
  const finance=centerView(app.service,role('财务人员'),'finance',{});assert.equal(finance.datasets[0].rows.length,50);assert.ok(finance.datasets[0].total>50);assert.ok(finance.datasets[0].rows.every(b=>cents(b.可收余额)===0n&&b.患者姓名));
  const scheduling=centerView(app.service,role('诊所主管'),'scheduling',{});assert.ok(scheduling.datasets.find(d=>d.key==='UC06').rows.length>=7);
  const catalog=app.service.catalog(role('接待人员'));assert.ok(catalog.intents.some(x=>x.value==='超声洁牙'));assert.ok(catalog.shifts.some(x=>x.record.开始时间.slice(0,10)===now().slice(0,10)));
  const active=clinical.datasets[0].rows.find(v=>v.当前状态==='接诊中');const p={就诊ID:active.就诊ID,治疗项目ID:1,单位数量:'0.0001',实施时间:active.签到时间,临床说明:'数量边界检查'};
  assert.throws(()=>app.service.execute(role('医生'),'UC12',p,'quantity-invalid'),/正整数/);
  const result=app.store.tx(()=>app.service.execute(role('医生'),'UC12',{...p,单位数量:1},'quantity-valid'));assert.equal(Number(app.store.get('治疗',result.治疗ID).单位数量),1);
  assert.equal(app.store.one('PRAGMA integrity_check').integrity_check,'ok');assert.deepEqual(app.store.all('PRAGMA foreign_key_check'),[]);
 }finally{app.store.close();}
});
