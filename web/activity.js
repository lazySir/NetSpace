import { clearBrief, renderBrief, sampleActivity } from './brief.js';
import { openDayDetails } from './day-details.js';

export function createActivity({ui, api, workspace, context, onTimeline}) {
  const dialog = ui.activity, trigger = ui['activity-open'];
  const body = ui['activity-body'], status = ui['activity-status'], brief = ui['activity-brief'];
  const end = ui['activity-end'], last = ui['activity-last'];
  const views = [ui['activity-brief-tab'],ui['activity-calendar-tab']];
  let requestedEnd = '';
  let generation = 0, key = '', span = 7, calendarOpen = false, loaded = null;
  const signature = () => JSON.stringify(context());
  const node = (tag, label) => {
    const element = document.createElement(tag);
    if (label != null) element.textContent = label;
    return element;
  };
  function sync() {
    const state = context();
    trigger.disabled = state.disabled || (!state.sample && !state.network);
    if (dialog.open && (trigger.disabled || signature() !== key)) dialog.close();
  }
  function replay(day) {
    if (!dialog.open || key !== signature() || context().sample || !day?.scanId) return;
    dialog.close();
    workspace.showScan(day.scanId);
  }
  function details(day) {
    const current = context();
    const active = () => dialog.open && key === signature() && loaded?.days.includes(day);
    if (!active() || !day?.scans) return;
    const networkId = current.network;
    openDayDetails({owner:dialog, day, networkId, sample:current.sample, active,
      readPage: (kind, before, limit, search) => {
        const query = new URLSearchParams({networkId, date:day.date, limit});
        if (kind) query.set('kind', kind);
        if (search) query.set('q', search);
        if (before) query.set('before', before);
        return api('/api/activity-day?' + query, {method:'GET'});
      },
      onTimeline: event => onTimeline(networkId,event),
      onSnapshot: event => replay(event),
    });
  }
  function renderCalendar(data) {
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
        button.addEventListener('click',()=>replay(day));
      }
      bars.append(bar); calendar.append(tile);
    }
    const groupList = ui['activity-groups']; groupList.replaceChildren();
    for (const [name,count] of groups) groupList.append(node('span',`${name}  ·  ${count}`));
    if (!groups.length) groupList.textContent = '暂无分组记录';
  }
  function showView(calendar) {
    calendarOpen = calendar && !context().sample;
    views.forEach((button,i) => button.setAttribute('aria-pressed',String(i === Number(calendarOpen))));
    body.hidden = !loaded || !calendarOpen;
    brief.hidden = !loaded || calendarOpen;
  }
  function clear() {
    loaded = null;
    last.hidden = true;
    last.textContent = '';
    clearBrief(brief);
    body.hidden = brief.hidden = true;
    for (const id of ['totals','bars','caption','calendar','groups']) ui['activity-'+id].replaceChildren();
  }
  async function load() {
    const ticket = ++generation, current = context();
    clear();
    showView(calendarOpen);
    status.textContent = '正在读取本地快照…';
    ui['activity-network'].textContent = current.label;
    views[1].hidden = current.sample;
    ui['activity-period'].hidden = current.sample;
    ui['activity-earlier'].disabled = ui['activity-later'].disabled = true;
    dialog.querySelectorAll('[data-days]').forEach(button => button.setAttribute('aria-pressed',String(+button.dataset.days === span)));
    try {
      const query = new URLSearchParams({networkId:current.network, days:span});
      if (requestedEnd) query.set('end', requestedEnd);
      const data = current.sample ? sampleActivity(span) : await api('/api/activity?' + query, {method:'GET'});
      if (ticket !== generation || !dialog.open || key !== signature()) return;
      if (!current.sample && data.networkId !== current.network) throw new Error('所选网络已变化。');
      if (data.days.length !== span || (requestedEnd && data.days.at(-1).date !== requestedEnd)) {
        throw new Error('返回的日期与所选范围不匹配。');
      }
      renderBrief(brief, data, {sample:current.sample, onDetails:i => details(data.days[i]),
        onReplay:current.sample ? null : i => replay(data.days[i])});
      if (!current.sample) {
        end.value = data.days.at(-1).date;
        end.max = data.today;
        ui['activity-earlier'].disabled = data.previousDays.at(-1).date < end.min;
        ui['activity-later'].disabled = end.value >= end.max;
        if (!data.days.some(d => d.scans) && data.lastRecorded) {
          last.textContent = `跳到最近一次记录 · ${data.lastRecorded}`;
          last.hidden = false;
        }
        renderCalendar(data);
      }
      loaded = data;
      showView(calendarOpen);
      status.textContent = '';
    } catch (e) {
      if (ticket===generation && dialog.open) {
        clear();
        status.textContent = e.message + ' 请重新选择时间范围。';
      }
    }
  }
  function selectEnd(date) {
    if (context().sample) return;
    requestedEnd = date;
    end.value = date;
    load();
  }
  end.addEventListener('change', () => {
    if (end.validity.valid) selectEnd(end.value);
    else end.value = loaded?.days.at(-1).date ?? requestedEnd;
  });
  ui['activity-earlier'].onclick = () => {
    if (loaded) selectEnd(loaded.previousDays.at(-1).date);
  };
  ui['activity-later'].onclick = () => {
    if (!loaded) return;
    // Arithmetic on calendar dates must not lose an hour across daylight savings.
    const next = new Date(loaded.days.at(-1).date + 'T00:00:00Z');
    next.setUTCDate(next.getUTCDate() + span);
    const target = next.toISOString().slice(0,10);
    selectEnd(target > loaded.today ? '' : target);
  };
  ui['activity-today'].onclick = () => selectEnd('');
  last.onclick = () => { if (loaded?.lastRecorded) selectEnd(loaded.lastRecorded); };
  trigger.addEventListener('click',()=>{
    sync();
    if (trigger.disabled) return;
    key = signature();
    calendarOpen = false;
    requestedEnd = end.value = '';
    span = 7;
    dialog.showModal();
    dialog.scrollTop = 0;
    load();
  });
  views.forEach((button,i) => button.addEventListener('click',()=>showView(i===1)));
  ui['activity-close'].addEventListener('click',()=>dialog.close());
  dialog.addEventListener('close',()=>{
    if (dialog.open) return;
    generation++;
    clear();
    ui['activity-network'].textContent = '';
  });
  dialog.querySelectorAll('[data-days]').forEach(button=>button.addEventListener('click',()=>{span=+button.dataset.days;load();}));
  return {sync};
}
