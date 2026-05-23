@echo off
setlocal enabledelayedexpansion

echo.
echo  ================================
echo   ApplyPilot - Project Scaffold
echo  ================================
echo.

set ROOT=applypilot

:: ─── Root ───
mkdir %ROOT%
mkdir %ROOT%\extension
mkdir %ROOT%\extension\src
mkdir %ROOT%\extension\src\popup
mkdir %ROOT%\extension\src\options
mkdir %ROOT%\extension\src\content
mkdir %ROOT%\extension\src\background
mkdir %ROOT%\extension\src\assets
mkdir %ROOT%\extension\public
mkdir %ROOT%\backend
mkdir %ROOT%\backend\routes
mkdir %ROOT%\backend\models
mkdir %ROOT%\backend\middleware
mkdir %ROOT%\landing

echo [1/12] Folders created...

:: ─── manifest.json ───
(
echo {
echo   "manifest_version": 3,
echo   "name": "ApplyPilot",
echo   "version": "1.0.0",
echo   "description": "Autofill job applications and send referral requests to LinkedIn connections.",
echo   "permissions": [
echo     "storage",
echo     "activeTab",
echo     "scripting",
echo     "alarms",
echo     "tabs"
echo   ],
echo   "host_permissions": [
echo     "https://*.workday.com/*",
echo     "https://*.greenhouse.io/*",
echo     "https://*.lever.co/*",
echo     "https://*.ashbyhq.com/*",
echo     "https://*.linkedin.com/*"
echo   ],
echo   "background": {
echo     "service_worker": "src/background/worker.js",
echo     "type": "module"
echo   },
echo   "action": {
echo     "default_popup": "src/popup/popup.html",
echo     "default_icon": {
echo       "16": "assets/icon16.png",
echo       "48": "assets/icon48.png",
echo       "128": "assets/icon128.png"
echo     }
echo   },
echo   "options_page": "src/options/options.html",
echo   "content_scripts": [
echo     {
echo       "matches": [
echo         "https://*.workday.com/*",
echo         "https://*.greenhouse.io/*",
echo         "https://*.lever.co/*",
echo         "https://*.ashbyhq.com/*"
echo       ],
echo       "js": ["src/content/autofill.js"],
echo       "run_at": "document_idle"
echo     },
echo     {
echo       "matches": ["https://*.linkedin.com/*"],
echo       "js": ["src/content/linkedin.js"],
echo       "run_at": "document_idle"
echo     }
echo   ],
echo   "icons": {
echo     "16": "assets/icon16.png",
echo     "48": "assets/icon48.png",
echo     "128": "assets/icon128.png"
echo   }
echo }
) > %ROOT%\extension\manifest.json

echo [2/12] manifest.json created...

:: ─── popup.html ───
(
echo ^<!DOCTYPE html^>
echo ^<html lang="en"^>
echo ^<head^>
echo   ^<meta charset="UTF-8" /^>
echo   ^<meta name="viewport" content="width=device-width, initial-scale=1.0" /^>
echo   ^<title^>ApplyPilot^</title^>
echo   ^<link rel="stylesheet" href="popup.css" /^>
echo ^</head^>
echo ^<body^>
echo   ^<div class="header"^>
echo     ^<div class="logo"^>
echo       ^<div class="logo-mark"^>A^</div^>
echo       ^<div^>
echo         ^<div class="logo-text"^>ApplyPilot^</div^>
echo         ^<div class="logo-sub"^>Job application assistant^</div^>
echo       ^</div^>
echo     ^</div^>
echo     ^<button id="settingsBtn" class="icon-btn" title="Settings"^>&#9881;^</button^>
echo   ^</div^>
echo   ^<div class="stats"^>
echo     ^<div class="stat"^>^<div class="stat-num" id="statApplied"^>0^</div^>^<div class="stat-label"^>Applied^</div^>^</div^>
echo     ^<div class="stat"^>^<div class="stat-num" id="statReferrals"^>0^</div^>^<div class="stat-label"^>Referrals^</div^>^</div^>
echo     ^<div class="stat"^>^<div class="stat-num" id="statPending"^>0^</div^>^<div class="stat-label"^>Pending^</div^>^</div^>
echo   ^</div^>
echo   ^<div class="section"^>
echo     ^<div class="section-title"^>Recent activity^</div^>
echo     ^<div id="activityList"^>^<p class="empty-state"^>No applications yet^</p^>^</div^>
echo   ^</div^>
echo   ^<div class="actions"^>
echo     ^<button class="btn-primary" id="autofillBtn"^>&#9889; Autofill this application^</button^>
echo     ^<button class="btn-secondary" id="linkedinBtn"^>&#128101; Find ^& message connections^</button^>
echo   ^</div^>
echo   ^<div class="footer"^>
echo     ^<span class="plan-badge" id="planBadge"^>Free^</span^>
echo     ^<div class="footer-links"^>
echo       ^<a href="#" id="profileLink"^>Profile^</a^>
echo       ^<a href="#" id="upgradeLink"^>Upgrade^</a^>
echo     ^</div^>
echo   ^</div^>
echo   ^<script src="popup.js"^>^</script^>
echo ^</body^>
echo ^</html^>
) > %ROOT%\extension\src\popup\popup.html

echo [3/12] popup.html created...

:: ─── popup.css ───
(
echo * { box-sizing: border-box; margin: 0; padding: 0; }
echo body { width: 340px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: #fff; color: #1a1a1a; }
echo .header { padding: 14px 16px; border-bottom: 1px solid #f0f0f0; display: flex; align-items: center; justify-content: space-between; }
echo .logo { display: flex; align-items: center; gap: 10px; }
echo .logo-mark { width: 30px; height: 30px; background: #6C63FF; border-radius: 8px; display: flex; align-items: center; justify-content: center; color: #fff; font-size: 15px; font-weight: 700; }
echo .logo-text { font-size: 14px; font-weight: 600; color: #1a1a1a; }
echo .logo-sub { font-size: 11px; color: #999; }
echo .icon-btn { background: none; border: none; cursor: pointer; font-size: 16px; color: #999; padding: 4px; border-radius: 6px; }
echo .icon-btn:hover { background: #f5f5f5; }
echo .stats { display: grid; grid-template-columns: 1fr 1fr 1fr; border-bottom: 1px solid #f0f0f0; }
echo .stat { padding: 12px 14px; border-right: 1px solid #f0f0f0; }
echo .stat:last-child { border-right: none; }
echo .stat-num { font-size: 22px; font-weight: 600; color: #1a1a1a; }
echo .stat-label { font-size: 11px; color: #999; margin-top: 2px; }
echo .section { padding: 12px 16px; }
echo .section-title { font-size: 10px; font-weight: 600; color: #999; text-transform: uppercase; letter-spacing: 0.07em; margin-bottom: 8px; }
echo .activity-item { border: 1px solid #f0f0f0; border-radius: 8px; padding: 9px 11px; margin-bottom: 6px; display: flex; align-items: center; justify-content: space-between; }
echo .job-role { font-size: 13px; font-weight: 500; }
echo .job-co { font-size: 11px; color: #999; margin-top: 2px; }
echo .pill { font-size: 10px; padding: 3px 8px; border-radius: 20px; font-weight: 500; white-space: nowrap; }
echo .pill-sent { background: #EAF3DE; color: #27500A; }
echo .pill-pending { background: #FAEEDA; color: #633806; }
echo .pill-applied { background: #E6F1FB; color: #0C447C; }
echo .empty-state { font-size: 12px; color: #bbb; text-align: center; padding: 12px 0; }
echo .actions { padding: 0 16px 12px; display: flex; flex-direction: column; gap: 7px; }
echo .btn-primary { width: 100%; padding: 10px; border-radius: 8px; background: #6C63FF; color: #fff; border: none; font-size: 13px; font-weight: 500; cursor: pointer; }
echo .btn-primary:hover { background: #5a52e0; }
echo .btn-secondary { width: 100%; padding: 10px; border-radius: 8px; background: #fff; color: #1a1a1a; border: 1px solid #e5e5e5; font-size: 13px; font-weight: 500; cursor: pointer; }
echo .btn-secondary:hover { background: #f9f9f9; }
echo .footer { padding: 9px 16px; border-top: 1px solid #f0f0f0; display: flex; align-items: center; justify-content: space-between; }
echo .plan-badge { font-size: 11px; padding: 2px 8px; border-radius: 20px; background: #EEEDFE; color: #534AB7; font-weight: 500; }
echo .footer-links { display: flex; gap: 12px; }
echo .footer-links a { font-size: 11px; color: #999; text-decoration: none; }
echo .footer-links a:hover { color: #6C63FF; }
) > %ROOT%\extension\src\popup\popup.css

echo [4/12] popup.css created...

:: ─── popup.js ───
(
echo const DB_NAME = 'ApplyPilot';
echo const DB_VERSION = 1;
echo.
echo function openDB^(^) {
echo   return new Promise^(^(resolve, reject^) =^> {
echo     const req = indexedDB.open^(DB_NAME, DB_VERSION^);
echo     req.onupgradeneeded = ^(e^) =^> {
echo       const db = e.target.result;
echo       if ^(!db.objectStoreNames.contains^('applications'^)^) {
echo         db.createObjectStore^('applications', { keyPath: 'id', autoIncrement: true }^);
echo       }
echo       if ^(!db.objectStoreNames.contains^('queue'^)^) {
echo         db.createObjectStore^('queue', { keyPath: 'id', autoIncrement: true }^);
echo       }
echo     };
echo     req.onsuccess = ^(^) =^> resolve^(req.result^);
echo     req.onerror = ^(^) =^> reject^(req.error^);
echo   }^);
echo }
echo.
echo async function getAll^(storeName^) {
echo   const db = await openDB^(^);
echo   return new Promise^(^(resolve^) =^> {
echo     const tx = db.transaction^(storeName, 'readonly'^);
echo     const req = tx.objectStore^(storeName^).getAll^(^);
echo     req.onsuccess = ^(^) =^> resolve^(req.result^);
echo   }^);
echo }
echo.
echo async function loadStats^(^) {
echo   const apps = await getAll^('applications'^);
echo   const queue = await getAll^('queue'^);
echo   const referralsSent = apps.filter^(a =^> a.referralSent^).length;
echo   const pending = queue.filter^(q =^> q.status === 'pending'^).length;
echo   document.getElementById^('statApplied'^).textContent = apps.length;
echo   document.getElementById^('statReferrals'^).textContent = referralsSent;
echo   document.getElementById^('statPending'^).textContent = pending;
echo   renderActivity^(apps.slice^(-3^).reverse^(^)^);
echo }
echo.
echo function renderActivity^(apps^) {
echo   const list = document.getElementById^('activityList'^);
echo   if ^(!apps.length^) { list.innerHTML = '^<p class="empty-state"^>No applications yet^</p^>'; return; }
echo   list.innerHTML = apps.map^(a =^> `
echo     ^<div class="activity-item"^>
echo       ^<div^>^<div class="job-role"^>${a.role ^|^| 'Unknown Role'}^</div^>^<div class="job-co"^>${a.company ^|^| 'Unknown Company'}^</div^>^</div^>
echo       ^<span class="pill ${a.referralSent ? 'pill-sent' : 'pill-applied'}"^>${a.referralSent ? 'Referral sent' : 'Applied'}^</span^>
echo     ^</div^>
echo   `^).join^('^'^);
echo }
echo.
echo document.getElementById^('settingsBtn'^).onclick = ^(^) =^> chrome.runtime.openOptionsPage^(^);
echo document.getElementById^('profileLink'^).onclick = ^(^) =^> chrome.runtime.openOptionsPage^(^);
echo.
echo document.getElementById^('autofillBtn'^).onclick = async ^(^) =^> {
echo   const [tab] = await chrome.tabs.query^({ active: true, currentWindow: true }^);
echo   chrome.tabs.sendMessage^(tab.id, { action: 'AUTOFILL' }^);
echo   window.close^(^);
echo };
echo.
echo document.getElementById^('linkedinBtn'^).onclick = async ^(^) =^> {
echo   const [tab] = await chrome.tabs.query^({ active: true, currentWindow: true }^);
echo   chrome.tabs.sendMessage^(tab.id, { action: 'FIND_CONNECTIONS' }^);
echo   window.close^(^);
echo };
echo.
echo chrome.storage.sync.get^('plan', ^({ plan }^) =^> {
echo   document.getElementById^('planBadge'^).textContent = plan ^|^| 'Free';
echo }^);
echo.
echo loadStats^(^);
) > %ROOT%\extension\src\popup\popup.js

echo [5/12] popup.js created...

:: ─── options.html ───
(
echo ^<!DOCTYPE html^>
echo ^<html lang="en"^>
echo ^<head^>
echo   ^<meta charset="UTF-8" /^>
echo   ^<title^>ApplyPilot - Profile^</title^>
echo   ^<link rel="stylesheet" href="options.css" /^>
echo ^</head^>
echo ^<body^>
echo   ^<div class="container"^>
echo     ^<div class="page-header"^>
echo       ^<div class="logo-mark"^>A^</div^>
echo       ^<div^>^<h1^>ApplyPilot^</h1^>^<p^>Your job application profile^</p^>^</div^>
echo     ^</div^>
echo     ^<form id="profileForm"^>
echo       ^<div class="card"^>
echo         ^<h2^>Personal info^</h2^>
echo         ^<div class="grid-2"^>
echo           ^<div class="field"^>^<label^>Full name^</label^>^<input type="text" id="fullName" placeholder="John Doe" /^>^</div^>
echo           ^<div class="field"^>^<label^>Email^</label^>^<input type="email" id="email" placeholder="john@email.com" /^>^</div^>
echo           ^<div class="field"^>^<label^>Phone^</label^>^<input type="tel" id="phone" placeholder="+1 234 567 8900" /^>^</div^>
echo           ^<div class="field"^>^<label^>Location^</label^>^<input type="text" id="location" placeholder="San Francisco, CA" /^>^</div^>
echo         ^</div^>
echo       ^</div^>
echo       ^<div class="card"^>
echo         ^<h2^>Professional^</h2^>
echo         ^<div class="grid-2"^>
echo           ^<div class="field"^>^<label^>LinkedIn URL^</label^>^<input type="url" id="linkedin" placeholder="https://linkedin.com/in/johndoe" /^>^</div^>
echo           ^<div class="field"^>^<label^>Portfolio / GitHub^</label^>^<input type="url" id="portfolio" placeholder="https://github.com/johndoe" /^>^</div^>
echo           ^<div class="field"^>^<label^>Years of experience^</label^>^<input type="number" id="experience" placeholder="5" /^>^</div^>
echo           ^<div class="field"^>^<label^>Visa status^</label^>
echo             ^<select id="visa"^>
echo               ^<option value=""^>Select...^</option^>
echo               ^<option^>Citizen^</option^>
echo               ^<option^>Permanent Resident^</option^>
echo               ^<option^>H1-B^</option^>
echo               ^<option^>Require sponsorship^</option^>
echo             ^</select^>
echo           ^</div^>
echo         ^</div^>
echo       ^</div^>
echo       ^<div class="card"^>
echo         ^<h2^>Referral message template^</h2^>
echo         ^<p class="hint"^>Use {name} and {role} as placeholders^</p^>
echo         ^<textarea id="messageTemplate" rows="4" placeholder="Hi {name}, I recently applied for the {role} position at your company and would love a referral if you think I'd be a good fit. Happy to share my resume!"^>^</textarea^>
echo       ^</div^>
echo       ^<div class="card"^>
echo         ^<h2^>Autofill settings^</h2^>
echo         ^<div class="field"^>^<label^>Delay between referral messages (seconds)^</label^>^<input type="number" id="messageDelay" value="10" min="5" max="60" /^>^</div^>
echo       ^</div^>
echo       ^<div class="save-row"^>
echo         ^<button type="submit" class="btn-save"^>Save profile^</button^>
echo         ^<span class="save-msg" id="saveMsg"^>^</span^>
echo       ^</div^>
echo     ^</form^>
echo   ^</div^>
echo   ^<script src="options.js"^>^</script^>
echo ^</body^>
echo ^</html^>
) > %ROOT%\extension\src\options\options.html

echo [6/12] options.html created...

:: ─── options.css ───
(
echo * { box-sizing: border-box; margin: 0; padding: 0; }
echo body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: #f7f7f8; color: #1a1a1a; padding: 32px 16px; }
echo .container { max-width: 680px; margin: 0 auto; }
echo .page-header { display: flex; align-items: center; gap: 14px; margin-bottom: 28px; }
echo .logo-mark { width: 40px; height: 40px; background: #6C63FF; border-radius: 10px; display: flex; align-items: center; justify-content: center; color: #fff; font-size: 20px; font-weight: 700; flex-shrink: 0; }
echo .page-header h1 { font-size: 20px; font-weight: 600; }
echo .page-header p { font-size: 13px; color: #999; margin-top: 2px; }
echo .card { background: #fff; border-radius: 12px; border: 1px solid #eee; padding: 20px 24px; margin-bottom: 16px; }
echo .card h2 { font-size: 14px; font-weight: 600; margin-bottom: 16px; color: #1a1a1a; }
echo .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
echo .field { display: flex; flex-direction: column; gap: 5px; }
echo label { font-size: 12px; font-weight: 500; color: #555; }
echo input, select, textarea { width: 100%; padding: 8px 11px; border: 1px solid #e5e5e5; border-radius: 7px; font-size: 13px; color: #1a1a1a; background: #fff; outline: none; font-family: inherit; }
echo input:focus, select:focus, textarea:focus { border-color: #6C63FF; box-shadow: 0 0 0 3px rgba(108,99,255,0.1); }
echo textarea { resize: vertical; }
echo .hint { font-size: 11px; color: #bbb; margin-bottom: 8px; }
echo .save-row { display: flex; align-items: center; gap: 12px; margin-top: 8px; }
echo .btn-save { padding: 10px 28px; background: #6C63FF; color: #fff; border: none; border-radius: 8px; font-size: 14px; font-weight: 500; cursor: pointer; }
echo .btn-save:hover { background: #5a52e0; }
echo .save-msg { font-size: 13px; color: #27500A; }
echo @media (max-width: 500px) { .grid-2 { grid-template-columns: 1fr; } }
) > %ROOT%\extension\src\options\options.css

echo [7/12] options.css created...

:: ─── options.js ───
(
echo const FIELDS = ['fullName','email','phone','location','linkedin','portfolio','experience','visa','messageTemplate','messageDelay'];
echo.
echo function loadProfile^(^) {
echo   chrome.storage.sync.get^('profile', ^({ profile }^) =^> {
echo     if ^(!profile^) return;
echo     FIELDS.forEach^(key =^> {
echo       const el = document.getElementById^(key^);
echo       if ^(el ^&^& profile[key]^) el.value = profile[key];
echo     }^);
echo   }^);
echo }
echo.
echo document.getElementById^('profileForm'^).addEventListener^('submit', ^(e^) =^> {
echo   e.preventDefault^(^);
echo   const profile = {};
echo   FIELDS.forEach^(key =^> {
echo     const el = document.getElementById^(key^);
echo     if ^(el^) profile[key] = el.value.trim^(^);
echo   }^);
echo   chrome.storage.sync.set^({ profile }, ^(^) =^> {
echo     const msg = document.getElementById^('saveMsg'^);
echo     msg.textContent = 'Saved!';
echo     setTimeout^(^(^) =^> msg.textContent = '', 2000^);
echo   }^);
echo }^);
echo.
echo loadProfile^(^);
) > %ROOT%\extension\src\options\options.js

echo [8/12] options.js created...

:: ─── autofill.js ───
(
echo const FIELD_MAP = [
echo   { keys: ['first name', 'firstname', 'given name'],        profileKey: 'firstName' },
echo   { keys: ['last name', 'lastname', 'surname', 'family'],   profileKey: 'lastName' },
echo   { keys: ['full name', 'fullname', 'your name'],           profileKey: 'fullName' },
echo   { keys: ['email', 'e-mail'],                              profileKey: 'email' },
echo   { keys: ['phone', 'mobile', 'telephone'],                 profileKey: 'phone' },
echo   { keys: ['location', 'city', 'address'],                  profileKey: 'location' },
echo   { keys: ['linkedin'],                                     profileKey: 'linkedin' },
echo   { keys: ['portfolio', 'website', 'github'],               profileKey: 'portfolio' },
echo   { keys: ['years of experience', 'experience'],            profileKey: 'experience' },
echo   { keys: ['visa', 'work authoriz', 'sponsorship'],         profileKey: 'visa' },
echo ];
echo.
echo function getProfile^(^) {
echo   return new Promise^(resolve =^> chrome.storage.sync.get^('profile', ^({ profile }^) =^> resolve^(profile ^|^| {}^)^)^);
echo }
echo.
echo function getLabelText^(input^) {
echo   if ^(input.labels ^&^& input.labels[0]^) return input.labels[0].textContent.toLowerCase^(^).trim^(^);
echo   const ariaLabel = input.getAttribute^('aria-label'^) ^|^| '';
echo   if ^(ariaLabel^) return ariaLabel.toLowerCase^(^);
echo   const placeholder = input.getAttribute^('placeholder'^) ^|^| '';
echo   return placeholder.toLowerCase^(^);
echo }
echo.
echo function triggerReactUpdate^(input, value^) {
echo   const nativeInputSetter = Object.getOwnPropertyDescriptor^(window.HTMLInputElement.prototype, 'value'^);
echo   if ^(nativeInputSetter^) nativeInputSetter.set.call^(input, value^);
echo   else input.value = value;
echo   input.dispatchEvent^(new Event^('input',  { bubbles: true }^)^);
echo   input.dispatchEvent^(new Event^('change', { bubbles: true }^)^);
echo   input.dispatchEvent^(new Event^('blur',   { bubbles: true }^)^);
echo }
echo.
echo async function autofillPage^(^) {
echo   const profile = await getProfile^(^);
echo   if ^(!profile.fullName^) {
echo     alert^('ApplyPilot: Please set up your profile first ^(click the extension icon ^> Profile^)'^);
echo     return;
echo   }
echo   profile.firstName = profile.fullName.split^(' '^)[0] ^|^| '';
echo   profile.lastName  = profile.fullName.split^(' '^).slice^(1^).join^(' '^) ^|^| '';
echo.
echo   let filled = 0;
echo   const inputs = document.querySelectorAll^('input:not^([type=hidden]^):not^([type=submit]^):not^([type=checkbox]^), textarea, select'^);
echo.
echo   inputs.forEach^(input =^> {
echo     const labelText = getLabelText^(input^);
echo     if ^(!labelText^) return;
echo     for ^(const mapping of FIELD_MAP^) {
echo       const matched = mapping.keys.some^(k =^> labelText.includes^(k^)^);
echo       if ^(matched ^&^& profile[mapping.profileKey]^) {
echo         triggerReactUpdate^(input, profile[mapping.profileKey]^);
echo         filled++;
echo         break;
echo       }
echo     }
echo   }^);
echo.
echo   showToast^(`ApplyPilot: Filled ${filled} fields`^);
echo   logApplication^(profile^);
echo }
echo.
echo function logApplication^(profile^) {
echo   const req = indexedDB.open^('ApplyPilot', 1^);
echo   req.onupgradeneeded = e =^> e.target.result.createObjectStore^('applications', { keyPath: 'id', autoIncrement: true }^);
echo   req.onsuccess = e =^> {
echo     const db = e.target.result;
echo     const tx = db.transaction^('applications', 'readwrite'^);
echo     tx.objectStore^('applications'^).add^({
echo       url: window.location.href,
echo       company: document.title,
echo       role: '',
echo       appliedAt: new Date^(^).toISOString^(^),
echo       referralSent: false
echo     }^);
echo   };
echo }
echo.
echo function showToast^(msg^) {
echo   const toast = document.createElement^('div'^);
echo   toast.textContent = msg;
echo   toast.style.cssText = 'position:fixed;bottom:24px;right:24px;background:#6C63FF;color:#fff;padding:10px 18px;border-radius:8px;font-size:13px;font-family:sans-serif;z-index:999999;box-shadow:0 4px 12px rgba(0,0,0,0.15)';
echo   document.body.appendChild^(toast^);
echo   setTimeout^(^(^) =^> toast.remove^(^), 3000^);
echo }
echo.
echo chrome.runtime.onMessage.addListener^(^(msg^) =^> {
echo   if ^(msg.action === 'AUTOFILL'^) autofillPage^(^);
echo }^);
) > %ROOT%\extension\src\content\autofill.js

echo [9/12] autofill.js created...

:: ─── linkedin.js ───
(
echo const DELAY_MS = 10000;
echo.
echo function getProfile^(^) {
echo   return new Promise^(resolve =^> chrome.storage.sync.get^('profile', ^({ profile }^) =^> resolve^(profile ^|^| {}^)^)^);
echo }
echo.
echo function getSettings^(^) {
echo   return new Promise^(resolve =^> chrome.storage.sync.get^('profile', ^({ profile }^) =^> {
echo     resolve^({ delay: parseInt^(profile?.messageDelay ^|^| '10', 10^) * 1000 }^);
echo   }^)^);
echo }
echo.
echo function buildMessage^(template, name, role^) {
echo   return template
echo     .replace^(/\{name\}/gi, name^)
echo     .replace^(/\{role\}/gi, role ^|^| 'this role'^);
echo }
echo.
echo function sleep^(ms^) { return new Promise^(r =^> setTimeout^(r, ms^)^); }
echo.
echo function showToast^(msg, color = '#6C63FF'^) {
echo   const t = document.createElement^('div'^);
echo   t.textContent = msg;
echo   t.style.cssText = `position:fixed;bottom:24px;right:24px;background:${color};color:#fff;padding:10px 18px;border-radius:8px;font-size:13px;font-family:sans-serif;z-index:999999`;
echo   document.body.appendChild^(t^);
echo   setTimeout^(^(^) =^> t.remove^(^), 3000^);
echo }
echo.
echo function injectReferralButtons^(^) {
echo   const cards = document.querySelectorAll^('[data-view-name="search-entity-result-universal-template"]'^);
echo   if ^(!cards.length^) return;
echo.
echo   cards.forEach^(card =^> {
echo     if ^(card.querySelector^('.ap-referral-btn'^)^) return;
echo     const badge = card.querySelector^('.dist-value'^);
echo     if ^(!badge ^|^| badge.textContent.trim^(^) !== '1st'^) return;
echo.
echo     const nameEl = card.querySelector^('.entity-result__title-text'^);
echo     const name = nameEl ? nameEl.textContent.trim^(^).split^('\n'^)[0].trim^(^) : 'there';
echo.
echo     const btn = document.createElement^('button'^);
echo     btn.className = 'ap-referral-btn';
echo     btn.textContent = 'Ask for referral';
echo     btn.style.cssText = 'margin-left:8px;padding:5px 12px;background:#6C63FF;color:#fff;border:none;border-radius:16px;font-size:12px;font-weight:500;cursor:pointer;font-family:sans-serif';
echo     btn.onclick = ^(^) =^> queueMessage^(name, card^);
echo.
echo     const actionsRow = card.querySelector^('.entity-result__actions'^) ^|^| card;
echo     actionsRow.appendChild^(btn^);
echo   }^);
echo }
echo.
echo async function queueMessage^(name, card^) {
echo   const req = indexedDB.open^('ApplyPilot', 1^);
echo   req.onupgradeneeded = e =^> e.target.result.createObjectStore^('queue', { keyPath: 'id', autoIncrement: true }^);
echo   req.onsuccess = e =^> {
echo     const db = e.target.result;
echo     const tx = db.transaction^('queue', 'readwrite'^);
echo     tx.objectStore^('queue'^).add^({ name, status: 'pending', addedAt: new Date^(^).toISOString^(^) }^);
echo   };
echo   showToast^(`Added ${name} to referral queue`^);
echo   chrome.runtime.sendMessage^({ action: 'START_QUEUE' }^);
echo }
echo.
echo chrome.runtime.onMessage.addListener^(^(msg^) =^> {
echo   if ^(msg.action === 'FIND_CONNECTIONS'^) {
echo     injectReferralButtons^(^);
echo     showToast^('ApplyPilot: Referral buttons added to 1st connections'^);
echo   }
echo }^);
echo.
echo const observer = new MutationObserver^(^(^) =^> injectReferralButtons^(^)^);
echo observer.observe^(document.body, { childList: true, subtree: true }^);
) > %ROOT%\extension\src\content\linkedin.js

echo [10/12] linkedin.js created...

:: ─── worker.js ───
(
echo const DB_NAME = 'ApplyPilot';
echo.
echo function openDB^(^) {
echo   return new Promise^(^(resolve, reject^) =^> {
echo     const req = indexedDB.open^(DB_NAME, 1^);
echo     req.onupgradeneeded = e =^> {
echo       const db = e.target.result;
echo       if ^(!db.objectStoreNames.contains^('queue'^)^) db.createObjectStore^('queue', { keyPath: 'id', autoIncrement: true }^);
echo       if ^(!db.objectStoreNames.contains^('applications'^)^) db.createObjectStore^('applications', { keyPath: 'id', autoIncrement: true }^);
echo     };
echo     req.onsuccess = ^(^) =^> resolve^(req.result^);
echo     req.onerror = ^(^) =^> reject^(req.error^);
echo   }^);
echo }
echo.
echo async function getNextPending^(^) {
echo   const db = await openDB^(^);
echo   return new Promise^(resolve =^> {
echo     const tx = db.transaction^('queue', 'readonly'^);
echo     const req = tx.objectStore^('queue'^).getAll^(^);
echo     req.onsuccess = ^(^) =^> resolve^(req.result.find^(r =^> r.status === 'pending'^) ^|^| null^);
echo   }^);
echo }
echo.
echo async function markSent^(id^) {
echo   const db = await openDB^(^);
echo   return new Promise^(resolve =^> {
echo     const tx = db.transaction^('queue', 'readwrite'^);
echo     const store = tx.objectStore^('queue'^);
echo     const req = store.get^(id^);
echo     req.onsuccess = ^(^) =^> {
echo       const item = req.result;
echo       item.status = 'sent';
echo       item.sentAt = new Date^(^).toISOString^(^);
echo       store.put^(item^);
echo       resolve^(^);
echo     };
echo   }^);
echo }
echo.
echo async function processNext^(^) {
echo   const item = await getNextPending^(^);
echo   if ^(!item^) return;
echo.
echo   const [tab] = await chrome.tabs.query^({ url: '*://*.linkedin.com/*' }^);
echo   if ^(!tab^) return;
echo.
echo   const profile = await new Promise^(r =^> chrome.storage.sync.get^('profile', ^({ profile }^) =^> r^(profile ^|^| {}^)^)^);
echo   const delay = parseInt^(profile.messageDelay ^|^| '10', 10^) * 1000;
echo.
echo   await markSent^(item.id^);
echo   chrome.tabs.sendMessage^(tab.id, { action: 'SEND_MESSAGE', contact: item }^);
echo.
echo   const next = await getNextPending^(^);
echo   if ^(next^) {
echo     chrome.alarms.create^('nextReferral', { delayInMinutes: delay / 60000 }^);
echo   }
echo }
echo.
echo chrome.runtime.onMessage.addListener^(^(msg^) =^> {
echo   if ^(msg.action === 'START_QUEUE'^) processNext^(^);
echo }^);
echo.
echo chrome.alarms.onAlarm.addListener^(^(alarm^) =^> {
echo   if ^(alarm.name === 'nextReferral'^) processNext^(^);
echo }^);
) > %ROOT%\extension\src\background\worker.js

echo [11/12] worker.js created...

:: ─── backend/index.js ───
(
echo const express = require^('express'^);
echo const mongoose = require^('mongoose'^);
echo const cors = require^('cors'^);
echo require^('dotenv'^).config^(^);
echo.
echo const app = express^(^);
echo app.use^(cors^(^)^);
echo app.use^(express.json^(^)^);
echo.
echo mongoose.connect^(process.env.MONGO_URI ^|^| 'mongodb://localhost:27017/applypilot'^);
echo.
echo app.use^('/api/auth',    require^('./routes/auth'^)^);
echo app.use^('/api/quota',   require^('./routes/quota'^)^);
echo app.use^('/api/billing', require^('./routes/billing'^)^);
echo.
echo app.listen^(process.env.PORT ^|^| 4000, ^(^) =^> console.log^('ApplyPilot API running on port 4000'^)^);
) > %ROOT%\backend\index.js

:: ─── backend/.env.example ───
(
echo MONGO_URI=mongodb://localhost:27017/applypilot
echo JWT_SECRET=your_jwt_secret_here
echo STRIPE_SECRET_KEY=sk_test_xxx
echo STRIPE_WEBHOOK_SECRET=whsec_xxx
echo PORT=4000
) > %ROOT%\backend\.env.example

:: ─── backend/models/User.js ───
(
echo const mongoose = require^('mongoose'^);
echo const UserSchema = new mongoose.Schema^({
echo   email:     { type: String, required: true, unique: true },
echo   name:      String,
echo   plan:      { type: String, default: 'free' },
echo   stripeId:  String,
echo   quota: {
echo     autofills:  { type: Number, default: 0 },
echo     referrals:  { type: Number, default: 0 },
echo     resetAt:    { type: Date, default: Date.now }
echo   }
echo }, { timestamps: true }^);
echo module.exports = mongoose.model^('User', UserSchema^);
) > %ROOT%\backend\models\User.js

:: ─── backend/routes/quota.js ───
(
echo const router = require^('express'^).Router^(^);
echo const User = require^('../models/User'^);
echo.
echo const LIMITS = { free: { autofills: 5, referrals: 3 }, pro: { autofills: 9999, referrals: 9999 } };
echo.
echo router.post^('/check', async ^(req, res^) =^> {
echo   const { email, action } = req.body;
echo   const user = await User.findOne^({ email }^);
echo   if ^(!user^) return res.status^(404^).json^({ ok: false, error: 'User not found' }^);
echo   const limit = LIMITS[user.plan][action];
echo   const used  = user.quota[action + 's'] ^|^| 0;
echo   if ^(used ^>= limit^) return res.json^({ ok: false, error: 'Quota exceeded', upgrade: true }^);
echo   await User.updateOne^({ email }, { $inc: { [`quota.${action}s`]: 1 } }^);
echo   res.json^({ ok: true, remaining: limit - used - 1 }^);
echo }^);
echo.
echo module.exports = router;
) > %ROOT%\backend\routes\quota.js

:: ─── backend/routes/auth.js ───
(
echo const router = require^('express'^).Router^(^);
echo const User = require^('../models/User'^);
echo.
echo router.post^('/register', async ^(req, res^) =^> {
echo   try {
echo     const { email, name } = req.body;
echo     let user = await User.findOne^({ email }^);
echo     if ^(!user^) user = await User.create^({ email, name }^);
echo     res.json^({ ok: true, user: { email: user.email, plan: user.plan } }^);
echo   } catch ^(e^) { res.status^(500^).json^({ ok: false, error: e.message }^); }
echo }^);
echo.
echo module.exports = router;
) > %ROOT%\backend\routes\auth.js

:: ─── backend/routes/billing.js ───
(
echo const router = require^('express'^).Router^(^);
echo.
echo router.post^('/webhook', express.raw^({ type: 'application/json' }^), ^(req, res^) =^> {
echo   res.json^({ received: true }^);
echo }^);
echo.
echo module.exports = router;
) > %ROOT%\backend\routes\billing.js

:: ─── backend/package.json ───
(
echo {
echo   "name": "applypilot-backend",
echo   "version": "1.0.0",
echo   "main": "index.js",
echo   "scripts": { "dev": "nodemon index.js", "start": "node index.js" },
echo   "dependencies": {
echo     "cors": "^2.8.5",
echo     "dotenv": "^16.0.0",
echo     "express": "^4.18.2",
echo     "mongoose": "^7.0.0",
echo     "stripe": "^12.0.0"
echo   },
echo   "devDependencies": { "nodemon": "^3.0.0" }
echo }
) > %ROOT%\backend\package.json

:: ─── README.md ───
(
echo # ApplyPilot
echo.
echo Chrome extension to autofill job applications and send LinkedIn referral requests.
echo.
echo ## Project Structure
echo.
echo ```
echo applypilot/
echo   extension/   - Chrome extension (load unpacked in chrome://extensions)
echo   backend/     - Node/Express API
echo   landing/     - Marketing site (coming soon)
echo ```
echo.
echo ## Quick Start
echo.
echo ### Extension
echo 1. Open Chrome and go to `chrome://extensions`
echo 2. Enable "Developer mode" (top right toggle)
echo 3. Click "Load unpacked" and select the `extension/` folder
echo.
echo ### Backend
echo ```bash
echo cd backend
echo npm install
echo cp .env.example .env
echo npm run dev
echo ```
echo.
echo ## Build Phases
echo - [x] Phase 1: Scaffold + profile storage
echo - [x] Phase 2: Form autofill (Workday, Greenhouse, Lever)
echo - [x] Phase 3: LinkedIn 1st connection outreach + 10s queue
echo - [ ] Phase 4: Backend quota + Stripe billing
echo - [ ] Phase 5: Landing page + Chrome Web Store listing
) > %ROOT%\README.md

echo [12/12] Backend, README created...

echo.
echo  ================================
echo   All done! Next steps:
echo  ================================
echo.
echo  1. cd applypilot\backend
echo     npm install
echo     copy .env.example .env
echo     npm run dev
echo.
echo  2. Open Chrome - go to chrome://extensions
echo     Turn on Developer mode
echo     Click "Load unpacked"
echo     Select the applypilot\extension folder
echo.
echo  3. Visit any Workday/Greenhouse job and
echo     click the ApplyPilot icon to test autofill
echo.
pause
