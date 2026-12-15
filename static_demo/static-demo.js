import { createNetworkScene } from '../scene.js';
import { clearBrief, renderBrief, sampleActivity } from './brief.js';
import { openDayDetails } from './day-details.js';

const briefDialog = document.getElementById('sample-brief');
const briefBody = document.getElementById('sample-content');
const ranges = briefDialog.querySelectorAll('[data-days]');
function showSample(days) {
  for (const button of ranges) button.setAttribute('aria-pressed', String(+button.dataset.days === days));
  const data = sampleActivity(days);
  renderBrief(briefBody, data, {sample:true, onDetails:i =>
    openDayDetails({owner:briefDialog, day:data.days[i], sample:true})});
}
for (const button of ranges) button.onclick = () => showSample(+button.dataset.days);
document.getElementById('try-brief').onclick = () => {
  showSample(7);
  briefDialog.showModal();
  briefDialog.scrollTop = 0;
};
document.getElementById('sample-close').onclick = () => briefDialog.close();
briefDialog.addEventListener('close', () => { if (!briefDialog.open) clearBrief(briefBody); });

const devices = [
  { id: 'gateway', kind: 'gateway', hostname: 'CORE-GATEWAY', displayName: '示例网关', ip: '192.0.2.1' },
  { id: 'workstation', kind: 'self', hostname: 'OPS-WORKSTATION', displayName: '工作站示例', ip: '192.0.2.20' },
  { id: 'nas', kind: 'device', hostname: 'ARCHIVE-NAS', displayName: '存储节点', ip: '192.0.2.31' },
  { id: 'laptop', kind: 'device', hostname: 'FIELD-LAPTOP', displayName: '移动终端', ip: '192.0.2.44' },
  { id: 'camera', kind: 'device', hostname: 'LAB-CAMERA', displayName: '实验室相机', ip: '192.0.2.58' },
  { id: 'printer', kind: 'device', hostname: 'PRINT-01', displayName: '打印设备', ip: '192.0.2.72' },
  { id: 'sensor', kind: 'device', hostname: 'SENSOR-HUB', displayName: '传感器中枢', ip: '192.0.2.93' },
  { id: 'build', kind: 'device', hostname: 'BUILD-RUNNER', displayName: '构建节点', ip: '192.0.2.117' },
  { id: 'tablet', kind: 'device', hostname: 'MOBILE-PANEL', displayName: '控制面板', ip: '192.0.2.138' },
];
const links = devices.filter(device => device.id !== 'gateway').map(device => ({ source: 'gateway', target: device.id }));
const list = document.querySelector('#device-list');
const search = document.querySelector('#search');
const empty = document.querySelector('#empty-state');
const motionButton = document.querySelector('#motion-toggle');
const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
let selectedId = null;
let scene = null;
let motionEnabled = !motionPreference.matches;

function updateMotionButton() {
  motionButton.setAttribute('aria-pressed', String(motionEnabled));
  motionButton.textContent = motionEnabled ? '暂停动态' : '开启动态';
}

document.querySelector('#device-total').textContent = String(devices.length).padStart(2, '0');
document.querySelector('#link-total').textContent = String(links.length).padStart(2, '0');

function renderList() {
  const query = search.value.trim().toLocaleLowerCase();
  const visible = devices.filter(device => (device.displayName + ' ' + device.hostname + ' ' + device.ip).toLocaleLowerCase().includes(query));
  list.replaceChildren();
  for (const device of visible) {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'device-row';
    button.setAttribute('aria-pressed', String(device.id === selectedId));
    const icon = document.createElement('span');
    icon.className = 'device-kind ' + device.kind;
    icon.textContent = device.kind === 'gateway' ? 'GW' : device.kind === 'self' ? 'ME' : 'ND';
    const name = document.createElement('span');
    name.className = 'device-copy';
    const title = document.createElement('strong');
    title.textContent = device.displayName;
    const address = document.createElement('small');
    address.textContent = device.ip;
    name.append(title, address);
    const dot = document.createElement('i');
    dot.className = 'row-dot';
    button.append(icon, name, dot);
    button.addEventListener('click', () => selectDevice(device.id));
    item.append(button);
    list.append(item);
  }
  document.querySelector('#visible-count').textContent = visible.length + ' / ' + devices.length;
  empty.hidden = visible.length > 0;
  scene?.setFilter(visible.map(device => device.id));
}

function selectDevice(id) {
  selectedId = selectedId === id ? null : id;
  scene?.setSelected(selectedId);
  renderList();
}

search.addEventListener('input', renderList);
motionButton.addEventListener('click', () => {
  motionEnabled = !motionEnabled;
  updateMotionButton();
  scene?.setAutoRotate(motionEnabled);
});
motionPreference.addEventListener('change', event => {
  if (event.matches) motionEnabled = false;
  updateMotionButton();
  scene?.setAutoRotate(motionEnabled);
});
document.querySelector('#reset-view').addEventListener('click', () => scene?.reset());

// Fixed local examples only. Opening this dialog performs no network detection.
const cameraExamples = [
  ['192.0.2.58 · TCP 554', '观察到 RTSP 响应', '可能来自摄像头、录像机或其他流媒体设备；不能确认偷拍。', 'rtsp'],
  ['192.0.2.31 · TCP 8554', '端口可连接，未识别协议', '仅有连接线索，尚不能判断设备是否提供视频。', 'unknown'],
  ['192.0.2.93 · TCP 554', '未响应', '可能受设备状态、网络隔离或设置影响，结果仍属未知。', 'unanswered'],
];
const cameraDialog = document.querySelector('#camera-demo-dialog');
const cameraResults = document.querySelector('#camera-demo-results');
for (const [address, outcome, explanation, kind] of cameraExamples) {
  const row = document.createElement('li'); row.dataset.result = kind;
  const label = document.createElement('span'); label.textContent = '虚构示例 / ' + address;
  const title = document.createElement('strong'); title.textContent = outcome;
  const detail = document.createElement('p'); detail.textContent = explanation;
  row.append(label, title, detail); cameraResults.append(row);
}
document.querySelector('#camera-demo-open').addEventListener('click', () => cameraDialog.showModal());
function closeCameraDemo() { cameraDialog.close(); }
document.querySelector('#camera-demo-dismiss').addEventListener('click', closeCameraDemo);
document.querySelector('#camera-demo-close').addEventListener('click', closeCameraDemo);
cameraDialog.addEventListener('cancel', event => { event.preventDefault(); closeCameraDemo(); });

renderList();
updateMotionButton();
try {
  scene = createNetworkScene({
    container: document.querySelector('#scene-canvas'),
    labels: document.querySelector('#scene-labels'),
    onSelect: selectDevice,
  });
  scene.setDevices(devices, links);
  scene.setAutoRotate(motionEnabled);
} catch (error) {
  document.querySelector('#scene-error').hidden = false;
  motionButton.disabled = true;
  document.querySelector('#reset-view').disabled = true;
}

const previews = document.querySelectorAll('[data-preview]');
for (const button of previews) {
  button.addEventListener('click', () => {
    for (const option of previews) {
      const selected = option === button;
      option.setAttribute('aria-pressed', String(selected));
      document.getElementById(option.getAttribute('aria-controls')).hidden = !selected;
    }
  });
}
