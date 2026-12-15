// Opened on demand. Real event rows never enter the statistics or sharing model.
const PAGE = 50;
const kinds = {new:'首次出现', returned:'再次出现', ip_changed:'地址变化', not_seen:'本次未见'};
const positive = n => Number.isSafeInteger(n) && n > 0;
const count = n => Number.isSafeInteger(n) && n >= 0;

function element(tag, css, label) {
  const el = document.createElement(tag);
  if (css) el.className = css;
  if (label != null) el.textContent = label;
  return el;
}
function button(label, key, handler) {
  const el = element('button', 'nb-action', label);
  el.type = 'button';
  el.dataset[key] = '';
  el.onclick = handler;
  return el;
}

function example(day, kind, search) {
  const names = ['工作室平板','移动终端','客厅音箱','绘图电脑','共享打印机','会议室电视','存储节点'];
  const counts = {new:0, returned:0, ip_changed:0, not_seen:0};
  const events = day.sampleKinds.map((value,i) => {
    const group = Math.floor(i * day.scans / day.changes);
    const hour = String(20 - 3*group).padStart(2,'0');
    counts[value]++;
    return {id:day.changes-i, name:names[i], kind:value, occurredAt:`${day.date}T${hour}:15:00`,
      ip:`192.0.2.${31+i}`, previousIp:value === 'ip_changed' ? `192.0.2.${61+i}` : null};
  });
  const subset = events.filter(row => (!kind || row.kind === kind) && (!search ||
    [row.name,row.ip,row.previousIp].some(text=>text?.toLowerCase().includes(search.toLowerCase()))));
  return {date:day.date, scans:day.scans, changes:day.changes, missing:0, kinds:counts, kind,
    events:subset, matches:subset.length, nextBefore:null};
}

export function validateDayPage(data, {networkId, date, kind, before, sample}) {
  const invalid = () => { throw new Error('日期或明细与所选记录不符，请返回简报后重新打开。'); };
  if (!data || data.date !== date || data.kind !== kind || (!sample && data.networkId !== networkId) ||
      ![data.scans,data.changes,data.missing,data.matches].every(count) || !Array.isArray(data.events) || data.events.length > PAGE) invalid();
  if (!sample && (data.scans ? !positive(data.lastScanId) : data.lastScanId !== null)) invalid();
  const totals = Object.keys(kinds).map(key => data.kinds?.[key]);
  if (!totals.every(count) || totals.reduce((sum,n)=>sum+n,data.missing) !== data.changes) invalid();
  if (data.matches > (kind ? data.kinds[kind] : data.changes - data.missing) || data.events.length > data.matches) invalid();
  let last = before ?? Infinity;
  for (const row of data.events) {
    if (!row || !positive(row.id) || row.id >= last || !Object.hasOwn(kinds,row.kind) || (kind && row.kind !== kind) ||
        (!sample && (row.networkId !== networkId || !positive(row.scanId) || !/^[a-f0-9]{32}$/.test(row.deviceKey)))) invalid();
    last = row.id;
  }
  if (data.nextBefore !== null && (!data.events.length || data.nextBefore !== last)) invalid();
}

export function openDayDetails({owner, day, networkId, sample=false, active=()=>owner.open, readPage, onTimeline, onSnapshot}) {
  if (!owner.open || !active() || owner.querySelector('#day-details')) return;
  const dialog = element('dialog', 'nb-day-dialog');
  dialog.id = 'day-details';
  dialog.setAttribute('aria-labelledby','day-title');
  const heading = element('div','nd-heading');
  const title = element('h3','','当天明细');
  title.id = 'day-title';
  const date = element('time','',day.date);
  date.dateTime = day.date;
  date.dataset.date = '';
  const back = button('返回简报','back',()=>dialog.close());
  heading.append(title,date,back);
  const summary = element('div','nd-summary');
  const filters = element('div','nd-filters');
  filters.setAttribute('role','group');
  filters.setAttribute('aria-label','按变化类型筛选');
  const search = element('input','nd-search');
  search.type = 'search';
  search.maxLength = 120;
  search.placeholder = '搜索当天的设备名称、原地址或新地址';
  search.setAttribute('aria-label', search.placeholder);
  search.autocomplete = 'off';
  search.spellcheck = false;
  const note = element('div','nd-note');
  const list = element('ol','nd-list');
  const status = element('div','nd-status');
  status.setAttribute('role','status');
  const more = button('加载更早记录','more',()=>load(next));
  const retry = button('重试','retry',()=>load(next));
  const footer = element('div','nd-footer');
  footer.append(status,more,retry);
  const privacy = element('div','nd-privacy',sample ? '虚构示例 · 仅供试用，未读取本机记录。' :
    '仅查看本机记录，不会标记为已读。名称和地址来自当时的记录，本次未见不代表离线。');
  dialog.append(heading,summary,filters,search,note,list,footer,privacy);
  owner.append(dialog);
  let kind = null, next = null, ticket = 0, timer, revision;
  const live = () => dialog.open && active();
  const dismiss = () => dialog.close();
  owner.addEventListener('close',dismiss);
  search.addEventListener('input', event => {
    ticket++;
    clearTimeout(timer);
    list.replaceChildren();
    more.hidden = retry.hidden = true;
    status.textContent = '正在筛选…';
    if (!event.isComposing) timer = setTimeout(() => load(null),180);
  });
  search.addEventListener('compositionend',()=>{
    clearTimeout(timer);
    timer = setTimeout(() => load(null),180);
  });
  dialog.addEventListener('close',()=>{
    ticket++;
    clearTimeout(timer);
    owner.removeEventListener('close',dismiss);
    dialog.remove();
  },{once:true});
  for (const [key,label] of [['','全部'], ...Object.entries(kinds)]) {
    const filter = button(label,'filter',()=>{
      if (!live() || key === (kind || '')) return;
      kind = key || null;
      load(null);
    });
    filter.dataset.filter = key;
    filters.append(filter);
  }
  function row(event) {
    const item = element('li','nd-event');
    item.dataset.eventId = event.id;
    item.dataset.kind = event.kind;
    const stamp = new Date(event.occurredAt);
    const time = Number.isFinite(stamp.getTime()) ? stamp.toLocaleTimeString('zh-CN',{hour12:false}) : '未记录时间';
    const identity = element('div','nd-identity');
    const ip = event.ip || '未记录地址';
    const change = event.kind === 'ip_changed' ? `${event.previousIp || '未记录地址'} → ${ip}` : ip;
    identity.append(element('strong','',event.name || '未命名设备'),element('span','nd-address',change));
    item.append(element('time','',time),element('span','nd-kind',kinds[event.kind]),identity);
    if (!sample) {
      const actions = element('div','nd-actions');
      actions.append(button('设备时间线','timeline',()=>{ if (live()) onTimeline(event); }),
        button('当时快照','snapshot',()=>{
          if (!live()) return;
          dialog.close();
          onSnapshot(event);
        }));
      item.append(actions);
    }
    return item;
  }
  async function load(before) {
    clearTimeout(timer);
    if (!live()) return;
    const query = search.value.trim();
    const request = ++ticket;
    const current = () => request === ticket && live();
    if (!before) {
      next = null;
      list.replaceChildren();
    }
    for (const filter of filters.children) filter.setAttribute('aria-pressed',String(filter.dataset.filter === (kind || '')));
    retry.hidden = more.hidden = true;
    retry.textContent = '重试';
    status.textContent = '正在读取当天记录…';
    list.setAttribute('aria-busy','true');
    try {
      const data = sample ? example(day,kind,query) : await readPage(kind,before,PAGE,query);
      if (!current()) return;
      validateDayPage(data,{networkId,date:day.date,kind,before,sample});
      // Appends can replace old scans at the retention limit without changing any totals.
      const version = [data.lastScanId,data.scans,data.changes,data.missing,data.matches].join('/');
      if (before && version !== revision) {
        next = null;
        list.replaceChildren();
        status.textContent = '翻页时当天记录已更新，请重新加载。已保留搜索和筛选条件。';
        retry.textContent = '重新加载';
        retry.hidden = false;
        retry.focus();
        return;
      }
      revision = version;
      const retained = data.changes - data.missing;
      const total = data.matches;
      summary.textContent = `${sample ? '虚构示例  ·  ' : ''}${data.scans} 份快照  ·  ${data.changes} 条变化  ·  ${retained} 条可查看`;
      note.textContent = !data.scans ? '当天没有保留的快照。' : !data.changes ? '当天有记录，没有变化。' :
        data.missing ? `${data.missing} 条明细已不在保留范围内。简报仍按快照中的总数统计。` : '';
      if (data.scans !== day.scans || data.changes !== day.changes) note.textContent += ' 记录已更新，请重新打开简报获取最新统计。';
      search.hidden = filters.hidden = !retained;
      for (const filter of filters.children) {
        const key = filter.dataset.filter;
        const amount = key ? data.kinds[key] : retained;
        filter.disabled = !amount;
        filter.textContent = `${kinds[key] || '全部'}  ${amount}`;
      }
      const added = data.events.map(row);
      list.append(...added);
      next = data.nextBefore;
      status.textContent = !retained ? '' : !total ? '没有匹配的变化，请更换关键词或类型。' :
        `已显示 ${list.children.length} / ${total} 条 · 最近保存的记录在前`;
      more.hidden = next === null;
      if (before && added.length) {
        added[0].tabIndex = -1;
        added[0].focus({preventScroll:true});
        added[0].scrollIntoView({block:'nearest'});
      }
    } catch (error) {
      if (!current()) return;
      status.textContent = '读取失败。' + error.message;
      retry.hidden = false;
    } finally {
      if (current()) list.setAttribute('aria-busy','false');
    }
  }
  filters.hidden = search.hidden = true;
  dialog.showModal();
  load(null);
}
