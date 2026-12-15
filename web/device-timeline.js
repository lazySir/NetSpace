const PAGE_SIZE = 50;
const validIdentity = value => typeof value === 'string' && /^[a-f0-9]{32}$/.test(value);
const validId = value => Number.isSafeInteger(value) && value > 0;
const KIND_LABELS = { new: '新增设备记录', returned: '再次发现', not_seen: '本次未见', ip_changed: 'IP 地址变化' };

// This view only reads local saved records. It never turns an archive into a scan target.
export function createDeviceTimeline({ ui, api, readContext }) {
  const dialog = ui['device-timeline-dialog'];
  let target = null, device = null, events = [], nextBefore = null, generation = 0;
  let loading = false, error = '', destroyed = false, originContext = '', dataRevision = null;
  let returnFocus = null;

  function context() { return readContext() || {}; }
  function unavailable(current = context()) { return destroyed || current.booting || current.stopped || current.demo; }
  function contextKey(current = context()) {
    return JSON.stringify([current.result?.networkId || '', current.result?.scanId ?? null,
      current.result?.interface?.id ?? null, current.device?.deviceKey || '', Boolean(current.historical)]);
  }
  function node(tag, className, value) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (value != null) element.textContent = value;
    return element;
  }
  function stamp(value) {
    const date = new Date(value);
    return value && Number.isFinite(date.getTime()) ? date.toLocaleString('zh-CN', {
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
    }) : '未记录';
  }
  function currentRequest(request) {
    return request === generation && dialog.open && target && !unavailable() && originContext === contextKey();
  }
  function clear() {
    generation++; target = null; device = null; events = []; nextBefore = null; loading = false; error = '';
    ui['timeline-target-name'].textContent = '';
    for (const id of ['timeline-target-ip', 'timeline-target-mac', 'timeline-first-seen', 'timeline-last-seen', 'timeline-presence']) ui[id].textContent = '—';
    render();
  }
  function close() {
    clear();
    if (dialog.open) dialog.close();
  }
  function eventCard(event) {
    const item = node('li', 'timeline-event'); item.dataset.eventId = event.id; item.dataset.eventKind = event.kind;
    const heading = node('div', 'timeline-event-heading');
    const selected = event.id === target?.anchor;
    if (selected) item.setAttribute('aria-current','true');
    heading.append(node('strong', '', (selected ? '所选变化 · ' : '') + KIND_LABELS[event.kind]));
    const time = node('time', '', stamp(event.occurredAt));
    if (typeof event.occurredAt === 'string') time.dateTime = event.occurredAt;
    heading.append(time); item.append(heading);
    item.append(node('p', 'timeline-event-address mono', event.kind === 'ip_changed'
      ? (event.previousIp || '未记录地址') + ' → ' + (event.ip || '未记录地址') : event.ip || '未记录地址'));
    const meanings = {
      new: '与前一次发现相比，新增加了这条设备记录。',
      returned: '前一次没有记录到，这次再次发现；不代表持续在线。',
      not_seen: '这次发现没有记录到该设备，不等于已确认离线。',
      ip_changed: '同一设备记录的地址发生变化；按本机保存的稳定标识关联。',
    };
    item.append(node('p', 'timeline-event-meaning', meanings[event.kind]));
    return item;
  }
  function render() {
    ui['timeline-refresh'].textContent = target?.anchor ? '查看最新记录' : '刷新本地记录';
    ui['timeline-refresh'].disabled = unavailable() || loading || !target;
    ui['timeline-more'].disabled = unavailable() || loading || !target;
    ui['timeline-more'].hidden = nextBefore === null;
    ui['timeline-more'].textContent = loading && events.length ? '正在读取…' : '加载更早记录';
    ui['timeline-list'].setAttribute('aria-busy', String(loading));
    ui['timeline-list'].replaceChildren(...events.map(eventCard));
    ui['timeline-error'].textContent = error; ui['timeline-error'].hidden = !error;
    ui['timeline-empty'].hidden = loading || Boolean(events.length) || Boolean(error) || !device;
    ui['timeline-summary'].textContent = loading ? events.length ? '正在读取更早的本地变化记录…' : '正在读取这台设备的本地档案与变化记录…'
      : error ? '读取未完成，请重新打开或查看最新记录。'
        : target?.anchor ? '从所选变化往前查看 · 已显示 ' + events.length + ' 条记录'
        : device ? '已显示 ' + events.length + ' 条变化记录 · 从新到旧' + (nextBefore === null ? ' · 已到现有记录末尾' : '') : '';
    if (!device) return;
    ui['timeline-target-name'].textContent = device.profile?.alias || device.hostname || '网络设备';
    ui['timeline-target-ip'].textContent = device.ip || '未记录地址';
    ui['timeline-target-mac'].textContent = device.mac || '未解析';
    ui['timeline-first-seen'].textContent = stamp(device.firstSeen);
    ui['timeline-last-seen'].textContent = stamp(device.lastSeen);
    ui['timeline-presence'].textContent = device.present === false ? '最近一次未见' : device.present === true ? '最近一次有记录' : '最近发现状态未记录';
    ui['timeline-presence'].dataset.presence = device.present === false ? 'missing' : 'recorded';
  }
  function validate(data, before) {
    if (!data || data.networkId !== target.networkId || data.deviceKey !== target.deviceKey ||
        !data.device || data.device.deviceKey !== target.deviceKey || !Array.isArray(data.events) || data.events.length > PAGE_SIZE ||
        !(data.nextBefore === null || validId(data.nextBefore))) throw new Error('本机时间线格式无法识别，请刷新后重试。');
    let previous = before ?? Infinity;
    for (const event of data.events) {
      if (!event || !validId(event.id) || event.id >= previous || event.networkId !== target.networkId ||
          event.deviceKey !== target.deviceKey || !Object.hasOwn(KIND_LABELS, event.kind))
        throw new Error('本机变化记录格式无法识别，请刷新后重试。');
      previous = event.id;
    }
    if (data.nextBefore !== null && (!data.events.length || data.nextBefore !== previous))
      throw new Error('本机分页记录格式无法识别，请刷新后重试。');
  }
  async function load(earlier = false) {
    if (loading || !target || unavailable()) return;
    // The cursor is exclusive, so the chosen change becomes the first item even
    // if hundreds of updates have arrived since that day.
    const before = earlier ? nextBefore : target.anchor ? target.anchor + 1 : null;
    if (earlier && before === null) return;
    const request = ++generation; error = ''; loading = true;
    if (!earlier) { events = []; nextBefore = null; device = null; }
    render();
    let path = '/api/device-timeline?networkId=' + encodeURIComponent(target.networkId) + '&deviceKey=' + encodeURIComponent(target.deviceKey) + '&limit=' + PAGE_SIZE;
    if (before !== null) path += '&before=' + before;
    try {
      // Every view owns its read, even if an older opening is still waiting.
      const data = await api(path, { method: 'GET' });
      if (!currentRequest(request)) return;
      validate(data, before);
      if (!earlier && target.anchor && data.events[0]?.id !== target.anchor)
        throw new Error('所选变化已不在保留范围内。');
      device = data.device;
      events = earlier ? events.concat(data.events) : data.events;
      nextBefore = data.nextBefore;
    } catch (failure) {
      if (currentRequest(request)) error = '读取设备时间线失败：' + failure.message;
    } finally {
      if (currentRequest(request)) {
        loading = false;
        render();
        if (!earlier && target.anchor && !error)
          ui['timeline-list'].firstElementChild?.scrollIntoView({block:'nearest'});
      }
    }
  }
  function openRecord(networkId, record, anchor = null) {
    if (unavailable() || !validIdentity(networkId) || !validIdentity(record?.deviceKey)) return;
    if (anchor !== null && (!validId(anchor) || !validId(anchor+1))) return;
    clear(); target = { networkId, deviceKey: record.deviceKey, anchor }; originContext = contextKey();
    returnFocus = document.activeElement;
    ui['timeline-target-name'].textContent = '正在读取档案…';
    for (const id of ['timeline-target-ip', 'timeline-target-mac', 'timeline-first-seen', 'timeline-last-seen', 'timeline-presence']) ui[id].textContent = '—';
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0; load();
  }
  function sync() {
    const current = context();
    let reason = '';
    if (current.stopped) reason = '本机服务已停止，重新打开程序后可读取记录。';
    else if (current.demo) reason = '演示设备为虚构数据，不读取真实设备历史。';
    else if (current.booting) reason = '正在连接本机服务，请稍候。';
    else if (!validIdentity(current.result?.networkId) || !validIdentity(current.device?.deviceKey)) reason = '请先选择一台已保存的设备。';
    ui['device-timeline-open'].disabled = destroyed || Boolean(reason);
    ui['device-timeline-availability'].textContent = reason || (current.historical
      ? '读取这台设备最新的本机档案与变化记录，非当前快照当时的时间线。' : '只读取本机历史，不重新发现设备，也不改变提醒状态。');
    if (dialog.open && (unavailable(current) || contextKey(current) !== originContext)) close();
  }
  ui['device-timeline-open'].addEventListener('click', () => {
    const current = context(); openRecord(current.result?.networkId, current.device);
  });
  ui['timeline-refresh'].addEventListener('click', () => {
    if (target) target.anchor = null;
    load();
  });
  ui['timeline-more'].addEventListener('click', () => load(true));
  ui['timeline-close'].addEventListener('click', close);
  ui['timeline-dismiss'].addEventListener('click', close);
  dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
  dialog.addEventListener('close', () => {
    // A close event can arrive after the user has already reopened the dialog.
    if (dialog.open) return;
    clear();
    if (returnFocus?.isConnected && !returnFocus.disabled && returnFocus.getClientRects().length) returnFocus.focus();
    returnFocus = null;
  });
  return {
    openRecord, sync,
    observe(state) {
      const revision = Number.isSafeInteger(state?.dataRevision) && state.dataRevision >= 0 ? state.dataRevision : 0;
      const changed = dataRevision !== null && revision !== dataRevision; dataRevision = revision;
      if (changed) close();
      sync();
    },
    destroy() { destroyed = true; close(); sync(); },
  };
}
