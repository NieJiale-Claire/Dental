const $=selector=>document.querySelector(selector);
const message=$('#message');
async function request(path,body){
 const r=await fetch(path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json','X-ADC-Portal':'doctor'},body:body?JSON.stringify(body):undefined});
 const data=await r.json();if(!r.ok)throw Error(data.error||'请求失败');return data;
}
let catalog;
function text(tag,value){const node=document.createElement(tag);node.textContent=value;return node;}
function addItem(){
 const row=document.createElement('div');row.className='summary-line';row.style.cssText='display:flex;gap:12px;margin:16px 0;align-items:center;flex-wrap:wrap';
 const select=document.createElement('select');select.className='item';select.setAttribute('aria-label','治疗项目');
 for(const item of catalog.items){const option=new Option(item.label,item.value);select.add(option);}
 const quantity=document.createElement('input');quantity.className='quantity';quantity.type='number';quantity.min='0.0001';quantity.step='0.0001';quantity.value='1';quantity.required=true;quantity.setAttribute('aria-label','数量');quantity.placeholder='数量';
 const price=document.createElement('input');price.className='price';price.type='number';price.min='0';price.step='0.0001';price.required=true;price.placeholder='预估单价';price.setAttribute('aria-label','预估单价');
 const remove=text('button','移除');remove.type='button';remove.onclick=()=>row.remove();
 row.append(select,quantity,price,remove);$('#items').append(row);
}
async function loadPlans(){
 const {rows}=await request('/api/care/plans');$('#plans').replaceChildren();
 for(const plan of rows){
  const section=document.createElement('section');section.className='panel';section.style.cssText='padding:24px;margin-top:24px';
  section.append(text('h2',plan.title),text('p','就诊 #'+plan.visitId+' · '+(plan.status==='draft'?'草稿':'已发布')+' · '+(plan.confirmedAt?'患者已确认 '+plan.confirmedAt:'患者尚未确认')),text('p',plan.explanation));
  for(const item of plan.items)section.append(text('p',item.name+' × '+item.quantity+item.unit+' · 预估 ¥'+item.subtotal));
  section.append(text('p','预估合计 ¥'+plan.total));
  if(plan.status==='draft'){
   const publish=text('button','确认并发布此计划');publish.className='btn';
   publish.onclick=async()=>{
    if(!window.confirm('确认将上述方案和预估费用发布给该患者？发布后保留原文。'))return;
    publish.disabled=true;
    try{await request('/api/care/plans/'+plan.id+'/publish',{});await loadPlans();message.textContent='计划已发布，患者可在小程序查看。';}
    catch(e){message.textContent=e.message;publish.disabled=false;}
   };
   section.append(publish);
  }
  $('#plans').append(section);
 }
}
$('#add-item').onclick=()=>addItem();
$('#plan-form').onsubmit=async event=>{
 event.preventDefault();$('#save').disabled=true;
 try{
  const items=Array.from($('#items').children,row=>({itemId:Number(row.querySelector('.item').value),quantity:row.querySelector('.quantity').value,price:row.querySelector('.price').value}));
  await request('/api/care/plans',{visitId:Number($('#visit').value),title:$('#title').value,explanation:$('#explanation').value,items});
  message.textContent='草稿已保存，请核对后发布。';await loadPlans();$('#title').value='';$('#explanation').value='';$('#items').replaceChildren();addItem();
 }catch(e){message.textContent=e.message;}finally{$('#save').disabled=false;}
};
try{
 catalog=await request('/api/catalog');
 for(const visit of catalog.visits)$('#visit').add(new Option(visit.label,visit.value));
 addItem();await loadPlans();
 if(!catalog.visits.length)message.textContent='暂无本人接诊记录，请先由前台完成签到。';
}catch(e){message.textContent=e.message+'，请先在医生端登录。';$('#save').disabled=true;$('#add-item').disabled=true;}
