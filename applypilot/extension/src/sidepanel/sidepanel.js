// ApplyPilot - Side Panel Script

// Known job platform domains and keywords in URLs that indicate job applications
const KNOWN_PLATFORMS = {
  'workday.com':       'Workday',
  'myworkdayjobs.com': 'Workday',
  'greenhouse.io':     'Greenhouse',
  'lever.co':          'Lever',
  'ashbyhq.com':       'Ashby',
  'linkedin.com':      'LinkedIn',
  'icims.com':         'iCIMS',
  'smartrecruiters.com': 'SmartRecruiters',
  'jobvite.com':       'Jobvite',
  'taleo.net':         'Taleo',
  'brassring.com':     'BrassRing',
  'successfactors.com':'SuccessFactors',
  'applytojob.com':    'ApplyToJob',
  'bamboohr.com':      'BambooHR',
  'jazz.co':           'JazzHR',
  'recruitee.com':     'Recruitee',
  'hire.lever.co':     'Lever',
  'boards.greenhouse.io': 'Greenhouse',
};

// URL keywords that suggest a job application page
const JOB_URL_KEYWORDS = [
  'apply', 'application', 'careers', 'jobs', 'job', 'hiring',
  'recruit', 'talent', 'openings', 'position', 'vacancy',
];

// ── Helpers ──────────────────────────────────────────────────────────────────

function showBanner(message, type = 'info') {
  const el = document.getElementById('statusBanner');
  el.textContent = message;
  el.className = `status-banner show ${type}`;
  setTimeout(() => { el.className = 'status-banner'; }, 4000);
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

function detectSite(url) {
  if (!url) return null;
  const urlLower = url.toLowerCase();

  // Check known platforms first
  for (const [domain, name] of Object.entries(KNOWN_PLATFORMS)) {
    if (urlLower.includes(domain)) return { domain, name, confidence: 'high' };
  }

  // Check URL keywords that suggest a job application page
  for (const keyword of JOB_URL_KEYWORDS) {
    if (urlLower.includes(keyword)) {
      return { domain: new URL(url).hostname, name: 'Job Site', confidence: 'medium' };
    }
  }

  return null;
}

// ── Stats & activity ─────────────────────────────────────────────────────────

function loadStats() {
  chrome.storage.local.get({ applications: [], referralQueue: [] }, ({ applications, referralQueue }) => {
    document.getElementById('statApplied').textContent   = applications.length;
    document.getElementById('statReferrals').textContent = applications.filter(a => a.referralSent).length;
    document.getElementById('statPending').textContent   = referralQueue.filter(q => q.status === 'pending').length;
    renderActivity(applications.slice(-4).reverse());
  });
}

function renderActivity(apps) {
  const list = document.getElementById('activityList');
  if (!apps.length) {
    list.innerHTML = '<div class="empty-state">No applications tracked yet</div>';
    return;
  }
  list.innerHTML = apps.map(a => `
    <div class="activity-item">
      <div>
        <div class="job-role">${a.role || 'Unknown Role'}</div>
        <div class="job-co">${a.company || 'Unknown Company'}</div>
      </div>
      <span class="pill ${a.referralSent ? 'pill-sent' : 'pill-applied'}">
        ${a.referralSent ? 'Referral sent' : 'Applied'}
      </span>
    </div>
  `).join('');
}

// ── Page detection ────────────────────────────────────────────────────────────

async function updatePageDetection() {
  const tab   = await getActiveTab();
  const site  = tab ? detectSite(tab.url) : null;
  const dot   = document.getElementById('detectedDot');
  const label = document.getElementById('detectedSite');
  const btn   = document.getElementById('autofillBtn');
  const linkedinBtn = document.getElementById('linkedinBtn');

  if (site) {
    dot.className = 'dot';
    if (site.name === 'LinkedIn') {
      label.textContent = 'LinkedIn';
      btn.disabled = true;
      btn.textContent = '✦ Autofill (not a job form)';
    } else {
      label.textContent = `${site.name} — job application detected`;
      btn.disabled = false;
      btn.textContent = '✦ Autofill This Application';
    }
    linkedinBtn.style.display = 'flex';
  } else {
    // Even on unknown sites, allow autofill attempt (user can try manually)
    dot.className = 'dot inactive';
    label.textContent = 'No job application detected';
    btn.disabled = false;
    btn.textContent = '✦ Try Autofill Anyway';
    linkedinBtn.style.display = 'flex';
  }
}

// ── Profile check ─────────────────────────────────────────────────────────────

function checkProfile() {
  chrome.storage.sync.get({ profile: {} }, ({ profile }) => {
    if (!profile.email) {
      showBanner('⚠ Set up your profile first so autofill knows what to fill in.', 'info');
    }
  });
}

// ── Button handlers ──────────────────────────────────────────────────────────

document.getElementById('autofillBtn').onclick = async () => {
  const tab = await getActiveTab();
  if (!tab) return;

  chrome.storage.sync.get({ profile: {} }, ({ profile }) => {
    if (!profile.email) {
      showBanner('Please complete your profile in Settings first.', 'error');
      return;
    }

    const btn = document.getElementById('autofillBtn');
    btn.disabled  = true;
    btn.textContent = '⏳ Filling…';

    chrome.tabs.sendMessage(tab.id, { action: 'AUTOFILL' }, (response) => {
      btn.disabled  = false;
      btn.textContent = '✦ Autofill This Application';

      if (chrome.runtime.lastError) {
        showBanner('Could not reach page. Try reloading the job application.', 'error');
        return;
      }
      if (response && response.success) {
        showBanner(`Filled ${response.filled} field${response.filled !== 1 ? 's' : ''} successfully!`, 'success');
        loadStats();
      } else {
        showBanner('No fillable fields found on this page.', 'error');
      }
    });
  });
};

document.getElementById('linkedinBtn').onclick = async () => {
  const tab = await getActiveTab();
  if (!tab) return;
  chrome.tabs.sendMessage(tab.id, { action: 'FIND_CONNECTIONS' }, (response) => {
    if (chrome.runtime.lastError || !response) {
      showBanner('Open a LinkedIn job page first.', 'error');
      return;
    }
    showBanner(`Found ${response.count} connection${response.count !== 1 ? 's' : ''}. Check the panel on the page.`, 'success');
  });
};

document.getElementById('settingsBtn').onclick = () => chrome.runtime.openOptionsPage();
document.getElementById('profileLink').onclick  = () => chrome.runtime.openOptionsPage();

chrome.storage.sync.get('plan', ({ plan }) => {
  document.getElementById('planBadge').textContent = plan || 'Free';
});

// ── Init ─────────────────────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', () => {
  updatePageDetection();
  loadStats();
  checkProfile();
});

// Re-detect when user navigates to a new tab or page
chrome.tabs.onActivated.addListener(() => updatePageDetection());
chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === 'complete') updatePageDetection();
});
