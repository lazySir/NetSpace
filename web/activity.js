// Calendar rows contain no addresses, only counters and a retained snapshot reference.
export function createActivity({ui, api, workspace, context}) {
  const dialog = ui.activity, trigger = ui['activity-open'];
  const body = ui['activity-body'], status = ui['activity-status'];
  let generation = 0, key = '', span = 7;
  const signature = () => JSON.stringify(context());
  const node = (tag, label) => {
    const element = document.createElement(tag);
    if (label != null) element.textContent = label;
    return element;
  };
  function sync() {
    const state = context();
    trigger.disabled = state.disabled || !state.network;
    if (dialog.open && (trigger.disabled || signature() !== key)) dialog.close();
  }
  async function load() {
    const ticket = ++generation, current = context();
    body.hidden = true;
    status.textContent = '正在读取本地快照…';
    ui['activity-network'].textContent = current.label;
    dialog.querySelectorAll('[data-days]').forEach(button => button.setAttribute('aria-pressed',String(+button.dataset.days === span)));
    try {
      const data = await api('/api/activity?' + new URLSearchParams({networkId:current.network, days:span}), {method:'GET'});
      if (ticket !== generation || !dialog.open || key !== signature() || data.networkId !== current.network) return;
      const {days, groups} = data;
      const recorded = days.filter(day => day.scans);
      const peak = Math.max(1, ...recorded.map(day => day.devices));
      const totals = ui['activity-totals'];
      totals.replaceChildren();
      for (const [label, value] of [['有记录的天数',recorded.length + ' / ' + span],['保留快照',days.reduce((sum,d)=>sum+d.scans,0)],['变化条数',days.reduce((sum,d)=>sum+d.changes,0)],['设备峰值',recorded.length ? Math.max(...recorded.map(d=>d.devices)) : '—']]) {
        const box = node('div'); box.append(node('small',label),node('strong',value)); totals.append(box);
      }
      const bars = ui['activity-bars'], calendar = ui['activity-calendar'], caption = ui['activity-caption'];
      bars.replaceChildren(); calendar.replaceChildren();
      const describe = d => `${d.date}　${d.scans ? `${d.devices} 台设备 · ${d.scans} 份快照 · ${d.changes} 条变化` : '无保留记录'}`;
      caption.textContent = recorded.length ? describe(recorded.at(-1)) : '这段时间没有保留的快照。';
      for (const day of days) {
        const bar = node('button'), tile = node('button');
        bar.style.setProperty('--height', (day.scans ? Math.max(3, 94 * day.devices / peak) : 0) + '%');
        tile.append(node('small',day.date.slice(5).replace('-','/')),node('b',day.scans ? day.changes : '—'));
        tile.dataset.level = !day.changes ? '0' : day.changes < 3 ? '1' : '2';
        for (const button of [bar,tile]) {
          button.title = describe(day); button.setAttribute('aria-label',button.title);
          button.disabled = !day.scans;
          for (const event of ['focus','mouseenter']) button.addEventListener(event,()=> {caption.textContent = button.title;});
          button.addEventListener('click',()=>{
            if (!dialog.open || key !== signature() || !day.scanId) return;
            dialog.close(); workspace.showScan(day.scanId);
          });
        }
        bars.append(bar); calendar.append(tile);
      }
      const groupList = ui['activity-groups']; groupList.replaceChildren();
      for (const [name,count] of groups) groupList.append(node('span',`${name}  ·  ${count}`));
      if (!groups.length) groupList.textContent = '暂无分组记录';
      body.hidden = false; status.textContent = '';
    } catch (e) { if (ticket===generation && dialog.open) status.textContent = e.message + ' 请重新选择时间范围。'; }
  }
  trigger.addEventListener('click',()=>{sync(); if (!trigger.disabled) { key=signature(); dialog.showModal(); load(); }});
  ui['activity-close'].addEventListener('click',()=>dialog.close());
  dialog.addEventListener('close',()=>{if (!dialog.open) {generation++;body.hidden = true;}});
  dialog.querySelectorAll('[data-days]').forEach(button=>button.addEventListener('click',()=>{span=+button.dataset.days;load();}));
  return {sync};
}
