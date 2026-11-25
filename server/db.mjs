import {DatabaseSync} from 'node:sqlite';
import {readFileSync, mkdirSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomBytes,scryptSync} from 'node:crypto';
export const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..');
export const schema=JSON.parse(readFileSync(resolve(ROOT,'config/schema.json'),'utf8'));
export const definitions=JSON.parse(readFileSync(resolve(ROOT,'config/usecases.json'),'utf8'));
export class RuleError extends Error {constructor(message,status=400){super(message);this.status=status;}}
export function requireThat(condition,message,status=400){if(!condition)throw new RuleError(message,status);}
export function now(date=new Date()){return new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(date).replace(' ','T');}
export function day(){return now().slice(0,10);}
export function hashPassword(password){const salt=randomBytes(16).toString('hex');return salt+':'+scryptSync(password,salt,64).toString('hex');}
export function scaled(value,places=4){
  const raw=String(value??''); requireThat(/^-?\d+(\.\d+)?$/.test(raw),'金额或数量必须为普通十进制数');
  const neg=raw.startsWith('-'),[a,b='']=raw.replace('-','').split('.');
  requireThat(b.length<=places,`最多允许${places}位小数`);requireThat(a.length<=12,'金额或数量超出课程系统范围');
  return (neg?-1n:1n)*(BigInt(a)*10n**BigInt(places)+BigInt(b.padEnd(places,'0')));
}
export function decimal(value,places=4){const neg=value<0n;const v=neg?-value:value;const p=10n**BigInt(places);return (neg?'-':'')+(v/p).toString()+(places?'.'+(v%p).toString().padStart(places,'0'):'');}
export function roundDivide(a,b){return a<0n?-roundDivide(-a,b):(a+b/2n)/b;}
export function cents(value){return scaled(value,2);}
export function lineCents(q,p){return roundDivide(scaled(q)*scaled(p),1000000n);}
export function cost4(q,p){return roundDivide(scaled(q)*scaled(p),10000n);}
export function sumCents(rows,key='金额'){return rows.reduce((a,r)=>a+cents(r[key]),0n);}
export class Store {
  constructor(path=resolve(ROOT,'data/adc.sqlite')){
    if(path!==':memory:')mkdirSync(dirname(path),{recursive:true});
    this.db=new DatabaseSync(path);this.db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');
    this.db.exec(readFileSync(resolve(ROOT,'database/schema.sql'),'utf8'));
    for(const [table,column] of [['患者过敏','确认说明'],['患者过敏','确认来源'],['运营策略','迟到处理规则']]){
      if(!this.all(`PRAGMA table_info("${table}")`).some(c=>c.name===column))this.db.exec(`ALTER TABLE "${table}" ADD COLUMN "${column}" TEXT`);
    }
  }
  all(sql,...params){return this.db.prepare(sql).all(...params);}
  one(sql,...params){return this.db.prepare(sql).get(...params);}
  run(sql,...params){return this.db.prepare(sql).run(...params);}
  insert(table,values){
    const spec=schema.find(t=>t.name===table);requireThat(spec,'未知数据对象');
    const columns=Object.keys(values);requireThat(columns.length>0,'没有录入字段');
    for(const key of columns){
      const col=spec.columns.find(x=>x['列名']===key);requireThat(col,`未知字段：${key}`);
      const v=values[key];requireThat(v!==undefined,`${key}未提供`);
      if(v===null)continue;
      const lim=col['类型'].match(/(?:VAR)?CHAR\((\d+)\)/); if(lim)requireThat(String(v).length<=+lim[1],`${key}超过长度限制`);
    }
    const result=this.run(`INSERT INTO "${table}" (${columns.map(x=>'"'+x+'"').join(',')}) VALUES (${columns.map(()=>'?').join(',')})`,...Object.values(values).map(v=>typeof v==='boolean'?Number(v):v));
    return Number(result.lastInsertRowid);
  }
  update(table,id,values){
    const spec=schema.find(t=>t.name===table), pk=spec?.columns.find(c=>c['键'].includes('PK'))?.['列名'];
    requireThat(pk,'未知更新对象');
    for(const k of Object.keys(values)){const c=spec.columns.find(x=>x['列名']===k);requireThat(c,'未知字段');const lim=c['类型'].match(/CHAR\((\d+)\)/);if(lim&&values[k]!=null)requireThat(String(values[k]).length<=+lim[1],`${k}超过长度限制`);}
    return this.run(`UPDATE "${table}" SET ${Object.keys(values).map(k=>'"'+k+'"=?').join(',')} WHERE "${pk}"=?`,...Object.values(values),id);
  }
  get(table,id){const pk=schema.find(t=>t.name===table)?.columns.find(c=>c['键'].includes('PK'))?.['列名'];requireThat(pk,'未知对象');const r=this.one(`SELECT * FROM "${table}" WHERE "${pk}"=?`,id);requireThat(r,'未找到相应记录',404);return r;}
  tx(fn){this.db.exec('BEGIN IMMEDIATE');try{const r=fn();this.db.exec('COMMIT');return r;}catch(e){this.db.exec('ROLLBACK');throw e;}}
  close(){this.db.close();}
}
export function seed(s){
  if(s.one('SELECT COUNT(*) n FROM 诊所').n)return;
  s.tx(()=>{
    for(let i=1;i<=15;i++)s.insert('诊所',{诊所ID:i,地址:`广东省示范市${i===1?'越秀':i===2?'天河':'第'+i}区示范路${i*10}号（虚构）`,主管姓名:i===1?'陈悦':'门店主管'+i,电话:'0208888'+String(i).padStart(4,'0'),邮箱:`clinic${i}@example.test`,面积:'180.00'});
    const staff=[['D001','林知远'],['D002','周予安'],['R001','许宁'],['F001','沈清'],['M001','陈悦'],['H001','Andrew Chen']];
    staff.forEach(([工号,姓名],i)=>s.insert('员工',{员工ID:i+1,工号,姓名,出生日期:'1985-01-01',家庭住址:'课程演示虚构地址',电话:'1390000'+String(i+1).padStart(4,'0'),邮箱:`staff${i+1}@example.test`}));
    [1,2].forEach(员工ID=>s.insert('医生',{员工ID}));
    s.insert('资格',{资格ID:1,名称:'口腔执业资格（演示）',专业类别:'口腔',有效开始:'2020-01-01',有效结束:'2035-01-01'});
    [1,2].forEach(医生ID=>s.insert('医生资格',{医生ID,资格ID:1,证书编号:'DEMO-'+医生ID,取得日期:'2020-01-01',到期日期:'2035-01-01'}));
    const roles=['患者','接待人员','医生','财务人员','诊所主管','总部管理人员'];
    roles.forEach((名称,i)=>s.insert('角色',{角色ID:i+1,名称,授权范围:JSON.stringify({clinicIds:名称==='总部管理人员'?'all':[1,2]})}));
    const users=[['doctor',1,3],['doctor2',2,3],['reception',3,2],['finance',4,4],['manager',5,5],['headquarters',6,6]];
    for(const [登录名,员工ID,role] of users){const id=s.insert('账号',{员工ID,患者ID:null,登录名,凭据验证说明:'课程演示本地密码',启用开始:'2020-01-01',启用结束:null,当前状态:'启用',密码摘要:hashPassword('Demo@12345')});s.insert('账号角色',{账号ID:id,角色ID:role});}
    for(let i=1;i<=3;i++){
      const id=s.insert('患者',{姓名:['苏念','顾言','林晓'][i-1]+'（演示）',出生日期:'1995-05-12',账单地址:'虚构患者地址',电话:'1380000000'+i,邮箱:'patient'+i+'@example.test',紧急联系人姓名:'家属'+i,紧急联系电话:'1370000000'+i});
      const a=s.insert('账号',{员工ID:null,患者ID:id,登录名:'patient'+i,凭据验证说明:'课程演示本地密码',启用开始:'2020-01-01',启用结束:null,当前状态:'启用',密码摘要:hashPassword('Demo@12345')});s.insert('账号角色',{账号ID:a,角色ID:1});
    }
    s.insert('过敏症',{名称:'青霉素'});s.insert('患者过敏',{患者ID:1,过敏症ID:1,确认说明:'虚构患者自述演示',确认来源:'患者本人陈述'});
    for(let c=1;c<=15;c++)for(let w=0;w<7;w++)s.insert('营业规则',{诊所ID:c,星期:w,营业开始:'08:00',营业结束:'19:00',例外日期:null,有效开始:'2020-01-01',有效结束:null,当前状态:'已发布'});
    s.insert('运营策略',{预约额度:5,改约取消期限:60,通知重试限制:3,生效开始:'2020-01-01',生效结束:null});
    for(let d=-2;d<=14;d++){
      const date=new Date();date.setUTCDate(date.getUTCDate()+d);const dt=date.toISOString().slice(0,10);
      for(let doc=1;doc<=2;doc++)s.insert('班次',{诊所ID:doc,医生ID:doc,开始时间:dt+'T09:00:00',结束时间:dt+'T17:00:00',当前状态:'已发布'});
    }
    [['口腔检查','次','80.00'],['超声洁牙','次','280.00'],['树脂充填','牙','360.00'],['根管治疗','次','680.00']].forEach(([名称,标准单位,单位价格])=>{const id=s.insert('治疗项目',{名称,标准单位});s.insert('有效价格',{治疗项目ID:id,单位价格,生效开始:'2020-01-01T00:00:00',生效结束:null});});
    [['复合树脂','克','24.0000'],['抛光材料','份','8.5000']].forEach(([名称,计量单位,单位成本])=>s.insert('材料',{名称,计量单位,成本有效开始:'2020-01-01',成本有效结束:null,单位成本}));
    const dt=day(), shift=s.one('SELECT 班次ID FROM 班次 WHERE 诊所ID=1 AND 开始时间 LIKE ?',dt+'%');
    if(shift)for(let i=1;i<=3;i++){
      const start=dt+'T'+String(9+i).padStart(2,'0')+':00:00',end=dt+'T'+String(9+i).padStart(2,'0')+':30:00';
      const id=s.insert('预约',{患者ID:i,班次ID:shift.班次ID,运营策略ID:1,预约时间:start,预计结束时间:end,治疗意向:['口腔检查','洁牙咨询','补牙咨询'][i-1],特殊需求:'虚构课程演示',取消或未到诊说明:null,已就诊:0,当前状态:'已预约',请求标识:'seed-'+i});
      s.insert('通知',{预约ID:id,内容摘要:'预约建立，请核对安排',收件联系方式:'1380000000'+i,发送时间:null,失败原因:null,重试次数:0,当前状态:'待发送',下次重试时间:null});
    }
    s.run('INSERT INTO _meta VALUES (?,?)','demo','true');
  });
}
