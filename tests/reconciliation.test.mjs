import test from 'node:test';
import assert from 'node:assert/strict';
import {createApplication} from '../server/main.mjs';
import {enhanceScenario} from '../server/scenario.mjs';
import {reconcilePractice} from '../server/practice-reconciliation.mjs';
import {quarterReport} from '../server/reporting.mjs';
import {centerView} from '../server/workspaces.mjs';
import {cents,decimal,day,now} from '../server/db.mjs';
import {recordCode,columnLabel,displayValue,canReadPublication} from '../web/record-presentation.mjs';
import {prefillSelection,applyFormPolicy} from '../web/form-policy.mjs';

test('record identifiers are understandable, stable and distinct from counts',()=>{
 assert.equal(canReadPublication({资料请求ID:1,当前状态:'已办理',类型:'导出'}),true);assert.equal(canReadPublication({资料请求ID:1,当前状态:'待核验',类型:'导出'}),false);assert.equal(canReadPublication({资料请求ID:1,当前状态:'已办理',类型:'注销'}),false);
 assert.equal(recordCode('就诊ID',149),'JZ-000149');assert.equal(columnLabel('就诊ID'),'就诊编号');
 assert.equal(displayValue('医生ID',1,{医生姓名:'林知远'}),'林知远 · YS-000001');
 assert.equal(displayValue('患者ID',4,{姓名:'陈嘉禾'}),'陈嘉禾 · DA-000004');assert.equal(displayValue('参与人数',3),'3');
});
test('visit selection restores clinical notes and cost selection restores its source fields',()=>{
 const elements=Object.fromEntries(['就诊ID','临床说明','实施时间','月度费用ID','诊所ID','月份','类别','金额','凭据来源'].map(k=>[k,{value:''}]));
 elements.就诊ID.value='7';prefillSelection({elements},'UC12','就诊ID',{visits:[{value:7,record:{就诊ID:7,临床说明:'既有诊疗说明'}}]});assert.equal(elements.临床说明.value,'既有诊疗说明');
 elements.月度费用ID.value='9';prefillSelection({elements},'UC17','月度费用ID',{costs:[{value:9,record:{诊所ID:2,月份:'2026-10',类别:'设备维护',金额:'860.00',凭据来源:'OP-2'}}]});assert.equal(elements.金额.value,'860.00');assert.equal(elements.诊所ID.value,'2');
});
test('complete historical ledgers reconcile across roles; pagination and live draft updates preserve totals',()=>{
 const app=createApplication({databasePath:':memory:'}),s=app.store,svc=app.service;
 const hq={id:5,employeeId:5,roles:['总部管理人员'],clinicIds:'all'},finance={id:3,employeeId:3,roles:['财务人员'],clinicIds:[1,2]},doctor={id:1,employeeId:1,roles:['医生'],clinicIds:[1,2]};
 try{
  enhanceScenario(s,svc);const accounts=s.all('SELECT * FROM 账号'),oldExpenses=s.all('SELECT * FROM 月度费用'),oldReceipts=s.all('SELECT * FROM 收款'),oldNotes=s.all('SELECT * FROM 就诊');
  const imported=reconcilePractice(s,svc);assert.equal(imported.患者,600);assert.ok(imported.新增完整就诊>1000);assert.deepEqual(s.all('SELECT * FROM 账号'),accounts);assert.deepEqual(s.all('SELECT * FROM 月度费用'),oldExpenses);
  for(const r of oldReceipts)assert.deepEqual(s.get('收款',r.收款ID),r);for(const r of oldNotes)assert.deepEqual(s.get('就诊',r.就诊ID),r);
  assert.equal(reconcilePractice(s,svc).alreadyApplied,true);
  const q=day().slice(0,4)+'-Q'+Math.ceil(+day().slice(5,7)/3),report=quarterReport(svc,q),bills=svc.list(hq,'UC18');
  assert.ok(cents(report.net)>0n);assert.ok(report.margin>0&&report.margin<10);
  const quarterMonths=svc.quarter(q),raw=s.all('SELECT b.结算ID FROM 结算 b JOIN 就诊 v ON v.就诊ID=b.就诊ID WHERE v.完成时间>=? AND v.完成时间<?',quarterMonths[0],day()+'T24:00:00');
  assert.equal(raw.reduce((sum,b)=>sum+cents(svc.balance(b.结算ID).应收净额),0n),cents(report.revenue));
  assert.equal(cents(report.revenue)-cents(report.cost),cents(report.net));
  const original=centerView(svc,hq,'reports',{});assert.equal(original.reconciliation.net,report.net);
  const search=centerView(svc,hq,'reports',{q:'林知远'});assert.equal(search.reconciliation.net,report.net,'search must not turn company total into one doctor total');
  const p1=centerView(svc,finance,'finance',{}),p2=centerView(svc,finance,'finance',{page_bills:2});
  assert.equal(p1.datasets[0].rows.length,50);assert.ok(p1.datasets[0].total>200);assert.equal(p1.datasets[0].total,p2.datasets[0].total);assert.notEqual(p1.datasets[0].rows[0].结算ID,p2.datasets[0].rows[0].结算ID);assert.deepEqual(p1.metrics,p2.metrics);
  assert.ok(svc.list(doctor,'UC12').every(v=>v.医生ID===1));
  assert.ok(s.all('SELECT 结算ID FROM 结算').every(b=>cents(svc.balance(b.结算ID).可收余额)===0n));
  // Add one completed clinical record: a draft must update from the ledger without a fake card value.
  const v=svc.listVisits(doctor).find(v=>!v.完成时间&&!v.签署时间);assert.ok(v);
  const b=s.tx(()=>svc.execute(doctor,'UC13',{就诊ID:v.就诊ID,确认完整:true},'draft-live-test'));
  const next=quarterReport(svc,q);assert.equal(cents(next.revenue)-cents(report.revenue),cents(svc.balance(b.结算ID).应收净额));
  assert.equal(s.one('PRAGMA integrity_check').integrity_check,'ok');assert.deepEqual(s.all('PRAGMA foreign_key_check'),[]);
 }finally{s.close();}
});
