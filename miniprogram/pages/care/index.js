const api=require('../../utils/api');
Page({
 data:{tab:'plans',plans:[],bills:[],loading:false,error:'',confirmId:null,busy:false},
 async onShow(){
  if(!api.guard())return;
  this.setData({loading:true,error:'',confirmId:null});
  try{
   const [plans,bills]=await Promise.all([api.request('/api/care/plans'),api.request('/api/care/bills')]);
   this.setData({plans:plans.rows,bills:bills.rows.map(b=>({...b,total:b.balance.治疗总额,net:b.balance.应收净额,paid:b.balance.已收净额,remaining:b.balance.可收余额,reversed:b.balance.已冲销,refunded:b.balance.已执行退款}))});
  }catch(e){this.setData({error:e.message});}finally{this.setData({loading:false});}
 },
 switchTab(e){this.setData({tab:e.currentTarget.dataset.tab,confirmId:null});},
 review(e){this.setData({confirmId:Number(e.currentTarget.dataset.id)});},
 cancel(){if(!this.data.busy)this.setData({confirmId:null});},
 async confirm(){
  if(this.data.busy||!this.data.confirmId)return;
  this.setData({busy:true});
  try{
   await api.request('/api/care/plans/'+this.data.confirmId+'/confirm',{});
   wx.showToast({title:'已确认阅读'});
   await this.onShow();
  }catch(e){api.error(e);}finally{this.setData({busy:false});}
 }
});
