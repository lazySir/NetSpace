// Allow-list dates and counters before rendering or sharing. Network labels,
// group names, device records and snapshot keys stay outside the report.
const categories = [
  ['new', '首次出现', '#57dba0'], ['returned', '再次出现', '#69b8ed'],
  ['ip_changed', '地址变化', '#c2a0fb'], ['not_seen', '本次未见', '#f5bc69'],
  ['other', '明细缺失', '#9daaa6'],
];
const shortDate = date => date.slice(5).replace('-', '/');
function counter(number) {
  if (!Number.isSafeInteger(number) || number < 0) throw new Error('统计数字无效。');
  return number;
}
function period(records) {
  const days = records.map(({date, devices, scans, changes}) => {
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('记录日期无效。');
    return {date, scans:counter(scans), devices:scans ? counter(devices) : null, changes:scans ? counter(changes) : null};
  });
  const seen = days.filter(d => d.scans);
  return {
    days, count:seen.length, start:days[0].date, end:days.at(-1).date,
    scans:seen.reduce((sum, d) => sum + d.scans, 0),
    changes:seen.length ? seen.reduce((sum, d) => sum + d.changes, 0) : null,
    peak:seen.length ? Math.max(...seen.map(d => d.devices)) : null,
  };
}

export function makeBrief({days, previousDays, changeKinds}, sample = false) {
  const span = days.length;
  if (![7,30].includes(span) || previousDays.length !== span) throw new Error('日期范围不匹配。');
  const current = period(days), previous = period(previousDays);
  const kinds = categories.map(([key, label, color]) => ({label, color, value:counter(changeKinds[key] ?? 0)}));
  if (kinds.reduce((sum, k) => sum + k.value, 0) !== (current.changes ?? 0)) throw new Error('变化明细与总数不符。');
  const delta = current.count === span && previous.count === span ? current.changes - previous.changes : null;
  let highlight = -1;
  current.days.forEach((day, i) => {
    if (day.scans && (highlight < 0 || day.changes >= current.days[highlight].changes)) highlight = i;
  });
  return {span, current, previous, delta, kinds, highlight, sample:sample === true};
}

function comparison({current, previous, delta}) {
  if (!current.count) return '本期无记录';
  if (!previous.count) return '上期无记录';
  if (delta === null) return '记录不全，暂不比较增减';
  if (delta === 0) return '与上期持平';
  return `较上期${delta > 0 ? '多' : '少'} ${Math.abs(delta)} 条`;
}
const coverage = (p, span) => `${p.count}/${span} 天有记录 · ${p.scans} 份快照`;
const title = report => `${report.span} 天变化简报${report.sample ? '（虚构示例）' : ''}`;
export function summaryText(report) {
  const {current, previous, span, kinds, highlight} = report;
  const focus = current.days[highlight];
  return [
    `NetSpace · ${title(report)}`,
    `本期 ${current.start} 至 ${current.end}　${coverage(current,span)}`,
    `上期 ${previous.start} 至 ${previous.end}　${coverage(previous,span)}`,
    `本期 ${current.changes ?? '—'} 条变化，上期 ${previous.changes ?? '—'} 条。${comparison(report)}。`,
    kinds.filter(k => k.value).map(k => `${k.label} ${k.value}`).join(' · '),
    focus?.changes ? `变化最多的一天为 ${focus.date}，共 ${focus.changes} 条。` : '',
    '按保留快照统计。变化条数受记录频率影响，本次未见不代表离线。',
  ].filter(Boolean).join('\n');
}

// Illustrative counts only. No API, local store, random data or real device identifiers.
export function sampleActivity(span) {
  const daily = [2,1,0,4,1,3,2, 1,3,2,7,0,4,2];
  const records = Array.from({length:span*2}, (_, i) => {
    const offset = span*2 - 1 - i;
    const date = new Date(Date.UTC(2026,11,14-offset)).toISOString().slice(0,10);
    const scans = [18,25,37].includes(offset) ? 0 : [2,3,2,4,3][offset%5];
    const changes = !scans ? 0 : offset < daily.length ? daily[daily.length-1-offset] : (offset*7)%6;
    const devices = scans ? 8 + (offset*3 + 1)%5 : null;
    return {date, scans, changes, devices};
  });
  const days = records.slice(span), previousDays = records.slice(0,span);
  // Assign a fixed event sequence from the end so a date has the same
  // examples in both views. Only the counts are part of the shared report.
  const sequence = ['new','returned','not_seen','returned','ip_changed','not_seen','new',
    'returned','ip_changed','not_seen','returned','not_seen','new','returned','not_seen',
    'not_seen','returned','returned','not_seen'];
  const changeKinds = {new:0, returned:0, ip_changed:0, not_seen:0};
  let i = 0;
  for (const day of [...days].reverse()) {
    day.sampleKinds = Array.from({length:day.changes}, () => {
      const kind = sequence[i++ % sequence.length];
      changeKinds[kind]++;
      return kind;
    });
  }
  return {days, previousDays, changeKinds};
}

// A single renderer is used by the desktop app, its tutorial and the standalone demo.
function element(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text != null) el.textContent = text;
  if (tag === 'button') el.type = 'button';
  return el;
}
function action(label, identifier) {
  const button = element('button','nb-action',label);
  button.dataset[identifier] = '';
  return button;
}
const maxChanges = ({current,previous}) => Math.max(1,...current.days.concat(previous.days).map(d => d.changes ?? 0));
const countLabel = day => day.scans ? `${day.changes} 条变化` : '无记录';
const dateRange = period => `${period.start} — ${period.end}`;

function renderChart(report, onReplay, onDetails) {
  const {current, previous, highlight, span} = report;
  const chart = element('section','nb-chart');
  const heading = element('div','nb-heading');
  heading.append(element('strong','','每日变化'), element('span','nb-key-now','本期'),
    element('span','nb-key-last','上期'),element('span','nb-key-na','无记录'));
  const scroll = element('div','nb-scroll');
  scroll.setAttribute('aria-label','每日变化，左右方向键切换有记录的日期');
  scroll.setAttribute('role','group');
  const bars = element('div','nb-bars');
  const detail = element('div','nb-detail');
  const detailText = element('div');
  detailText.dataset.detail = '';
  detailText.setAttribute('aria-live','polite');
  detail.append(detailText);
  let selected = highlight;
  if (onDetails) {
    const details = action('当天明细','details');
    details.onclick = () => onDetails(selected);
    detail.append(details);
  }
  if (onReplay) {
    const replay = action('回看当天 →','replay');
    replay.onclick = () => onReplay(selected);
    detail.append(replay);
  }
  const max = maxChanges(report);
  const select = i => {
    selected = i;
    const now = current.days[i], last = previous.days[i];
    for (const [index, btn] of Array.from(bars.children).entries()) {
      btn.setAttribute('aria-pressed', String(index === i));
      btn.tabIndex = index === i ? 0 : -1;
    }
    detailText.replaceChildren(
      element('strong','',`${shortDate(now.date)}　${countLabel(now)} · ${now.scans} 份快照 · 末次 ${now.devices} 台`),
      element('span','',`上期 ${shortDate(last.date)}　${countLabel(last)}${last.scans ? ` · ${last.scans} 份快照` : ''}`));
  };
  current.days.forEach((now, i) => {
    const last = previous.days[i];
    const button = element('button','nb-day');
    button.dataset.bar = '';
    button.disabled = !now.scans;
    button.title = `${now.date} ${countLabel(now)} · 上期 ${last.date} ${countLabel(last)}`;
    button.setAttribute('aria-label',button.title);
    const pair = element('span','nb-pair');
    for (const [day, css] of [[last,'nb-last'],[now,'nb-now']]) {
      const col = element('i',css);
      if (!day.scans) col.classList.add('nb-missing');
      else col.style.height = `${100 * day.changes / max}%`;
      pair.append(col);
    }
    button.append(element('b','',now.changes ?? '—'),pair,element('span','nb-date',span === 7 ? shortDate(now.date) : now.date.slice(8)));
    button.onclick = () => select(i);
    button.onkeydown = event => {
      if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
      event.preventDefault();
      const forward = ['ArrowRight','Home'].includes(event.key);
      let next = event.key === 'Home' ? -1 : event.key === 'End' ? span : i;
      do { next += forward ? 1 : -1; } while (bars.children[next]?.disabled);
      if (bars.children[next]) { select(next); bars.children[next].focus(); }
    };
    bars.append(button);
  });
  select(highlight);
  scroll.append(bars);
  chart.append(heading,scroll,detail);
  // Recenter after a resize or when a hidden tab becomes visible.
  const center = () => {
    const chosen = bars.children[selected];
    scroll.scrollLeft = chosen.offsetLeft - (scroll.clientWidth - chosen.clientWidth) / 2;
  };
  const observer = new ResizeObserver(center);
  observer.observe(scroll);
  chartObservers.set(chart, observer);
  return chart;
}

function sharing(report) {
  const section = element('div','nb-sharing');
  const hint = element('span','nb-hint','仅分享日期和统计，不含网络名称、地址或档案。');
  const copy = action('复制摘要','copy'), save = action('导出图片','export');
  const feedback = element('div','nb-feedback');
  feedback.setAttribute('role','status');
  const manual = element('textarea','nb-manual');
  manual.readOnly = true;
  manual.setAttribute('aria-label','简报文字，按 Ctrl+C 复制');
  manual.hidden = true;
  copy.onclick = async () => {
    const text = summaryText(report);
    try {
      await navigator.clipboard.writeText(text);
      if (!section.isConnected) return;
      manual.hidden = true;
      feedback.textContent = '摘要已复制。';
    } catch {
      if (!section.isConnected) return;
      feedback.textContent = '无法自动复制，请按 Ctrl+C 复制下方文字。';
      manual.value = text;
      manual.hidden = false;
      manual.focus(); manual.select();
    }
  };
  save.onclick = async () => {
    save.disabled = true;
    feedback.textContent = '正在生成简报…';
    try {
      const canvas = drawBrief(report);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      if (!section.isConnected) return;
      if (!blob) throw new Error('PNG encoding failed');
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `NetSpace-${report.sample ? 'Sample-' : ''}${report.span}d-${report.current.end}.png`;
      setTimeout(() => URL.revokeObjectURL(link.href),30000);
      link.click();
      feedback.textContent = '已生成 1600 × 1000 PNG，请查看下载列表。';
    } catch { feedback.textContent = '未能导出图片，请重试或复制文字摘要。'; }
    finally { save.disabled = false; }
  };
  section.append(hint,copy,save,feedback,manual);
  return section;
}

const chartObservers = new WeakMap();
export function clearBrief(root) {
  chartObservers.get(root.querySelector('.nb-chart'))?.disconnect();
  root.replaceChildren();
}

export function renderBrief(root, data, {sample=false, onReplay, onDetails} = {}) {
  const report = makeBrief(data,sample);
  const {current,previous,kinds,span} = report;
  root.classList.add('ns-brief');
  root.dataset.span = span;
  clearBrief(root);
  if (!current.count) {
    root.append(element('div','nb-empty',`${dateRange(current)} 没有保留的快照。请选择其他日期或时间范围。`));
    return;
  }
  const totals = element('div','nb-totals');
  for (const [p, label] of [[current,'本期'],[previous,'上期']]) {
    const group = element('div');
    group.append(element('span','nb-range',`${label}　${dateRange(p)}`));
    const line = element('div','nb-number');
    line.append(element('strong','',p.changes ?? '—'),element('span','','条变化'));
    if (p === current && report.delta !== null) line.append(element('span','nb-delta',comparison(report)));
    group.append(line,element('span','nb-coverage',coverage(p,span)));
    totals.append(group);
  }
  root.append(totals);
  if (report.delta === null) root.append(element('div','nb-info',`${comparison(report)}。缺少记录的日期不计为零。`));
  const chart = renderChart(report, onReplay, onDetails);
  const breakdown = element('section','nb-breakdown');
  breakdown.append(element('strong','','本期变化构成'));
  const strip = element('div','nb-strip'), labels = element('div','nb-labels');
  for (const {label,value,color} of kinds) {
    if (label === '明细缺失' && !value) continue;
    const segment = element('i');
    segment.style.flexGrow = value;
    segment.style.background = color;
    strip.append(segment);
    const item = element('span');
    item.style.setProperty('--kind', color);
    item.append(label,element('b','',value));
    labels.append(item);
  }
  breakdown.append(strip,labels);
  const note = element('div','nb-note',`${sample ? '虚构示例。' : ''}记录频率会影响变化条数。本次未见不代表离线。${kinds.at(-1).value ? '部分明细已不在保留范围内。' : ''}`);
  root.append(chart,breakdown,note,sharing(report));
}

// Draw from the validated report, never from a screenshot of the workspace.
function drawBrief(report) {
  const {current,previous,span,kinds} = report;
  const canvas = document.createElement('canvas');
  canvas.width = 1600; canvas.height = 1000;
  const ctx = canvas.getContext('2d');
  ctx.scale(2,2);
  const ink='#113b32', muted='#4a665f', green='#08785a', pale='#eff6f2', rule='#cfdfd6';
  function rect(x,y,w,h,color) {ctx.fillStyle = color;ctx.fillRect(x,y,w,h);}
  function text(value,x,y,size,weight=400,color=ink,align='left',width=720) {
    ctx.font = `${weight} ${size}px "Segoe UI","Microsoft YaHei UI",sans-serif`;
    ctx.fillStyle = color;ctx.textAlign = align;
    ctx.fillText(String(value),x,y,width);
  }
  rect(0,0,800,500,'#fbfdfa'); rect(0,0,800,5,green);
  text(title(report),34,51,25,650);
  text('NETSPACE',765,48,17,750,green,'right');
  rect(34,70,732,1,rule);
  for (const [i,p] of [current,previous].entries()) {
    const left=i ? 428 : 34;
    text(`${i ? '上期' : '本期'}    ${dateRange(p)}`,left,98,13,500,muted);
    const value=p.changes ?? '—';
    text(value,left,143,40,700,i ? muted : green);
    const next=left+ctx.measureText(String(value)).width+10;
    text('条变化',next,141,14,500);
    text(coverage(p,span),left,168,13,400,muted);
  }
  rect(34,187,732,35,pale);
  text(comparison(report),46,210,14,650,green);
  const focus=current.days[report.highlight];
  if (focus?.changes) text(`${shortDate(focus.date)} 变化最多，共 ${focus.changes} 条`,752,210,13,500,ink,'right');
  text('每日变化',34,250,15,650);
  const colors=['#9ab6ac',green];
  for (const [i,label] of ['上期','本期','无记录'].entries()) {
    const x=575+i*66;
    if (i===2) rect(x,245,9,2,muted);
    else rect(x,238,9,11,colors[i]);
    text(label,x+15,249,12,500,muted);
  }
  const max=maxChanges(report), step=732/span, w=Math.min(22,step*.32);
  for (const y of [279,317,355]) rect(34,y,732,.7,rule);
  current.days.forEach((day,i) => {
    const x=34+(i+.5)*step;
    for (const [j,item] of [previous.days[i],day].entries()) {
      const left=x+(j ? 1 : -w-1);
      if (!item.scans) rect(left+w*.2,348,w*.6,1.5,muted);
      else {
        const height=Math.max(1.3,76*item.changes/max);
        rect(left,355-height,w,height,colors[j]);
      }
    }
    if (day.scans && (span===7 || i===report.highlight)) {
      text(day.changes,x+w/2+1,347-76*day.changes/max,12,650,green,'center',span===7 ? 62 : 38);
    }
    if (span===7 || i%5===0 || i===span-1) text(shortDate(day.date),x,375,12,500,muted,'center');
  });
  rect(34,391,732,1,rule);
  const shown=kinds.filter((k,i)=>i<4 || k.value);
  let start=34;
  if (!current.changes) rect(34,410,732,6,rule);
  for (const [i,k] of shown.entries()) {
    const width=current.changes ? 732*k.value/current.changes : 0;
    rect(start,410,width,6,k.color); start+=width;
    const x=34+i*732/shown.length;
    rect(x,433,9,9,k.color);
    text(`${k.label}    ${k.value}`,x+15,443,14,600,ink,'left',732/shown.length-20);
  }
  text('仅统计保留快照。变化条数受记录频率影响，本次未见不代表离线。',34,478,12,400,muted);
  text('本地生成',765,478,12,500,green,'right');
  return canvas;
}
