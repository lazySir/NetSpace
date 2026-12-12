import { createNetworkScene } from '../scene.js';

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
