// ApplyPilot - Background Service Worker

chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === 'install') {
    chrome.storage.sync.set({
      plan: 'Free',
      profile: {},
      settings: { autoQueue: false, dailyLimit: 10 },
    });
    chrome.runtime.openOptionsPage();
  }
  // Create alarm once on install/update (not on every SW wake-up)
  chrome.alarms.create('processQueue', { periodInMinutes: 60 });
});

// Toggle floating panel when the extension icon is clicked
chrome.action.onClicked.addListener(async (tab) => {
  // Skip chrome:// and other non-injectable pages
  if (!tab.url || tab.url.startsWith('chrome://') || tab.url.startsWith('chrome-extension://')) return;

  try {
    await chrome.tabs.sendMessage(tab.id, { action: 'TOGGLE_PANEL' });
  } catch (_) {
    // Content scripts not injected yet — inject them first, then toggle
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ['src/config.js', 'src/content/autofill.js', 'src/content/panel.js'],
    });
    await chrome.scripting.insertCSS({
      target: { tabId: tab.id },
      files: ['src/content/panel.css'],
    });
    chrome.tabs.sendMessage(tab.id, { action: 'TOGGLE_PANEL' });
  }
});


// Listen for messages from content scripts or popup
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.action === 'OPEN_OPTIONS') {
    chrome.runtime.openOptionsPage();
    sendResponse({ success: true });
    return true;
  }

  if (msg.action === 'LOG_APPLICATION') {
    logApplication(msg.data).then(id => sendResponse({ success: true, id }));
    return true;
  }

  if (msg.action === 'GET_STATS') {
    getStats().then(stats => sendResponse(stats));
    return true;
  }
});

async function logApplication(data) {
  const apps = await getStorageLocal('applications', []);
  const id = Date.now();
  apps.push({ id, ...data, appliedAt: Date.now() });
  await chrome.storage.local.set({ applications: apps });
  return id;
}

async function getStats() {
  const apps = await getStorageLocal('applications', []);
  const queue = await getStorageLocal('referralQueue', []);
  return {
    applied: apps.length,
    referralsSent: apps.filter(a => a.referralSent).length,
    pending: queue.filter(q => q.status === 'pending').length,
  };
}

function getStorageLocal(key, defaultValue) {
  return new Promise(resolve => {
    chrome.storage.local.get({ [key]: defaultValue }, result => resolve(result[key]));
  });
}

// Daily alarm handler for referral queue (alarm is created in onInstalled)

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== 'processQueue') return;

  const { settings } = await chrome.storage.sync.get({ settings: { autoQueue: false, dailyLimit: 10 } });
  if (!settings.autoQueue) return;

  const queue = await getStorageLocal('referralQueue', []);
  const pending = queue.filter(q => q.status === 'pending');
  if (pending.length === 0) return;

  // Mark up to dailyLimit as 'scheduled' (actual sending would require LinkedIn tab interaction)
  const toProcess = pending.slice(0, settings.dailyLimit);
  toProcess.forEach(item => { item.status = 'scheduled'; });
  await chrome.storage.local.set({ referralQueue: queue });
});
