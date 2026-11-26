import {CareService} from './care.mjs';
import http from 'node:http';
import {readFileSync,existsSync,statSync} from 'node:fs';
import {resolve,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomBytes} from 'node:crypto';
import {Store,seed,ROOT,definitions,RuleError,requireThat,now,day} from './db.mjs';
import {login,authenticate,logout,passwordPolicy,digest} from './auth.mjs';
import {Service} from './service.mjs';
import {forms,groups} from './forms.mjs';
import {centerIndex,centerView} from './workspaces.mjs';
import {portals,portalPrincipal,getPortal,publicPortals,ensurePortalDemoAccounts} from './portals.mjs';
export function canonical(value){if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';if(value&&typeof value==='object')return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}';return JSON.stringify(value);}

export function createApplication({databasePath,seedDemo=true}={}){
 const store=new Store(databasePath),service=new Service(store);if(seedDemo){seed(store);ensurePortalDemoAccounts(store);}
 const care=new CareService(service);
 const challenges=new Map(),loginFailures=new Map();
 const send=(res,status,body,headers={})=>{const data=JSON.stringify(body);res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers});res.end(data);};
 const cookie=(token,clear=false,portal='')=>`adc_session${portal?'_'+getPortal(portal).id:''}=${clear?'':token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${clear?0:28800}${process.env.COOKIE_SECURE==='true'?'; Secure':''}`;
 const readBody=async req=>{let text='';for await(const buf of req){text+=buf.toString();if(Buffer.byteLength(text)>262144)throw new RuleError('请求内容过大',413);}try{return text?JSON.parse(text):{};}catch{throw new RuleError('请求必须为有效JSON');}};
 const identify=req=>{const portal=req.headers['x-adc-portal']||'';if(portal)getPortal(portal);const b=req.headers.authorization?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];const cookieName='adc_session'+(portal?'_'+portal:'');const c=req.headers.cookie?.split(';').map(x=>x.trim()).find(x=>x.startsWith(cookieName+'='))?.slice(cookieName.length+1);return portalPrincipal(store,authenticate(store,b||c),portal);};
 const server=http.createServer(async(req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','same-origin');res.setHeader('X-Frame-Options','DENY');
  const url=new URL(req.url,'http://localhost');
  try{
   if(req.method==='POST'&&req.headers.origin){const origin=new URL(req.headers.origin);requireThat(origin.host===req.headers.host,'拒绝跨站业务请求',403);}
   if(url.pathname==='/api/portals'&&req.method==='GET')return send(res,200,publicPortals(seedDemo));
   if(url.pathname==='/api/health')return send(res,200,{status:'ok',database:'connected',businessTables:38,coreUsecases:46,extensionUsecases:3,version:'0.3.20261124',revision:'practice-loading-20261125-r8',time:now()});
   if(url.pathname==='/api/auth/login'&&req.method==='POST'){
    const key=req.socket.remoteAddress,fail=loginFailures.get(key)||{count:0,until:Date.now()+60000};
    if(fail.until<Date.now()){fail.count=0;fail.until=Date.now()+60000;}
    requireThat(fail.count<15,'登录尝试过多，请稍后重试',429);
    const p=await readBody(req);try{const result=store.tx(()=>{const result=login(store,p);result.user=portalPrincipal(store,result.user,p.portal);return result;});loginFailures.delete(key);return send(res,200,result,{'Set-Cookie':cookie(result.token,false,p.portal||'')});}catch(e){fail.count++;loginFailures.set(key,fail);throw e;}
   }
   if(url.pathname==='/api/contact-challenge'&&req.method==='POST'){
    requireThat(seedDemo,'真实联系渠道验证尚未配置，不能自助注册',503);const p=await readBody(req);requireThat(/^[+\d\s-]{6,40}$/.test(p.电话||''),'请填写有效电话');const id=randomBytes(16).toString('hex'),code=String(randomBytes(4).readUInt32BE()%1000000).padStart(6,'0');challenges.set(id,{phone:p.电话,code,expires:Date.now()+300000,tries:0});return send(res,200,{challengeId:id,demoCode:code,mode:'本地课程演示，未发送短信'});
   }
   if(url.pathname==='/api/register'&&req.method==='POST'){
    const p=await readBody(req),challenge=challenges.get(p.challengeId);requireThat(challenge&&challenge.expires>Date.now()&&challenge.tries++<5&&challenge.phone===p.电话&&challenge.code===p.联系验证码,'联系验证失败或过期');
    const result=store.tx(()=>{requireThat(!store.one('SELECT 账号ID FROM 账号 WHERE 登录名=?',p.登录名),'登录名已存在',409);requireThat(typeof p.登录名==='string'&&/^[a-zA-Z0-9_.-]{3,80}$/.test(p.登录名),'登录名须为3—80位字母、数字或_.-');const hash=passwordPolicy(p.密码),pid=service.createPatient(p),aid=store.insert('账号',{员工ID:null,患者ID:pid,登录名:p.登录名,凭据验证说明:'演示联系验证及本地口令',启用开始:day(),启用结束:null,当前状态:'启用',密码摘要:hash});store.insert('账号角色',{账号ID:aid,角色ID:1});service.audit({id:aid},'UC22',{患者ID:pid,账号ID:aid},'本地演示验证码，未接入短信');return {患者ID:pid,账号ID:aid,mode:'课程演示联系验证'};});challenges.delete(p.challengeId);return send(res,201,result);
   }
   if(url.pathname==='/api/public/catalog'&&req.method==='GET')return send(res,200,{clinics:store.all('SELECT 诊所ID,地址 FROM 诊所').filter(c=>!service.stopped('诊所',c.诊所ID)).map(c=>({value:c.诊所ID,label:c.地址})),items:store.all('SELECT 治疗项目ID,名称 FROM 治疗项目').filter(x=>!service.stopped('治疗项目',x.治疗项目ID)).map(x=>({value:x.治疗项目ID,label:x.名称}))});
   if(url.pathname==='/api/public/availability'&&req.method==='GET'){
    const p=Object.fromEntries(url.searchParams);return send(res,200,{result:service.slots({patientId:-1,clinicIds:[]},p)});
   }
   if(url.pathname.startsWith('/api/')){
    const user=identify(req);
    if(url.pathname==='/api/care/plans'&&req.method==='GET')return send(res,200,{rows:care.plans(user)});
    if(url.pathname==='/api/care/plans'&&req.method==='POST')return send(res,201,care.create(user,await readBody(req)));
    if(url.pathname==='/api/care/bills'&&req.method==='GET')return send(res,200,{rows:care.bills(user)});
    const careAction=url.pathname.match(/^\/api\/care\/plans\/([1-9][0-9]*)\/(publish|confirm)$/);
    if(careAction&&req.method==='POST')return send(res,200,careAction[2]==='publish'?care.publish(user,Number(careAction[1])):care.confirm(user,Number(careAction[1])));

    const publicationMatch=url.pathname.match(/^\/api\/uc\/UC43\/results\/([1-9][0-9]*)$/);
    if(publicationMatch&&req.method==='GET')return send(res,200,service.publishedRequest(user,Number(publicationMatch[1])));
    if(url.pathname==='/api/auth/me')return send(res,200,user);
    if(url.pathname==='/api/scheduling/impact'&&req.method==='GET'){const p=Object.fromEntries(url.searchParams);p.休息=p.休息==='true';return send(res,200,service.businessImpact(user,p));}
    if(url.pathname==='/api/auth/logout'&&req.method==='POST'){store.tx(()=>{logout(store,user);service.audit(user,user.patientId?'UC46 退出':'UC32 退出',{账号ID:user.id,访问授权ID:user.sessionId});});return send(res,200,{status:'logged_out'},{'Set-Cookie':cookie('',true,req.headers['x-adc-portal']||'')});}
    if(url.pathname==='/api/spec')return send(res,200,{usecases:definitions.filter(x=>x.执行者==='工作人员'?!!user.employeeId:user.roles.includes(x.执行者)).map(x=>({用例编号:x.用例编号,用例名称:x.用例名称,执行者:x.执行者,form:forms[x.用例编号]})),groups,totalUsecases:46});
    if(url.pathname==='/api/catalog')return send(res,200,service.catalog(user));
    if(url.pathname==='/api/dashboard')return send(res,200,service.dashboard(user));
    if(url.pathname==='/api/workspaces'&&req.method==='GET')return send(res,200,centerIndex(user));
    const centerMatch=url.pathname.match(/^\/api\/workspaces\/([a-z]+)$/);
    if(centerMatch&&req.method==='GET')return send(res,200,centerView(service,user,centerMatch[1],Object.fromEntries(url.searchParams)));
    const match=url.pathname.match(/^\/api\/uc\/(UC\d{2})$/);
    if(match){const uc=match[1];service.actor(user,uc);if(req.method==='GET'){
      const page=Math.max(1,Math.min(100000,Number(url.searchParams.get('page'))||1)),limit=Math.max(1,Math.min(200,Number(url.searchParams.get('pageSize'))||50));
      const options={q:(url.searchParams.get('q')||'').slice(0,100),offset:(page-1)*limit,limit};
      const appointmentCases=['UC07','UC08','UC09','UC10','UC11','UC19','UC24','UC25','UC26','UC27','UC38','UC39'];
      let rows=service.list(user,uc,options);
      if(!appointmentCases.includes(uc)){if(options.q)rows=rows.filter(r=>JSON.stringify(r).includes(options.q));rows=rows.slice(options.offset,options.offset+limit);}
      return send(res,200,{rows,page,pageSize:limit,hasMore:rows.length===limit});
    }
     requireThat(req.method==='POST','不支持的请求方式',405);const p=await readBody(req);requireThat(typeof p.request_id==='string'&&p.request_id.length>=8&&p.request_id.length<=200,'请提供有效请求标识');
     const fingerprint=digest(canonical(p));
     const result=store.tx(()=>{const old=store.one('SELECT * FROM _requests WHERE account_id=? AND request_id=?',user.id,p.request_id);if(old){requireThat(old.uc===uc&&old.fingerprint===fingerprint,'请求标识已用于不同内容，请重新确认',409);return JSON.parse(old.result);}
      const r=service.execute(user,uc,p,p.request_id);store.run('INSERT INTO _requests VALUES (?,?,?,?,?)',user.id,p.request_id,uc,fingerprint,JSON.stringify(r));return r;});return send(res,200,{result});
    }
    throw new RuleError('未找到接口',404);
   }
   requireThat(req.method==='GET'||req.method==='HEAD','不支持的请求方式',405);
   const isPortalPage=portals.some(p=>url.pathname==='/'+p.id||url.pathname==='/'+p.id+'/');
   const requested=url.pathname==='/'||isPortalPage?'/index.html':decodeURIComponent(url.pathname),base=resolve(ROOT,'web'),path=resolve(base,'.'+requested);
   requireThat(path.startsWith(base+sep)&&existsSync(path)&&statSync(path).isFile(),'页面不存在',404);
   const type={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.png':'image/png'}[extname(path)]||'application/octet-stream';
   res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-cache'});res.end(req.method==='HEAD'?'':readFileSync(path));
  }catch(e){const status=e.status||400;const msg=e.message?.includes('constraint failed')?'数据约束校验失败，请核对必填项、唯一性和关联对象':e.message;send(res,status,{error:msg||'请求未完成',status});}
 });
 return {server,store,service,close:()=>new Promise(resolve=>server.close(()=>{store.close();resolve();}))};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const port=Number(process.env.PORT||3210),app=createApplication({databasePath:process.env.DATABASE_PATH,seedDemo:process.env.SEED_DEMO!=='false'});
 app.server.listen(port,process.env.HOST||'127.0.0.1',()=>console.log(`ADC local: http://localhost:${port} | database connected | 46 use cases`));
 for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>app.close().then(()=>process.exit(0)));
}
