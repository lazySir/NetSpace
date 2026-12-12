const EMPTY = { status: 'idle', completed: 0, total: 2, results: [], networkId: null, deviceKey: null, scanId: null, runId: null };
const STATES = new Set(['idle', 'checking', 'complete', 'cancelled', 'error']);
const FINDINGS = {
  rtsp_detected: ['观察到 RTSP 响应', '可能来自摄像头、录像机或其他流媒体设备；不能据此确认设备类型或偷拍。'],
  open_unidentified: ['端口可连接，未识别协议', '只观察到连接成功，没有确认 RTSP 或摄像头。'],
  closed: ['拒绝连接', '本次该端口拒绝连接，不代表设备没有摄像功能。'],
  no_response: ['未响应', '设备未在等待时间内响应，可能受网络或设备设置影响。'],
  unavailable: ['不可用', '本次无法完成这一端口的观察。'],
};
const validRunId = value => typeof value === 'string' && /^[a-f0-9]{32}$/.test(value);

// Inspect only server-selected current peers. Never accept arbitrary addresses or ports.
export function createCameraCheck({ ui, api, readContext, rerender }) {
  let state = { ...EMPTY }, target = null, selection = '', timer = null;
  let starting = false, cancelling = false, destroyed = false, ownRun = false;
  let taskGeneration = 0, viewGeneration = 0, error = '', resultSignature = '';
  let latestRunId = null;
  const retiredRuns = new Set(), settledRuns = new Set();
  const dialog = ui['camera-check-dialog'];
  function text(id, value) { if (ui[id].textContent !== value) ui[id].textContent = value; }
  function context() {
    const current = readContext(), result = current.result, device = current.device;
    const identity = result && device ? JSON.stringify([result.networkId, result.scanId, result.scannedAt, device.deviceKey, device.ip]) : '';
    const age = Date.now() - new Date(result?.scannedAt).getTime();
    let reason = '', expiryOnly = false;
    if (current.stopped) reason = '本机服务已停止，请重新打开程序。';
    else if (current.demo) reason = '虚构演示不能执行真实排查。';
    else if (current.historical) reason = '历史快照不能执行排查，请返回当前网络。';
    else if (current.booting || current.scanning) reason = '请等待本机连接和设备发现完成。';
    else if (current.otherChecking) reason = '其他检查正在进行，请等待本次检查结束。';
    else if (!current.current || !result?.networkId || !Number.isSafeInteger(result.scanId) || result.scanId <= 0 || !device?.deviceKey) reason = '请先发现当前网络，并选择一台其他设备。';
    else if (device.kind === 'self') reason = '请选择本机以外、你获准检查的设备。';
    else if (!Number.isFinite(age) || age < -30000 || age > 300000) { reason = '设备记录已超过 5 分钟，请重新发现后排查。'; expiryOnly = true; }
    const matches = Boolean(device?.deviceKey && result?.networkId && state.networkId === result.networkId && state.deviceKey === device.deviceKey && state.scanId === result.scanId);
    if (!reason && state.status === 'checking' && !matches) reason = '另一台设备正在排查，请等待本次结束。';
    const viewReason = expiryOnly && matches && state.status !== 'idle' ? '' : reason;
    return { ...current, identity, reason, viewReason, matches };
  }
  function close() {
    viewGeneration++; target = null; error = '';
    ui['camera-check-consent'].checked = false;
    if (dialog.open) dialog.close();
  }
  function sync() {
    if (destroyed) return;
    const current = context();
    if (current.stopped) clearTimeout(timer);
    if (current.identity !== selection) { selection = current.identity; close(); }
    if (dialog.open && (current.viewReason || target?.identity !== current.identity)) close();
    ui['camera-check-open'].disabled = Boolean(current.viewReason) || starting;
    text('camera-check-open', current.matches && state.status === 'checking' ? '查看排查进度' : current.matches && state.status !== 'idle' ? '查看本次线索' : '了解并排查');
    text('camera-check-availability', current.reason && !current.viewReason ? '可查看本次线索；开始新的排查前，请重新发现设备。' : current.reason || '手动排查这一台的流媒体线索；不会自动运行。');
    const matching = Boolean(target && target.identity === current.identity && current.matches);
    const checking = matching && state.status === 'checking';
    ui['camera-check-consent'].disabled = Boolean(current.reason) || starting || checking || cancelling || !target;
    ui['camera-check-start'].disabled = Boolean(current.reason) || !target || !ui['camera-check-consent'].checked || starting || cancelling || state.status === 'checking';
    text('camera-check-start', starting ? '正在开始…' : '开始排查这台设备');
    ui['camera-check-cancel'].disabled = !checking || !validRunId(state.runId) || starting || cancelling;
    text('camera-check-cancel', cancelling ? '正在停止…' : '停止本次排查');
    text('camera-check-error', error); ui['camera-check-error'].hidden = !error;
    const completed = matching ? Math.max(0, Math.min(2, Number(state.completed) || 0)) : 0;
    ui['camera-check-progress'].hidden = !matching || state.status === 'idle';
    ui['camera-check-progress'].value = completed;
    text('camera-check-status', starting ? '正在请求排查…' : cancelling ? '正在停止，已完成的观察会保留。' : checking ? '正在观察：' + completed + ' / 2。关闭窗口不会停止排查。'
      : matching && state.status === 'complete' ? '本次观察完成：' + completed + ' / 2。结果只是网络线索。'
        : matching && state.status === 'cancelled' ? '已停止，完成 ' + completed + ' / 2。其余端口未检查。'
          : matching && state.status === 'error' ? '本次排查未完成，请重新发现设备后再试。' : '阅读说明并勾选本次授权后，再点击开始。');
    const results = matching ? state.results.filter(item => [554, 8554].includes(item.port) && Object.hasOwn(FINDINGS, item.status)) : [];
    const detected = results.some(item => item.status === 'rtsp_detected');
    text('camera-check-meaning', detected ? '观察到流媒体协议线索，可能来自摄像头、录像机或其他媒体设备；不能确认是否为摄像头，也不能判断是否偷拍。'
      : matching && ['complete', 'cancelled', 'error'].includes(state.status) ? '本次未观察到 RTSP 协议线索，不代表没有摄像头；未完成和未响应的项目仍属未知。' : '只检查已发现且获准访问的设备。网络线索不能确认是否存在偷拍。');
    const signature = JSON.stringify(results);
    if (resultSignature === signature) return;
    resultSignature = signature; ui['camera-check-results'].replaceChildren();
    for (const port of [554, 8554]) {
      const result = results.find(item => item.port === port); if (!result) continue;
      const row = document.createElement('li'); row.dataset.result = result.status;
      const label = document.createElement('span'); label.className = 'device-check-port mono'; label.textContent = 'TCP ' + port;
      const outcome = document.createElement('strong'); outcome.textContent = FINDINGS[result.status][0];
      const explanation = document.createElement('p'); explanation.textContent = FINDINGS[result.status][1];
      row.append(label, outcome, explanation); ui['camera-check-results'].append(row);
    }
  }
  function update(value) {
    if (!value || !STATES.has(value.status)) throw new Error('排查状态暂时无法读取，请重新打开窗口。');
    const runId = validRunId(value.runId) ? value.runId : null;
    // Snapshot requests can complete out of order. A finished run stays finished,
    // and a run already replaced by a newer one cannot become current again.
    if ((runId && (retiredRuns.has(runId) || settledRuns.has(runId))) ||
        (!runId && value.status === 'idle' && latestRunId && context().matches) ||
        (runId === state.runId && value.status === 'checking' && Number(value.completed) < Number(state.completed))) {
      schedule(); return;
    }
    if (runId) {
      if (latestRunId && latestRunId !== runId) retiredRuns.add(latestRunId);
      latestRunId = runId;
      if (['complete', 'cancelled', 'error'].includes(value.status)) settledRuns.add(runId);
    }
    state = { ...EMPTY, ...value, results: Array.isArray(value.results) ? value.results.map(item => ({ port: item.port, status: item.status })) : [] };
    if (state.status !== 'checking') { ownRun = false; cancelling = false; }
    sync(); rerender(); schedule();
  }
  function schedule() {
    clearTimeout(timer);
    if (!destroyed && !cancelling && !readContext().stopped && state.status === 'checking') timer = setTimeout(poll, 450);
  }
  async function poll() {
    if (destroyed || cancelling || readContext().stopped || state.status !== 'checking') return;
    const generation = taskGeneration, runId = state.runId;
    try {
      const value = await api('/api/camera-check');
      if (!destroyed && generation === taskGeneration && runId === state.runId && !starting && !cancelling) {
        if (value.runId !== runId) { ownRun = false; update(value); } else update(value);
      }
    } catch {
      if (destroyed || generation !== taskGeneration || runId !== state.runId || cancelling) return;
      if (dialog.open) { error = '暂时无法读取进度，可关闭窗口后重新查看。'; sync(); }
      clearTimeout(timer); timer = setTimeout(poll, 2000);
    }
  }
  async function start() {
    const current = context();
    if (destroyed || starting || state.status === 'checking' || current.reason || !target || target.identity !== current.identity || !ui['camera-check-consent'].checked) return;
    const selected = { ...target }, view = viewGeneration, generation = ++taskGeneration;
    starting = true; ownRun = true; state = { ...EMPTY }; error = ''; ui['camera-check-consent'].checked = false; sync(); rerender();
    try {
      const value = await api('/api/camera-check', { method: 'POST', body: JSON.stringify({ networkId: selected.networkId, deviceKey: selected.deviceKey, scanId: selected.scanId, authorized: true }) });
      if (!destroyed && generation === taskGeneration) update(value);
    } catch {
      if (!destroyed && generation === taskGeneration) { ownRun = false; if (view === viewGeneration && target?.identity === selected.identity) error = '无法开始排查，请确认设备记录仍有效，并稍后重试。'; }
    } finally { if (!destroyed && generation === taskGeneration) { starting = false; sync(); rerender(); schedule(); } }
  }
  async function cancel() {
    const current = context();
    if (destroyed || starting || cancelling || !target || !current.matches || state.status !== 'checking' || !validRunId(state.runId)) return;
    const generation = ++taskGeneration, runId = state.runId, view = viewGeneration;
    cancelling = true; clearTimeout(timer); error = ''; sync();
    try {
      await api('/api/camera-check/cancel', { method: 'POST', body: JSON.stringify({ runId }) });
      if (!destroyed && generation === taskGeneration) {
        const value = await api('/api/camera-check');
        if (!destroyed && generation === taskGeneration) update(value);
      }
    } catch { if (!destroyed && generation === taskGeneration && view === viewGeneration) error = '未能确认停止，请重新查看本次进度。'; }
    finally { if (!destroyed && generation === taskGeneration) { cancelling = false; sync(); schedule(); } }
  }
  ui['camera-check-open'].addEventListener('click', () => {
    const current = context(); if (current.viewReason || starting || destroyed) return;
    viewGeneration++; error = ''; ui['camera-check-consent'].checked = false;
    target = { identity: current.identity, networkId: current.result.networkId, deviceKey: current.device.deviceKey, scanId: current.result.scanId };
    text('camera-check-target-name', current.device.profile?.alias || current.device.hostname || '网络设备');
    text('camera-check-target-ip', current.device.ip);
    dialog.showModal(); sync();
  });
  ui['camera-check-consent'].addEventListener('change', sync);
  ui['camera-check-start'].addEventListener('click', start);
  ui['camera-check-cancel'].addEventListener('click', cancel);
  ui['camera-check-close'].addEventListener('click', close);
  ui['camera-check-dismiss'].addEventListener('click', close);
  dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
  dialog.addEventListener('close', () => { ui['camera-check-consent'].checked = false; });
  const freshnessTimer = setInterval(sync, 1000);
  return {
    sync,
    get busy() { return starting || state.status === 'checking'; },
    observe(value) { if (!ownRun && !starting && value) { try { update(value); } catch {} } },
    destroy() { destroyed = true; taskGeneration++; close(); clearTimeout(timer); clearInterval(freshnessTimer); },
  };
}
