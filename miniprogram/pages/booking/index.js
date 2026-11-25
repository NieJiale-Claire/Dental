const api = require('../../utils/api');
Page({
  data: {
    clinics: [], clinicIndex: 0, date: api.today(), today: api.today(), dates: [],
    slots: [], allSlots: [], doctors: ['全部医生'], doctorIndex: 0, selected: -1,
    intent: '', intentOptions: [], intentIndex: -1, needs: '', reason: '', busy: false, searching: false, searched: false,
    searchError: '', amendId: null, original: null, reviewing: false, chosen: null,
    patientName: '', clinicLabel: ''
  },
  async onShow() {
    const amend = wx.getStorageSync('adc_amend');
    wx.removeStorageSync('adc_amend');
    const dates = Array.from({length: 7}, (_, index) => {
      const date = new Date();
      date.setDate(date.getDate() + index);
      const value = date.getFullYear() + '-' + String(date.getMonth()+1).padStart(2,'0') + '-' + String(date.getDate()).padStart(2,'0');
      return {value, label: index === 0 ? '今天' : index === 1 ? '明天' : (date.getMonth()+1)+'/'+date.getDate()};
    });
    this.setData({dates, today: api.today()});
    try {
      const loggedIn = !!wx.getStorageSync('adc_token');
      const catalog = await api.request(loggedIn ? '/api/catalog' : '/api/public/catalog');
      const intentOptions = catalog.intents || (catalog.items || []).map(item => ({
        value: item.record ? item.record.名称 : item.label.split(' · ')[0],
        label: item.record ? item.record.名称 : item.label.split(' · ')[0]
      }));
      this.setData({clinics: catalog.clinics, intentOptions,
        intentIndex: intentOptions.findIndex(item => item.value === this.data.intent)});
      if (loggedIn) {
        const me = await api.request('/api/auth/me');
        this.setData({patientName: me.name});
      } else {
        this.setData({patientName: '', amendId: null, original: null, reviewing: false});
      }
      if (amend && loggedIn) {
        const response = await api.request('/api/uc/UC27');
        const original = response.rows.find(row => row.预约ID === Number(amend));
        if (!original) throw new Error('未找到本人的原预约，请返回我的预约重新选择');
        const clinicIndex = Math.max(0, catalog.clinics.findIndex(c => c.value === original.诊所ID));
        this.setData({amendId: original.预约ID, original: api.appointmentView(original), clinicIndex,
          intent: original.治疗意向, intentIndex: intentOptions.findIndex(item => item.value === original.治疗意向), needs: original.特殊需求 || '', reason: ''});
        this.invalidate();
      }
    } catch (e) { api.error(e); }
  },
  invalidate() {
    this.querySequence = (this.querySequence || 0) + 1;
    this.setData({slots: [], allSlots: [], selected: -1, searched: false, searching: false,
      searchError: '', reviewing: false, chosen: null, doctors: ['全部医生'], doctorIndex: 0});
  },
  clinic(e) { this.setData({clinicIndex: +e.detail.value}); this.invalidate(); },
  dateChange(e) { this.setData({date: e.detail.value}); this.invalidate(); },
  quickDate(e) { this.dateChange({detail: {value: e.currentTarget.dataset.date}}); },
  input(e) {
    const field = e.currentTarget.dataset.field;
    this.setData({[field]: e.detail.value, reviewing: false});
    if (field === 'intent') this.invalidate();
  },
  async search() {
    if (this.data.searching) return;
    const clinic = this.data.clinics[this.data.clinicIndex];
    if (!clinic) { api.error(new Error('请选择门店')); return; }
    this.invalidate();
    const sequence = this.querySequence;
    const query = {诊所ID: clinic.value, 日期: this.data.date, 治疗意向: this.data.intent.trim()};
    this.setData({searching: true});
    try {
      const rows = wx.getStorageSync('adc_token')
        ? await api.uc('UC23', query)
        : (await api.request('/api/public/availability?' + Object.keys(query).map(k => encodeURIComponent(k)+'='+encodeURIComponent(query[k])).join('&'))).result;
      if (sequence !== this.querySequence) return;
      const slots = rows.map(api.slotView).sort((a,b) => a.time.localeCompare(b.time));
      this.setData({allSlots: slots, slots, searched: true,
        doctors: ['全部医生', ...new Set(slots.map(slot => slot.doctor))]});
    } catch (e) {
      if (sequence === this.querySequence) this.setData({searchError: e.message || '查询失败，请重试'});
    } finally {
      if (sequence === this.querySequence) this.setData({searching: false});
    }
  },
  intentChange(e) {
    const intentIndex = Number(e.detail.value);
    const option = this.data.intentOptions[intentIndex];
    if (!option || this.data.amendId) return;
    this.setData({intentIndex, intent: option.value});
    this.invalidate();
  },
  filterDoctor(e) {
    const doctorIndex = +e.detail.value;
    const doctor = this.data.doctors[doctorIndex];
    this.setData({doctorIndex, slots: this.data.allSlots.filter(s => !doctorIndex || s.doctor === doctor),
      selected: -1, reviewing: false, chosen: null});
  },
  select(e) { this.setData({selected: +e.currentTarget.dataset.index, reviewing: false}); },
  review() {
    if (!api.guard()) return;
    const chosen = this.data.slots[this.data.selected];
    if (!chosen) { api.error(new Error('请先选择医生时段')); return; }
    if (!this.data.intent.trim()) { api.error(new Error('请填写就诊意向')); return; }
    if (this.data.amendId && !this.data.reason.trim()) { api.error(new Error('请填写改约原因')); return; }
    const clinic = this.data.clinics[this.data.clinicIndex];
    this.setData({chosen, clinicLabel: clinic.label, reviewing: true});
  },
  edit() { if (!this.data.busy) this.setData({reviewing: false}); },
  async submit() {
    if (this.data.busy || !api.guard()) return;
    if (!this.data.reviewing || !this.data.chosen) { api.error(new Error('请先核对本次预约')); return; }
    const slot = this.data.chosen;
    const payload = {班次ID: slot.班次ID, 预约时间: slot.预约时间, 预计结束时间: slot.预计结束时间,
      治疗意向: this.data.intent.trim(), 特殊需求: this.data.needs.trim()};
    if (this.data.amendId) Object.assign(payload, {预约ID: this.data.amendId, 原因: this.data.reason.trim()});
    this.setData({busy: true});
    try {
      await api.uc(this.data.amendId ? 'UC25' : 'UC24', payload);
      this.setData({amendId: null, original: null, reason: '', needs: ''});
      this.invalidate();
      wx.showToast({title: '预约已保存'});
      wx.switchTab({url: '/pages/appointments/index'});
    } catch (e) { this.setData({reviewing: false}); api.error(e); }
    finally { this.setData({busy: false}); }
  },
  cancelAmend() {
    this.setData({amendId: null, original: null, reason: '', needs: ''});
    this.invalidate();
  }
});
