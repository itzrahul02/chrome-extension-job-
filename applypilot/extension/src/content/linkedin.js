// ApplyPilot - LinkedIn Content Script
// Finds mutual connections at a company and queues referral messages

(function () {
  'use strict';

  let connectionsPanel = null;

  function getCompanyName() {
    // Try job listing page
    const companyEl =
      document.querySelector('.job-details-jobs-unified-top-card__company-name a') ||
      document.querySelector('.jobs-unified-top-card__company-name a') ||
      document.querySelector('[data-test="employer-name"]') ||
      document.querySelector('.topcard__org-name-link');
    return companyEl ? companyEl.textContent.trim() : null;
  }

  function getJobTitle() {
    const titleEl =
      document.querySelector('.job-details-jobs-unified-top-card__job-title h1') ||
      document.querySelector('.jobs-unified-top-card__job-title h1') ||
      document.querySelector('.topcard__title');
    return titleEl ? titleEl.textContent.trim() : 'this role';
  }

  function createPanel(connections, company, jobTitle) {
    if (connectionsPanel) connectionsPanel.remove();

    const panel = document.createElement('div');
    panel.id = 'applypilot-panel';
    panel.style.cssText = `
      position: fixed;
      top: 80px;
      right: 16px;
      width: 320px;
      max-height: 480px;
      overflow-y: auto;
      z-index: 999999;
      background: #fff;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      box-shadow: 0 8px 32px rgba(0,0,0,0.15);
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    `;

    const header = document.createElement('div');
    header.style.cssText = `
      padding: 14px 16px;
      border-bottom: 1px solid #f0f0f0;
      display: flex;
      justify-content: space-between;
      align-items: center;
    `;
    header.innerHTML = `
      <div>
        <div style="font-weight:600;font-size:14px;color:#1e293b;">ApplyPilot Connections</div>
        <div style="font-size:12px;color:#64748b;">${connections.length} connection${connections.length !== 1 ? 's' : ''} at ${company || 'this company'}</div>
      </div>
      <button id="ap-close-btn" style="background:none;border:none;cursor:pointer;font-size:18px;color:#94a3b8;">✕</button>
    `;
    panel.appendChild(header);

    if (connections.length === 0) {
      const empty = document.createElement('div');
      empty.style.cssText = 'padding:24px;text-align:center;color:#64748b;font-size:13px;';
      empty.textContent = 'No 1st or 2nd degree connections found at this company.';
      panel.appendChild(empty);
    } else {
      connections.forEach(conn => {
        const item = document.createElement('div');
        item.style.cssText = `
          padding: 12px 16px;
          border-bottom: 1px solid #f8fafc;
          display: flex;
          align-items: center;
          gap: 10px;
        `;
        item.innerHTML = `
          <img src="${conn.avatar || ''}" alt="" style="width:36px;height:36px;border-radius:50%;object-fit:cover;background:#e2e8f0;" onerror="this.src=''">
          <div style="flex:1;min-width:0;">
            <div style="font-size:13px;font-weight:600;color:#1e293b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${conn.name}</div>
            <div style="font-size:11px;color:#64748b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${conn.title || ''}</div>
          </div>
          <button class="ap-msg-btn" data-name="${conn.name}" data-profile="${conn.profileUrl || ''}" data-company="${company || ''}" data-job="${jobTitle}"
            style="background:#2563eb;color:#fff;border:none;border-radius:6px;padding:5px 10px;font-size:11px;cursor:pointer;white-space:nowrap;">
            Message
          </button>
        `;
        panel.appendChild(item);
      });
    }

    document.body.appendChild(panel);
    connectionsPanel = panel;

    document.getElementById('ap-close-btn').onclick = () => panel.remove();

    panel.querySelectorAll('.ap-msg-btn').forEach(btn => {
      btn.onclick = () => {
        const { name, profile, company: co, job } = btn.dataset;
        const message = buildReferralMessage(name, co, job);
        queueReferral({ name, profileUrl: profile, company: co, jobTitle: job, message });
        btn.textContent = 'Queued ✓';
        btn.disabled = true;
        btn.style.background = '#22c55e';
      };
    });
  }

  function buildReferralMessage(name, company, jobTitle) {
    const firstName = name.split(' ')[0];
    return `Hi ${firstName}, I hope you're doing well! I recently came across an opening for ${jobTitle} at ${company} and I'm very interested in the role. I noticed we're connected and thought I'd reach out — would you be open to referring me or sharing any insights about the team? I'd really appreciate it. Thanks so much!`;
  }

  function queueReferral(data) {
    chrome.storage.local.get({ referralQueue: [] }, ({ referralQueue }) => {
      referralQueue.push({ ...data, status: 'pending', createdAt: Date.now() });
      chrome.storage.local.set({ referralQueue });
    });
  }

  function scrapeConnections() {
    // Scrape connection cards visible on LinkedIn job page
    const cards = document.querySelectorAll(
      '.hirer-social-proof-container .hirer-social-proof__text, ' +
      '.job-details-connections .artdeco-entity-lockup, ' +
      '.jobs-premium-applicant-insights__list-item'
    );

    const connections = [];

    // Also try the sidebar connections section
    const connectionNodes = document.querySelectorAll(
      '[data-test-connection-name], .jobs-poster__name'
    );

    connectionNodes.forEach(node => {
      const name = node.textContent.trim();
      if (name) {
        const container = node.closest('[data-member-id], a[href*="linkedin.com/in/"]');
        const profileUrl = container ? (container.href || '') : '';
        const avatarEl = container ? container.querySelector('img') : null;
        const titleEl = container ? container.querySelector('.artdeco-entity-lockup__subtitle, .jobs-poster__subtitle') : null;
        connections.push({
          name,
          profileUrl,
          avatar: avatarEl ? avatarEl.src : '',
          title: titleEl ? titleEl.textContent.trim() : '',
        });
      }
    });

    return connections;
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg.action === 'FIND_CONNECTIONS') {
      const company = getCompanyName();
      const jobTitle = getJobTitle();
      const connections = scrapeConnections();
      createPanel(connections, company, jobTitle);
      sendResponse({ success: true, count: connections.length });
    }
  });
})();
