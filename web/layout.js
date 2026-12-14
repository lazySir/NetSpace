// Positions use stable, network-scoped record keys. Never use an IP to restore a real device.
export function createLayout(ui, read) {
  const modal = ui.layout, surface = ui['map-surface'], canvas = surface.querySelector('canvas');
  const note = ui['layout-note'], trigger = ui['layout-open'];
  const width = 900, w = 176, h = 57;
  const colors = ['#62f4ac','#83caff','#f5c785','#c9b1ff'];
  let scale = 2;
  let snapshot, items = [], areas = [], height = 0, storageKey = '', title = '';
  const clamp = (v, max) => Math.max(4, Math.min(max - 4, Math.round(v)));
  const nameOf = d => d.profile?.alias || d.hostname || d.ip;
  function sync() {
    const state = read();
    trigger.disabled = state.disabled || !state.result?.devices?.length || state.result.devices.length > 256;
    trigger.title = state.result?.devices.length > 256 ? '分组图最多支持 256 台设备' : '整份快照的平面视图';
    if (modal.open && (trigger.disabled || state.source !== snapshot.source || state.revision !== snapshot.revision ||
        state.result.networkId !== snapshot.result.networkId || state.result.scanId !== snapshot.result.scanId)) modal.close();
  }
  function frame(ctx,x,y,width,height,color) {
    ctx.beginPath(); ctx.roundRect(x,y,width,height,9); ctx.fillStyle=color; ctx.fill();
  }
  function paint() {
    const ctx = canvas.getContext('2d');
    ctx.setTransform(scale,0,0,scale,0,0);
    ctx.fillStyle='#060f0b'; ctx.fillRect(0,0,width,height);
    ctx.font='bold 15px monospace'; ctx.fillStyle='#8ffab1'; ctx.fillText('NETSPACE   /   2D',20,31);
    ctx.font='13px sans-serif'; ctx.fillStyle='#c4d6ca'; ctx.fillText(title,195,31,680);
    for (const a of areas) {
      frame(ctx,15,a.y,width-30,a.height,'#0c1c15');
      ctx.fillStyle=a.color; ctx.font='bold 14px sans-serif'; ctx.fillText(`${a.label}   /   ${a.count}`,32,a.y+25,805);
    }
    const positions = new Map(items.map(it=>[it.device.id,it]));
    ctx.strokeStyle='#53927599'; ctx.setLineDash([4,5]);
    for (const link of snapshot.result.links || []) {
      const a = positions.get(link.source), b = positions.get(link.target);
      if (!a || !b) continue;
      ctx.beginPath(); ctx.moveTo(a.x+w/2,a.y+h/2); ctx.lineTo(b.x+w/2,b.y+h/2);ctx.stroke();
    }
    ctx.setLineDash([]);
    for (const it of items) {
      const {x,y,color,device,button}=it;
      frame(ctx,x,y,w,h,color);frame(ctx,x+1,y+1,w-2,h-2,'#0a1610');
      ctx.fillStyle=color;ctx.font='bold 14px sans-serif';ctx.fillText(nameOf(device),x+14,y+23,w-28);
      ctx.fillStyle='#c1d2c8';ctx.font='13px monospace';ctx.fillText(device.ip,x+14,y+42,w-28);
      button.style.transform=`translate(${x}px,${y}px)`;
    }
  }
  function attach(it) {
    const b=it.button; b.setAttribute('aria-label',nameOf(it.device)+' '+it.device.ip+'，方向键调整位置');
    function move(x,y) {it.x=clamp(x,width-w); it.y=Math.max(46,clamp(y,height-h)); paint();note.textContent='布局已调整，点击保存可在下次打开时复用。';}
    let drag;
    b.onpointerdown=e=>{ if(e.button!==0)return; b.setPointerCapture(e.pointerId);drag={x:e.clientX-it.x,y:e.clientY-it.y}; };
    b.onpointermove=e=>{if(drag && b.hasPointerCapture(e.pointerId))move(e.clientX-drag.x,e.clientY-drag.y);};
    b.onlostpointercapture=()=>{drag=null;};
    b.onkeydown=e=>{
      const delta={ArrowLeft:[-8,0],ArrowRight:[8,0],ArrowUp:[0,-8],ArrowDown:[0,8]}[e.key];
      if(delta){e.preventDefault();move(it.x+delta[0],it.y+delta[1]);}
    };
    surface.append(b);
  }
  function arrange(restore) {
    const groups=new Map();
    let saved={};
    if (restore) {try {saved=JSON.parse(localStorage.getItem(storageKey)) || {};} catch { /* Storage disabled. */ }}
    surface.replaceChildren(canvas);items=[];areas=[];height=50;
    for (const d of snapshot.result.devices) {
      const group=d.profile?.group?.trim() || '未分组';
      if(!groups.has(group))groups.set(group,[]);
      groups.get(group).push(d);
    }
    for (const [label, devices] of groups) {
      const color=colors[areas.length%colors.length], area={label,color,count:devices.length,y:height,height:45+Math.ceil(devices.length/4)*72};
      areas.push(area);
      devices.forEach((device,i)=>{
        const key=snapshot.source==='demo' ? device.id : device.deviceKey;
        const it={device,key,color,button:document.createElement('button'),x:40+(i%4)*214,y:height+36+Math.floor(i/4)*72};
        items.push(it);attach(it);
      });
      height+=area.height+12;
    }
    for(const it of items){
      const pos=saved[it.key];
      if(Array.isArray(pos) && pos.length===2 && pos.every(Number.isFinite)) {
        it.x=clamp(pos[0],width-w);it.y=Math.max(46,clamp(pos[1],height-h));
      }
    }
    // Keep the bitmap within Chromium's texture and memory budget even with many groups.
    scale = Math.min(2, 16000 / height, Math.sqrt(22000000 / (width * height)));
    surface.style.height=height+'px';canvas.width=Math.floor(scale*width);canvas.height=Math.floor(scale*height);paint();
  }
  trigger.onclick=()=>{
    sync(); if(trigger.disabled)return;
    snapshot=read(); const {result,source}=snapshot;
    storageKey=`netspace:map:v1:${source}:${result.networkId || 'demo'}`;
    title=`${{demo:'虚构演示',current:'当前发现',history:'历史快照'}[source]}  ·  ${new Date(result.scannedAt).toLocaleString('zh-CN')}  ·  模拟位置 / 同网段关系推断`;
    ui['layout-source'].textContent='整份快照共 '+result.devices.length+' 台设备。拖动或用方向键调整，导出的图片包含地址。';
    note.textContent='布局仅保存在本机，拖动不会改变设备的档案分组。';
    arrange(true);modal.showModal();ui['layout-scroll'].scrollTo(0,0);
  };
  ui['layout-close'].onclick=()=>modal.close();
  modal.onclose=()=>{if(!modal.open){surface.replaceChildren(canvas);canvas.width=1;items=[];areas=[];snapshot=null;}};
  ui['layout-reset'].onclick=()=>{arrange(false);note.textContent='已按分组重排，点击保存后覆盖上一次布局。';};
  ui['layout-save'].onclick=()=>{
    try {localStorage.setItem(storageKey,JSON.stringify(Object.fromEntries(items.filter(i=>i.key).map(i=>[i.key,[i.x,i.y]])))); note.textContent='已保存到这台电脑。';}
    catch {note.textContent='本机存储不可用，仍可导出图片。';}
  };
  ui['layout-png'].onclick=()=>{
    const {source}=snapshot;
    canvas.toBlob(blob=>{
      if(!blob){note.textContent='图像过大，无法导出。';return;}
      const link=document.createElement('a');link.download=`netspace-${source}-${Date.now()}.png`;
      link.href=URL.createObjectURL(blob);link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    });
  };
  return {sync};
}
