import {cents,decimal,day} from './db.mjs';
import {quarterReport} from './reporting.mjs';

export function auditReconciliation(s,service){
 const ensure=(ok,message)=>{if(!ok)throw Error(message);};
 ensure(s.one('PRAGMA integrity_check').integrity_check==='ok','SQLite integrity failed');
 ensure(s.all('PRAGMA foreign_key_check').length===0,'Foreign key check failed');
 const wrong=s.all('SELECT v.就诊ID FROM 就诊 v JOIN 预约 a ON a.预约ID=v.预约ID JOIN 班次 b ON b.班次ID=a.班次ID WHERE v.患者ID<>a.患者ID OR v.医生ID<>b.医生ID OR v.诊所ID<>b.诊所ID');
 ensure(!wrong.length,'Appointment and clinical ownership mismatch');
 const quarters=[...new Set(s.all('SELECT 季度 FROM 季度绩效').map(x=>x.季度))],reports=[];
 for(const quarter of quarters){
  const r=quarterReport(service,quarter),months=service.quarter(quarter),through=r.asOf+'T24:00:00';
  const bills=s.all('SELECT b.结算ID FROM 结算 b JOIN 就诊 v ON v.就诊ID=b.就诊ID WHERE v.完成时间>=? AND v.完成时间<?',months[0],through);
  const revenue=bills.reduce((sum,b)=>sum+cents(service.balance(b.结算ID).应收净额),0n);
  if(r.source==='实时核对草稿')ensure(cents(r.revenue)===revenue,quarter+' revenue does not equal underlying bills');
  ensure(cents(r.revenue)-cents(r.cost)===cents(r.net),quarter+' equation failed');
  const expense=s.all('SELECT 金额 FROM 月度费用 WHERE 月份>=? AND 月份<=?',months[0],r.asOf.slice(0,7)).reduce((sum,x)=>sum+cents(x.金额),0n);
  ensure(cents(r.operating)===expense,quarter+' confirmed shares and expense vouchers differ');
  reports.push({quarter,asOf:r.asOf,revenue:r.revenue,materials:r.materials,operating:r.operating,net:r.net,fund:r.fund,margin:r.margin,bills:bills.length,source:r.source});
 }
 let due=0n,paid=0n,balance=0n;
 const bills=s.all('SELECT 结算ID FROM 结算');
 for(const b of bills){const v=service.balance(b.结算ID);due+=cents(v.应收净额);paid+=cents(v.已收净额);balance+=cents(v.可收余额);}
 const cash=s.all('SELECT 金额 FROM 收款').reduce((sum,r)=>sum+cents(r.金额),0n)-s.all("SELECT 金额 FROM 退款 WHERE 当前状态='已执行'").reduce((sum,r)=>sum+cents(r.金额),0n);
 ensure(paid===cash,'Bill net receipts differ from actual receipt and refund ledger');
 ensure(due-paid===balance,'Outstanding balances do not reconcile');
 const clinicTotals=s.all('SELECT 诊所ID FROM 诊所').map(({诊所ID})=>{
  const ids=s.all('SELECT b.结算ID FROM 结算 b JOIN 就诊 v ON v.就诊ID=b.就诊ID WHERE v.诊所ID=?',诊所ID);
  return {诊所ID,账单数:ids.length,应收:decimal(ids.reduce((sum,b)=>sum+cents(service.balance(b.结算ID).应收净额),0n),2)};
 });
 ensure(clinicTotals.reduce((sum,r)=>sum+cents(r.应收),0n)===due,'Clinic subtotals differ from company total');
 return {checkedAt:new Date().toISOString(),integrity:'ok',ownership:'matched',patients:s.one('SELECT COUNT(*) n FROM 患者').n,doctors:s.one('SELECT COUNT(*) n FROM 医生').n,visits:s.one('SELECT COUNT(*) n FROM 就诊').n,bills:bills.length,due:decimal(due,2),netReceived:decimal(paid,2),outstanding:decimal(balance,2),quarters:reports,clinics:clinicTotals};
}
