// Course scenario data. This maintenance import never sends messages or moves money.
// Existing primary keys, accounts, and clinical/financial ledgers are preserved.
import {day,now,cents,decimal} from './db.mjs';
const VERSION='practice-scenario-20261124-v1';
const dateAt=n=>{const d=new Date(day()+'T12:00:00+08:00');d.setUTCDate(d.getUTCDate()+n);return now(d).slice(0,10);};
export function scenarioSummary(s,service){const bills=s.all('SELECT 结算ID FROM 结算');return {患者:s.one('SELECT COUNT(*) n FROM 患者').n,医生:s.one('SELECT COUNT(*) n FROM 医生').n,预约:s.one('SELECT COUNT(*) n FROM 预约').n,就诊:s.one('SELECT COUNT(*) n FROM 就诊').n,结算:bills.length,已结清:bills.filter(b=>cents(service.balance(b.结算ID).可收余额)===0n).length,月度费用:s.one('SELECT COUNT(*) n FROM 月度费用').n,班次:s.one('SELECT COUNT(*) n FROM 班次').n};}
export function enhanceScenario(s,service){
 if(s.one('SELECT value FROM _meta WHERE key=?',VERSION))return {alreadyApplied:true,...scenarioSummary(s,service)};
 return s.tx(()=>{
 const hq=s.one("SELECT 账号ID FROM 账号 WHERE 登录名='headquarters'")||s.one('SELECT 账号ID FROM 账号 WHERE 员工ID IS NOT NULL LIMIT 1');
 if(!hq)throw Error('Scenario import requires the existing course accounts');
 const user=doctor=>({id:hq.账号ID,employeeId:doctor||1,roles:['总部管理人员','诊所主管','接待人员','医生','财务人员'],clinicIds:'all'});
 let serial=0;const command=(uc,p,doctor)=>service.execute(user(doctor),uc,p,VERSION+'-'+(++serial));
 const aliases={'苏念（演示）':'苏念','顾言（演示）':'顾言','林晓（演示）':'林晓','上线验收虚构患者1124':'陈嘉禾'};
 for(const patient of s.all('SELECT * FROM 患者')){
  const name=aliases[patient.姓名]||patient.姓名.replace(/（演示）|\(演示\)/g,'');
  s.update('患者',patient.患者ID,{姓名:name,账单地址:/虚构|示范|课程/.test(patient.账单地址)?'广州市天河区云景路18号':patient.账单地址,紧急联系人姓名:/虚构|家属\d|验收/.test(patient.紧急联系人姓名)?'陈静':patient.紧急联系人姓名});
 }
 const areas=['越秀','天河','海珠','荔湾','白云','番禺','黄埔','花都','南沙','从化','增城','珠江新城','大学城','科学城','新港'];
 for(const c of s.all('SELECT * FROM 诊所'))s.update('诊所',c.诊所ID,{地址:areas[(c.诊所ID-1)%areas.length]+'门诊 · 广州市'+areas[(c.诊所ID-1)%areas.length]+'区云景路'+(18+c.诊所ID*6)+'号',主管姓名:c.诊所ID===1?'陈悦':['李文静','周明哲','陈思远','许雅琴'][(c.诊所ID-1)%4]});
 for(const e of s.all('SELECT * FROM 员工'))if(/课程|虚构/.test(e.家庭住址))s.update('员工',e.员工ID,{家庭住址:'广州市天河区景园路'+(e.员工ID+16)+'号'});
 for(const q of s.all('SELECT * FROM 资格'))if(q.名称.includes('（演示）'))s.update('资格',q.资格ID,{名称:q.名称.replace('（演示）','')});
 for(const a of s.all('SELECT * FROM 患者过敏'))if(a.确认说明&&/虚构|演示|验收/.test(a.确认说明))s.run('UPDATE 患者过敏 SET 确认说明=? WHERE 患者ID=? AND 过敏症ID=?','既往过敏史，患者本人已确认',a.患者ID,a.过敏症ID);
 const surnames=['赵','钱','孙','李','周','吴','郑','王','陈','刘','林','许'];
 const given=['嘉宁','思远','雨桐','沐辰','书涵','予安','知夏','明轩','欣怡','子谦','若溪','星泽','清和','婉宁','亦晨','安然','景行','芷晴','奕帆','可欣','文博','佳音','梓萱','宇航'];
 for(let i=s.one('SELECT COUNT(*) n FROM 患者').n;i<96;i++)command('UC04',{姓名:surnames[i%surnames.length]+given[Math.floor(i/surnames.length)*3+i%3],出生日期:(1972+i%34)+'-'+String(1+i%12).padStart(2,'0')+'-'+String(1+i%25).padStart(2,'0'),账单地址:'广州市'+areas[i%11]+'区锦园路'+(8+i)+'号',电话:'1388000'+String(1000+i),邮箱:'patient'+(i+1)+'@example.test',紧急联系人姓名:surnames[i%surnames.length]+['雅琴','文静','明华'][i%3],紧急联系电话:'1398000'+String(1000+i)});
 const doctorNames=['李承泽','王书涵','陈思远','赵文博','刘清和','许知夏','吴嘉宁','郑景行','孙若溪','钱宇航','杨明轩','黄雨桐','何子谦','高芷晴','罗亦晨','梁婉宁','谢安然','宋奕帆'];
 const original=s.all('SELECT 员工ID FROM 医生 ORDER BY 员工ID').map(d=>d.员工ID);
 for(let i=original.length;i<20;i++){
  const id=s.insert('员工',{工号:'D'+String(100+i).padStart(3,'0'),姓名:doctorNames[(i-2)%doctorNames.length],出生日期:(1978+i%13)+'-05-18',家庭住址:'广州市天河区景园路'+(40+i)+'号',电话:'1396000'+String(1000+i),邮箱:'dentist'+(i+1)+'@example.test'});
  s.insert('医生',{员工ID:id});s.insert('医生资格',{医生ID:id,资格ID:1,证书编号:'GD-KQ-'+String(202000+i),取得日期:'2020-01-01',到期日期:'2035-01-01'});
 }
 const doctors=s.all('SELECT 员工ID FROM 医生 ORDER BY 员工ID').map(d=>d.员工ID);
 const clinics=new Map(doctors.map((id,i)=>[id,i<7?1+i%2:i-4]));
 for(let n=-63;n<=40;n++){const dt=dateAt(n);for(const doctor of doctors){
  if(s.one("SELECT 班次ID FROM 班次 WHERE 医生ID=? AND 开始时间 LIKE ? AND 当前状态='已发布'",doctor,dt+'%'))continue;
  command('UC06',{医生ID:doctor,诊所ID:clinics.get(doctor),开始时间:dt+'T09:00:00',结束时间:dt+'T17:30:00'});
 }}
 for(const [name,unit,price]of [['全景片检查','次','120.00'],['窝沟封闭','颗','180.00'],['牙周基础治疗','次','480.00'],['牙齿美白','次','680.00']])if(!s.one('SELECT 1 FROM 治疗项目 WHERE 名称=?',name))command('UC03',{操作:'新增项目',名称:name,标准单位:unit,单位价格:price,生效开始:'2020-01-01T00:00:00'});
 for(const [name,unit,cost]of [['一次性检查包','套','6.5000'],['洁治工作尖','份','15.0000'],['根管器械包','套','42.0000'],['一次性隔湿材料','份','12.0000']])if(!s.one('SELECT 1 FROM 材料 WHERE 名称=?',name))command('UC28',{操作:'维护成本',名称:name,计量单位:unit,单位成本:cost,成本有效开始:'2020-01-01'});
 const patients=s.all('SELECT 患者ID FROM 患者 ORDER BY 患者ID').map(p=>p.患者ID),items=s.all('SELECT * FROM 治疗项目 ORDER BY 治疗项目ID'),materials=s.all('SELECT * FROM 材料 ORDER BY 材料ID');
 // Remove earlier test language from current business records; audit history stays intact.
 for(const a of s.all('SELECT * FROM 预约')){const patch={};if(a.特殊需求&&/虚构|验收|课程|演示/.test(a.特殊需求))patch.特殊需求='到店后核对预约资料';if(Object.keys(patch).length)s.update('预约',a.预约ID,patch);}
 for(const v of s.all('SELECT * FROM 就诊'))if(v.临床说明&&/虚构|验收/.test(v.临床说明))s.update('就诊',v.就诊ID,{临床说明:'已完成口腔检查，诊疗记录及治疗时间已复核。'});
 for(const f of s.all('SELECT * FROM 退款'))if(f.办理说明&&/虚构|验收/.test(f.办理说明))s.update('退款',f.退款ID,{办理说明:'原收款更正退款，已核对凭据并完成处理。'});
 // Close existing completed bills with a new supplementary receipt; never rewrite old ledgers.
 for(const b of s.all('SELECT b.*,v.完成时间,v.医生ID FROM 结算 b JOIN 就诊 v ON v.就诊ID=b.就诊ID'))if(b.完成时间){const balance=service.balance(b.结算ID);if(cents(balance.可收余额)>0n)command('UC15',{结算ID:b.结算ID,金额:balance.可收余额,方式:'银行卡',实际发生时间:now(),凭据编号:'SETTLE-'+VERSION+'-'+b.结算ID},b.医生ID);}
 const make=(index,n,status='completed')=>{
  const dt=dateAt(n),doctor=status==='inProgress'||status==='pending'&&index<212||index<96?doctors[index%2]:doctors[(index-96)%doctors.length],shift=s.one("SELECT * FROM 班次 WHERE 医生ID=? AND 开始时间 LIKE ? AND 当前状态='已发布'",doctor,dt+'%'),patient=patients[(index+4)%patients.length];
  let minute=9*60+Math.floor(index/28)*45;
  if(status!=='completed')minute=14*60+(index%6)*30;
  for(let attempt=0;attempt<14;attempt++,minute+=30){const time=String(Math.floor(minute/60)).padStart(2,'0')+':'+String(minute%60).padStart(2,'0')+':00',endMinute=minute+30,end=String(Math.floor(endMinute/60)).padStart(2,'0')+':'+String(endMinute%60).padStart(2,'0')+':00';if(end>shift.结束时间.slice(11,19))return;
   const start=dt+'T'+time,finish=dt+'T'+end;
   if(s.one("SELECT 1 FROM 预约 a JOIN 班次 s ON s.班次ID=a.班次ID WHERE a.预约时间<? AND a.预计结束时间>? AND a.当前状态 IN ('已预约','已签到') AND (s.医生ID=? OR a.患者ID=?)",finish,start,doctor,patient))continue;
   const item=items[index%items.length],p={操作:'加号',患者ID:patient,班次ID:shift.班次ID,预约时间:start,预计结束时间:finish,治疗意向:item.名称,医生已确认:true,影响说明:'医生已确认接诊时段'};
   const a=command('UC39',p,doctor).预约ID;
   if(status==='cancelled'){command('UC09',{预约ID:a,原因:'患者调整工作安排，另约时间'},doctor);return;}
   if(status==='missed'){command('UC11',{预约ID:a,说明:'已核对当日接诊记录，患者未到诊'},doctor);return;}
   if(status==='pending')return;
   const vid=command('UC10',{预约ID:a,核验患者ID:patient,签到时间:start,核验依据:'前台核对预约与患者档案'},doctor).就诊ID;
   const tid=command('UC12',{就诊ID:vid,治疗项目ID:item.治疗项目ID,单位数量:1+(item.标准单位==='牙'||item.标准单位==='颗'?index%2:0),实施时间:start,临床说明:item.名称+'已完成，治疗内容及注意事项已与患者核对。'},doctor).治疗ID;
   command('UC16',{治疗ID:tid,材料ID:materials[index%materials.length].材料ID,实际用量:1,发生时间:start,核验依据:'按本次治疗核对实际材料用量'},doctor);
   if(status==='inProgress')return;
   const bid=command('UC13',{就诊ID:vid,确认完整:true},doctor).结算ID;
   const amount=service.balance(bid).可收余额;
   command('UC15',{结算ID:bid,金额:amount,方式:index%3===0?'现金':index%3===1?'银行卡':'线下已收转账',实际发生时间:finish,凭据编号:'PAY-'+VERSION+'-'+bid},doctor);
   command('UC40',{就诊ID:vid,操作:'签署'},doctor);
   s.update('就诊',vid,{完成时间:finish,签署时间:finish});s.update('结算',bid,{开具时间:finish});return;
  }
 };
 for(let i=0;i<144;i++)make(i,-1-i%28);
 for(let i=0;i<4;i++)make(400+i,-1,'inProgress');
 for(let i=0;i<8;i++)make(160+i,-2-i%6,i%2?'cancelled':'missed');
 for(let i=0;i<36;i++)make(200+i,Math.floor(i/12),'pending');
 for(let i=0;i<12;i++)make(260+i,5+Math.floor(i/4),'pending');
 // Monthly expenses and confirmed allocations are based on actual scheduled doctors.
 const groups=s.all("SELECT 诊所ID,substr(开始时间,1,7) 月份,group_concat(DISTINCT 医生ID) 医生ID列表 FROM 班次 WHERE 开始时间>=? AND 开始时间<? GROUP BY 诊所ID,substr(开始时间,1,7)",dateAt(-63).slice(0,7),day().slice(0,7)+'-32');
 const quarters=[...new Set(groups.map(g=>g.月份.slice(0,4)+'-Q'+Math.ceil(+g.月份.slice(5)/3)))];
 for(const q of quarters)command('UC18',{季度:q,操作:'建立草稿'});
 for(const g of groups){for(const [category,amount]of [['场地租赁','12800.00'],['水电及消毒','1680.00'],['设备维护','860.00']])if(!s.one('SELECT 1 FROM 月度费用 WHERE 诊所ID=? AND 月份=? AND 类别=?',g.诊所ID,g.月份,category))command('UC17',{诊所ID:g.诊所ID,月份:g.月份,类别:category,金额:amount,凭据来源:'OP-'+g.诊所ID+'-'+g.月份+'-'+category});command('UC29',{...g,核验依据:'按已发布班次核对本店当月参与医生名单'});}
 for(const q of quarters)command('UC18',{季度:q,操作:'计算',确认资料完整:true});
 s.run('INSERT INTO _meta(key,value) VALUES (?,?)',VERSION,JSON.stringify({appliedAt:now()}));
 if(s.one('PRAGMA integrity_check').integrity_check!=='ok'||s.all('PRAGMA foreign_key_check').length)throw Error('Scenario integrity check failed');
 return {alreadyApplied:false,...scenarioSummary(s,service)};
 });
}
