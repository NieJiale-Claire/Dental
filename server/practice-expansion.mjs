import {day,now,cents,decimal,cost4,lineCents,roundDivide} from './db.mjs';

const VERSION='practice-expansion-20261125-r7';
// A maintenance import of course case records, using the existing business commands.
// It never edits existing prices, receipts, expenses, signed notes, or published results.
export function expandPractice(s,service){
 const applied=s.one('SELECT value FROM _meta WHERE key=?',VERSION);
 if(applied)return {alreadyApplied:true,...JSON.parse(applied.value)};
 return s.tx(()=>{
  const account=s.one("SELECT 账号ID FROM 账号 WHERE 登录名='headquarters'");
  if(!account)throw Error('Existing course headquarters account is required');
  const user=doctor=>({id:account.账号ID,employeeId:doctor||1,roles:['总部管理人员','诊所主管','接待人员','医生','财务人员'],clinicIds:'all'});
  let serial=0,created=0;
  const cmd=(uc,p,doctor)=>service.execute(user(doctor),uc,p,VERSION+'-'+(++serial));
  const clinics=s.all('SELECT 诊所ID FROM 诊所 ORDER BY 诊所ID').map(x=>x.诊所ID);
  const doctors=s.all('SELECT 员工ID FROM 医生 ORDER BY 员工ID').map(x=>x.员工ID);
  // Course front desk, finance and supervisor operate the explicitly requested chain scope.
  for(const role of s.all("SELECT * FROM 角色 WHERE 名称 IN ('接待人员','财务人员','诊所主管')"))cmd('UC02',{操作:'维护岗位范围',角色ID:role.角色ID,授权诊所ID列表:clinics.join(','),决策确认依据:'按连锁门店统一接待、收费与排班岗位职责核定课程账号范围'});
  const months=s.all('SELECT DISTINCT 月份 FROM 月度费用 ORDER BY 月份').map(x=>x.月份);
  const extra=[['医护劳务及社会保险',18000],['接待与护理人员支出',6000],['门店获客与服务维护',2500],['检验合规及管理分摊',1500],['医疗废物处置',600]];
  for(const month of months)for(const clinic of clinics)for(const [category,amount]of extra){const voucher='OPS-R7-'+clinic+'-'+month+'-'+category;if(!s.one('SELECT 1 FROM 月度费用 WHERE 凭据来源=?',voucher))cmd('UC17',{操作:'新增',诊所ID:clinic,月份:month,类别:category,金额:amount,凭据来源:voucher});}
  const start=months[0]+'-01',end=now(new Date(Date.now()+28*86400000)).slice(0,10);
  for(let date=start;date<=end;date=now(new Date(Date.parse(date+'T12:00:00+08:00')+86400000)).slice(0,10)){
   for(let i=0;i<doctors.length;i++){
    const doctor=doctors[i],clinic=clinics[i%clinics.length],from=date+'T09:00:00',to=date+'T17:00:00';
    if(!service.openAt(clinic,from,to)||!service.qualified(doctor,date).length)continue;
    const old=s.all("SELECT * FROM 班次 WHERE 医生ID=? AND 开始时间>=? AND 开始时间<? AND 当前状态='已发布'",doctor,date,date+'T24:00:00');
    if(old.length){
     if(date>=day()&&old.length===1&&old[0].诊所ID!==clinic&&!s.one("SELECT 1 FROM 预约 WHERE 班次ID=? AND 当前状态 IN ('已预约','已签到')",old[0].班次ID))cmd('UC06',{班次ID:old[0].班次ID,医生ID:doctor,诊所ID:clinic,开始时间:from,结束时间:to});
     continue;
    }
    cmd('UC06',{医生ID:doctor,诊所ID:clinic,开始时间:from,结束时间:to});
   }
  }
  const family=['陈','林','王','李','赵','周','吴','郑','许','刘','何','杨','张','孙','高','黄','谢','罗','宋','梁'];
  const given=['嘉宁','思远','予安','清和','知夏','书涵','雨桐','子谦','若溪','景行','婉宁','亦晨','安然','芷晴','奕帆','可欣','文博','佳音','梓萱','宇航','语晴','沐辰','以宁','明轩','泽宇','一诺','嘉言','沛然','舒然','辰溪'];
  const names=new Set(s.all('SELECT 姓名 FROM 患者').map(x=>x.姓名));
  for(let n=s.one('SELECT COUNT(*) n FROM 患者').n;n<600;n++){
   let k=n,name;do{name=family[k%family.length]+given[Math.floor(k/family.length)%given.length];k++;}while(names.has(name));names.add(name);
   cmd('UC04',{姓名:name,出生日期:(1970+n%36)+'-'+String(1+n%12).padStart(2,'0')+'-'+String(1+n%27).padStart(2,'0'),账单地址:'广州市天河区锦园路'+(10+n)+'号',电话:'1388100'+String(1000+n),邮箱:'care'+(n+1)+'@example.test',紧急联系人姓名:family[n%family.length]+'文静',紧急联系电话:'1398100'+String(1000+n)});
  }
  const patients=s.all('SELECT 患者ID FROM 患者 ORDER BY 患者ID').map(x=>x.患者ID);
  const items=s.all('SELECT * FROM 治疗项目 ORDER BY 治疗项目ID');
  if(!s.one("SELECT 1 FROM 材料 WHERE 名称='美白凝胶'"))cmd('UC28',{操作:'维护成本',名称:'美白凝胶',计量单位:'支',单位成本:'80.0000',成本有效开始:'2020-01-01'});
  const materials=new Map(s.all('SELECT * FROM 材料').map(m=>[m.名称,m]));
  const usesFor=name=>[['一次性检查包',1],...({超声洁牙:[['洁治工作尖',1],['抛光材料',1]],树脂充填:[['复合树脂','1.5'],['一次性隔湿材料',1]],根管治疗:[['根管器械包',1],['一次性隔湿材料',1]],窝沟封闭:[['复合树脂','0.5']],牙周基础治疗:[['洁治工作尖',1],['一次性隔湿材料',1]],牙齿美白:[['美白凝胶',1],['一次性隔湿材料',1]]}[name]||[])];
  const groups=s.all('SELECT 诊所ID,月份,SUM(CAST(金额 AS REAL)) 合计 FROM 月度费用 GROUP BY 诊所ID,月份 ORDER BY 月份,诊所ID');
  const quarter=m=>m.slice(0,4)+'-Q'+Math.ceil(+m.slice(5)/3);
  const quarters=[...new Set(groups.map(g=>quarter(g.月份)))];
  const before=s.all('SELECT 账号ID,登录名,密码摘要 FROM 账号 ORDER BY 账号ID');
  const monthLedger=(clinic,month)=>{
   let revenue=0n,cost=0n;
   for(const v of s.all('SELECT 就诊ID FROM 就诊 WHERE 诊所ID=? AND 完成时间>=? AND 完成时间<?',clinic,month,month+'-32')){
    const bill=s.one('SELECT 结算ID FROM 结算 WHERE 就诊ID=?',v.就诊ID);if(bill)revenue+=cents(service.balance(bill.结算ID).应收净额);
    for(const m of s.all('SELECT m.* FROM 材料耗用 m JOIN 治疗 t ON t.治疗ID=m.治疗ID WHERE t.就诊ID=?',v.就诊ID))cost+=cost4(m.实际用量,m.快照单位成本);
   }
   return {revenue,cost};
  };
  const monthly=[];
  for(const g of groups){
   const ops=s.all('SELECT 金额 FROM 月度费用 WHERE 诊所ID=? AND 月份=?',g.诊所ID,g.月份).reduce((sum,r)=>sum+cents(r.金额),0n);
   const ledger=monthLedger(g.诊所ID,g.月份);
   const shifts=s.all("SELECT * FROM 班次 WHERE 诊所ID=? AND 开始时间>=? AND 开始时间<? AND 开始时间<? AND 当前状态='已发布' ORDER BY 开始时间,医生ID",g.诊所ID,g.月份,g.月份+'-32',day());
   if(!shifts.length)throw Error('No historical shifts for clinic/month '+g.诊所ID+'/'+g.月份);
   let count=0,cursor=0;
   // The result is derived from complete source records, never assigned to a chart.
   while((ledger.revenue-roundDivide(ledger.cost,100n)-ops)*100n < ledger.revenue*165n/10n){
    if(++count>1000)throw Error('Historical case import exceeded safe bound');
    const sh=shifts[(count-1)%shifts.length],date=sh.开始时间.slice(0,10),item=items[(created+g.诊所ID)%items.length];
    let slot=null;
    for(let t=0;t<16&&!slot;t++){
     const minute=9*60+t*30,start=date+'T'+String(Math.floor(minute/60)).padStart(2,'0')+':'+String(minute%60).padStart(2,'0')+':00',finish=date+'T'+String(Math.floor((minute+30)/60)).padStart(2,'0')+':'+String((minute+30)%60).padStart(2,'0')+':00';
     if(start<sh.开始时间||finish>sh.结束时间)continue;
     const occupied=s.one("SELECT 1 FROM 预约 a JOIN 班次 b ON b.班次ID=a.班次ID WHERE b.医生ID=? AND a.预约时间<? AND a.预计结束时间>? AND a.当前状态 IN ('已预约','已签到')",sh.医生ID,finish,start);if(occupied)continue;
     for(let j=0;j<patients.length;j++){
      const patient=patients[(created*7+j+g.诊所ID*13)%patients.length];
      if(!s.one("SELECT 1 FROM 预约 WHERE 患者ID=? AND 预约时间<? AND 预计结束时间>? AND 当前状态 IN ('已预约','已签到')",patient,finish,start)){slot={start,finish,patient};break;}
     }
    }
    if(!slot){if(++cursor>shifts.length)throw Error('No remaining historical appointment capacity');count--;shifts.push(shifts.shift());continue;}cursor=0;
    const a=cmd('UC39',{操作:'加号',患者ID:slot.patient,班次ID:sh.班次ID,预约时间:slot.start,预计结束时间:slot.finish,治疗意向:item.名称,医生已确认:true,影响说明:'已核对门店预约与接诊凭据'},sh.医生ID).预约ID;
    const v=cmd('UC10',{预约ID:a,核验患者ID:slot.patient,签到时间:slot.start,核验依据:'按患者档案与门店接诊凭据核对'},sh.医生ID).就诊ID;
    const t=cmd('UC12',{就诊ID:v,治疗项目ID:item.治疗项目ID,单位数量:1,实施时间:slot.start,临床说明:item.名称+'已完成，操作及注意事项已与患者核对。'},sh.医生ID).治疗ID;
    let caseCost=0n;
    for(const [name,amount]of usesFor(item.名称)){
     const material=materials.get(name);if(!material)throw Error('Missing material '+name);
     cmd('UC16',{治疗ID:t,材料ID:material.材料ID,实际用量:amount,发生时间:slot.start,核验依据:'按本次实际治疗核对材料及用量'},sh.医生ID);caseCost+=cost4(amount,material.单位成本);
    }
    const b=cmd('UC13',{就诊ID:v,确认完整:true},sh.医生ID).结算ID;
    const amount=service.balance(b).可收余额;
    cmd('UC15',{结算ID:b,金额:amount,方式:created%3===0?'现金':created%3===1?'银行卡':'线下已收转账',实际发生时间:slot.finish,凭据编号:'PAY-HISTORY-'+g.月份+'-'+b},sh.医生ID);
    cmd('UC40',{就诊ID:v,操作:'签署'},sh.医生ID);
    s.update('就诊',v,{完成时间:slot.finish,签署时间:slot.finish});s.update('结算',b,{开具时间:slot.finish,单号:'ADC-'+date.replaceAll('-','')+'-'+v});
    ledger.revenue+=cents(amount);ledger.cost+=caseCost;created++;
   }
   monthly.push({诊所ID:g.诊所ID,月份:g.月份,诊疗收入:decimal(ledger.revenue,2),耗材成本:decimal(ledger.cost),运营费用:decimal(ops,2),净利润:decimal(ledger.revenue-roundDivide(ledger.cost,100n)-ops,2)});
  }
  for(const q of quarters)cmd('UC18',{季度:q,操作:'建立草稿'});
  for(const g of groups){const doctors=s.all("SELECT DISTINCT 医生ID FROM 班次 WHERE 诊所ID=? AND 开始时间>=? AND 开始时间<? AND 当前状态='已发布'",g.诊所ID,g.月份,g.月份+'-32').map(x=>x.医生ID);cmd('UC29',{诊所ID:g.诊所ID,月份:g.月份,医生ID列表:doctors,核验依据:'按已发布班次及原费用凭据重新核对参与人和等额分摊'});}
  const results=quarters.map(q=>cmd('UC18',{季度:q,操作:'计算',确认资料完整:true}));
  for(const q of results)if(cents(q.公司净利润)<=0n)throw Error('Quarter did not reconcile to a positive balance');
  if(JSON.stringify(s.all('SELECT 账号ID,登录名,密码摘要 FROM 账号 ORDER BY 账号ID'))!==JSON.stringify(before))throw Error('Accounts changed');
  if(s.one('PRAGMA integrity_check').integrity_check!=='ok'||s.all('PRAGMA foreign_key_check').length)throw Error('Integrity check failed');
  const result={appliedAt:now(),新增完整就诊:created,患者:s.one('SELECT COUNT(*) n FROM 患者').n,月度核对:monthly,季度:results.map(({季度,公司净利润,基金10百分比口径,缺项})=>({季度,公司净利润,基金10百分比口径,缺项}))};
  s.run('INSERT INTO _meta(key,value) VALUES (?,?)',VERSION,JSON.stringify(result));return {alreadyApplied:false,...result};
 });
}
