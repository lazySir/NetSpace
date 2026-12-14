// A first-run hint must never open a modal, trigger discovery or contact GitHub.
export function createWelcome(ui, api, showDemo) {
  const key = 'netspace:welcome:2';
  const intro = ui.welcome;
  const check = ui['update-check'];
  const status = ui['update-status'];
  const message = (zh, en) => document.documentElement.lang === 'en' ? en : zh;
  let dismissed = false;
  let reopened = false;
  let checking = false;
  let stopped = false;
  let outcome = null;
  try { dismissed = localStorage.getItem(key) === 'done'; } catch { /* Session only. */ }

  function dismiss() {
    dismissed = true;
    reopened = false;
    intro.hidden = true;
    try { localStorage.setItem(key, 'done'); } catch { /* Session only. */ }
  }
  ui['welcome-skip'].onclick = () => {
    dismiss();
    ui['preferences-open'].focus({preventScroll: true});
  };
  ui['welcome-reopen'].onclick = () => {
    ui.preferences.close();
    reopened = true;
    intro.hidden = false;
    intro.focus();
  };
  ui['welcome-demo'].onclick = () => {
    dismiss();
    showDemo();
    ui['leave-demo'].focus();
  };

  function renderUpdate() {
    check.disabled = stopped || checking;
    if (checking) status.textContent = message('正在查询 GitHub…', 'Checking GitHub…');
    else if (outcome === 'failed') status.textContent = message('无法获取版本信息，请重试或打开发布页。', 'Check failed. Retry or open the releases page.');
    else if (outcome?.available) status.textContent = message(`发现 v${outcome.latest}，请前往发布页下载。`, `Version ${outcome.latest} is available on GitHub.`);
    else if (outcome) status.textContent = message(`没有更新的正式版。GitHub 最新版为 v${outcome.latest}。`, `No newer release. Latest on GitHub: v${outcome.latest}.`);
  }
  ui['pref-language'].addEventListener('change', renderUpdate);
  ui['preferences-open'].addEventListener('click', async () => {
    if (ui['app-version'].textContent) return;
    try {
      const {version} = await api('/api/health');
      if (version) ui['app-version'].textContent = 'v' + version;
    } catch { /* A failure here must not hide the manual link. */ }
  });
  check.onclick = async () => {
    if (checking || stopped) return;
    checking = true;
    renderUpdate();
    try {
      outcome = await api('/api/updates', {method: 'POST', body: JSON.stringify({confirmed: true})});
    } catch { outcome = 'failed'; }
    finally { checking = false; renderUpdate(); }
  };
  return {
    sync({idle, busy, offline}) {
      stopped = offline;
      if (!intro.hidden && !reopened && !idle && !busy) dismiss();
      if (busy || stopped) reopened = false;
      intro.hidden = busy || stopped || !(reopened || (idle && !dismissed));
      ui['welcome-reopen'].disabled = busy || stopped;
      check.disabled = checking || stopped;
    },
  };
}
