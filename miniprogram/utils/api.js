function request(path, data, method) {
  const base = getApp().globalData.apiBase;
  return new Promise((resolve, reject) => {
    wx.request({
      url: base + path,
      timeout: 15000,
      method: method || (data ? 'POST' : 'GET'),
      data,
      header: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + (wx.getStorageSync('adc_token') || ''),
      },
      success(response) {
        if (response.statusCode >= 200 && response.statusCode < 300) {
          resolve(response.data);
          return;
        }
        if (response.statusCode === 401) wx.removeStorageSync('adc_token');
        reject(new Error(response.data?.error || '请求失败，请稍后再试'));
      },
      fail(error) {
        const detail = error?.errMsg || '';
        console.warn('诊所服务请求失败', path, detail);
        if (/url not in domain list|合法域名|domain list/i.test(detail)) {
          reject(new Error('微信未允许访问 ' + base + '，请在微信公众平台配置 request 合法域名。'));
          return;
        }
        if (/timeout/i.test(detail)) {
          reject(new Error('连接诊所服务超时，请切换网络后重试。'));
          return;
        }
        if (/ssl|tls|certificate/i.test(detail)) {
          reject(new Error('微信无法验证诊所服务的 HTTPS 连接，请联系演示项目维护者。'));
          return;
        }
        reject(new Error('无法连接诊所服务，请检查手机网络后重试。'));
      },
    });
  });
}
function uc(id,p){return request('/api/uc/'+id,Object.assign({},p,{request_id:'wx-'+Date.now()+'-'+Math.random().toString(36).slice(2)})).then(r=>r.result);}
function guard(){if(!wx.getStorageSync('adc_token')){wx.navigateTo({url:'/pages/login/index'});return false;}return true;}
function error(e){wx.showModal({title:'尚未完成',content:e.message||String(e),showCancel:false});}
function today(){const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
function localNow(){const d=new Date();return today()+'T'+String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')+':'+String(d.getSeconds()).padStart(2,'0');}
function appointmentView(row){return Object.assign({},row,{id:row.预约ID,intent:row.治疗意向,status:row.当前状态,start:row.预约时间,doctor:row.医生姓名,clinicId:row.诊所ID,explanation:row.取消或未到诊说明,dateLabel:row.预约时间.slice(0,10),clock:row.预约时间.slice(11,16),endClock:row.预计结束时间.slice(11,16),upcoming:row.当前状态==='已预约'&&row.预约时间>=localNow()});}
function slotView(row){return Object.assign({},row,{key:String(row.班次ID)+'-'+row.预约时间,time:row.预约时间,clock:row.预约时间.slice(11,16),endClock:row.预计结束时间.slice(11,16),doctor:row.医生});}
function requestView(row){
  let result=row.处理说明;
  if(row.当前状态==='已办理'&&result){
    try{const d=JSON.parse(result);result='核准范围：'+d.可提供范围+'\n保留说明：'+d.保留说明+'\n办理时间：'+d.办理时间.replace('T',' ');}catch{}
  }
  return Object.assign({},row,{id:row.资料请求ID,type:row.类型,scope:row.请求范围,status:row.当前状态,appliedAt:row.申请时间,result,canView:row.当前状态==='已办理'&&['访问','导出'].includes(row.类型)});
}
function publicationView(data){
  const labels={患者:'基本资料',过敏症:'过敏记录',预约:'预约记录',就诊:'就诊记录',治疗:'治疗记录',结算:'结算记录'};
  return Object.entries(data.资料).map(([key,value])=>({
    title:labels[key]||key,
    rows:(Array.isArray(value)?value:value?[value]:[]).map((row,index)=>({
      id:index,fields:Object.entries(row).filter(([,v])=>v!==null&&v!=='').map(([label,v])=>({label,value:String(v)}))
    }))
  }));
}
module.exports={request,uc,guard,error,today,localNow,appointmentView,slotView,requestView,publicationView};
