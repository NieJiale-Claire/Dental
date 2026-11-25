import test from 'node:test';
import assert from 'node:assert/strict';
import {renderCenter,centerNavigation} from '../web/workspace-experience.mjs';
test('material effective dates and expense descriptions render as text; prices remain money',async()=>{
 const host={innerHTML:'',querySelector:()=>({}),querySelectorAll:()=>[]};
 const payload={center:{name:'项目与材料',summary:'',flow:[],cases:[]},datasets:[{key:'materials',title:'材料当前成本',rows:[{名称:'复合树脂',成本有效开始:'2020-01-01',成本有效结束:'2027-12-31',单位成本:'24.00',费用说明:'按实际用量核算'}]}]};
 await renderCenter('catalog',host,{api:async()=>payload,esc:String,icon:()=>'',nav:()=>{},open:()=>{},details:()=>'',user:{roles:['财务人员']},catalog:{},money:v=>{assert.ok(Number.isFinite(Number(v)));return '¥ '+Number(v).toFixed(2);}});
 assert.match(host.innerHTML,/2020-01-01/);assert.match(host.innerHTML,/2027-12-31/);assert.match(host.innerHTML,/¥ 24.00/);assert.match(host.innerHTML,/按实际用量核算/);assert.doesNotMatch(host.innerHTML,/NaN|class="error"/);
});
test('patient navigation contains only available business areas',()=>{
 const markup=centerNavigation({centers:[{id:'appointments',name:'我的预约',ucs:['UC27'],available:['UC27']},{id:'finance',name:'内部财务',ucs:['UC15'],available:[]},{id:'login',name:'登录',ucs:['UC22'],available:['UC22']}]},'center-appointments',String,()=> '');
 assert.match(markup,/我的预约/);assert.doesNotMatch(markup,/内部财务|center-login/);
});
