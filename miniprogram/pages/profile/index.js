const api=require('../../utils/api');
Page({data:{me:{},requests:[],publicationId:null,publication:[],loadingPublication:false,publicationError:'',showApplication:false,requestTypes:['访问','导出','注销'],requestType:0,requestScope:'本人资料',applying:false,reviewing:false,withdrawId:null,withdrawing:false},onHide(){this.closePublication();},async onShow(){this.closePublication();if(!api.guard())return;await this.refresh();},async refresh(){try{const me=await api.request('/api/auth/me'),r=await api.request('/api/uc/UC43');this.setData({me,requests:r.rows.map(api.requestView)});}catch(e){api.error(e);}},apply(){this.setData({showApplication:true,reviewing:false});},closeApplication(){if(!this.data.applying)this.setData({showApplication:false,reviewing:false});},typeInput(e){this.setData({requestType:Number(e.detail.value),reviewing:false});},scopeInput(e){this.setData({requestScope:e.detail.value,reviewing:false});},reviewApplication(){if(!this.data.requestScope.trim()){api.error(new Error('请填写本人请求范围'));return;}this.setData({reviewing:true});},editApplication(){if(!this.data.applying)this.setData({reviewing:false});},async submitApplication(){if(this.data.applying)return;if(!this.data.reviewing){api.error(new Error('请先核对申请类型和范围'));return;}const scope=this.data.requestScope.trim(),type=this.data.requestTypes[this.data.requestType];if(!scope){api.error(new Error('请填写本人请求范围'));return;}this.setData({applying:true});try{await api.uc('UC43',{操作:'提交',类型:type,请求范围:scope});this.setData({showApplication:false,reviewing:false});wx.showToast({title:'申请已提交'});await this.refresh();}catch(e){api.error(e);}finally{this.setData({applying:false});}},withdraw(e){this.setData({withdrawId:+e.currentTarget.dataset.id});},cancelWithdrawal(){if(!this.data.withdrawing)this.setData({withdrawId:null});},async confirmWithdrawal(){if(this.data.withdrawing||!this.data.withdrawId)return;this.setData({withdrawing:true});try{await api.uc('UC43',{操作:'撤销',资料请求ID:this.data.withdrawId});this.setData({withdrawId:null});await this.refresh();}catch(e){api.error(e);}finally{this.setData({withdrawing:false});}},closePublication(){this.publicationSequence=(this.publicationSequence||0)+1;this.setData({publicationId:null,publication:[],loadingPublication:false,publicationError:''});},
async openPublication(e){
  const id=+e.currentTarget.dataset.id;
  if(this.data.publicationId===id){this.closePublication();return;}
  this.closePublication();
  const sequence=this.publicationSequence;
  this.setData({publicationId:id,loadingPublication:true});
  try{
    const data=await api.request('/api/uc/UC43/results/'+id);
    if(sequence===this.publicationSequence)this.setData({publication:api.publicationView(data)});
  }catch(e){
    if(sequence===this.publicationSequence)this.setData({publicationError:e.message});
  }finally{
    if(sequence===this.publicationSequence)this.setData({loadingPublication:false});
  }
},
care(){wx.navigateTo({url:'/pages/care/index'});},async logout(){this.closePublication();try{await api.request('/api/auth/logout',{});}catch{}wx.removeStorageSync('adc_token');wx.switchTab({url:'/pages/home/index'});}});
