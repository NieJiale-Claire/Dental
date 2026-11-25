import {definitions,requireThat,day,cents,decimal,scaled,roundDivide} from './db.mjs';
import {quarterReport} from './reporting.mjs';

// Business organization is derived exclusively from the user's 46 use cases.
export const centers=[
 {id:'patients',name:'患者档案',icon:'user',summary:'统一查找患者，核对联系、过敏与代理关系。',ucs:['UC04','UC05','UC30','UC38'],flow:['定位患者','核实资料','登记过敏','关联与代理']},
 {id:'appointments',name:'预约与到诊',icon:'calendar',summary:'从可约时间到签到，保留每一次安排和变更。',ucs:['UC07','UC08','UC09','UC10','UC11','UC23','UC24','UC25','UC26','UC27'],flow:['查询时段','建立预约','调整或取消','签到建诊']},
 {id:'clinical',name:'诊疗记录',icon:'tooth',summary:'以实际就诊为中心，衔接治疗、耗材、签署与开单。',ucs:['UC12','UC13','UC16','UC40'],flow:['核对就诊','记录实际治疗','登记耗用','完诊与签署']},
 {id:'scheduling',name:'营业与排班',icon:'clock',summary:'协调门店营业、跨店医生及现场接诊安排。',ucs:['UC06','UC33','UC34','UC35','UC37','UC39'],flow:['发布规则','安排班次','核对影响','处理停诊']},
 {id:'team',name:'诊所与人员',icon:'building',summary:'维护连锁门店、账号岗位和医生资格。',ucs:['UC01','UC02','UC20','UC31'],flow:['门店资料','岗位授权','医生资格','服务协作']},
 {id:'catalogue',name:'项目与材料',icon:'file',summary:'区分服务生效价格与材料当前成本，保留历史快照。',ucs:['UC03','UC28'],flow:['服务目录','价格期间','材料成本','快照核对']},
 {id:'finance',name:'结算收退款',icon:'wallet',summary:'核对实际治疗费用、实收净额和冲销退款。',ucs:['UC14','UC15','UC41'],flow:['查看结算','登记实收','核对余额','更正与退款']},
 {id:'costs',name:'月度费用分摊',icon:'wallet',summary:'按诊所归集公共费用，由确认的医生等额分摊。',ucs:['UC17','UC29'],flow:['按店归集','核验凭据','确认参与人','核对舍入差额']},
 {id:'reports',name:'季度核算分析',icon:'grid',summary:'衔接治疗收入、成本和运营份额，展示公司基金口径。',ucs:['UC18','UC19'],flow:['检查缺项','季度计算','核对基金','分析取消与未到诊']},
 {id:'notices',name:'通知与故障',icon:'bell',summary:'核对通知真实结果，跟踪故障补录的未解决差异。',ucs:['UC42','UC45'],flow:['选择任务','核对依据','处理失败','关闭差异']},
 {id:'governance',name:'账号与资料治理',icon:'shield',summary:'区分身份认证、资料申请、组织核验和审计。',ucs:['UC21','UC22','UC32','UC43','UC44','UC46','UC47'],flow:['确认身份','提出请求','核验范围','留存办理轨迹']},
];
export function canExecute(user,id){const d=definitions.find(x=>x.用例编号===id);return !!d&&(d.执行者==='工作人员'?!!user.employeeId:user.roles.includes(d.执行者));}
export function centerIndex(user){return {source:'design-20261030',usecaseCount:46,businessTables:36,businessColumns:219,centers:centers.map(c=>({...c,available:c.ucs.filter(id=>canExecute(user,id)),cases:c.ucs.map(id=>{const d=definitions.find(x=>x.用例编号===id);return {id,name:d.用例名称,actor:d.执行者,available:canExecute(user,id)};})}))};}
const minimalRows=(rows,q)=>rows.filter(r=>!q||JSON.stringify(r).toLowerCase().includes(q.toLowerCase())).slice(0,200);
export function centerView(service,user,id,params={}){
 const s=service.s,center=centerIndex(user).centers.find(x=>x.id===id);requireThat(center,'业务中心不存在',404);
 const allowed=new Set(center.available),q=String(params.q||'').slice(0,100),selectedDate=params.date||(id==='clinical'?(service.listVisits(user).find(v=>v.当前状态==='接诊中')||service.listVisits(user)[0])?.签到时间.slice(0,10):null)||day();
 requireThat(/^\d{4}-\d{2}-\d{2}$/.test(selectedDate),'日期格式无效');
 const result={center,mode:allowed.size?'authorized':'collaboration',date:selectedDate,datasets:[],metrics:[],context:null};
 if(!allowed.size)return result; // Full navigation never grants access to another actor's records.
 const permitted=id=>canExecute(user,id);
 const add=(key,title,rows,ucs)=>{const filtered=rows.filter(r=>!q||JSON.stringify(r).toLowerCase().includes(q.toLowerCase())),size=50,pages=Math.max(1,Math.ceil(filtered.length/size)),page=Math.min(pages,Math.max(1,Math.trunc(Number(params['page_'+key])||1)));result.datasets.push({key,title,rows:filtered.slice((page-1)*size,page*size),ucs:ucs.filter(permitted),total:filtered.length,page,pages,capped:filtered.length>size});};
 const pick=(list)=>list.find(x=>allowed.has(x));
 if(id==='patients'){
  const uc=pick(['UC04','UC05','UC30']);if(uc){const all=service.list(user,uc);add('patients','患者目录',all,['UC04','UC05','UC30','UC38']);result.metrics=[{label:'可见患者',value:all.length,unit:'人'},{label:'已记录过敏',value:all.filter(x=>x.过敏症!=='未确认').length,unit:'人'}];
   const pid=Number(params.patientId)||result.datasets[0].rows[0]?.患者ID;const patient=all.find(x=>x.患者ID===pid);
   if(patient){result.context={type:'patient',patient,guardians:permitted('UC38')?s.all('SELECT * FROM 监护授权 WHERE 患者ID=?',pid):[],note:'过敏未知不等于无过敏。关联档案、代理预约分别核验。'};}
  }
 }else if(id==='appointments'){
  const raw=service.listAppointments(user,{date:selectedDate,limit:2000});const filtered=raw.filter(a=>(!params.clinicId||a.诊所ID===+params.clinicId)&&(!params.doctorId||a.医生ID===+params.doctorId));
  add('appointments','当日预约与到诊',filtered,center.ucs);
  result.metrics=[{label:'当日可见预约',value:filtered.length,unit:'条'},{label:'已签到',value:filtered.filter(x=>x.当前状态==='已签到').length,unit:'条'},{label:'已取消',value:filtered.filter(x=>x.当前状态==='已取消').length,unit:'条'},{label:'已核对未到诊',value:filtered.filter(x=>x.当前状态==='未到诊').length,unit:'条'}];
  result.doctors=s.all('SELECT e.员工ID id,e.姓名 name FROM 医生 d JOIN 员工 e ON e.员工ID=d.员工ID');
 }else if(id==='clinical'){
  const uc=pick(['UC12','UC13','UC16','UC40']),all=service.list(user,uc).filter(v=>v.签到时间.slice(0,10)===selectedDate);add('visits','本人接诊记录',all,center.ucs);result.upcoming=service.listAppointments(user,{date:day(),limit:100}).filter(a=>a.当前状态==='已预约').sort((a,b)=>a.预约时间.localeCompare(b.预约时间));
  result.metrics=[{label:'可见就诊',value:all.length,unit:'次'},{label:'接诊中',value:all.filter(v=>v.当前状态==='接诊中').length,unit:'次'},{label:'已签署',value:all.filter(v=>v.签署时间).length,unit:'次'}];
  const v=all.find(v=>v.就诊ID===(+params.visitId||result.datasets[0].rows[0]?.就诊ID));
  if(v){const patient=s.get('患者',v.患者ID),allergies=s.all('SELECT a.名称 FROM 过敏症 a JOIN 患者过敏 p ON p.过敏症ID=a.过敏症ID WHERE p.患者ID=?',v.患者ID).map(x=>x.名称);
   result.context={type:'visit',visit:v,patient:{患者ID:patient.患者ID,姓名:patient.姓名,出生日期:patient.出生日期,过敏症:allergies.length?allergies.join('、'):'未确认'},materials:s.all('SELECT m.*,c.名称,c.计量单位 FROM 材料耗用 m JOIN 治疗 t ON t.治疗ID=m.治疗ID JOIN 材料 c ON c.材料ID=m.材料ID WHERE t.就诊ID=?',v.就诊ID)};
  }
 }else if(id==='finance'){
  const all=service.list(user,pick(center.ucs)).filter(b=>(!params.date||b.开具时间.startsWith(params.date))&&(!params.state||b.结算状态===params.state));add('bills','结算目录',all,center.ucs);
  result.metrics=[{label:'已结清账单',value:all.filter(b=>cents(b.可收余额)===0n).length,unit:'笔'},{label:'应收净额',value:decimal(all.reduce((a,x)=>a+cents(x.应收净额),0n),2),money:true},{label:'已收净额',value:decimal(all.reduce((a,x)=>a+cents(x.已收净额),0n),2),money:true},{label:'可收余额',value:decimal(all.reduce((a,x)=>a+cents(x.可收余额),0n),2),money:true}];
  const b=all.find(x=>x.结算ID===(+params.billId||result.datasets[0].rows[0]?.结算ID));if(b){const v=s.get('就诊',b.就诊ID),pat=s.get('患者',v.患者ID);result.context={type:'bill',bill:b,patient:{患者ID:pat.患者ID,姓名:pat.姓名},treatments:s.all('SELECT t.*,i.名称 FROM 治疗 t JOIN 治疗项目 i ON i.治疗项目ID=t.治疗项目ID WHERE 就诊ID=?',v.就诊ID),receipts:s.all('SELECT * FROM 收款 WHERE 结算ID=?',b.结算ID),reversals:s.all('SELECT * FROM 冲销 WHERE 结算ID=?',b.结算ID),refunds:s.all('SELECT f.* FROM 退款 f JOIN 收款 p ON p.收款ID=f.收款ID WHERE p.结算ID=?',b.结算ID)};}
 }else if(id==='costs'){
  for(const [uc,title] of [['UC17','按店归集的月度费用'],['UC29','已保存费用分摊']])if(allowed.has(uc))add(uc,title,service.list(user,uc),[uc]);
  if(allowed.has('UC17')){const rows=service.list(user,'UC17');result.metrics=[{label:'归集费用',value:decimal(rows.reduce((a,x)=>a+cents(x.金额),0n),2),money:true},{label:'费用凭据',value:rows.length,unit:'项'}];}
 }else if(id==='reports'){
  if(allowed.has('UC18')){const quarter=params.quarter||selectedDate.slice(0,4)+'-Q'+Math.ceil(+selectedDate.slice(5,7)/3);requireThat(/^\d{4}-Q[1-4]$/.test(quarter),'季度格式须为YYYY-Q1至Q4');result.reconciliation=quarterReport(service,quarter,selectedDate);add('performance','医生季度核对明细',result.reconciliation.rows,['UC18']);}
  if(allowed.has('UC19')){const start=params.start||selectedDate.slice(0,7)+'-01',end=params.end||selectedDate;const clinic=Number(params.clinicId)||(user.clinicIds==='all'?1:user.clinicIds[0]);const stats=service.statistics(user,{诊所ID:clinic,开始日期:start,结束日期:end});result.statistics=stats;result.metrics=[{label:'已到期预约基数',value:stats.基数,unit:'条'},{label:'取消率',value:stats.取消率},{label:'未到诊率',value:stats.未到诊率},{label:'待核对预约',value:stats.待核对,unit:'条'}];}
 }else{
  const titles={UC01:'连锁门店',UC02:'员工登录与角色',UC20:'医生技能与资格',UC31:'医生资格关系',UC03:'服务项目与有效价格',UC28:'材料当前成本',UC06:'跨店班次',UC33:'每周营业规则',UC34:'节假日营业安排',UC35:'临时营业安排',UC37:'预约、改约与通知规则',UC39:'现场预约安排',UC42:'通知任务',UC45:'故障期间补录',UC21:'审计轨迹',UC43:'本人资料申请',UC44:'账号核验恢复',UC47:'资料申请办理'};
  if(id==='team')result.doctorProfiles=s.all('SELECT d.员工ID 医生ID,e.姓名,e.工号 FROM 医生 d JOIN 员工 e ON e.员工ID=d.员工ID').map(d=>({...d,资格:service.qualified(d.医生ID,selectedDate).map(q=>q.名称).join('、'),最近门店:s.one('SELECT c.地址 FROM 班次 b JOIN 诊所 c ON c.诊所ID=b.诊所ID WHERE b.医生ID=? ORDER BY b.开始时间 DESC LIMIT 1',d.医生ID)?.地址.split(' · ')[0]||'待安排'}));
  if(id==='scheduling')result.bookingPolicy=service.policy(selectedDate);
  const seen=new Set();for(const uc of center.available){if(['UC22','UC32','UC46'].includes(uc))continue;let rows=service.list(user,uc);if(uc==='UC34')rows=rows.filter(r=>r.例外日期);if(uc==='UC33')rows=rows.filter(r=>!r.例外日期);
   const key=uc==='UC31'||uc==='UC20'?'qualification':uc==='UC34'?'holiday':uc;
   if(seen.has(key))continue;seen.add(key);
   if(['UC20','UC31'].includes(uc))rows=rows.map(r=>({...r,医生姓名:s.get('员工',r.医生ID).姓名,资格名称:s.get('资格',r.资格ID).名称}));
   if(uc==='UC03')rows=rows.map(r=>({...r,项目名称:s.get('治疗项目',r.治疗项目ID).名称}));
   if(uc==='UC06')rows=rows.filter(r=>r.开始时间.slice(0,10)===selectedDate&&(!params.clinicId||r.诊所ID===+params.clinicId)).map(r=>({...r,医生姓名:s.get('员工',r.医生ID).姓名,门店:s.get('诊所',r.诊所ID).地址.split(' · ')[0]}));
   add(key,titles[uc]||uc,rows,[uc]);
  }
 }
 if(id==='reports'&&allowed.has('UC18')){
  const r=result.reconciliation;result.quarter=r.quarter;
  result.metrics=[{label:r.quarter+' 诊疗收入',value:r.revenue,money:true},{label:'材料及运营成本',value:r.cost,money:true},{label:'公司净利润',value:r.net,money:true},{label:'基金口径 · 净利润10%',value:r.fund,money:true}];
  result.performanceChart=r.rows.toSorted((a,b)=>Number(b.收入)-Number(a.收入)).slice(0,8).map(r=>({name:r.医生姓名,value:Number(r.收入)}));
 }

 result.readOnly=true; // All mutations still use the existing authorized UC endpoint.
 return result;
}
