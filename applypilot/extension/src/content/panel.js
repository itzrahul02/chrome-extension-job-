// ApplyPilot - Floating Panel (injected as content script)
(function () {
  'use strict';

  let panelRoot = null;

  // ── Site detection ──────────────────────────────────────────────────────────
  const KNOWN_PLATFORMS = {
    'workday.com': 'Workday', 'myworkdayjobs.com': 'Workday',
    'greenhouse.io': 'Greenhouse', 'lever.co': 'Lever',
    'ashbyhq.com': 'Ashby', 'icims.com': 'iCIMS',
    'smartrecruiters.com': 'SmartRecruiters', 'jobvite.com': 'Jobvite',
    'taleo.net': 'Taleo', 'bamboohr.com': 'BambooHR',
    'linkedin.com': 'LinkedIn',
  };
  const JOB_KEYWORDS = ['apply', 'application', 'careers', 'jobs', 'job', 'hiring', 'recruit', 'talent', 'openings', 'position'];

  function detectSite() {
    const url = window.location.href.toLowerCase();
    for (const [domain, name] of Object.entries(KNOWN_PLATFORMS)) {
      if (url.includes(domain)) return { name, confidence: 'high' };
    }
    for (const kw of JOB_KEYWORDS) {
      if (url.includes(kw)) return { name: 'Job Site', confidence: 'medium' };
    }
    return null;
  }

  // ── Panel HTML ──────────────────────────────────────────────────────────────
  function buildPanelHTML(site) {
    const siteName = site ? `${site.name} — application detected` : 'Any page — try autofill';
    const dotClass = site ? 'ap-dot' : 'ap-dot inactive';
    const btnDisabled = '';

    return `
<div class="ap-panel">
  <div class="ap-header">
    <div class="ap-logo">
      <div class="ap-logo-mark">A</div>
      <div>
        <div class="ap-logo-text">ApplyPilot</div>
        <div class="ap-logo-sub">Job application assistant</div>
      </div>
    </div>
    <div class="ap-header-right">
      <span class="ap-badge" id="ap-plan">Free</span>
      <button class="ap-icon-btn" id="ap-settings-btn" title="Settings">⚙</button>
      <button class="ap-icon-btn" id="ap-close-btn" title="Close">✕</button>
    </div>
  </div>
  <div class="ap-body">
    <div class="ap-banner" id="ap-banner"></div>
    <div class="ap-detected">
      <div class="ap-detected-label">Current page</div>
      <div class="ap-detected-site"><span class="${dotClass}"></span><span>${siteName}</span></div>
    </div>
    <div class="ap-actions">
      <button class="ap-btn-primary" id="ap-autofill-btn" ${btnDisabled}>✦ Autofill This Application</button>
      <button class="ap-btn-secondary" id="ap-linkedin-btn">🔗 Find LinkedIn Connections</button>
    </div>
    <div class="ap-stats">
      <div class="ap-stat"><div class="ap-stat-num" id="ap-stat-applied">0</div><div class="ap-stat-label">Applied</div></div>
      <div class="ap-stat"><div class="ap-stat-num" id="ap-stat-referrals">0</div><div class="ap-stat-label">Referrals</div></div>
      <div class="ap-stat"><div class="ap-stat-num" id="ap-stat-pending">0</div><div class="ap-stat-label">Pending</div></div>
    </div>
  </div>
  <div class="ap-footer">
    <a id="ap-edit-profile">Edit Profile</a>
    <a id="ap-upgrade">Upgrade to Pro</a>
  </div>
</div>`;
  }

  // ── Show / Hide ─────────────────────────────────────────────────────────────
  function showPanel() {
    if (panelRoot) { panelRoot.style.display = 'block'; return; }

    const site = detectSite();
    panelRoot = document.createElement('div');
    panelRoot.id = 'applypilot-panel-root';
    panelRoot.innerHTML = buildPanelHTML(site);
    document.body.appendChild(panelRoot);

    // Wire up buttons
    panelRoot.querySelector('#ap-close-btn').onclick = hidePanel;
    panelRoot.querySelector('#ap-settings-btn').onclick = openOptions;
    panelRoot.querySelector('#ap-edit-profile').onclick = (e) => {
      if (e && e.preventDefault) e.preventDefault();
      openOptions();
    };
    panelRoot.querySelector('#ap-autofill-btn').onclick = handleAutofill;
    panelRoot.querySelector('#ap-linkedin-btn').onclick = handleLinkedIn;

    loadStats();
    loadPlan();
    checkProfile();
  }

  function hidePanel() {
    if (panelRoot) panelRoot.style.display = 'none';
  }

  function togglePanel() {
    if (panelRoot && panelRoot.style.display !== 'none') {
      hidePanel();
    } else {
      showPanel();
    }
  }

  // ── Banner ──────────────────────────────────────────────────────────────────
  function showBanner(msg, type = 'info') {
    const el = panelRoot && panelRoot.querySelector('#ap-banner');
    if (!el) return;
    el.textContent = msg;
    el.className = `ap-banner show ${type}`;
    setTimeout(() => { el.className = 'ap-banner'; }, 4000);
  }

  // ── Stats ───────────────────────────────────────────────────────────────────
  function loadStats() {
    chrome.storage.local.get({ applications: [], referralQueue: [] }, ({ applications, referralQueue }) => {
      const root = panelRoot;
      if (!root) return;
      root.querySelector('#ap-stat-applied').textContent = applications.length;
      root.querySelector('#ap-stat-referrals').textContent = applications.filter(a => a.referralSent).length;
      root.querySelector('#ap-stat-pending').textContent = referralQueue.filter(q => q.status === 'pending').length;
    });
  }

  function loadPlan() {
    chrome.storage.sync.get('plan', ({ plan }) => {
      const el = panelRoot && panelRoot.querySelector('#ap-plan');
      if (el) el.textContent = plan || 'Free';
    });
  }

  function checkProfile() {
    chrome.storage.sync.get({ profile: {} }, ({ profile }) => {
      if (!profile.email) {
        showBanner('Set up your profile in Settings so autofill knows what to fill.', 'info');
      }
    });
  }

  // ── Autofill handler ────────────────────────────────────────────────────────
  function handleAutofill() {
    chrome.storage.sync.get({ profile: {} }, ({ profile }) => {
      if (!profile.email) {
        showBanner('Complete your profile in Settings first.', 'error');
        return;
      }
      const btn = panelRoot.querySelector('#ap-autofill-btn');
      btn.disabled = true;
      btn.textContent = '⏳ Filling…';

      // Send message to self (autofill.js is also a content script on same page)
      chrome.runtime.sendMessage({ action: 'TRIGGER_AUTOFILL', tabId: 'self' }, () => {});

      // Directly trigger autofill on this page
      window.postMessage({ type: 'APPLYPILOT_AUTOFILL' }, '*');

      setTimeout(() => {
        btn.disabled = false;
        btn.textContent = '✦ Autofill This Application';
      }, 2000);
    });
  }

  // ── LinkedIn handler ────────────────────────────────────────────────────────
  function handleLinkedIn() {
    if (!window.location.hostname.includes('linkedin.com')) {
      showBanner('Open a LinkedIn job page first.', 'error');
      return;
    }
    window.postMessage({ type: 'APPLYPILOT_FIND_CONNECTIONS' }, '*');
    showBanner('Searching for connections…', 'info');
  }

  function openOptions() {
    chrome.runtime.sendMessage({ action: 'OPEN_OPTIONS' }, () => {
      // Fallback in case message handling is unavailable
      if (chrome.runtime.lastError) {
        window.open(chrome.runtime.getURL('src/options/options.html'), '_blank');
      }
    });
  }

  // ── Message listener (toggle from background) ──────────────────────────────
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.action === 'TOGGLE_PANEL') togglePanel();
    if (msg.action === 'AUTOFILL_RESULT') {
      if (msg.success) {
        showBanner(`Filled ${msg.filled} field${msg.filled !== 1 ? 's' : ''} ✓`, 'success');
        loadStats();
      } else {
        showBanner(msg.reason === 'no_profile' ? 'Set up your profile first.' : 'No fillable fields found.', 'error');
      }
    }
  });
})();
