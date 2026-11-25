// Guided presentation of the original UC35; the server still checks every write.
export function attachClosurePlanner(form,{api,esc,catalog}){
 const raw=form.querySelector('[data-field="受影响处理"]');raw.hidden=true;raw.style.display="none";raw.querySelector('textarea').disabled=true;
 const box=document.createElement('section');box.className='closure-planner';box.innerHTML='<h3>核对停诊影响</h3><p>先核对受影响班次与预约，再逐条安排。查询不会修改记录。</p><button type="button" class="btn secondary" id="preview-impact">查询受影响预约</button><div id="impact-error" class="error"></div><div id="impact-list" aria-live="polite"></div>';
 form.insertBefore(box,form.querySelector('#form-error'));
 const names=['诊所ID','例外日期','营业开始','营业结束','休息'];
 const input=()=>Object.fromEntries(names.map(n=>[n,n==='休息'?form.elements[n].checked:form.elements[n].value]));
 const fingerprint=()=>JSON.stringify(input());let previewKey=null,appointments=[];
 const list=box.querySelector('#impact-list'),error=box.querySelector('#impact-error');
 names.forEach(n=>form.elements[n].addEventListener('change',()=>{previewKey=null;list.innerHTML='<p class="notice">影响范围已改变，请重新查询后逐项核对。</p>';}));
 box.querySelector('#preview-impact').onclick=async()=>{
  const button=box.querySelector('#preview-impact');button.disabled=true;error.textContent='';const key=fingerprint();
  try{const p=input(),data=await api('/api/scheduling/impact?'+new URLSearchParams(p));if(key!==fingerprint())throw Error('范围已改变，请重新查询');appointments=data.预约;previewKey=key;
   list.innerHTML=`<details><summary>所选日期班次（${data.班次.length}）</summary>${data.班次.map(s=>`<p>${esc(s.医生姓名)} · ${esc(s.开始时间.replace('T',' '))} 至 ${esc(s.结束时间.slice(11))}</p>`).join('')}</details><p class="notice">所选日期有 ${data.班次.length} 个班次；${appointments.length} 条预约需要处理。${appointments.length?'请逐条填写。':'当前没有受影响预约，提交时仍会再次校验。'}</p>`+appointments.map(a=>`<article class="impact-card" data-appointment="${a.预约ID}"><h4>预约 #${a.预约ID} · ${esc(a.患者姓名)}</h4><p>${esc(a.医生姓名)} · ${esc(a.预约时间.replace('T',' '))} 至 ${esc(a.预计结束时间.slice(11))}</p><label class="field"><span>预约 #${a.预约ID} 处理方式</span><select data-action><option value="">请选择</option><option value="取消">取消</option><option value="改约">改约</option></select></label><label class="field"><span>预约 #${a.预约ID} 处理原因</span><input data-reason></label><div class="impact-move" hidden><label class="field"><span>预约 #${a.预约ID} 新班次</span><select data-shift><option value="">请选择</option>${catalog.shifts.map(s=>`<option value="${esc(s.value)}">${esc(s.label)}</option>`).join('')}</select></label><label class="field"><span>预约 #${a.预约ID} 新开始时间</span><input type="datetime-local" data-start></label><label class="field"><span>预约 #${a.预约ID} 新结束时间</span><input type="datetime-local" data-end></label></div></article>`).join('');
   list.querySelectorAll('[data-action]').forEach(s=>s.onchange=()=>s.closest('.impact-card').querySelector('.impact-move').hidden=s.value!=='改约');
  }catch(e){previewKey=null;error.textContent=e.message;}finally{button.disabled=false;}
 };
 return ()=>{
  if(!previewKey||previewKey!==fingerprint())throw Error('请先查询并核对当前受影响预约');
  return appointments.map(a=>{const card=list.querySelector(`[data-appointment="${a.预约ID}"]`),action=card.querySelector('[data-action]').value,reason=card.querySelector('[data-reason]').value.trim();
   if(!action||!reason)throw Error(`请补全预约 #${a.预约ID} 的处理方式和原因`);
   const row={预约ID:a.预约ID,操作:action,原因:reason};
   if(action==='改约'){row.班次ID=card.querySelector('[data-shift]').value;row.预约时间=card.querySelector('[data-start]').value;row.预计结束时间=card.querySelector('[data-end]').value;if(!row.班次ID||!row.预约时间||!row.预计结束时间)throw Error(`请补全预约 #${a.预约ID} 的新班次和起止时间`);}
   return row;
  });
 };
}
