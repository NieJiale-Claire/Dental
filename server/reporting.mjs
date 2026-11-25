import {cents,decimal,cost4,roundDivide,day,scaled} from './db.mjs';

// Draft reporting reads the same treatment, material and bill ledgers as other roles.
// Published snapshots remain immutable and explicitly identified as such.
export function quarterReport(service,quarter,cutoff=day()){
 const s=service.s,months=service.quarter(quarter),end=months[2]+'-32';
 const periodEnd=new Date(Date.UTC(+quarter.slice(0,4),+quarter.at(-1)*3,0)).toISOString().slice(0,10);
 cutoff=[cutoff,day(),periodEnd].sort()[0];
 const through=cutoff<end?cutoff+'T24:00:00':end;
 const latest=new Map();
 for(const r of s.all('SELECT q.*,e.姓名 医生姓名 FROM 季度绩效 q JOIN 员工 e ON e.员工ID=q.医生ID WHERE 季度=? ORDER BY 发布版本 DESC',quarter))if(!latest.has(r.医生ID))latest.set(r.医生ID,r);
 let rounding=0n;
 const rows=[...latest.values()].map(row=>{
  let revenue=cents(row.收入),cost=scaled(row.耗材成本);
  if(row.当前状态!=='已发布'){
   revenue=0n;cost=0n;
   for(const v of s.all('SELECT 就诊ID FROM 就诊 WHERE 医生ID=? AND 完成时间>=? AND 完成时间<?',row.医生ID,months[0],through)){
    const bill=s.one('SELECT 结算ID FROM 结算 WHERE 就诊ID=?',v.就诊ID);if(bill)revenue+=cents(service.balance(bill.结算ID).应收净额);
    for(const m of s.all('SELECT m.* FROM 材料耗用 m JOIN 治疗 t ON t.治疗ID=m.治疗ID WHERE t.就诊ID=?',v.就诊ID))cost+=cost4(m.实际用量,m.快照单位成本);
   }
  }
  const shares=s.all("SELECT * FROM 费用分摊 WHERE 季度绩效ID=? AND 当前状态='已确认' AND 月份<=?",row.季度绩效ID,cutoff.slice(0,7));
  const ops=row.当前状态==='已发布'?cents(row.运营费用):shares.reduce((sum,r)=>sum+cents(r.每人份额),0n);
  rounding+=shares.reduce((sum,r)=>sum+cents(r.舍入差额),0n);
  return {...row,收入:decimal(revenue,2),耗材成本:decimal(cost),运营费用:decimal(ops,2),净利润:decimal(revenue-roundDivide(cost,100n)-ops,2)};
 });
 const revenue=rows.reduce((sum,r)=>sum+cents(r.收入),0n),materials=rows.reduce((sum,r)=>sum+roundDivide(scaled(r.耗材成本),100n),0n),operating=rows.reduce((sum,r)=>sum+cents(r.运营费用),0n),net=revenue-materials-operating-rounding;
 return {quarter,asOf:cutoff,rows,revenue:decimal(revenue,2),materials:decimal(materials,2),operating:decimal(operating+rounding,2),cost:decimal(materials+operating+rounding,2),rounding:decimal(rounding,2),net:decimal(net,2),fund:decimal(roundDivide(net,10n),2),margin:revenue?Number(net*10000n/revenue)/100:0,source:rows.some(x=>x.当前状态!=='已发布')?'实时核对草稿':'已发布快照',partial:cutoff<periodEnd};
}
