import test from 'node:test';
import assert from 'node:assert/strict';
import {Store,seed,definitions,day} from '../server/db.mjs';
import {Service} from '../server/service.mjs';
import {login} from '../server/auth.mjs';
import {centers,centerIndex,centerView} from '../server/workspaces.mjs';

test('business centers partition the original 46 cases without inventing cases',()=>{
 const ids=centers.flatMap(c=>c.ucs);
 assert.equal(ids.length,46);assert.equal(new Set(ids).size,46);
 assert.deepEqual(ids.toSorted(),definitions.map(x=>x.用例编号).toSorted());
 assert.ok(!ids.includes('UC36'));
});
test('each role can load its own views; other centers contain collaboration metadata only',()=>{
 const s=new Store(':memory:');seed(s);const svc=new Service(s);
 try{for(const name of ['headquarters','reception','doctor','doctor2','finance','manager','patient1','patient2']){
  const {user}=s.tx(()=>login(s,{login:name,password:'Demo@12345',audience:name.startsWith('patient')?'patient':'staff'}));
  const index=centerIndex(user);assert.equal(index.usecaseCount,46);
  for(const c of index.centers){const v=centerView(svc,user,c.id,{date:day()});
   if(!c.available.length){assert.equal(v.mode,'collaboration');assert.deepEqual(v.datasets,[]);assert.equal(v.context,null);assert.deepEqual(v.metrics,[]);}
   for(const ds of v.datasets)for(const uc of ds.ucs)assert.ok(c.available.includes(uc));
   if(user.patientId)for(const ds of v.datasets)for(const r of ds.rows)if(r.患者ID)assert.equal(r.患者ID,user.patientId);
  }
  assert.throws(()=>centerView(svc,user,'missing'),/不存在/);
  assert.throws(()=>centerView(svc,user,'appointments',{date:'bad'}),/日期格式/);
 }}finally{s.close();}
});
