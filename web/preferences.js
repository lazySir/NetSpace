// Only translate authored labels. Device names, notes, addresses and server messages are never rewritten.
const english = {
  '先用虚构设备试一试':'Explore a sample network',
  '演示只用内置数据。退出后，手动选择网卡并点击“发现设备”。':'The demo uses sample data. Exit, select an adapter and click Discover when ready.',
  '选中节点，查看设备详情':'Select a node to see details',
  '打开分组图，拖动设备并保存布局':'Move devices and save the 2D layout',
  '回到真实网络后，为设备添加备注':'Add notes when back on your own network',
  '进入演示':'Try demo','跳过引导':'Skip guide','重看新手引导':'Show quick start','关于 NetSpace':'About NetSpace',
  '手动检查时仅向 GitHub 查询版本，不发送设备档案，也不会自动安装。':'A manual check contacts GitHub for the release version. No profiles are sent or updates installed.',
  '检查更新':'Check for updates','打开发布页':'View releases',
  '局域网视界':'Network atlas','选择网络适配器':'Network adapter','偏好设置':'Preferences','2D 分组图':'2D layout','变化看板':'Trends',
  '变化简报':'Summary','趋势与日历':'Calendar','截至':'Until','今天':'Today',
  '你的网络，尽在视界。':'Your network at a glance','发现身边的设备，探索它们的网络关系。':'Explore devices and their connections on this computer.',
  '本机运行':'Local','演示模式':'Demo','当前为演示模式':'Demo mode','以下设备均为虚构数据，不代表当前局域网。':'Fictional devices only.',
  '返回真实网络':'Exit demo','正在回看历史快照':'Snapshot replay','返回当前网络 →':'Back to current →','定时发现':'Schedule',
  '每 1 分钟':'Every minute','每 5 分钟':'Every 5 min','每 10 分钟':'Every 10 min','开始定时':'Start timer','停止定时':'Stop timer',
  '设备':'Devices','历史':'History','变化':'Events','发现设备':'Discover','正在发现…':'Discovering…','设备列表':'Device list','设备详情':'Details',
  '已发现设备':'Devices','已确认在线':'Confirmed online','当前发现范围':'Scope','最近一次发现':'Last seen','台设备':'devices','本次发现':'This snapshot',
  '查看已保存设备':'Saved devices','找回曾发现的设备和备注。':'Find devices and notes.','待复核':'Review','全部发现状态':'All states',
  '全部分组':'All groups','未分组':'No group','设备 / IP 地址':'Device / IP','网络空间':'Topology','查看设备与发现信息。':'to view its details.',
  '选择一个设备':'Select a device','点击空间中的节点或左侧列表，':'Select a node or list entry','先看虚构演示':'Try a demo','等待你开始发现':'Ready to begin',
  '设备档案':'Device profile','仅保存在本机':'Local only','备注名称':'Alias','分组':'Group','分类':'Category','图标':'Icon','标签':'Tags','备注':'Notes',
  'IP 地址':'IP address','MAC 地址':'MAC address','主机名称':'Host name','所属网段':'Network','地址解析耗时':'Resolution time',
  '已认识':'Known','忽略提醒':'Mute','保存档案':'Save profile','自动':'Auto','电脑':'Desktop','笔记本':'Laptop','手机':'Phone','平板':'Tablet','电视':'TV','存储':'Storage','打印机':'Printer','路由器':'Router',
  '设备活动时间线':'Device timeline','发现依据':'Observations','变化日历':'Event calendar','本机保存':'Local','发现历史':'Snapshots','网络变化':'Changes',
  '关闭':'Close','主题':'Theme','工作区布局':'Workspace','专注拓扑':'Focus on topology','松林绿':'Forest','琥珀色':'Amber','深海蓝':'Ocean','标准':'Standard',
  '主界面语言':'Main interface','键盘快捷键':'Keyboard shortcuts','打开偏好设置':'Open preferences','切换动态效果':'Toggle motion','重置视角':'Reset view',
  '搜索设备':'Find device','检查备份':'Check backup','导出 JSON':'Export JSON','导出 CSV':'Export CSV','备份本地数据':'Back up','清理本地网络数据':'Clear network data','停止服务':'Stop service',
  '设备 / IP':'Device / IP','动态视图':'Motion on','静止省电':'Still','已停止':'Stopped','服务已停止':'Stopped','选择备份文件':'Select backup',
  '备份恢复预览':'Backup preview','模拟空间 · 真实设备':'Simulated layout','拖动旋转 · 滚轮缩放 · 点击设备查看':'Drag to rotate · Scroll to zoom · Click a device',
  '网络变化看板':'Network trends','设备分组图':'Device groups','返回 3D':'Back to 3D','按分组重排':'Group devices','保存布局':'Save layout','导出高清 PNG':'Export PNG',
  '最新一次发现':'Latest snapshot','提醒已开启':'Alerts on','提醒已静音':'Muted','启动定时':'Start timer','尚未开启':'Off','启用桌面提醒':'Desktop alerts',
  '当前设备分组':'Current groups','按最近一次记录，不随截止日期切换':'Latest record, independent of end date','每日设备数':'Daily device count','当天最后一份快照':'End-of-day snapshot',
  '7 天':'7 days','30 天':'30 days','记录所属网络':'Saved network','清理本地数据':'Clear data','连线为同网段关系推断':'Inferred connections',
};
const dynamicIds = ['scan-button-text','monitor-toggle','monitor-status','mute-toggle','desktop-notifications-toggle','scene-motion-status','scene-empty-title','scene-hint','profile-save','backup-button'];
export function createPreferences(ui) {
  const modal=ui.preferences, root=document.documentElement, key='netspace:preferences:1';
  const options={theme:'forest',density:'normal',language:'zh-CN'};
  const staticText=[];
  const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
  for (let text=walker.nextNode();text;text=walker.nextNode()) {
    if(!Object.hasOwn(english,text.data.trim()) || dynamicIds.includes(text.parentElement?.id))continue;
    staticText.push([text,text.data]);
  }
  const reverse=new Map(Object.entries(english).map(([zh,en])=>[en,zh]));
  function refresh() {
    for(const id of dynamicIds) {
      const target=ui[id], label=target.textContent;
      const next=options.language==='en' ? english[label] : reverse.get(label);
      if (typeof next==='string' && next!==label) target.textContent=next;
    }
  }
  function apply(store) {
    root.dataset.theme=options.theme;root.dataset.density=options.density;root.lang=options.language;
    const en=options.language==='en';
    for(const [text,zh] of staticText) if (text.isConnected) text.data=en ? zh.replace(zh.trim(),english[zh.trim()]) : zh;
    ui['device-search'].placeholder=en?'Name, tag or address':'搜索名称、标签或地址';
    ui['preferences-state'].textContent=en?'Saved locally. Some dialogs and messages remain in Chinese.':'偏好保存在本机。切换语言后部分弹窗和详细提示仍为中文。';
    if(store)try {localStorage.setItem(key,JSON.stringify(options));}catch{ui['preferences-state'].textContent=en?'Session only':'存储不可用，仅本次有效。';}
    refresh();
  }
  let saved={};try{saved=JSON.parse(localStorage.getItem(key)) || {};}catch{}
  for(const name of Object.keys(options)) {
    const field=ui['pref-'+name];
    if([...field.options].some(o=>o.value===saved[name]))options[name]=saved[name];
    field.value=options[name];field.onchange=()=>{options[name]=field.value;apply(true);};
  }
  ui['preferences-open'].onclick=()=>modal.showModal();ui['preferences-close'].onclick=()=>modal.close();
  document.addEventListener('keydown',event=>{
    if(event.repeat || event.isComposing || event.ctrlKey || event.metaKey || event.shiftKey || document.querySelector('dialog[open]') ||
        event.target.closest('input,textarea,select,[contenteditable]'))return;
    if(event.altKey) {
      const id={Comma:'preferences-open',KeyM:'rotate-button',KeyR:'reset-button'}[event.code];
      if(id){event.preventDefault();ui[id].click();}
    } else if(event.key==='/') {event.preventDefault();ui['tab-devices'].click();ui['device-search'].focus();}
  });
  const updates=new MutationObserver(refresh);
  for(const id of dynamicIds)updates.observe(ui[id],{childList:true});
  apply(false);
  return {refresh};
}
