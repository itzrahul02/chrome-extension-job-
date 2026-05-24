// ApplyPilot - Autofill Content Script
// Handles Workday (Angular/React), Greenhouse, Lever, Ashby

(function () {
  'use strict';

  // Prevent double initialization (background worker may inject a second copy)
  if (window.__applypilotLoaded) return;
  window.__applypilotLoaded = true;

  // Groq API key — read from chrome.storage.local (set by options page).
  // config.js global is unreliable in content script IIFE scope.
  let _GROQ_KEY = '';
  try { if (typeof GROQ_API_KEY !== 'undefined' && GROQ_API_KEY) _GROQ_KEY = GROQ_API_KEY; } catch(e) {}
  // Load from storage as primary source (options page saves it there)
  try {
    chrome.storage.local.get('groqApiKey', ({ groqApiKey }) => {
      if (groqApiKey) _GROQ_KEY = groqApiKey;
      console.log('[ApplyPilot] Loaded. API key available:', !!_GROQ_KEY);
    });
  } catch(e) {
    console.log('[ApplyPilot] Loaded. API key available:', !!_GROQ_KEY);
  }

  // ── Profile key → regex patterns that match field labels / names / data-attrs ──
  const FIELD_RULES = [
    { key: 'firstName',      patterns: [/first[\s_-]?name/i, /fname/i, /given[\s_-]?name/i, /legalNameSection_firstName/i, /forename/i] },
    { key: 'lastName',       patterns: [/last[\s_-]?name/i, /lname/i, /family[\s_-]?name/i, /surname/i, /legalNameSection_lastName/i] },
    { key: 'fullName',       patterns: [/full[\s_-]?name/i, /^name$/i, /your[\s_-]?name/i, /applicant[\s_-]?name/i, /candidate[\s_-]?name/i] },
    { key: 'email',          patterns: [/e[\s-]?mail/i, /emailAddress/i, /email[\s_-]?(id|address)?/i] },
    { key: 'phone',          patterns: [/phone/i, /mobile/i, /cell/i, /telephone/i, /contact[\s_-]?number/i, /ph\.?\s*no/i, /mob\.?\s*no/i] },
    { key: 'address',        patterns: [/address[\s_-]?(line[\s_-]?1)?/i, /street/i, /addr/i] },
    { key: 'city',           patterns: [/\bcity\b/i, /\btown\b/i, /municipality/i, /district/i, /location\s*\(\s*city\s*\)/i] },
    { key: 'state',          patterns: [/\bstate\b/i, /province/i, /region/i] },
    { key: 'zip',            patterns: [/zip/i, /postal/i, /postcode/i, /pin[\s_-]?code/i, /pincode/i] },
    { key: 'country',        patterns: [/country/i] },
    { key: 'linkedin',       patterns: [/linkedin/i] },
    { key: 'twitter',        patterns: [/(^|\b)(twitter|x\.com|x\s*profile)(\b|$)/i] },
    { key: 'github',         patterns: [/github/i, /git[\s_-]?hub/i] },
    { key: 'portfolio',      patterns: [/portfolio/i, /personal[\s_-]?website/i, /personal[\s_-]?url/i] },
    { key: 'website',        patterns: [/website/i, /web[\s_-]?url/i, /home[\s_-]?page/i] },
    { key: 'coverLetter',    patterns: [/cover[\s_-]?letter/i, /additional[\s_-]?info/i, /motivation[\s_-]?letter/i, /why[\s_-]?(do\s+)?you/i, /tell[\s_-]?us/i, /^message$/i] },
    { key: 'salary',         patterns: [/salary/i, /compensation/i, /pay[\s_-]?expect/i, /\bctc\b/i, /expected[\s_-]?ctc/i, /desired[\s_-]?salary/i, /annual[\s_-]?salary/i, /\bpackage\b/i, /\bstipend\b/i] },
    { key: 'startDate',      patterns: [/start[\s_-]?date/i, /available[\s_-]?(from|date)?/i, /earliest[\s_-]?start/i, /join[\s_-]?date/i, /joining[\s_-]?date/i, /when[\s_-]?can[\s_-]?you[\s_-]?(start|join)/i] },
    { key: 'noticePeriod',   patterns: [/notice[\s_-]?period/i, /\bnotice\b/i, /how[\s_-]?soon/i, /\bavailability\b/i] },
    { key: 'yearsExp',       patterns: [/years?.?of.?exp/i, /experience[\s_-]?year/i, /total[\s_-]?exp/i, /years?[\s_-]?(work|professional|relevant|industry)/i, /how[\s_-]?many[\s_-]?years/i] },
    // Work experience as a text field (e.g. "Work Experience" / "Work" / "Experience" labels on textarea/input)
    { key: 'workSummary',    patterns: [/work[\s_-]?(experience|history|background|summary)/i, /professional[\s_-]?(experience|background|summary|history)/i, /employment[\s_-]?(history|background|details)/i, /^experience$/i, /^work$/i, /career[\s_-]?(summary|profile|history)/i, /job[\s_-]?(history|experience)/i] },
    { key: 'university',     patterns: [/university/i, /college/i, /school[\s_-]?name/i, /institution/i, /institute/i, /alma[\s_-]?mater/i] },
    { key: 'fieldOfStudy',   patterns: [/field[\s_-]?of[\s_-]?study/i, /\bmajor\b/i, /specializ/i, /concentration/i, /discipline/i, /area[\s_-]?of[\s_-]?study/i, /subject/i] },
    { key: 'degree',         patterns: [/degree/i, /qualification/i, /education[\s_-]?level/i, /highest[\s_-]?education/i] },
    { key: 'gpa',            patterns: [/gpa/i, /cgpa/i, /\bgrade\b/i, /percentage/i, /\bmarks\b/i] },
    { key: 'skills',         patterns: [/skills?/i, /competenc/i, /expertise/i, /technologies/i, /tech[\s_-]?stack/i] },
    { key: 'currentTitle',   patterns: [/current[\s_-]?(job[\s_-]?)?(title|role|position|designation)/i, /job[\s_-]?title/i, /position[\s_-]?title/i, /\bdesignation\b/i, /current[\s_-]?role/i] },
    { key: 'currentCompany', patterns: [/current[\s_-]?(company|employer|org)/i, /\bemployer\b/i, /company[\s_-]?name/i, /organization[\s_-]?name/i, /^company$/i] },
    { key: 'roleDescription', patterns: [/role[\s_-]?description/i, /job[\s_-]?description/i, /responsibilities/i, /description[\s_-]?of[\s_-]?role/i, /describe[\s_-]?(your|the)[\s_-]?(role|work|job)/i, /key[\s_-]?responsibilities/i, /duties/i] },
    { key: 'workLocation',   patterns: [/^\s*location\s*[\*]?\s*$/i, /^your\s+location/i, /current[\s_-]?location/i, /preferred[\s_-]?location/i, /work[\s_-]?location/i, /job[\s_-]?location/i, /office[\s_-]?location/i, /where[\s_-]?are[\s_-]?you[\s_-]?located/i, /^location\s*\(/i, /[\[._-]location[\]._-]?$/i, /location$/i] },
  ];

  // ── Fuzzy keyword fallback — catches labels that contain relevant tokens ──
  const FUZZY_KEYWORD_MAP = [
    { key: 'firstName',      tokens: ['first', 'given', 'fname'] },
    { key: 'lastName',       tokens: ['last', 'family', 'surname', 'lname'] },
    { key: 'email',          tokens: ['email', 'mail'] },
    { key: 'phone',          tokens: ['phone', 'mobile', 'cell', 'tel', 'contact'] },
    { key: 'address',        tokens: ['address', 'street'] },
    { key: 'city',           tokens: ['city', 'town'] },
    { key: 'state',          tokens: ['state', 'province'] },
    { key: 'zip',            tokens: ['zip', 'postal', 'pin', 'postcode'] },
    { key: 'country',        tokens: ['country'] },
    { key: 'twitter',        tokens: ['twitter', 'x', 'handle'] },
    { key: 'coverLetter',    tokens: ['cover', 'letter', 'motivation', 'message'] },
    { key: 'salary',         tokens: ['salary', 'ctc', 'compensation', 'pay', 'package', 'wage'] },
    { key: 'noticePeriod',   tokens: ['notice', 'joining', 'availability'] },
    { key: 'yearsExp',       tokens: ['years', 'total', 'exp'] },
    { key: 'workSummary',    tokens: ['work', 'experience', 'employment', 'professional', 'background', 'career'] },
    { key: 'university',     tokens: ['university', 'college', 'institute', 'school'] },
    { key: 'fieldOfStudy',   tokens: ['field', 'study', 'major', 'subject', 'specialization', 'concentration'] },
    { key: 'degree',         tokens: ['degree', 'qualification', 'education'] },
    { key: 'skills',         tokens: ['skills', 'expertise', 'competencies', 'technologies'] },
    { key: 'currentTitle',   tokens: ['title', 'role', 'designation', 'position'] },
    { key: 'currentCompany', tokens: ['company', 'employer', 'organization'] },
    { key: 'roleDescription', tokens: ['description', 'responsibilities', 'duties'] },
    { key: 'workLocation',   tokens: ['location', 'current', 'preferred', 'office'] },
  ];

  function fuzzyMatchKey(text) {
    const norm = text.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
    const tokenSet = new Set(norm.split(' '));
    let best = null;
    let bestScore = 0;
    for (const { key, tokens } of FUZZY_KEYWORD_MAP) {
      let score = 0;
      for (const kw of tokens) {
        if (tokenSet.has(kw)) score += 2;       // exact word match
        else if (norm.includes(kw)) score += 1; // substring match
      }
      if (score > bestScore) { bestScore = score; best = key; }
    }
    return bestScore >= 2 ? best : null;
  }

  function getProfile(cb) {
    try {
      if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.sync) {
        console.warn('[ApplyPilot] chrome.storage unavailable in this context; skipping autofill.');
        cb(null);
        return;
      }
      chrome.storage.sync.get('profile', ({ profile }) => cb(profile || {}));
    } catch (e) {
      console.warn('[ApplyPilot] chrome.storage error:', e.message);
      cb(null);
    }
  }

  function getFullName(p) {
    if (p.fullName) return p.fullName;
    return [p.firstName, p.lastName].filter(Boolean).join(' ');
  }

  function getValue(key, profile) {
    // For education/experience arrays, get the first (most recent) entry
    const edu0 = (profile.education && profile.education[0]) || {};
    const exp0 = (profile.experience && profile.experience[0]) || {};
    const map = {
      firstName:      profile.firstName   || '',
      lastName:       profile.lastName    || '',
      fullName:       getFullName(profile),
      email:          profile.email       || '',
      phone:          profile.phone       || '',
      address:        profile.address     || '',
      state:          profile.state       || '',
      zip:            profile.zip         || '',
      country:        profile.country     || '',
      linkedin:       profile.linkedin    || '',
      twitter:        profile.twitter     || '',
      github:         profile.github      || '',
      portfolio:      profile.portfolio   || '',
      website:        profile.portfolio   || profile.github || '',
      coverLetter:    profile.coverLetter || '',
      salary:         profile.salary      || '',
      startDate:      profile.noticePeriod || 'Immediately',
      noticePeriod:   profile.noticePeriod || '',
      yearsExp:       profile.yearsExp    || '',
      university:     edu0.college        || '',
      degree:         edu0.degree ? (edu0.degree + (edu0.field ? ' in ' + edu0.field : '')) : '',
      fieldOfStudy:   edu0.field          || '',
      gpa:            edu0.gpa            || '',
      skills:         (profile.skills || []).join(', '),
      // Current role
      currentTitle:   exp0.title          || '',
      currentCompany: exp0.company        || '',
      // Role description (bullets only, no title prefix)
      roleDescription: exp0.description   || '',
      // Personal city (for "city" / "where do you live" fields)
      city:           profile.city || '',
      // Work experience location (for "location" / "job location" fields)
      workLocation:   exp0.location || '',
      // Work summary for generic "experience" text fields
      workSummary: exp0.title
        ? [exp0.title + (exp0.company ? ' at ' + exp0.company : ''), exp0.description].filter(Boolean).join('\n')
        : '',
    };
    return map[key] !== undefined ? map[key] : '';
  }

  function matchKey(text) {
    if (!text) return null;
    const t = text.trim();

    // Priority: if the hint clearly indicates a location field, return workLocation immediately
    // This prevents patterns like workSummary (/work[\s_-]?experience/i) from stealing
    // hints like "workExperience[0].location" or "job_location"
    if (/\blocation\b/i.test(t) && !/relocation|location\s*type|location\s*preference\s*type/i.test(t)) {
      return 'workLocation';
    }

    // 1. Regex pass first (high confidence)
    for (const rule of FIELD_RULES) {
      for (const pat of rule.patterns) {
        if (pat.test(t)) return rule.key;
      }
    }
    // 2. Fuzzy keyword scoring fallback
    return fuzzyMatchKey(t);
  }

  function getHints(el) {
    const hints = [];
    if (el.getAttribute('aria-label'))         hints.push(el.getAttribute('aria-label'));
    if (el.getAttribute('placeholder'))        hints.push(el.getAttribute('placeholder'));
    if (el.getAttribute('name'))               hints.push(el.getAttribute('name'));
    if (el.getAttribute('id'))                 hints.push(el.getAttribute('id'));
    if (el.getAttribute('data-automation-id')) hints.push(el.getAttribute('data-automation-id'));
    if (el.getAttribute('autocomplete'))       hints.push(el.getAttribute('autocomplete'));

    const labelledBy = el.getAttribute('aria-labelledby');
    if (labelledBy) {
      labelledBy.split(' ').forEach(id => {
        const ref = document.getElementById(id);
        if (ref) hints.push(ref.textContent);
      });
    }
    if (el.id) {
      try {
        const label = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
        if (label) hints.push(label.textContent);
      } catch (_) {}
    }
    const wrapLabel = el.closest('label');
    if (wrapLabel) hints.push(wrapLabel.textContent);

    const parent = el.parentElement;
    if (parent) {
      const prevLabel = parent.querySelector('label, [data-automation-id$="Label"], .gwt-Label');
      if (prevLabel && prevLabel !== el) hints.push(prevLabel.textContent);
    }

    // Check preceding sibling elements — but ONLY actual label-like elements, not other field containers
    const wrapper = el.closest('[data-automation-id], .css-1hwfws3, [class*="formField"], [class*="form-group"]') || el.parentElement;
    if (wrapper) {
      let prev = wrapper.previousElementSibling;
      // Only use preceding sibling if it's a label-like element (not another form field container)
      if (prev && prev.textContent && prev.textContent.trim().length < 60) {
        const hasInput = prev.querySelector && prev.querySelector('input, textarea, select, [role="combobox"]');
        if (!hasInput) {
          hints.push(prev.textContent);
        }
      }
    }

    // For Workday: check the parent's label child that appears before the input
    const fieldContainer = el.closest('[data-automation-id]');
    if (fieldContainer) {
      const labelEl = fieldContainer.querySelector('label, [data-automation-id$="formLabel"], [data-automation-id$="Label"]');
      if (labelEl && labelEl !== el) hints.push(labelEl.textContent);
    }

    // Broader label detection: walk up to find text-bearing elements above the input
    // Handles cases where labels are <div>, <span>, <p>, <h3>, etc. not proper <label>
    {
      let container = el.parentElement;
      let foundBroadLabel = false;
      for (let depth = 0; depth < 4 && container && !foundBroadLabel; depth++) {
        // Check immediate previous siblings of each ancestor
        let prevSib = container.previousElementSibling;
        if (prevSib && prevSib.textContent && prevSib.textContent.trim().length > 0 && prevSib.textContent.trim().length < 60) {
          const hasInput = prevSib.querySelector && prevSib.querySelector('input, textarea, select, [role="combobox"]');
          if (!hasInput) {
            hints.push(prevSib.textContent.trim());
            foundBroadLabel = true;
            break;
          }
        }
        // Check for label-like children BEFORE the input in the same container
        const children = Array.from(container.children);
        const elIdx = children.indexOf(el) >= 0 ? children.indexOf(el) : children.indexOf(el.parentElement);
        for (let i = elIdx - 1; i >= 0; i--) {
          const child = children[i];
          if (child && child.textContent && child.textContent.trim().length > 0 && child.textContent.trim().length < 60) {
            const hasInput = child.querySelector && child.querySelector('input, textarea, select, [role="combobox"]');
            if (!hasInput) {
              hints.push(child.textContent.trim());
              foundBroadLabel = true;
              break;
            }
          }
        }
        container = container.parentElement;
      }
    }

    return hints;
  }

  function normalizeText(value) {
    return String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
  }

  function normalizeUrlish(value) {
    return String(value || '')
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/^www\./, '')
      .replace(/\/$/, '');
  }

  function getElementCurrentValue(el) {
    if (!el) return '';
    if (el.tagName === 'SELECT') {
      const selected = el.options && el.selectedIndex >= 0 ? el.options[el.selectedIndex] : null;
      const selectedText = selected ? selected.textContent : '';
      return (el.value || selectedText || '').trim();
    }
    if (el.isContentEditable || el.getAttribute('contenteditable') === 'true') {
      return (el.textContent || '').trim();
    }
    return String(el.value || '').trim();
  }

  function hasSameMeaningfulValue(el, nextValue) {
    const nextNorm = normalizeText(nextValue);
    if (!nextNorm) return false;

    const current = getElementCurrentValue(el);
    const currentNorm = normalizeText(current);
    if (!currentNorm) return false;

    const sameText = currentNorm === nextNorm || currentNorm.includes(nextNorm) || nextNorm.includes(currentNorm);
    if (sameText) return true;

    const urlLike = /linkedin|github|twitter|x\.com|http/i.test(nextNorm) || /linkedin|github|twitter|x\.com|http/i.test(currentNorm);
    if (urlLike && normalizeUrlish(current) === normalizeUrlish(nextValue)) return true;

    return false;
  }

  function markAppliedValue(el, value) {
    if (!el || !el.dataset) return;
    el.dataset.applypilotLast = normalizeText(value);
    el.dataset.applypilotTs = String(Date.now());
  }

  function shouldSkipApplyingValue(el, value) {
    if (!el) return true;
    const nextNorm = normalizeText(value);
    if (!nextNorm) return true;

    if (hasSameMeaningfulValue(el, value)) return true;
    if (el.dataset && el.dataset.applypilotLast && el.dataset.applypilotLast === nextNorm) return true;
    return false;
  }

  function isMeaningfulCurrentValue(el) {
    if (!el) return false;
    const raw = String(el.value || '').trim();
    if (!raw) return false;

    const norm = normalizeText(raw);
    if (!norm) return false;

    // Treat masked/placeholder-like values as empty for date-style inputs
    if (/^(mm\/?yyyy|mm-yyyy|yyyy|dd\/?mm\/?yyyy|__\/?____|--\/?----|\/|-)$/i.test(norm)) return false;

    // Default select placeholders should be considered empty
    if (el.tagName === 'SELECT') {
      const selected = el.options && el.selectedIndex >= 0 ? el.options[el.selectedIndex] : null;
      const selectedText = normalizeText((selected && selected.textContent) || raw);
      if (/^(select|choose|choose\s+one|please\s+select|none|--\s*select\s*--|--select--|select\s+one)$/i.test(selectedText)) {
        return false;
      }
    }

    return true;
  }

  // Simulate typing into a masked date input character by character
  // This handles inputs with date masks (MM/YYYY, DD/MM/YYYY) that don't respond to direct value setting
  function typeIntoMaskedInput(el, value) {
    const strValue = String(value || '');
    // Extract only digits from the value (mask handles separators automatically)
    const digits = strValue.replace(/\D/g, '');
    
    el.focus();
    el.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
    el.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    
    // Select all existing content first (to overwrite)
    el.select && el.select();
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', code: 'KeyA', ctrlKey: true, bubbles: true }));
    el.dispatchEvent(new KeyboardEvent('keyup', { key: 'a', code: 'KeyA', ctrlKey: true, bubbles: true }));

    // Type each digit — masked inputs auto-insert separators
    for (const char of digits) {
      el.dispatchEvent(new KeyboardEvent('keydown', { key: char, code: `Digit${char}`, keyCode: 48 + parseInt(char), bubbles: true }));
      el.dispatchEvent(new InputEvent('input', { bubbles: true, data: char, inputType: 'insertText' }));
      el.dispatchEvent(new KeyboardEvent('keyup', { key: char, code: `Digit${char}`, keyCode: 48 + parseInt(char), bubbles: true }));
    }

    // Also try setting the full formatted value directly as fallback
    // (some implementations need both approaches)
    const proto = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
    if (proto && proto.set) {
      proto.set.call(el, strValue);
    }
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new Event('blur', { bubbles: true }));
  }

  // React / Angular aware value setter
  function setNativeValue(el, value) {
    if (!el) return;
    const strValue = String(value ?? '');

    // Handle contenteditable widgets used by some ATS forms
    if (el.isContentEditable || el.getAttribute('contenteditable') === 'true') {
      el.focus();
      el.textContent = strValue;
      el.dispatchEvent(new InputEvent('input', { bubbles: true, data: strValue, inputType: 'insertText' }));
      el.dispatchEvent(new Event('change', { bubbles: true, cancelable: true }));
      el.dispatchEvent(new Event('blur', { bubbles: true, cancelable: true }));
      return;
    }

    const tagName = (el.tagName || '').toUpperCase();

    // Skip unsupported non-editable elements
    if (!['INPUT', 'TEXTAREA', 'SELECT'].includes(tagName) && !('value' in el)) {
      return;
    }

    // Skip date/month/week/time inputs if value isn't in valid format
    if (el.tagName === 'INPUT') {
      const t = (el.type || '').toLowerCase();
      if (t === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(strValue)) return;
      if (t === 'month' && !/^\d{4}-\d{2}$/.test(strValue)) return;
      if (t === 'week' && !/^\d{4}-W\d{2}$/.test(strValue)) return;
      if (t === 'time' && !/^\d{2}:\d{2}/.test(strValue)) return;
      if (t === 'number' && isNaN(Number(strValue))) return;
    }

    // For masked date inputs (placeholder like MM/YYYY, DD/MM/YYYY), simulate key-by-key typing
    const placeholder = (el.placeholder || '').trim();
    if (/^[dmy]{2,4}[\/\-][dmy]{2,4}([\/\-][dmy]{2,4})?$/i.test(placeholder)) {
      typeIntoMaskedInput(el, strValue);
      return;
    }

    // Focus the element first (Workday React inputs need this)
    el.focus();
    el.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
    el.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));

    const proto = el.tagName === 'TEXTAREA'
      ? window.HTMLTextAreaElement.prototype
      : (el.tagName === 'SELECT' ? window.HTMLSelectElement.prototype : window.HTMLInputElement.prototype);
    const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
    if (descriptor && descriptor.set) {
      descriptor.set.call(el, strValue);
    } else {
      el.value = strValue;
    }
    // Dispatch events in the order a real user would trigger them
    el.dispatchEvent(new InputEvent('input', { bubbles: true, data: strValue, inputType: 'insertText' }));
    el.dispatchEvent(new Event('input', { bubbles: true, cancelable: true }));
    el.dispatchEvent(new Event('change', { bubbles: true, cancelable: true }));
    el.dispatchEvent(new Event('blur', { bubbles: true, cancelable: true }));
    el.dispatchEvent(new FocusEvent('blur', { bubbles: true }));
    el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
  }

  function setSelectValue(el, value) {
    if (shouldSkipApplyingValue(el, value)) return true;

    const wanted = normalizeText(value);
    const options = Array.from(el.options || []);
    // 1. Exact match
    const byText = options.find(opt => normalizeText(opt.textContent) === wanted);
    const byValue = options.find(opt => normalizeText(opt.value) === wanted);
    // 2. Partial match
    const partialText = options.find(opt => normalizeText(opt.textContent).includes(wanted));
    const partialValue = options.find(opt => normalizeText(opt.value).includes(wanted));
    // 3. Reverse partial (value is contained in option)
    const reversePartial = options.find(opt => wanted.includes(normalizeText(opt.textContent)) && normalizeText(opt.textContent).length > 2);
    const match = byText || byValue || partialText || partialValue || reversePartial;
    if (!match) return false;
    el.value = match.value;
    ['input', 'change', 'blur'].forEach(type =>
      el.dispatchEvent(new Event(type, { bubbles: true, cancelable: true }))
    );
    markAppliedValue(el, value);
    return true;
  }

  // AI-powered dropdown matching: when simple matching fails, ask the LLM to pick the best option
  async function aiSelectValue(el, value, fieldContext) {
    // Handle native SELECT elements
    if (el.tagName === 'SELECT') {
      const options = Array.from(el.options || []);
      if (!options.length) return false;

      // First try simple matching
      if (setSelectValue(el, value)) return true;

      // Filter out empty/placeholder options
      const validOptions = options
        .filter(opt => opt.value && opt.value !== '' && opt.textContent.trim())
        .map(opt => ({ value: opt.value, text: opt.textContent.trim() }));

      if (!validOptions.length) return false;
      return await aiPickOption(el, validOptions, value, fieldContext, 'native');
    }

    // Handle custom combobox widgets used by ATS portals
    const combobox = el.closest('[role="combobox"]') || (el.getAttribute('role') === 'combobox' ? el : null);
    const isComboLike = combobox || el.getAttribute('aria-haspopup') === 'listbox' || el.getAttribute('aria-autocomplete');
    
    if (isComboLike) {
      return await fillCustomCombobox(el, value, fieldContext);
    }

    return false;
  }

  // Location fields: type value, wait for autocomplete suggestions, pick best match
  async function fillLocationField(el, value, fieldContext) {
    if (shouldSkipApplyingValue(el, value)) return true;

    // Detect if this field has autocomplete behavior
    const hasAutocomplete = el.getAttribute('aria-autocomplete') ||
      el.getAttribute('aria-controls') ||
      el.getAttribute('aria-owns') ||
      el.getAttribute('role') === 'combobox' ||
      el.closest('[role="combobox"]') ||
      el.getAttribute('aria-haspopup') === 'listbox' ||
      !!getNearbyLookupButton(el);

    // PLAIN TEXT BOX (no autocomplete indicators): fill like position/company
    if (!hasAutocomplete) {
      console.log('[ApplyPilot] Location field is plain text, filling directly:', value);
      setNativeValue(el, value);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      markAppliedValue(el, value);
      return true;
    }

    // AUTOCOMPLETE FIELD: type value, wait for dropdown suggestions, pick one
    console.log('[ApplyPilot] Location field has autocomplete, typing and waiting for suggestions:', value);

    // Focus and click to activate
    el.focus();
    el.click();
    el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));

    // Type the location value (triggers autocomplete on most sites)
    setNativeValue(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));

    // Wait for autocomplete suggestions to appear
    await new Promise(r => setTimeout(r, 1500));

    // Look for suggestion dropdown/listbox
    const listboxId = el.getAttribute('aria-controls') || el.getAttribute('aria-owns');
    let listbox = listboxId ? document.getElementById(listboxId) : null;
    if (!listbox) {
      // Search for any visible suggestion container
      const candidates = Array.from(document.querySelectorAll(
        '[role="listbox"], [role="menu"], [class*="autocomplete"], [class*="suggestion"], ' +
        '[class*="dropdown-menu"], [class*="listbox"], [class*="select-menu"], [class*="menu-list"], ' +
        '[class*="pac-container"], [class*="location-dropdown"], [class*="search-results"], ' +
        '[class*="typeahead"], ul[class*="options"], ul[class*="results"]'
      ));
      listbox = candidates.find(node => node && node.offsetParent !== null) || null;
    }

    if (listbox) {
      const items = listbox.querySelectorAll(
        '[role="option"], [role="menuitem"], li, [class*="option"], [class*="suggestion-item"], [class*="result"]'
      );
      if (items.length > 0) {
        // Try partial text match
        const wanted = normalizeText(value);
        let bestItem = null;
        for (const item of items) {
          const itemText = normalizeText(item.textContent);
          if (itemText === wanted || itemText.includes(wanted) || wanted.includes(itemText)) {
            bestItem = item;
            break;
          }
        }
        // If no exact match, pick the first visible suggestion (usually the best match)
        if (!bestItem) {
          for (const item of items) {
            if (item.textContent.trim() && item.offsetParent !== null) {
              bestItem = item;
              break;
            }
          }
        }

        if (bestItem) {
          bestItem.scrollIntoView({ block: 'nearest' });
          bestItem.click();
          bestItem.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
          bestItem.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
          markAppliedValue(el, value);
          return true;
        }
      }
    }

    // No autocomplete appeared or no match — value is already typed in, keep it
    console.log('[ApplyPilot] No autocomplete suggestions found, keeping typed value:', value);
    markAppliedValue(el, value);
    return true;
  }

  // Fill a custom combobox: type value, wait for listbox, pick best option
  async function fillCustomCombobox(el, value, fieldContext) {
    if (shouldSkipApplyingValue(el, value)) return true;

    const comboRoot = el.closest('[role="combobox"]') || (el.getAttribute('role') === 'combobox' ? el : null);
    const inputEl =
      (el.matches && el.matches('input, textarea, [contenteditable="true"]') ? el : null) ||
      (comboRoot ? comboRoot.querySelector('input, textarea, [contenteditable="true"]') : null) ||
      el;

    // Focus and click to open the dropdown
    inputEl.focus();
    inputEl.click();
    inputEl.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    inputEl.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));

    // Type the value to trigger search/filter
    setNativeValue(inputEl, value);
    await new Promise(r => setTimeout(r, 800));

    // Look for the listbox/popup that appeared
    const listboxId = inputEl.getAttribute('aria-controls') || inputEl.getAttribute('aria-owns') || (comboRoot && (comboRoot.getAttribute('aria-controls') || comboRoot.getAttribute('aria-owns')));
    let listbox = listboxId ? document.getElementById(listboxId) : null;
    if (!listbox) {
      const candidates = Array.from(document.querySelectorAll('[role="listbox"], [role="menu"], [class*="dropdown-menu"], [class*="listbox"], [class*="select-menu"], [class*="menu-list"]'));
      listbox = candidates.find(node => node && node.offsetParent !== null) || candidates[0] || null;
    }
    
    if (listbox) {
      const items = listbox.querySelectorAll('[role="option"], [role="menuitem"], li, [class*="option"]');
      if (items.length > 0) {
        // Try exact/partial match first
        const wanted = normalizeText(value);
        let bestItem = null;
        for (const item of items) {
          const itemText = normalizeText(item.textContent);
          if (itemText === wanted || itemText.includes(wanted) || wanted.includes(itemText)) {
            bestItem = item;
            break;
          }
        }
        
        if (!bestItem && items.length > 0) {
          // Use AI to pick best option
          const validOptions = Array.from(items).map((item, i) => ({ 
            value: item.getAttribute('data-value') || item.id || String(i), 
            text: item.textContent.trim(),
            element: item
          })).filter(o => o.text);
          
          if (validOptions.length) {
            const idx = await aiPickOptionIndex(validOptions, value, fieldContext);
            if (idx >= 0 && idx < validOptions.length) {
              bestItem = validOptions[idx].element;
            }
          }
        }

        if (bestItem) {
          bestItem.click();
          bestItem.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
          bestItem.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
          markAppliedValue(inputEl, value);
          return true;
        }
      }
    }

    // If no listbox found, type and press Enter (some comboboxes commit this way)
    inputEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
    inputEl.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
    markAppliedValue(inputEl, value);
    return true;
  }

  // ── Rate limiter for Groq API calls ──
  let _lastApiCall = 0;
  async function rateLimitedFetch(url, options) {
    const now = Date.now();
    const elapsed = now - _lastApiCall;
    const minGap = 2000; // 2 seconds between API calls
    if (elapsed < minGap) {
      await new Promise(r => setTimeout(r, minGap - elapsed));
    }
    _lastApiCall = Date.now();
    return fetch(url, options);
  }

  // AI helper: pick the best option index from a list
  async function aiPickOptionIndex(validOptions, value, fieldContext) {
    try {
      // Accept both [{text:'...'}] and plain ['...'] arrays
      const optionTexts = validOptions.map((o, i) => `${i}: "${typeof o === 'string' ? o : o.text}"`).join('\n');
      const prompt = `A job application form has a dropdown field labeled "${fieldContext || 'unknown'}".
The user's resume data for this field is: "${value}"

The dropdown options are:
${optionTexts}

Which option number (0-indexed) best matches the user's data?

MATCHING RULES (follow strictly in order):
1. WORD OVERLAP IS KING: Break user's value into keywords. Count how many keywords appear in each option.
   IMPORTANT: Treat "&" as "and" — so "Computer Science & Engineering" contains the words [Computer, Science, Engineering].
   Pick the option with the MOST keyword matches.
   Example: User="Computer Science Engineering" → keywords are [Computer, Science, Engineering]
   - "Computer Science & Engineering" has 3/3 keywords ✓✓✓ (& = and, ignore it)
   - "Computer Science" has 2/3 keywords ✓✓
   - Pick "Computer Science & Engineering" because ALL words match!

2. TIEBREAKER: If multiple options have equal keyword overlap, pick the LONGER/more specific one that covers more of the user's intent.

3. Abbreviation equivalences:
   - "Computer Science" = "CS" = "CSE" = "Computer Science & Engineering"
   - "Information Technology" = "IT"
   - "Bachelor of Technology" = "B.Tech" = "BTech"
   - "Bachelor of Engineering" = "B.E" = "BE"
   - "Electrical Engineering" = "EE" = "Electrical & Electronics"
   - "MBA" = "Master of Business Administration"

4. NEVER pick an option just because ONE generic word like "Engineering" or "Science" matches. The SPECIFIC subject words (Computer, Electrical, Mechanical, Civil, etc.) MUST match.

5. If no option has >=50% keyword overlap, return "-1".

Return ONLY the number (e.g. "3"). If nothing matches well, return "-1".`;

      const response = await rateLimitedFetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${_GROQ_KEY}`,
        },
        body: JSON.stringify({
          model: 'llama-3.3-70b-versatile',
          messages: [
            { role: 'system', content: 'You are a form-filling assistant. Return ONLY the option number. No explanation.' },
            { role: 'user', content: prompt },
          ],
          temperature: 0,
          max_tokens: 10,
        }),
      });

      if (!response.ok) return -1;
      const data = await response.json();
      const content = (data?.choices?.[0]?.message?.content || '').trim();
      const idx = parseInt(content, 10);
      return isNaN(idx) ? -1 : idx;
    } catch (err) {
      console.error('ApplyPilot AI pick failed:', err);
      return -1;
    }
  }

  // AI pick option and set value on a native SELECT
  async function aiPickOption(el, validOptions, value, fieldContext, type) {
    if (shouldSkipApplyingValue(el, value)) return true;

    const idx = await aiPickOptionIndex(validOptions, value, fieldContext);
    if (idx < 0 || idx >= validOptions.length) return false;

    el.value = validOptions[idx].value;
    ['input', 'change', 'blur'].forEach(evType =>
      el.dispatchEvent(new Event(evType, { bubbles: true, cancelable: true }))
    );
    markAppliedValue(el, value);
    return true;
  }

  function normalizeForScoring(text) {
    return String(text || '').trim().toLowerCase()
      .replace(/&/g, 'and')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function scoreOptionMatch(optionText, targetText) {
    const opt = normalizeForScoring(optionText);
    const target = normalizeForScoring(targetText);
    if (!opt || !target) return 0;

    if (opt === target) return 100;
    if (opt.includes(target)) return 90;
    if (target.includes(opt) && opt.length >= 4) return 75;

    const optTokens = new Set(opt.split(' ').filter(Boolean));
    const targetTokens = Array.from(new Set(target.split(' ').filter(Boolean)));
    if (!optTokens.size || !targetTokens.length) return 0;

    let overlap = 0;
    for (const t of targetTokens) {
      if (optTokens.has(t)) overlap++;
    }
    const ratio = overlap / targetTokens.length;
    let score = Math.round(ratio * 60);

    // Useful education aliases to improve deterministic picking before AI fallback
    if (/b\.?\s*tech|bachelor/.test(target) && /bachelor|b\.?\s*tech|bs|bsc|be\b/.test(opt)) score += 20;
    if (/m\.?\s*tech|master/.test(target) && /master|m\.?\s*tech|ms|msc|me\b/.test(opt)) score += 20;
    if (/computer\s*science|cse/.test(target) && /computer\s*science|cse|informatics|software/.test(opt)) score += 15;
    if (/information\s*technology|\bit\b|csit/.test(target) && /information\s*technology|\bit\b|csit|computer\s*science/.test(opt)) score += 15;

    // Penalize unrelated branch picks when target clearly indicates a specific stream
    const targetHasComputer = /computer|software|informatics|\bcse\b|\bcs\b/.test(target);
    const targetHasAerospace = /aerospace|aeronaut/.test(target);
    const targetHasMechanical = /mechanical/.test(target);
    const targetHasElectrical = /electrical|electronics|\bee\b|\bece\b/.test(target);
    const targetHasCivil = /civil/.test(target);

    const optHasComputer = /computer|software|informatics|\bcse\b|\bcs\b|information\s*technology|\bit\b|csit/.test(opt);
    const optHasAerospace = /aerospace|aeronaut/.test(opt);
    const optHasMechanical = /mechanical/.test(opt);
    const optHasElectrical = /electrical|electronics|\bee\b|\bece\b/.test(opt);
    const optHasCivil = /civil/.test(opt);

    if (targetHasComputer && !optHasComputer && (optHasAerospace || optHasMechanical || optHasElectrical || optHasCivil)) score -= 25;
    if (targetHasAerospace && !optHasAerospace && (optHasComputer || optHasMechanical || optHasElectrical || optHasCivil)) score -= 25;
    if (targetHasMechanical && !optHasMechanical && (optHasComputer || optHasAerospace || optHasElectrical || optHasCivil)) score -= 25;
    if (targetHasElectrical && !optHasElectrical && (optHasComputer || optHasAerospace || optHasMechanical || optHasCivil)) score -= 25;
    if (targetHasCivil && !optHasCivil && (optHasComputer || optHasAerospace || optHasMechanical || optHasElectrical)) score -= 25;

    return score;
  }

  function pickBestOptionIndexDeterministic(optionTexts, targetText) {
    if (!Array.isArray(optionTexts) || !optionTexts.length) return -1;
    let bestIdx = -1;
    let bestScore = -1;
    for (let i = 0; i < optionTexts.length; i++) {
      const score = scoreOptionMatch(optionTexts[i], targetText);
      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }
    // Require a minimum confidence so we don't pick random options like "Accounting"
    return bestScore >= 35 ? bestIdx : -1;
  }

  function getVisiblePickerOptions() {
    const optionSelectors = [
      '[role="option"]',
      '[role="menuitem"]',
      '[aria-selected]',
      'li[data-automation-id*="option"]',
      'div[data-automation-id*="option"]',
      'li[class*="option"]',
      'div[class*="option"]',
      'li[class*="menu"]',
      'div[class*="menu"]'
    ].join(', ');

    const raw = Array.from(document.querySelectorAll(optionSelectors));
    return raw
      .filter(node => node && node.offsetParent !== null)
      .map((node, i) => ({ index: i, text: (node.textContent || '').trim(), element: node }))
      .filter(o => o.text && o.text.length <= 120);
  }

  function getNearbyLookupButton(el) {
    const container = el.closest('[data-automation-id], [role="group"], div') || el.parentElement;
    if (!container) return null;

    const buttons = container.querySelectorAll('button, [role="button"], [aria-haspopup="listbox"], [aria-haspopup="menu"]');
    for (const btn of buttons) {
      const t = ((btn.textContent || '') + ' ' + (btn.getAttribute('aria-label') || '') + ' ' + (btn.getAttribute('title') || '')).toLowerCase();
      if (/search|find|select|list|lookup|prompt|open|choose|menu/.test(t)) return btn;
      if (btn.querySelector && btn.querySelector('[class*="icon"], [data-icon], svg')) return btn;
    }
    return null;
  }

  async function pickFromWorkdayVisibleOptions(el, desiredValue, fieldContext) {
    if (!desiredValue) return false;
    if (shouldSkipApplyingValue(el, desiredValue)) return true;

    // For native SELECT elements, use AI-powered option matching directly
    if (el.tagName === 'SELECT') {
      return await aiSelectValue(el, desiredValue, fieldContext);
    }

    // Prime control and try to open the picker
    el.focus();
    el.click();
    el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));

    // Type target text (works for combobox/typeahead patterns)
    setNativeValue(el, desiredValue);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40, bubbles: true }));
    await new Promise(r => setTimeout(r, 600));

    let options = getVisiblePickerOptions();
    if (!options.length) {
      const lookupBtn = getNearbyLookupButton(el);
      if (lookupBtn) {
        lookupBtn.click();
        await new Promise(r => setTimeout(r, 700));
        options = getVisiblePickerOptions();
      }
    }

    // If typing full value filtered out all options, clear and reopen to get FULL list
    if (!options.length) {
      console.log('[ApplyPilot] No options with full text, clearing and reopening picker for:', fieldContext);
      setNativeValue(el, '');
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      await new Promise(r => setTimeout(r, 300));
      el.click();
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40, bubbles: true }));
      await new Promise(r => setTimeout(r, 600));
      options = getVisiblePickerOptions();
    }

    // Still no options? Try typing just the first word (e.g. "Bachelor" instead of "Bachelor of Technology")
    if (!options.length) {
      const firstWord = desiredValue.split(/[\s,|]+/)[0];
      if (firstWord && firstWord.length >= 2) {
        console.log('[ApplyPilot] Trying first word:', firstWord);
        setNativeValue(el, firstWord);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise(r => setTimeout(r, 600));
        options = getVisiblePickerOptions();
      }
    }

    if (options.length) {
      // Deterministic scoring first
      let best = null;
      let bestScore = 0;
      for (const o of options) {
        const score = scoreOptionMatch(o.text, desiredValue);
        if (score > bestScore) {
          bestScore = score;
          best = o;
        }
      }

      // If deterministic score is low, ALWAYS use AI (handles B.Tech = Bachelor of Technology etc.)
      if (!best || bestScore < 80) {
        console.log('[ApplyPilot] Low score (' + bestScore + '), using AI to pick from', options.length, 'options for:', fieldContext);
        const aiIdx = await aiPickOptionIndex(
          options.map(o => ({ value: String(o.index), text: o.text, element: o.element })),
          desiredValue,
          fieldContext
        );
        if (aiIdx >= 0 && aiIdx < options.length) best = options[aiIdx];
      }

      if (best && best.element) {
        best.element.scrollIntoView({ block: 'nearest' });
        best.element.click();
        best.element.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        best.element.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
        markAppliedValue(el, desiredValue);
        return true;
      }
    }

    // Fallback for controls that commit via Enter
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
    el.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
    markAppliedValue(el, desiredValue);
    return true;
  }

  // AI infers field of study from resume context when user hasn't explicitly mentioned it
  async function aiInferFieldOfStudy(edu, profile) {
    if (!_GROQ_KEY) return '';
    try {
      const skills = (profile.skills || []).join(', ');
      const exp0 = (profile.experience && profile.experience[0]) || {};
      const context = [
        edu.degree ? `Degree: ${edu.degree}` : '',
        edu.college ? `College: ${edu.college}` : '',
        skills ? `Skills: ${skills}` : '',
        exp0.title ? `Current Role: ${exp0.title}` : '',
        exp0.description ? `Work: ${exp0.description.substring(0, 200)}` : '',
      ].filter(Boolean).join('\n');

      const prompt = `You are filling a job application form. The "Field of Study" / "Major" / "Branch" field is empty and needs to be predicted from this person's resume data.

RESUME DATA:
${context}

YOUR TASK:
Predict the EXACT field of study / major / branch this person studied. This will be used to SEARCH in a dropdown on a job portal — so the response must be a commonly used academic field name that would appear in a university dropdown list.

CRITICAL RULES:
1. ENGINEERING DEGREES (B.Tech, B.E., Bachelor of Technology, Bachelor of Engineering, M.Tech, M.E.):
   - MUST include "Engineering" in the name. Never return just "Computer Science" for an engineering degree.
   - Examples: "Computer Science and Engineering", "Electronics and Communication Engineering", "Mechanical Engineering", "Civil Engineering", "Information Technology"
   
2. NON-ENGINEERING DEGREES (B.Sc, M.Sc, BA, MA, BBA, MBA, B.Com, etc.):
   - Return the subject/discipline name as commonly listed in universities
   - Examples: "Computer Science", "Physics", "Mathematics", "Business Administration", "Commerce", "Economics", "Psychology"

3. INFERRING FROM SKILLS/ROLE when degree name is ambiguous:
   - Programming/Software skills (Python, Java, React, AWS, etc.) + Engineering degree → "Computer Science and Engineering"
   - Programming/Software skills + Non-engineering degree → "Computer Science" or "Information Technology"
   - Circuit/VLSI/Signal skills + Engineering → "Electronics and Communication Engineering" or "Electrical Engineering"
   - Mechanical/CAD/Thermodynamics skills → "Mechanical Engineering"
   - Data Science/ML/AI focus + Engineering → "Computer Science and Engineering"
   - Data Science/ML/AI focus + Non-engineering → "Data Science" or "Computer Science"

4. FORMAT:
   - Use full common name (not abbreviations): "Computer Science and Engineering" NOT "CSE"
   - Use "and" not "&" (the search will match both)
   - 2-5 words maximum
   - No quotes, no explanation, no punctuation at end

Return ONLY the field of study name.`;

      const response = await rateLimitedFetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${_GROQ_KEY}`,
        },
        body: JSON.stringify({
          model: 'llama-3.3-70b-versatile',
          messages: [
            { role: 'system', content: 'You are a university registrar expert. You know exactly how fields of study are named in academic systems. Return ONLY the field name — nothing else. No quotes, no explanation, no period.' },
            { role: 'user', content: prompt },
          ],
          temperature: 0,
          max_tokens: 30,
        }),
      });

      if (!response.ok) return '';
      const data = await response.json();
      let result = (data?.choices?.[0]?.message?.content || '').trim().replace(/^["']|["']$/g, '').replace(/\.$/, '');
      
      // Safety net: if degree is engineering type and result doesn't contain "Engineering", fix it
      const degLower = (edu.degree || '').toLowerCase();
      const isEngineeringDegree = /b\.?\s*tech|bachelor\s*of\s*tech|b\.?\s*e\b|bachelor\s*of\s*eng|m\.?\s*tech|master\s*of\s*tech/i.test(degLower);
      if (isEngineeringDegree && result && !/engineering|technology/i.test(result)) {
        result = result + ' and Engineering';
      }
      
      console.log('[ApplyPilot] AI inferred field of study:', result, '(degree:', edu.degree, ')');
      return result;
    } catch (err) {
      console.error('[ApplyPilot] AI infer field of study failed:', err);
      return '';
    }
  }

  // Search typeahead: type value, wait for suggestions, AI picks the best match
  async function fillSearchTypeaheadWithAI(el, value, fieldContext) {
    console.log('[ApplyPilot] Search typeahead AI fill:', fieldContext, '→', value);

    const inputEl =
      (el.matches && el.matches('input, textarea, [contenteditable="true"]') ? el : null) ||
      el.querySelector?.('input, textarea, [contenteditable="true"]') ||
      el.closest?.('[role="combobox"]')?.querySelector?.('input, textarea, [contenteditable="true"]') ||
      el;

    async function typeForSearch(target, text) {
      const str = String(text || '');
      if (!target) return;
      target.focus && target.focus();

      // Clear existing value first
      if (target.isContentEditable || target.getAttribute?.('contenteditable') === 'true') {
        target.textContent = '';
      } else {
        const proto = target.tagName === 'TEXTAREA'
          ? window.HTMLTextAreaElement.prototype
          : window.HTMLInputElement.prototype;
        const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
        if (descriptor && descriptor.set) descriptor.set.call(target, '');
        else target.value = '';
      }
      target.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise(r => setTimeout(r, 100));

      // Type character by character to trigger Workday's search filter
      for (let i = 0; i < str.length; i++) {
        const char = str[i];
        const currentVal = str.substring(0, i + 1);

        if (target.isContentEditable || target.getAttribute?.('contenteditable') === 'true') {
          target.textContent = currentVal;
        } else {
          const proto = target.tagName === 'TEXTAREA'
            ? window.HTMLTextAreaElement.prototype
            : window.HTMLInputElement.prototype;
          const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
          if (descriptor && descriptor.set) descriptor.set.call(target, currentVal);
          else target.value = currentVal;
        }

        target.dispatchEvent(new KeyboardEvent('keydown', { key: char, code: `Key${char.toUpperCase()}`, bubbles: true }));
        target.dispatchEvent(new InputEvent('input', { bubbles: true, data: char, inputType: 'insertText' }));
        target.dispatchEvent(new KeyboardEvent('keyup', { key: char, code: `Key${char.toUpperCase()}`, bubbles: true }));

        // Small delay between chars to let React process
        if (i < str.length - 1) await new Promise(r => setTimeout(r, 50));
      }
    }

    // Strategy: try each keyword from the predicted value one at a time
    // Type keyword → wait for suggestions → try to pick best match
    // If no match, clear and try next keyword
    const keywords = value.split(/\s+/).filter(w => w.length >= 3); // e.g. ["Computer", "Science", "Engineering"]
    console.log('[ApplyPilot] Search typeahead: keywords to try:', keywords);

    // Focus and activate the input
    inputEl.focus && inputEl.focus();
    inputEl.click && inputEl.click();
    inputEl.dispatchEvent && inputEl.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    inputEl.dispatchEvent && inputEl.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    await new Promise(r => setTimeout(r, 300));

    // Helper to find and collect suggestions ONLY from the popup tied to this input
    function gatherSuggestions() {
      // 1. Try aria-controls/aria-owns (most reliable — direct link from input to its listbox)
      const listboxId = inputEl.getAttribute('aria-controls') || inputEl.getAttribute('aria-owns');
      let listbox = listboxId ? document.getElementById(listboxId) : null;

      // 2. Look for a listbox/popup that appeared NEAR the input (within same form section)
      if (!listbox) {
        const section = inputEl.closest('[data-automation-id]') || inputEl.closest('section') || inputEl.closest('[role="group"]') || inputEl.parentElement?.parentElement?.parentElement;
        if (section) {
          const nearbyListbox = section.querySelector('[role="listbox"]:not([hidden]), [role="menu"]:not([hidden])');
          if (nearbyListbox && nearbyListbox.offsetParent !== null) listbox = nearbyListbox;
        }
      }

      // 3. Look for a freshly-appeared popup (visible, appeared recently)
      if (!listbox) {
        const candidates = Array.from(document.querySelectorAll(
          '[role="listbox"]:not([hidden]), [role="menu"]:not([hidden])'
        ));
        // Only consider popups that are visible AND not part of skills/experience sections
        listbox = candidates.find(node => {
          if (!node || node.offsetParent === null) return false;
          // Exclude if it's inside a skills section
          const parent = node.closest('[data-automation-id]');
          const parentId = parent ? parent.getAttribute('data-automation-id') : '';
          if (/skill/i.test(parentId)) return false;
          return true;
        }) || null;
      }

      if (!listbox) return { items: [], options: [] };

      // Only get direct option children (not random li elements from elsewhere)
      const items = Array.from(listbox.querySelectorAll(
        '[role="option"], [role="menuitem"], [data-automation-id*="option"]'
      )).filter(item => item.textContent.trim() && item.offsetParent !== null);
      const options = items.map(item => item.textContent.trim()).filter(t => t.length < 150 && !/^no\s*(results|match)/i.test(t));
      return { items, options };
    }

    // Wait for search results to appear asynchronously (polls DOM until options show up)
    async function waitForSearchResults(keyword, maxWaitMs) {
      const startTime = Date.now();
      const pollInterval = 500; // check every 500ms

      while (Date.now() - startTime < maxWaitMs) {
        await new Promise(r => setTimeout(r, pollInterval));

        const { items, options } = gatherSuggestions();
        // Check if we got real filtered results (not just stale options from before)
        if (options.length > 0) {
          // Verify at least one option contains our keyword (meaning search actually filtered)
          const kw = keyword.toLowerCase();
          const hasRelevant = options.some(opt => opt.toLowerCase().includes(kw));
          if (hasRelevant) {
            console.log('[ApplyPilot] Search results appeared after', (Date.now() - startTime) + 'ms for keyword:', keyword);
            return { items, options };
          }
        }
      }

      // Timeout — return EMPTY (don't return random page elements)
      console.log('[ApplyPilot] Search results timeout after', maxWaitMs + 'ms for keyword:', keyword, '— no relevant results found');
      return { items: [], options: [] };
    }

    // Helper to select best option from collected items
    async function selectBestFromOptions(items, options, keyword) {
      if (!options.length) {
        console.log('[ApplyPilot] Search typeahead: no suggestions appeared for keyword:', keyword);
        return false;
      }
      console.log('[ApplyPilot] Search typeahead suggestions for "' + keyword + '":', options.length, 'ALL:', JSON.stringify(options));

      // First try AI
      let chosenIdx = -1;
      if (_GROQ_KEY) {
        chosenIdx = await aiPickOptionIndex(options, value, fieldContext);
        console.log('[ApplyPilot] Search typeahead AI chose index', chosenIdx, chosenIdx >= 0 ? '= "' + options[chosenIdx] + '"' : '(no match)');
      }

      // If AI fails, use deterministic word-matching
      if (chosenIdx < 0) {
        chosenIdx = pickBestOptionIndexDeterministic(options, value);
        console.log('[ApplyPilot] Search typeahead local match index', chosenIdx, chosenIdx >= 0 ? '= "' + options[chosenIdx] + '"' : '(no confident match)');
      }

      if (chosenIdx >= 0 && chosenIdx < items.length) {
        const chosenText = options[chosenIdx];
        const chosenItem = items[chosenIdx];
        console.log('[ApplyPilot] Search typeahead: best match is "' + chosenText + '", selecting it');

        // Strategy: click the option element directly using .click() method
        // Find the actual interactive option element (role="option" or closest clickable parent)
        const optionEl = chosenItem.closest?.('[role="option"]') || 
          chosenItem.querySelector?.('[role="option"]') ||
          chosenItem;
        
        // Try .click() — this is a direct method call, not a dispatched event
        optionEl.click();
        await new Promise(r => setTimeout(r, 1000));

        // Check if it worked (Workday usually clears search box or shows pill after selection)
        let currentVal = (inputEl.value || inputEl.textContent || '').trim();
        const parentContainer = el.closest('[data-automation-id]') || el.parentElement?.parentElement;
        const hasSelectedPill = parentContainer?.querySelector?.('[data-automation-id*="selectedItem"], [data-automation-id*="pill"], [class*="pill"], [class*="chip"], [class*="tag"]');
        
        console.log('[ApplyPilot] Search typeahead: after .click(), field:', JSON.stringify(currentVal), 'pill found:', !!hasSelectedPill);

        if (!hasSelectedPill && !currentVal.toLowerCase().includes(chosenText.toLowerCase())) {
          // .click() didn't work — try typing the EXACT option text and submitting
          console.log('[ApplyPilot] Search typeahead: .click() failed, typing exact match text');
          
          // Clear and type the exact option text
          await typeForSearch(inputEl, chosenText);
          await new Promise(r => setTimeout(r, 300));
          
          // Submit with Enter
          inputEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
          inputEl.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
          await new Promise(r => setTimeout(r, 1500));
          
          currentVal = (inputEl.value || inputEl.textContent || '').trim();
          console.log('[ApplyPilot] Search typeahead: after typing exact + Enter, field:', JSON.stringify(currentVal));
        }

        // Final fallback: force set value with React setter
        currentVal = (inputEl.value || inputEl.textContent || '').trim();
        if (!currentVal.toLowerCase().includes(chosenText.toLowerCase()) && !hasSelectedPill) {
          console.log('[ApplyPilot] Search typeahead: all strategies failed, force-writing value');
          setNativeValue(inputEl, chosenText);
        }

        markAppliedValue(el, chosenText);
        console.log('[ApplyPilot] Search typeahead: DONE with "' + chosenText + '"');
        return true;
      }
      return false;
    }

    // Try each keyword one by one
    for (let k = 0; k < keywords.length; k++) {
      const keyword = keywords[k];
      console.log('[ApplyPilot] Search typeahead: trying keyword', (k + 1) + '/' + keywords.length + ':', keyword);

      // Type this keyword character-by-character
      await typeForSearch(inputEl, keyword);

      // Press Enter to submit the search (Workday requires this)
      await new Promise(r => setTimeout(r, 300));
      inputEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
      inputEl.dispatchEvent(new KeyboardEvent('keypress', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
      inputEl.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));

      // Wait for search results to actually appear in the DOM (polls every 500ms, up to 5 seconds)
      const { items, options } = await waitForSearchResults(keyword, 5000);

      // Try to pick the best match from the results
      if (await selectBestFromOptions(items, options, keyword)) return true;

      // No match found — clear the field and try next keyword
      if (k < keywords.length - 1) {
        console.log('[ApplyPilot] Search typeahead: no match for "' + keyword + '", clearing and trying next keyword');
        // Clear the input
        if (inputEl.isContentEditable || inputEl.getAttribute?.('contenteditable') === 'true') {
          inputEl.textContent = '';
        } else {
          const proto = inputEl.tagName === 'TEXTAREA'
            ? window.HTMLTextAreaElement.prototype
            : window.HTMLInputElement.prototype;
          const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
          if (descriptor && descriptor.set) descriptor.set.call(inputEl, '');
          else inputEl.value = '';
        }
        inputEl.dispatchEvent(new Event('input', { bubbles: true }));
        inputEl.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise(r => setTimeout(r, 800));
      }
    }

    // All keywords exhausted — absolute fallback: force the value into the field
    console.log('[ApplyPilot] Search typeahead: all keywords tried, no match. Forcing value:', value);
    await typeForSearch(inputEl, value);
    fillElementValue(inputEl, value);
    markAppliedValue(inputEl, value);
    return true;
  }

  // Open a field-of-study dropdown, collect options, let AI pick the best match
  async function pickFieldOfStudyFromOptions(el, fieldValue, edu, profile) {
    console.log('[ApplyPilot] Field of Study picker v2: looking for:', fieldValue, '(direct combobox mode)');

    // Step 1: Find the actual input element
    const inputEl =
      (el.matches && el.matches('input, textarea, [contenteditable="true"]') ? el : null) ||
      el.querySelector?.('input, textarea, [contenteditable="true"]') ||
      el.closest?.('[role="combobox"]')?.querySelector?.('input, textarea, [contenteditable="true"]') ||
      el;

    console.log('[ApplyPilot] FoS Step 1: Found input element:', inputEl.tagName, 'type:', inputEl.type, 'id:', inputEl.id);

    // Step 2: Extract first keyword from predicted value (e.g., "Computer" from "Computer Science Engineering")
    const keyword = fieldValue.split(/\s+/)[0]; // First word as search trigger
    console.log('[ApplyPilot] FoS Step 2: Using search keyword:', keyword);

    // Step 3: Focus and clear the input
    inputEl.focus();
    inputEl.click();
    inputEl.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    inputEl.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    await new Promise(r => setTimeout(r, 200));

    // Clear existing value
    inputEl.select && inputEl.select();
    document.execCommand('selectAll', false, null);
    document.execCommand('delete', false, null);
    await new Promise(r => setTimeout(r, 100));

    // Step 4: Type keyword using execCommand('insertText') — this triggers React's onChange properly
    console.log('[ApplyPilot] FoS Step 4: Typing keyword via execCommand:', keyword);
    document.execCommand('insertText', false, keyword);
    inputEl.dispatchEvent(new Event('input', { bubbles: true }));
    inputEl.dispatchEvent(new Event('change', { bubbles: true }));

    // Step 5: Wait for search results to appear (Workday needs time to fetch)
    console.log('[ApplyPilot] FoS Step 5: Waiting for search results...');
    await new Promise(r => setTimeout(r, 2000)); // Give Workday 2 seconds to fetch results

    // Step 6: Try pressing Enter to submit search (some Workday fields require this)
    inputEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
    inputEl.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
    await new Promise(r => setTimeout(r, 2000)); // Wait for results after Enter

    // Step 7: Gather options that appeared
    const comboRoot = inputEl.closest('[role="combobox"]');
    const listboxId = inputEl.getAttribute('aria-controls') || inputEl.getAttribute('aria-owns') ||
      (comboRoot && (comboRoot.getAttribute('aria-controls') || comboRoot.getAttribute('aria-owns')));

    let listbox = listboxId ? document.getElementById(listboxId) : null;
    if (!listbox) {
      // Look for any visible listbox/menu nearby
      const candidates = Array.from(document.querySelectorAll('[role="listbox"], [role="menu"]'))
        .filter(n => n && n.offsetParent !== null);
      // Prefer one near our input
      if (candidates.length) {
        const inputRect = inputEl.getBoundingClientRect();
        listbox = candidates.reduce((best, lb) => {
          const r = lb.getBoundingClientRect();
          const dist = Math.abs(r.top - inputRect.bottom) + Math.abs(r.left - inputRect.left);
          const bestDist = best ? Math.abs(best.getBoundingClientRect().top - inputRect.bottom) + Math.abs(best.getBoundingClientRect().left - inputRect.left) : Infinity;
          return dist < bestDist ? lb : best;
        }, null);
      }
    }

    let optionEls = [];
    let optionTexts = [];

    if (listbox) {
      optionEls = Array.from(listbox.querySelectorAll('[role="option"], [role="menuitem"], [data-automation-id*="option"]'))
        .filter(n => n.offsetParent !== null);
      optionTexts = optionEls.map(n => n.textContent.trim()).filter(t => t && t.length < 150);
    }

    // Also check for options outside listbox (Workday sometimes uses different containers)
    if (!optionTexts.length) {
      const section = inputEl.closest('[data-automation-id]') || inputEl.closest('section') || inputEl.parentElement?.parentElement?.parentElement;
      if (section) {
        optionEls = Array.from(section.querySelectorAll('[role="option"], [data-automation-id*="promptOption"]'))
          .filter(n => n.offsetParent !== null);
        optionTexts = optionEls.map(n => n.textContent.trim()).filter(t => t && t.length < 150);
      }
    }

    // Broader search for Workday prompt options
    if (!optionTexts.length) {
      optionEls = Array.from(document.querySelectorAll('[data-automation-id*="promptOption"], [data-automation-id*="searchResult"]'))
        .filter(n => n.offsetParent !== null);
      optionTexts = optionEls.map(n => n.textContent.trim()).filter(t => t && t.length < 150);
    }

    console.log('[ApplyPilot] FoS Step 7: Found', optionTexts.length, 'search results:', optionTexts.slice(0, 15));

    // Step 8: If we got results, let AI pick the best match
    if (optionTexts.length > 0) {
      console.log('[ApplyPilot] FoS Step 8: Asking AI to pick best match from', optionTexts.length, 'options for target:', fieldValue);

      let chosenIdx = -1;
      if (_GROQ_KEY) {
        chosenIdx = await aiPickOptionIndex(optionTexts, fieldValue, 'Field of Study/Major');
        console.log('[ApplyPilot] FoS Step 8: AI chose index', chosenIdx, chosenIdx >= 0 ? '= "' + optionTexts[chosenIdx] + '"' : '(no match)');
      }

      // Fallback to deterministic match
      if (chosenIdx < 0) {
        chosenIdx = pickBestOptionIndexDeterministic(optionTexts, fieldValue);
        console.log('[ApplyPilot] FoS Step 8: Deterministic match index', chosenIdx, chosenIdx >= 0 ? '= "' + optionTexts[chosenIdx] + '"' : '(no match)');
      }

      if (chosenIdx >= 0 && chosenIdx < optionEls.length) {
        const chosen = optionEls[chosenIdx];
        const chosenText = optionTexts[chosenIdx];
        console.log('[ApplyPilot] FoS Step 9: Selecting option:', chosenText);

        // Helper to check if selection committed
        const checkCommitted = () => {
          const parentContainer = el.closest('[data-automation-id]') || el.parentElement?.parentElement?.parentElement;
          const hasPill = parentContainer?.querySelector?.('[data-automation-id*="selectedItem"], [data-automation-id*="pill"], [class*="pill"], [class*="chip"], [class*="tag"], [data-automation-id*="delete"]');
          const inputVal = (inputEl.value || '').trim();
          return { hasPill: !!hasPill, inputVal, committed: !!hasPill || inputVal === '' || inputVal === chosenText };
        };

        // ── Strategy A: Clear input → type EXACT chosen text → ArrowDown → Enter (keyboard-based) ──
        console.log('[ApplyPilot] FoS Strategy A: Type exact text + keyboard select');
        inputEl.focus();
        inputEl.select && inputEl.select();
        document.execCommand('selectAll', false, null);
        document.execCommand('delete', false, null);
        await new Promise(r => setTimeout(r, 200));
        document.execCommand('insertText', false, chosenText);
        inputEl.dispatchEvent(new Event('input', { bubbles: true }));
        inputEl.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise(r => setTimeout(r, 2500));

        // Press ArrowDown to highlight first result, then Enter to select
        inputEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40, bubbles: true }));
        inputEl.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40, bubbles: true }));
        await new Promise(r => setTimeout(r, 300));
        inputEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
        inputEl.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
        await new Promise(r => setTimeout(r, 800));

        let status = checkCommitted();
        console.log('[ApplyPilot] FoS after Strategy A: pill:', status.hasPill, 'input:', JSON.stringify(status.inputVal), 'committed:', status.committed);

        if (status.committed) {
          markAppliedValue(el, chosenText);
          console.log('[ApplyPilot] FoS DONE: Selected "' + chosenText + '" (keyboard)');
          return true;
        }

        // ── Strategy B: pointer events + native .click() on the option element ──
        console.log('[ApplyPilot] FoS Strategy B: Pointer events + native click');
        // Re-find options since typing may have changed the DOM
        let freshOptions = Array.from(document.querySelectorAll('[role="option"], [data-automation-id*="promptOption"]'))
          .filter(n => n.offsetParent !== null);
        let target = freshOptions.find(n => n.textContent.trim() === chosenText) || freshOptions[0];
        
        if (target) {
          target.scrollIntoView && target.scrollIntoView({ block: 'nearest' });
          // Pointer events (React 17+ uses these instead of mouse events)
          target.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, view: window }));
          target.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, view: window }));
          target.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, view: window }));
          target.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, view: window }));
          target.click(); // native .click() method
          await new Promise(r => setTimeout(r, 800));

          status = checkCommitted();
          console.log('[ApplyPilot] FoS after Strategy B: pill:', status.hasPill, 'input:', JSON.stringify(status.inputVal), 'committed:', status.committed);
          if (status.committed) {
            markAppliedValue(el, chosenText);
            console.log('[ApplyPilot] FoS DONE: Selected "' + chosenText + '" (pointer click)');
            return true;
          }
        }

        // ── Strategy C: Focus option → Enter on option (some listboxes commit on focused option + Enter) ──
        console.log('[ApplyPilot] FoS Strategy C: Focus option + Enter');
        if (target) {
          target.focus && target.focus();
          target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
          target.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
          await new Promise(r => setTimeout(r, 800));

          status = checkCommitted();
          console.log('[ApplyPilot] FoS after Strategy C: pill:', status.hasPill, 'input:', JSON.stringify(status.inputVal), 'committed:', status.committed);
          if (status.committed) {
            markAppliedValue(el, chosenText);
            console.log('[ApplyPilot] FoS DONE: Selected "' + chosenText + '" (focus+enter)');
            return true;
          }
        }

        // ── Strategy D: Just press Enter on input (Workday may auto-select top match) ──
        console.log('[ApplyPilot] FoS Strategy D: Enter on input with typed text');
        inputEl.focus();
        inputEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
        inputEl.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
        await new Promise(r => setTimeout(r, 1000));

        status = checkCommitted();
        console.log('[ApplyPilot] FoS after Strategy D: pill:', status.hasPill, 'input:', JSON.stringify(status.inputVal), 'committed:', status.committed);

        markAppliedValue(el, chosenText);
        console.log('[ApplyPilot] FoS DONE: Selected "' + chosenText + '" (final status: ' + (status.committed ? 'committed' : 'unconfirmed') + ')');
        return true;
      }
    }

    // Step 9 fallback: No results appeared. Try with second keyword.
    if (optionTexts.length === 0 && fieldValue.split(/\s+/).length > 1) {
      const keyword2 = fieldValue.split(/\s+/)[1]; // "Science" from "Computer Science Engineering"
      console.log('[ApplyPilot] FoS Step 9 fallback: First keyword gave no results. Trying second keyword:', keyword2);

      // Clear and retype
      inputEl.focus();
      inputEl.select && inputEl.select();
      document.execCommand('selectAll', false, null);
      document.execCommand('delete', false, null);
      await new Promise(r => setTimeout(r, 100));
      document.execCommand('insertText', false, keyword2);
      inputEl.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise(r => setTimeout(r, 2000));
      inputEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
      await new Promise(r => setTimeout(r, 2000));

      // Re-gather
      let lb = listboxId ? document.getElementById(listboxId) : null;
      if (!lb) {
        const cands = Array.from(document.querySelectorAll('[role="listbox"], [role="menu"], [data-automation-id*="promptOption"]'))
          .filter(n => n && n.offsetParent !== null);
        lb = cands[0] || null;
      }
      if (lb) {
        optionEls = Array.from(lb.querySelectorAll('[role="option"], [role="menuitem"], [data-automation-id*="option"]'))
          .filter(n => n.offsetParent !== null);
        optionTexts = optionEls.map(n => n.textContent.trim()).filter(t => t && t.length < 150);
      }
      if (!optionTexts.length) {
        optionEls = Array.from(document.querySelectorAll('[data-automation-id*="promptOption"], [data-automation-id*="searchResult"]'))
          .filter(n => n.offsetParent !== null);
        optionTexts = optionEls.map(n => n.textContent.trim()).filter(t => t && t.length < 150);
      }

      console.log('[ApplyPilot] FoS fallback: Found', optionTexts.length, 'results for keyword2:', optionTexts.slice(0, 10));

      if (optionTexts.length > 0) {
        let chosenIdx = _GROQ_KEY ? await aiPickOptionIndex(optionTexts, fieldValue, 'Field of Study/Major') : -1;
        if (chosenIdx < 0) chosenIdx = pickBestOptionIndexDeterministic(optionTexts, fieldValue);
        if (chosenIdx >= 0 && chosenIdx < optionEls.length) {
          const chosen = optionEls[chosenIdx];
          chosen.scrollIntoView && chosen.scrollIntoView({ block: 'nearest' });
          chosen.click();
          chosen.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
          chosen.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
          await new Promise(r => setTimeout(r, 500));
          markAppliedValue(el, optionTexts[chosenIdx]);
          console.log('[ApplyPilot] FoS DONE (keyword2): Selected "' + optionTexts[chosenIdx] + '"');
          return true;
        }
      }
    }

    // Final fallback: just type the full predicted value and press Enter
    console.log('[ApplyPilot] FoS FINAL FALLBACK: No search results found. Typing full value:', fieldValue);
    inputEl.focus();
    inputEl.select && inputEl.select();
    document.execCommand('selectAll', false, null);
    document.execCommand('delete', false, null);
    await new Promise(r => setTimeout(r, 100));
    document.execCommand('insertText', false, fieldValue);
    inputEl.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise(r => setTimeout(r, 500));
    inputEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
    inputEl.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
    markAppliedValue(el, fieldValue);
    return true;
  }

  async function pickDegreeFromVisibleOptions(el, edu) {
    const degreeValue = (edu?.degree || '').trim();
    const fieldValue = (edu?.field || '').trim();
    const degreeSeed = [degreeValue, fieldValue, (degreeValue && fieldValue) ? `${degreeValue} in ${fieldValue}` : '']
      .filter(Boolean)
      .join(' | ')
      .trim();
    if (!degreeSeed) return false;

    console.log('[ApplyPilot] Degree picker: looking for:', degreeSeed);

    // Snapshot all visible option-like text BEFORE we click (to detect what's NEW after click)
    const preClickTexts = new Set(
      Array.from(document.querySelectorAll('[role="option"], [role="menuitem"], [data-automation-id*="option"]'))
        .filter(n => n.offsetParent !== null)
        .map(n => n.textContent.trim().toLowerCase())
    );

    // Find the interactive input/button for this dropdown
    const inputEl =
      (el.matches && el.matches('input, textarea, [contenteditable="true"]') ? el : null) ||
      el.querySelector?.('input, textarea, [contenteditable="true"]') ||
      el.closest?.('[role="combobox"]')?.querySelector?.('input, textarea, [contenteditable="true"]') ||
      el;

    // Click strategies to open the dropdown
    const clickTargets = [
      el,
      inputEl,
      el.closest('button'),
      el.closest('[role="combobox"]'),
      el.closest('[aria-haspopup]'),
      el.parentElement?.querySelector('button, [role="button"]'),
      el.parentElement,
    ].filter(Boolean);

    for (const target of clickTargets) {
      target.focus && target.focus();
      target.click && target.click();
      target.dispatchEvent && target.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      target.dispatchEvent && target.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
      await new Promise(r => setTimeout(r, 350));

      // Check for aria-linked listbox first (most reliable)
      const comboRoot = el.closest('[role="combobox"]') || inputEl.closest('[role="combobox"]');
      const listboxId =
        inputEl.getAttribute('aria-controls') || inputEl.getAttribute('aria-owns') ||
        el.getAttribute('aria-controls') || el.getAttribute('aria-owns') ||
        (comboRoot && (comboRoot.getAttribute('aria-controls') || comboRoot.getAttribute('aria-owns')));

      let listbox = listboxId ? document.getElementById(listboxId) : null;
      if (!listbox) {
        // Look for any NEW visible listbox/menu that appeared after click
        const allListboxes = Array.from(document.querySelectorAll('[role="listbox"], [role="menu"]'))
          .filter(n => n && n.offsetParent !== null);
        listbox = allListboxes.find(lb => {
          const opts = lb.querySelectorAll('[role="option"], [role="menuitem"]');
          // Check if these options are NEW (not pre-existing skills)
          return Array.from(opts).some(o => !preClickTexts.has(o.textContent.trim().toLowerCase()));
        }) || null;
      }

      if (listbox) {
        const optEls = Array.from(listbox.querySelectorAll('[role="option"], [role="menuitem"], [data-automation-id*="option"]'))
          .filter(n => n.offsetParent !== null);
        const optTexts = optEls.map(n => n.textContent.trim()).filter(t => t && t.length < 120 && !/^select/i.test(t));

        // Only proceed if at least some options are NEW (not pre-existing noise)
        const newOpts = optTexts.filter(t => !preClickTexts.has(t.toLowerCase()));
        console.log('[ApplyPilot] Degree picker: found', optTexts.length, 'total options,', newOpts.length, 'NEW options:', optTexts.slice(0, 10));

        if (newOpts.length > 0 || optTexts.length > 0) {
          // Use the full list from this listbox (it's the correct one)
          const useTexts = newOpts.length > 0 ? optTexts : optTexts;
          
          // ── AI pick with degree-specific detailed context ──
          if (_GROQ_KEY) {
            const degreeContext = `Degree/Qualification dropdown on a job application.

The user's degree from their resume is: "${degreeValue}"

YOUR TASK: Pick the option that matches this DEGREE TYPE. This is about the TYPE of degree (Bachelor's, Master's, B.Tech, MBA, etc.), NOT the field/major/subject.

CRITICAL RULES:
1. "Bachelor of Technology" (B.Tech) is a specific Indian/international engineering degree. It is NOT the same as:
   - "Bachelors of Information Technology" (that's a different degree about IT as a subject)
   - "Bachelor of Science in Technology" (different degree)
   Match it to: "Bachelor of Technology", "B.Tech", "Bachelor's Degree", "4 Year Degree" (in that preference order)

2. "Bachelor of Engineering" (B.E.) is equivalent to B.Tech. Match to: "Bachelor of Engineering", "B.E.", "Bachelor of Technology", "Bachelor's Degree"

3. For MBA → "Master of Business Administration", "MBA", "Master's Degree"
4. For B.Sc → "Bachelor of Science", "B.Sc", "Bachelor's Degree"  
5. For M.Tech → "Master of Technology", "M.Tech", "Master's Degree"
6. For PhD → "Doctorate", "PhD", "Ph.D", "Doctor of Philosophy"

7. NEVER pick an option just because it shares ONE word like "Technology" or "Science". The FULL degree name must semantically match.
   - "Bachelor of Technology" shares "Technology" with "Information Technology" but they are COMPLETELY DIFFERENT things.
   - "Bachelor of Science" shares "Science" with "Computer Science" but the dropdown is asking for degree LEVEL not subject.

8. If no exact match exists, prefer the GENERIC equivalent:
   - B.Tech/B.E. → "Bachelor's Degree" (generic bachelor's)
   - M.Tech/M.E. → "Master's Degree" (generic master's)
   - B.Sc/BA/BBA/B.Com → "Bachelor's Degree"
   - M.Sc/MA/MBA → "Master's Degree"

9. If nothing matches at all (not even generic), return -1.`;
            const aiIdx = await aiPickOptionIndex(useTexts, degreeValue, degreeContext);
            console.log('[ApplyPilot] Degree picker: AI chose index', aiIdx, aiIdx >= 0 ? '= "' + useTexts[aiIdx] + '"' : '(no match)');
            
            if (aiIdx >= 0 && aiIdx < useTexts.length) {
              const matchEl = optEls.find(o => o.textContent.trim() === useTexts[aiIdx]);
              if (matchEl) {
                matchEl.scrollIntoView && matchEl.scrollIntoView({ block: 'nearest' });
                matchEl.click();
                matchEl.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
                matchEl.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
                markAppliedValue(el, useTexts[aiIdx]);
                console.log('[ApplyPilot] Degree picker: Selected "' + useTexts[aiIdx] + '" (AI)');
                return true;
              }
            }
          }

          // Deterministic fallback (generic)
          const localIdx = pickBestOptionIndexDeterministic(useTexts, degreeSeed);
          if (localIdx >= 0 && localIdx < useTexts.length) {
            const matchEl = optEls.find(o => o.textContent.trim() === useTexts[localIdx]);
            if (matchEl) {
              matchEl.scrollIntoView && matchEl.scrollIntoView({ block: 'nearest' });
              matchEl.click();
              matchEl.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
              matchEl.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
              markAppliedValue(el, useTexts[localIdx]);
              return true;
            }
          }
        }
      }
    }

    // Keyboard fallback
    inputEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', code: 'ArrowDown', bubbles: true }));
    await new Promise(r => setTimeout(r, 400));

    console.log('[ApplyPilot] Degree picker: click strategies exhausted, falling back to fillCustomCombobox');
    // Use fillCustomCombobox which types value and picks from any popup that appears
    if (await fillCustomCombobox(el, edu.degree || degreeSeed, 'Degree/Qualification')) return true;

    // Last resort: just type it
    setNativeValue(inputEl, edu.degree || degreeSeed);
    inputEl.dispatchEvent(new Event('input', { bubbles: true }));
    inputEl.dispatchEvent(new Event('change', { bubbles: true }));
    markAppliedValue(el, edu.degree || degreeSeed);
    return true;
  }

  function fillElementValue(el, value) {
    if (!value) return false;
    if (shouldSkipApplyingValue(el, value)) return true;

    if (el.tagName === 'SELECT') {
      return setSelectValue(el, value);
    }
    setNativeValue(el, value);
    markAppliedValue(el, value);
    return true;
  }

  // Detect if an element is a dropdown-like widget (native SELECT or custom combobox)
  function isDropdownLike(el) {
    if (el.tagName === 'SELECT') return true;
    if (el.getAttribute('role') === 'combobox') return true;
    if (el.getAttribute('aria-haspopup')) return true;
    if (el.getAttribute('aria-autocomplete')) return true;
    const parent = el.closest('[role="combobox"], [role="listbox"]');
    if (parent) return true;
    // Custom dropdown detection: "Select One" / "Choose" placeholder text
    const val = (el.value || el.textContent || '').trim();
    if (/^select\s*(one|an?\s*option)?$|^choose|^-- select/i.test(val)) return true;
    // Check parent/wrapper for dropdown indicators
    const wrapper = el.closest('[data-automation-id]') || el.parentElement;
    if (wrapper) {
      if (wrapper.querySelector('[role="listbox"], [role="option"], [aria-haspopup]')) return true;
    }
    return false;
  }

  // Detect if a field is a search/typeahead (like university search boxes)
  function isSearchTypeahead(el, hints) {
    const joinedHints = (hints || []).join(' ').toLowerCase();
    if (/searchbox|search[\s_-]?input|typeahead/i.test(joinedHints)) return true;
    if (el.getAttribute('type') === 'search') return true;
    if (el.getAttribute('role') === 'searchbox') return true;
    const autoId = (el.getAttribute('data-automation-id') || '').toLowerCase();
    if (/search/i.test(autoId)) return true;
    // Hint starts with "Search" and has no other strong label
    if (hints && hints[0] && /^search$/i.test(hints[0].trim())) return true;
    return false;
  }

  // Collect form controls including custom combobox/contenteditable widgets and shadow DOM
  function collectInputs(root) {
    const results = [];
    const seen = new Set();
    const SKIP_TYPES = new Set(['hidden','submit','button','reset','file','checkbox','radio','image']);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    function pushUnique(node) {
      if (!node || seen.has(node)) return;
      seen.add(node);
      results.push(node);
    }

    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (node.tagName === 'INPUT' && !SKIP_TYPES.has((node.type || 'text').toLowerCase())) {
        pushUnique(node);
      } else if (node.tagName === 'TEXTAREA' || node.tagName === 'SELECT') {
        pushUnique(node);
      } else if (node.getAttribute && node.getAttribute('role') === 'combobox') {
        // Prefer typing into real editable children when present
        const editable = node.querySelector('input, textarea, [contenteditable="true"]');
        pushUnique(editable || node);
      } else if (node.isContentEditable || (node.getAttribute && node.getAttribute('contenteditable') === 'true')) {
        pushUnique(node);
      }
      if (node.shadowRoot) {
        for (const child of collectInputs(node.shadowRoot)) pushUnique(child);
      }
    }
    return results;
  }

  // Workday-specific pass using data-automation-id (sync fields only)
  function fillWorkday(profile) {
    const workdayMap = {
      'legalNameSection_firstName':   'firstName',
      'legalNameSection_lastName':    'lastName',
      'addressSection_addressLine1':  'address',
      'addressSection_city':          'city',
      'addressSection_countryRegion': 'country',
      'addressSection_postalCode':    'zip',
      'phone-number':                 'phone',
      'email':                        'email',
      'linkedin':                     'linkedin',
      'website':                      'website',
    };
    let filled = 0;
    for (const [automationId, key] of Object.entries(workdayMap)) {
      const container = document.querySelector(`[data-automation-id="${automationId}"]`);
      const el = container && (
        container.querySelector('input, textarea, select, [role="combobox"] input, [contenteditable="true"]') ||
        (container.matches('input, textarea, select') ? container : null)
      );
      if (!el) continue;
      const value = getValue(key, profile);
      if (!value) continue;
      if (fillElementValue(el, value)) filled++;
    }
    return filled;
  }

  // ── Async Workday handler: clicks "Add" buttons, waits for forms, fills them ──

  function waitForNewInputs(container, timeout = 3000) {
    return new Promise(resolve => {
      const existing = new Set(collectInputs(container));
      let timer = null;

      const observer = new MutationObserver(() => {
        const current = collectInputs(container);
        const newOnes = current.filter(el => !existing.has(el));
        if (newOnes.length) {
          observer.disconnect();
          if (timer) clearTimeout(timer);
          // Small extra delay for Workday to finish rendering
          setTimeout(() => resolve(newOnes), 400);
        }
      });

      observer.observe(container, { childList: true, subtree: true });
      timer = setTimeout(() => {
        observer.disconnect();
        // Check one more time
        const current = collectInputs(container);
        resolve(current.filter(el => !existing.has(el)));
      }, timeout);
    });
  }

  function findAddButton(sectionHeadingText) {
    // Regex to match add buttons: "Add", "Add Another", "Add More", "+ Add"
    const addBtnPattern = /^\+?\s*add(\s+(another|more|new|entry))?\s*$/i;

    // Strategy 1: Find heading text, then find nearby "Add" button
    const allElements = document.querySelectorAll('h2, h3, h4, h5, [role="heading"], strong, b, [class*="title"], [class*="header"], [class*="heading"]');
    for (const heading of allElements) {
      const text = heading.textContent.trim();
      if (sectionHeadingText.test(text)) {
        // Look for Add button: sibling, next element, or within parent
        const parent = heading.closest('section, fieldset, [class*="section"], div');
        if (parent) {
          const allBtns = parent.querySelectorAll('button, [role="button"], a[role="button"]');
          for (const b of allBtns) {
            if (addBtnPattern.test(b.textContent.trim())) return b;
          }
        }
        // Try next sibling
        let next = heading.nextElementSibling;
        while (next && !next.querySelector('input, textarea')) {
          const btn = next.querySelector('button, [role="button"]');
          if (btn && addBtnPattern.test(btn.textContent.trim())) return btn;
          if (next.matches && next.matches('button') && addBtnPattern.test(next.textContent.trim())) return next;
          next = next.nextElementSibling;
        }
      }
    }

    // Strategy 2: Find by data-automation-id (Workday specific)
    const addBtns = document.querySelectorAll('[data-automation-id*="Add"]');
    for (const btn of addBtns) {
      const id = btn.getAttribute('data-automation-id') || '';
      if (sectionHeadingText.test(id)) return btn;
    }

    // Strategy 3: Search entire page for "Add Another" near the section
    const container = findSectionContainer(sectionHeadingText);
    if (container) {
      const btns = container.querySelectorAll('button, [role="button"], a[role="button"]');
      for (const b of btns) {
        if (addBtnPattern.test(b.textContent.trim())) return b;
      }
    }

    return null;
  }

  function findSectionContainer(headingPattern) {
    const headings = document.querySelectorAll('h2, h3, h4, h5, [role="heading"], strong, b, [class*="title"], [class*="header"]');
    for (const h of headings) {
      if (headingPattern.test(h.textContent.trim())) {
        return h.closest('section, fieldset, [class*="section"], [class*="panel"], div[class]') || h.parentElement;
      }
    }
    return document.body;
  }

  // Format date value to match what the input expects based on its placeholder/type
  function formatDateForInput(dateStr, inputEl) {
    if (!dateStr) return '';
    const inputType = (inputEl.type || 'text').toLowerCase();
    const norm = dateStr.trim();

    // Already in valid format for the input type
    if (inputType === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(norm)) return norm;
    if (inputType === 'month' && /^\d{4}-\d{2}$/.test(norm)) return norm;

    // ── Parse the source date string into year, month, day ──
    const monthMap = { jan:1, january:1, feb:2, february:2, mar:3, march:3, apr:4, april:4,
      may:5, jun:6, june:6, jul:7, july:7, aug:8, august:8, sep:9, sept:9, september:9,
      oct:10, october:10, nov:11, november:11, dec:12, december:12 };

    let year = '', month = '', day = '';

    // "01/15/2023" or "15-01-2023" (3-part date)
    const fullDateMatch = norm.match(/(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/);
    if (fullDateMatch) {
      month = fullDateMatch[1].padStart(2, '0');
      day = fullDateMatch[2].padStart(2, '0');
      year = fullDateMatch[3];
    } else {
      // "Jan 2023" or "January 2023"
      const monthYearMatch = norm.match(/([a-z]+)\s*\.?\s*(\d{4})/i);
      if (monthYearMatch) {
        const mKey = monthYearMatch[1].toLowerCase().slice(0, 3);
        month = (monthMap[mKey] || 1).toString().padStart(2, '0');
        year = monthYearMatch[2];
      } else {
        // "01/2023" or "1-2023"
        const slashMatch = norm.match(/(\d{1,2})[\/\-](\d{4})/);
        if (slashMatch) {
          month = slashMatch[1].padStart(2, '0');
          year = slashMatch[2];
        } else {
          // "2023" (year only)
          const yearOnly = norm.match(/(\d{4})/);
          if (yearOnly) {
            year = yearOnly[1];
            month = '01';
          }
        }
      }
    }

    if (!year) return norm; // Can't parse, return as-is
    if (!month) month = '01';
    if (!day) day = '01';

    // For native date/month inputs
    if (inputType === 'date') return `${year}-${month}-${day}`;
    if (inputType === 'month') return `${year}-${month}`;

    // ── Detect expected format from placeholder ──
    const placeholder = (inputEl.placeholder || '').trim();
    const autoId = (inputEl.getAttribute('data-automation-id') || '').toLowerCase();
    const ph = placeholder.toLowerCase();

    // Year-only fields
    if (/^y{2,4}$/i.test(ph) || /^year$/i.test(ph) || /year/i.test(autoId)) {
      return year;
    }

    // Detect the separator and order from placeholder
    // Common patterns: MM/YYYY, MM-YYYY, DD/MM/YYYY, MM/DD/YYYY, YYYY-MM-DD, YYYY/MM, etc.
    if (placeholder) {
      // Replace placeholder tokens with actual values
      let formatted = placeholder;
      // Check if placeholder contains recognizable date tokens
      if (/[mdy\/\-.]/i.test(placeholder)) {
        // 4-digit year
        formatted = formatted.replace(/yyyy/i, year);
        formatted = formatted.replace(/yy/i, year.slice(-2));
        // Month
        formatted = formatted.replace(/mm/i, month);
        // Day
        formatted = formatted.replace(/dd/i, day);

        // If the formatted string no longer has unreplaced letters, it's valid
        if (!/[a-z]/i.test(formatted)) {
          return formatted;
        }
      }
    }

    // Fallback formats based on placeholder hints
    if (/mm.*yy/i.test(ph)) return `${month}/${year}`;
    if (/yy.*mm/i.test(ph)) return `${year}-${month}`;
    if (/dd.*mm.*yy/i.test(ph)) return `${day}/${month}/${year}`;

    // Default: "Mon YYYY" like "Jan 2023"
    const monthNames = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    return `${monthNames[parseInt(month, 10) - 1]} ${year}`;
  }

  // Try clicking a "Present" or "Current" or "I currently work here" checkbox/button
  function tryClickPresent(container, el) {
    // Search scope: progressively expand from the field's section to the full container
    const section = el.closest('section, fieldset, [class*="section"], [class*="panel"], div[class*="experience"], div[class*="entry"]') || container;
    const searchScopes = [section, container, document.body];
    
    const presentPattern = /present|current(ly)?|still|ongoing|i\s+(currently\s+)?work/i;

    for (const scope of searchScopes) {
      if (!scope) continue;

      // Strategy 1: Native checkboxes
      const checkboxes = scope.querySelectorAll('input[type="checkbox"]');
      for (const cb of checkboxes) {
        const label = cb.closest('label') || (cb.id ? document.querySelector(`label[for="${cb.id}"]`) : null);
        const labelText = (label ? label.textContent : '') + ' ' + (cb.getAttribute('aria-label') || '') + ' ' + (cb.getAttribute('title') || '');
        if (presentPattern.test(labelText)) {
          if (!cb.checked) cb.click();
          return true;
        }
      }

      // Strategy 2: ARIA role="checkbox" elements (Workday uses these)
      const ariaCheckboxes = scope.querySelectorAll('[role="checkbox"], [role="switch"]');
      for (const cb of ariaCheckboxes) {
        const text = (cb.textContent || '') + ' ' + (cb.getAttribute('aria-label') || '') + ' ' + (cb.getAttribute('title') || '');
        if (presentPattern.test(text)) {
          const isChecked = cb.getAttribute('aria-checked') === 'true';
          if (!isChecked) cb.click();
          return true;
        }
        // Check nearby label
        const parent = cb.parentElement;
        if (parent) {
          const nearText = parent.textContent || '';
          if (presentPattern.test(nearText)) {
            const isChecked = cb.getAttribute('aria-checked') === 'true';
            if (!isChecked) cb.click();
            return true;
          }
        }
      }

      // Strategy 3: Clickable labels/spans containing the text
      const allElements = scope.querySelectorAll('label, span, div, p, a');
      for (const lbl of allElements) {
        const text = lbl.textContent.trim();
        if (text.length > 50) continue; // Skip large containers
        if (presentPattern.test(text)) {
          // Check if contains or is near a checkbox
          const cb = lbl.querySelector('input[type="checkbox"], [role="checkbox"]');
          if (cb) {
            if (cb.type === 'checkbox' && !cb.checked) { cb.click(); return true; }
            if (cb.getAttribute('aria-checked') !== 'true') { cb.click(); return true; }
          }
          // Check previous/next sibling
          const prev = lbl.previousElementSibling;
          const next = lbl.nextElementSibling;
          if (prev && (prev.type === 'checkbox' || prev.getAttribute('role') === 'checkbox')) {
            prev.click(); return true;
          }
          if (next && (next.type === 'checkbox' || next.getAttribute('role') === 'checkbox')) {
            next.click(); return true;
          }
          // Click the label itself (might toggle a custom checkbox)
          lbl.click();
          return true;
        }
      }

      // Strategy 4: Workday data-automation-id pattern
      const presentCheck = scope.querySelector('[data-automation-id*="present"], [data-automation-id*="current"], [data-automation-id*="currentlyWork"], [data-automation-id*="iWork"], [data-automation-id*="stillWork"]');
      if (presentCheck) {
        presentCheck.click();
        return true;
      }

      // If found in this scope, we're done. If not, try broader scope.
      // But only expand if the narrower scope didn't have any relevant content
      if (scope !== document.body) continue;
    }

    return false;
  }

  // Extract month name from a date string like "Jan 2023" or "01/2023"
  function extractMonth(dateStr) {
    if (!dateStr) return '';
    const monthNames = ['January','February','March','April','May','June','July','August','September','October','November','December'];
    const monthMap = { jan:0, january:0, feb:1, february:1, mar:2, march:2, apr:3, april:3,
      may:4, jun:5, june:5, jul:6, july:6, aug:7, august:7, sep:8, sept:8, september:8,
      oct:9, october:9, nov:10, november:10, dec:11, december:11 };
    // Try "Jan 2023" or "January 2023"
    const wordMatch = dateStr.match(/([a-z]+)\s*\.?\s*\d{4}/i);
    if (wordMatch) {
      const key = wordMatch[1].toLowerCase().slice(0, 3);
      if (monthMap[key] !== undefined) return monthNames[monthMap[key]];
    }
    // Try "01/2023" or "1-2023"
    const numMatch = dateStr.match(/(\d{1,2})[\/\-](\d{4})/);
    if (numMatch) {
      const idx = parseInt(numMatch[1], 10) - 1;
      if (idx >= 0 && idx < 12) return monthNames[idx];
    }
    // Try "2023-01-15"
    const isoMatch = dateStr.match(/\d{4}-(\d{2})/);
    if (isoMatch) {
      const idx = parseInt(isoMatch[1], 10) - 1;
      if (idx >= 0 && idx < 12) return monthNames[idx];
    }
    return dateStr;
  }

  // Extract numeric month (01-12) for text inputs
  function extractMonthNumeric(dateStr) {
    if (!dateStr) return '';
    const monthMap = { jan:1, january:1, feb:2, february:2, mar:3, march:3, apr:4, april:4,
      may:5, jun:6, june:6, jul:7, july:7, aug:8, august:8, sep:9, sept:9, september:9,
      oct:10, october:10, nov:11, november:11, dec:12, december:12 };
    const wordMatch = dateStr.match(/([a-z]+)\s*\.?\s*\d{4}/i);
    if (wordMatch) {
      const key = wordMatch[1].toLowerCase().slice(0, 3);
      if (monthMap[key] !== undefined) return monthMap[key].toString();
    }
    const numMatch = dateStr.match(/(\d{1,2})[\/\-](\d{4})/);
    if (numMatch) return parseInt(numMatch[1], 10).toString();
    const isoMatch = dateStr.match(/\d{4}-(\d{2})/);
    if (isoMatch) return parseInt(isoMatch[1], 10).toString();
    return '';
  }

  // Extract year from a date string
  function extractYear(dateStr) {
    if (!dateStr) return '';
    const match = dateStr.match(/(20\d{2}|19\d{2})/);
    return match ? match[1] : dateStr;
  }

  // Detect if a label refers to a "start date" / "from" field
  function isStartDateLabel(labelText, el) {
    const text = String(labelText || '').toLowerCase();
    const attrs = [el?.name, el?.id, el?.getAttribute && el.getAttribute('data-automation-id')]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    // Strong negative guard for combined labels like "From/To"
    if (/\b(to|end|until|expected|actual)\b/.test(text) && /\b(from|start|begin)\b/.test(text)) {
      return false;
    }
    // Direct start patterns
    if (/\b(start|from|begin|began)\b/.test(text) && !/\b(to|end|until|expected|actual)\b/.test(text)) {
      return true;
    }
    // Bare "From" label (just the word "From" possibly with asterisk or whitespace)
    if (/^\s*from\s*(\*|\(.*\))?\s*$/i.test(text.trim())) return true;
    if (/\b(start|from|begin)\b/.test(attrs) && !/\b(end|to)\b/.test(attrs)) return true;
    // Check placeholder for date hints on an empty-labeled input that could be "From"
    const placeholder = (el.placeholder || '').toLowerCase();
    if (/^(mm\/yyyy|mm\/yy|yyyy|mm-yyyy)$/i.test(placeholder)) {
      // It's a date field - check if it's the FIRST date input in its parent (= From)
      const parent = el.closest('div[class], fieldset, section') || el.parentElement?.parentElement;
      if (parent) {
        const dateInputs = Array.from(parent.querySelectorAll('input')).filter(inp => 
          /^(mm\/yyyy|mm\/yy|yyyy|mm-yyyy|dd\/mm\/yyyy)$/i.test((inp.placeholder || ''))
        );
        if (dateInputs.length >= 2 && dateInputs[0] === el) return true;
      }
    }
    return false;
  }

  // Detect if a label refers to an "end date" / "to" field
  function isEndDateLabel(labelText, el) {
    const text = String(labelText || '').toLowerCase();
    const attrs = [el?.name, el?.id, el?.getAttribute && el.getAttribute('data-automation-id')]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    // Direct patterns
    if (/\b(end|to|until|completion|graduation|actual|expected)\b/.test(text)) return true;
    // Bare "To" label
    if (/^\s*to\s*(\(.*\))?\s*\*?\s*$/i.test(text.trim())) return true;
    if (/\b(end|to|until|expected|actual)\b/.test(attrs)) return true;
    // Check placeholder for the SECOND date input
    const placeholder = (el.placeholder || '').toLowerCase();
    if (/^(mm\/yyyy|mm\/yy|yyyy|mm-yyyy)$/i.test(placeholder)) {
      const parent = el.closest('div[class], fieldset, section') || el.parentElement?.parentElement;
      if (parent) {
        const dateInputs = Array.from(parent.querySelectorAll('input')).filter(inp => 
          /^(mm\/yyyy|mm\/yy|yyyy|mm-yyyy|dd\/mm\/yyyy)$/i.test((inp.placeholder || ''))
        );
        if (dateInputs.length >= 2 && dateInputs[1] === el) return true;
      }
    }
    return false;
  }

  // Check if an input expects only a year value
  function isYearInput(el) {
    const placeholder = (el.placeholder || '').toLowerCase();
    return /^y{2,4}$/i.test(placeholder) || /^year$/i.test(placeholder);
  }

  function isDateLikeInput(el, labelText = '') {
    if (!el) return false;
    const text = String(labelText || '').toLowerCase();
    const placeholder = String(el.placeholder || '').toLowerCase();
    const name = String(el.getAttribute('name') || '').toLowerCase();
    const id = String(el.id || '').toLowerCase();
    const autoId = String(el.getAttribute('data-automation-id') || '').toLowerCase();
    const type = String(el.type || '').toLowerCase();

    if (type === 'date' || type === 'month') return true;
    if (/^(mm\/yyyy|mm\/yy|yyyy|mm-yyyy)$/i.test(placeholder)) return true;
    // Check automation-id / name / id for date-related tokens
    if (/date|month|year|startdate|enddate/i.test(autoId)) return true;
    if (/date|month|year/i.test(name) || /date|month|year/i.test(id)) return true;
    // Check labels - but exclude false positives like "Type to Add" or generic text with "to"
    if (/\b(start\s*date|end\s*date|from\s*date|to\s*date)\b/.test(text)) return true;
    if (/\b(month|year|date)\b/.test(text) && !/skill|type to|add to/i.test(text)) return true;
    if (/\b(start|end|from)\b/.test(text) && /\b(date|month|year)\b/.test(text)) return true;
    return false;
  }

  function inferDateRole(el, inputs) {
    const hints = getHints(el).join(' ');
    const autoId = (el.getAttribute('data-automation-id') || '');
    const name = (el.getAttribute('name') || el.id || '');
    const allAttrs = (hints + ' ' + autoId + ' ' + name).toLowerCase();

    // Detect from compound tokens like "startDate", "endDate" in automation IDs / names
    if (/startdate|start[_\-]date|\bfrom\b|\bstart\b|\bbegin\b/i.test(allAttrs) && !/enddate|end[_\-]date|\bend\b/i.test(allAttrs)) return 'start';
    if (/enddate|end[_\-]date|\bend\b|\buntil\b|\bto\s*date\b/i.test(allAttrs) && !/startdate|start[_\-]date|\bstart\b|\bfrom\b/i.test(allAttrs)) return 'end';

    // Positional fallback: group ACTUAL date inputs (skip non-date fields)
    const dateInputs = (inputs || []).filter(inp => isDateLikeInput(inp, getHints(inp).join(' ')));
    const idx = dateInputs.indexOf(el);
    if (idx < 0) return null;
    const half = Math.ceil(dateInputs.length / 2);
    if (idx < half) return 'start';
    return 'end';
  }

  function forceCheckPresent(container) {
    const presentPattern = /present|current(ly)?[\s_-]?(work|employ)?|still[\s_-]?(work|here)|ongoing|i\s+(currently\s+)?work/i;

    // Strategy 0: Workday data-automation-id patterns (most reliable)
    const wdPatterns = ['currentlyWork', 'iCurrentlyWork', 'currentlyHere', 'present', 'stillWork'];
    for (const pat of wdPatterns) {
      const el = container.querySelector(`[data-automation-id*="${pat}"]`);
      if (el) {
        if (el.matches('input[type="checkbox"]')) {
          if (!el.checked) el.click();
          return true;
        }
        const isChecked = el.getAttribute('aria-checked') === 'true';
        if (!isChecked) el.click();
        return true;
      }
    }

    const candidates = container.querySelectorAll('input[type="checkbox"], [role="checkbox"], [role="switch"], label, span, div');
    for (const node of candidates) {
      const text = ((node.textContent || '') + ' ' + (node.getAttribute && (node.getAttribute('aria-label') || ''))).trim();
      if (text.length > 80) continue; // Skip large containers
      if (!presentPattern.test(text)) continue;

      if (node.matches && node.matches('input[type="checkbox"]')) {
        if (!node.checked) node.click();
        return true;
      }

      if (node.matches && (node.matches('[role="checkbox"]') || node.matches('[role="switch"]'))) {
        const isChecked = node.getAttribute('aria-checked') === 'true';
        if (!isChecked) node.click();
        return true;
      }

      const cb = node.querySelector && node.querySelector('input[type="checkbox"], [role="checkbox"], [role="switch"]');
      if (cb) {
        if (cb.type === 'checkbox') {
          if (!cb.checked) cb.click();
        } else if (cb.getAttribute('aria-checked') !== 'true') {
          cb.click();
        }
        return true;
      }

      if (node.click) {
        node.click();
        return true;
      }
    }
    return false;
  }

  async function fillWorkdayExperienceAsync(profile) {
    const experiences = profile.experience || [];
    if (!experiences.length) return 0;

    let filled = 0;
    const container = findSectionContainer(/work\s*experience/i);
    console.log('[ApplyPilot] Workday exp handler: container found =', container !== document.body, 'experiences =', experiences.length);
    const alreadyFilled = new Set(); // Track elements we've already filled

    // Helper: check if an entry's data already exists in the section
    function isEntryAlreadyPresent(entry) {
      const sectionText = (container.textContent || '').toLowerCase();
      const company = (entry.company || '').toLowerCase().trim();
      const title = (entry.title || '').toLowerCase().trim();
      if (company && sectionText.includes(company)) return true;
      if (title && company && sectionText.includes(title)) return true;
      return false;
    }

    for (let i = 0; i < experiences.length; i++) {
      const exp = experiences[i];

      // Skip if this entry's data already exists in the section
      if (isEntryAlreadyPresent(exp)) {
        console.log('[ApplyPilot] Exp[' + i + ']: Already present on page, skipping. company:', exp.company);
        continue;
      }

      // For 2nd+ entries, always click "Add" to get a fresh form
      if (i > 0) {
        const addBtn = findAddButton(/work\s*experience/i);
        if (!addBtn) break;
        addBtn.click();
        const newInputs = await waitForNewInputs(container);
        if (!newInputs.length) break;
      }

      // Get all inputs in the container that haven't been filled by us
      let inputs = collectInputs(container).filter(el => !alreadyFilled.has(el) && !isMeaningfulCurrentValue(el));

      // For the first entry, if no relevant fields exist, click Add
      if (i === 0 && !inputs.some(el => {
        const hints = getHints(el).join(' ');
        return /job[\s_-]?title|company|role[\s_-]?desc|position|designation/i.test(hints);
      })) {
        const addBtn = findAddButton(/work\s*experience/i);
        if (!addBtn) break;
        addBtn.click();
        const newInputs = await waitForNewInputs(container);
        if (!newInputs.length) break;
        inputs = newInputs;
      }

      const isPresentExp = /^present$|^current$|^ongoing$|^now$/i.test((exp.endDate || '').trim());
      let presentChecked = false;

      // If this is a "currently working" experience, click the checkbox FIRST
      // (this often hides the end-date field)
      if (isPresentExp) {
        const expContainer = inputs[0] ? (inputs[0].closest('section, fieldset, [class*="section"], [class*="panel"], [class*="experience"], [class*="entry"], div[class]') || container) : container;
        if (forceCheckPresent(expContainer) || tryClickPresent(expContainer, expContainer)) {
          presentChecked = true;
          filled++;
          console.log('[ApplyPilot] Checked "currently working" for exp[' + i + ']');
          // Wait for form to update (end date may hide)
          await new Promise(r => setTimeout(r, 400));
          // Re-collect inputs since DOM may have changed
          inputs = collectInputs(container).filter(el => !alreadyFilled.has(el) && !isMeaningfulCurrentValue(el));
        }
      }

      // Fill the experience fields
      for (const el of inputs) {
        if (alreadyFilled.has(el)) continue;
        if (isMeaningfulCurrentValue(el)) continue;
        const hints = getHints(el);
        const labelText = hints.join(' ');
        const dateRole = inferDateRole(el, inputs);

        // Debug: log date-like fields
        if (isDateLikeInput(el, labelText)) {
          console.log('[ApplyPilot] Date field found in exp[' + i + ']:', {
            labelText: labelText.substring(0, 80),
            dateRole,
            isDropdown: isDropdownLike(el),
            tag: el.tagName,
            autoId: el.getAttribute('data-automation-id') || '',
            startDate: exp.startDate,
            endDate: exp.endDate
          });
        }

        if (/job[\s_-]?title|position[\s_-]?title|role[\s_-]?title|designation|^position$|^role$|^title$/i.test(labelText) && exp.title) {
          if (isDropdownLike(el)) {
            if (await aiSelectValue(el, exp.title, 'Job Title')) { filled++; alreadyFilled.add(el); }
          } else {
            if (fillElementValue(el, exp.title)) { filled++; alreadyFilled.add(el); }
          }
        } else if (/company[\s_-]?(name)?|employer|organi[sz]ation/i.test(labelText) && !/accompan/i.test(labelText) && !/^position|^role|^title|^job/i.test(labelText) && exp.company) {
          if (isDropdownLike(el)) {
            if (await aiSelectValue(el, exp.company, 'Company')) { filled++; alreadyFilled.add(el); }
          } else {
            if (fillElementValue(el, exp.company)) { filled++; alreadyFilled.add(el); }
          }
        } else if (/\blocation\b|work[\s_-]?location|job[\s_-]?location|office[\s_-]?location/i.test(labelText) && !/company|employer|relocation|location\s*type/i.test(labelText) && exp.location) {
          // Use fillLocationField for both autocomplete and plain text location fields
          console.log('[ApplyPilot] Workday exp[' + i + '] location matched, filling:', exp.location, 'hints:', hints);
          if (await fillLocationField(el, exp.location, 'Experience Location')) { filled++; alreadyFilled.add(el); }
        } else if (/role[\s_-]?desc|job[\s_-]?desc|responsibilit|duties|^description$/i.test(labelText) && exp.description) {
          const desc = exp.description;
          const lines = desc.split('\n').filter(l => l.trim());
          let formattedDesc;
          if (lines.length > 1) {
            formattedDesc = lines.map(l => '• ' + l.replace(/^[-•*·▪]\s*/, '').trim()).join('\n');
          } else {
            formattedDesc = desc.trim();
          }
          if (fillElementValue(el, formattedDesc)) { filled++; alreadyFilled.add(el); }
        } else if ((isStartDateLabel(labelText, el) || dateRole === 'start') && exp.startDate) {
          const placeholder = (el.placeholder || '').toLowerCase();
          const elAutoId = (el.getAttribute('data-automation-id') || '').toLowerCase();
          const isMonthOnly = /\bmonth\b/i.test(labelText) || /month/i.test(elAutoId) || /^mm$/i.test(placeholder);
          const isYearOnly = /\byear\b/i.test(labelText) || /year/i.test(elAutoId) || isYearInput(el);
          const isDateTextInput = /[dmy]{2,4}[\/\-][dmy]{2,4}/i.test(placeholder);

          if (isMonthOnly) {
            // Month-only field: fill just the month
            const monthVal = isDropdownLike(el) ? extractMonth(exp.startDate) : extractMonthNumeric(exp.startDate);
            console.log('[ApplyPilot] Start month fill:', monthVal, 'from:', exp.startDate);
            if (isDropdownLike(el)) {
              if (await aiSelectValue(el, monthVal, 'Start Month')) { filled++; alreadyFilled.add(el); }
            } else {
              if (monthVal && fillElementValue(el, monthVal)) { filled++; alreadyFilled.add(el); }
            }
          } else if (isYearOnly) {
            // Year-only field: fill just the year
            const yearVal = extractYear(exp.startDate);
            console.log('[ApplyPilot] Start year fill:', yearVal, 'from:', exp.startDate);
            if (isDropdownLike(el)) {
              if (await aiSelectValue(el, yearVal, 'Start Year')) { filled++; alreadyFilled.add(el); }
            } else {
              if (yearVal && fillElementValue(el, yearVal)) { filled++; alreadyFilled.add(el); }
            }
          } else if (isDateTextInput) {
            // Masked combined date input (MM/YYYY etc)
            const formatted = formatDateForInput(exp.startDate, el);
            console.log('[ApplyPilot] Start date masked fill:', formatted, 'from:', exp.startDate);
            if (formatted && fillElementValue(el, formatted)) { filled++; alreadyFilled.add(el); }
          } else if (isDropdownLike(el)) {
            if (await aiSelectValue(el, exp.startDate, 'Start Date')) { filled++; alreadyFilled.add(el); }
          } else {
            const formatted = formatDateForInput(exp.startDate, el);
            console.log('[ApplyPilot] Start date text fill:', formatted, 'from:', exp.startDate);
            if (formatted && fillElementValue(el, formatted)) { filled++; alreadyFilled.add(el); }
          }
        } else if ((isEndDateLabel(labelText, el) || dateRole === 'end') && !alreadyFilled.has(el)) {
          if (isPresentExp) {
            // Skip end date entirely for "currently working" experiences
            console.log('[ApplyPilot] Skipping end date for present exp[' + i + ']');
            alreadyFilled.add(el);
          } else if (exp.endDate) {
            const placeholder = (el.placeholder || '').toLowerCase();
            const elAutoId = (el.getAttribute('data-automation-id') || '').toLowerCase();
            const isMonthOnly = /\bmonth\b/i.test(labelText) || /month/i.test(elAutoId) || /^mm$/i.test(placeholder);
            const isYearOnly = /\byear\b/i.test(labelText) || /year/i.test(elAutoId) || isYearInput(el);
            const isDateTextInput = /[dmy]{2,4}[\/\-][dmy]{2,4}/i.test(placeholder);

            if (isMonthOnly) {
              const monthVal = isDropdownLike(el) ? extractMonth(exp.endDate) : extractMonthNumeric(exp.endDate);
              console.log('[ApplyPilot] End month fill:', monthVal, 'from:', exp.endDate);
              if (isDropdownLike(el)) {
                if (await aiSelectValue(el, monthVal, 'End Month')) { filled++; alreadyFilled.add(el); }
              } else {
                if (monthVal && fillElementValue(el, monthVal)) { filled++; alreadyFilled.add(el); }
              }
            } else if (isYearOnly) {
              const yearVal = extractYear(exp.endDate);
              console.log('[ApplyPilot] End year fill:', yearVal, 'from:', exp.endDate);
              if (isDropdownLike(el)) {
                if (await aiSelectValue(el, yearVal, 'End Year')) { filled++; alreadyFilled.add(el); }
              } else {
                if (yearVal && fillElementValue(el, yearVal)) { filled++; alreadyFilled.add(el); }
              }
            } else if (isDateTextInput) {
              const formatted = formatDateForInput(exp.endDate, el);
              console.log('[ApplyPilot] End date masked fill:', formatted, 'from:', exp.endDate);
              if (formatted && fillElementValue(el, formatted)) { filled++; alreadyFilled.add(el); }
            } else if (isDropdownLike(el)) {
              if (await aiSelectValue(el, exp.endDate, 'End Date')) { filled++; alreadyFilled.add(el); }
            } else {
              const formatted = formatDateForInput(exp.endDate, el);
              if (formatted && fillElementValue(el, formatted)) { filled++; alreadyFilled.add(el); }
            }
          }
        }
      }

      // Fallback: explicitly tick "currently working" checkbox for present roles
      if (isPresentExp && !presentChecked) {
        if (forceCheckPresent(container) || tryClickPresent(container, container)) {
          filled++;
        }
      }

      // Small delay between entries for the form to settle
      if (i < experiences.length - 1) await new Promise(r => setTimeout(r, 600));
    }

    return filled;
  }

  async function fillWorkdayEducationAsync(profile) {
    const educationList = profile.education || [];
    if (!educationList.length) return 0;
    console.log('[ApplyPilot] Edu handler: entries =', educationList.length, 'data:', educationList.map(e => ({ college: e.college, degree: e.degree, field: e.field })));

    let filled = 0;
    const container = findSectionContainer(/education/i);
    console.log('[ApplyPilot] Edu handler: container found =', container !== document.body);
    const alreadyFilled = new Set();

    for (let i = 0; i < educationList.length; i++) {
      const edu = educationList[i];

      // Skip if this entry's data already exists in the section
      const eduSectionText = (container.textContent || '').toLowerCase();
      const collegeName = (edu.college || '').toLowerCase().trim();
      if (collegeName && eduSectionText.includes(collegeName)) {
        console.log('[ApplyPilot] Edu[' + i + ']: Already present on page, skipping. college:', edu.college);
        continue;
      }

      // For 2nd+ entries, always click "Add"
      if (i > 0) {
        const addBtn = findAddButton(/education/i);
        if (!addBtn) break;
        addBtn.click();
        const newInputs = await waitForNewInputs(container);
        if (!newInputs.length) break;
      }

      // Get unfilled inputs not already handled
      let inputs = collectInputs(container).filter(el => !alreadyFilled.has(el) && !isMeaningfulCurrentValue(el));

      // For the first entry, if no education fields exist, click Add
      if (i === 0 && !inputs.some(el => {
        const hints = getHints(el).join(' ');
        return /school|university|college|degree|field[\s_-]?of/i.test(hints);
      })) {
        const addBtn = findAddButton(/education/i);
        if (!addBtn) break;
        addBtn.click();
        const newInputs = await waitForNewInputs(container);
        if (!newInputs.length) break;
        inputs = newInputs;
      }

      // Fill education fields in form order
      const degreeStr = edu.degree ? (edu.degree + (edu.field ? ' in ' + edu.field : '')) : '';
      for (const el of inputs) {
        if (alreadyFilled.has(el)) continue;
        if (isMeaningfulCurrentValue(el)) continue;
        const hints = getHints(el);
        const labelText = hints.join(' ');

        if (/school|university|college|institution|institute/i.test(labelText) && edu.college) {
          console.log('[ApplyPilot] Edu: University field found. source: coming from form. Value to fill:', edu.college, 'isDropdown:', isDropdownLike(el), 'isSearch:', isSearchTypeahead(el, hints), 'hints:', hints.slice(0, 3));
          if (isSearchTypeahead(el, hints) || isDropdownLike(el)) {
            if (await fillLocationField(el, edu.college, 'School/University')) { filled++; alreadyFilled.add(el); }
          } else {
            if (fillElementValue(el, edu.college)) { filled++; alreadyFilled.add(el); }
          }
        } else if (/degree|qualification|education[\s_-]?level|program|major[\s_-]?type|course/i.test(labelText) && (degreeStr || edu.degree)) {
          console.log('[ApplyPilot] Edu: Degree field found. source: coming from form. Value to fill:', degreeStr || edu.degree, 'isDropdown:', isDropdownLike(el), 'hints:', hints.slice(0, 3));
          if (isDropdownLike(el) || isSearchTypeahead(el, hints) || /select\s*one|select/i.test(labelText)) {
            if (await pickDegreeFromVisibleOptions(el, edu)) { filled++; alreadyFilled.add(el); }
          } else {
            if (fillElementValue(el, degreeStr)) { filled++; alreadyFilled.add(el); }
          }
        } else if (/field[\s_-]?of[\s_-]?study|major|specializ|concentration|discipline/i.test(labelText)) {
          let fieldValue = edu.field || '';
          let fieldSource = 'coming from form';
          if (!fieldValue) {
            fieldValue = await aiInferFieldOfStudy(edu, profile);
            fieldSource = 'AI prediction';
            console.log('[ApplyPilot] Edu: Field of Study NOT in profile. source: AI prediction. inferred value:', fieldValue);
          }
          console.log('[ApplyPilot] Edu: Field of Study field found. source:', fieldSource + '.', 'Value to fill:', fieldValue, 'isDropdown:', isDropdownLike(el), 'isSearch:', isSearchTypeahead(el, hints), 'hints:', hints.slice(0, 3));

          if (!fieldValue) {
            // AI couldn't infer — skip
          } else if (isSearchTypeahead(el, hints)) {
            // Search typeahead: click to open, pick from options that appear
            console.log('[ApplyPilot] Field of Study: search typeahead detected, using click-to-open picker');
            if (await pickFieldOfStudyFromOptions(el, fieldValue, edu, profile)) { filled++; alreadyFilled.add(el); }
          } else if (isDropdownLike(el) || /select\s*one|select/i.test(labelText)) {
            // Regular dropdown: click to open, AI picks
            if (await pickFieldOfStudyFromOptions(el, fieldValue, edu, profile)) { filled++; alreadyFilled.add(el); }
          } else if (await pickFromWorkdayVisibleOptions(el, fieldValue, 'Field of Study/Major')) {
            filled++; alreadyFilled.add(el);
          } else {
            if (fillElementValue(el, fieldValue)) { filled++; alreadyFilled.add(el); }
          }
        } else if (/gpa|cgpa|grade|percentage|\bmarks\b|overall[\s_-]?result/i.test(labelText) && edu.gpa) {
          if (fillElementValue(el, edu.gpa)) { filled++; alreadyFilled.add(el); }
        } else if (/^location$|city|campus/i.test(labelText) && edu.location) {
          const eduLoc = edu.location;
          if (await fillLocationField(el, eduLoc, 'Education Location')) { filled++; alreadyFilled.add(el); }
        } else if ((isStartDateLabel(labelText, el) || inferDateRole(el, inputs) === 'start') && edu.startYear) {
          if (isDropdownLike(el)) {
            if (/month/i.test(labelText)) {
              if (await aiSelectValue(el, extractMonth(edu.startYear), 'Start Month')) { filled++; alreadyFilled.add(el); }
            } else {
              const yr = extractYear(edu.startYear);
              if (await aiSelectValue(el, yr || edu.startYear, 'Start Year')) { filled++; alreadyFilled.add(el); }
            }
          } else {
            const formatted = formatDateForInput(edu.startYear, el);
            if (formatted && fillElementValue(el, formatted)) { filled++; alreadyFilled.add(el); }
          }
        } else if ((isEndDateLabel(labelText, el) || inferDateRole(el, inputs) === 'end') && edu.endYear) {
          const isPresent = /^present$|^current$|^pursuing$|^expected$/i.test((edu.endYear || '').trim());
          if (isPresent) {
            const clicked = tryClickPresent(container, el);
            if (clicked) { filled++; alreadyFilled.add(el); }
            else if (fillElementValue(el, edu.endYear)) { filled++; alreadyFilled.add(el); }
          } else {
            if (isDropdownLike(el)) {
              if (/month/i.test(labelText)) {
                if (await aiSelectValue(el, extractMonth(edu.endYear), 'End Month')) { filled++; alreadyFilled.add(el); }
              } else {
                const yr = extractYear(edu.endYear);
                if (await aiSelectValue(el, yr || edu.endYear, 'End Year')) { filled++; alreadyFilled.add(el); }
              }
            } else {
              const formatted = formatDateForInput(edu.endYear, el);
              if (formatted && fillElementValue(el, formatted)) { filled++; alreadyFilled.add(el); }
            }
          }
        }
      }

      // Small delay between entries
      if (i < educationList.length - 1) await new Promise(r => setTimeout(r, 600));
    }

    return filled;
  }

  async function fillWorkdaySkillsAsync(profile) {
    const skills = profile.skills || [];
    if (!skills.length) return 0;

    let filled = 0;

    // Find skills section and its Add button or input
    const allInputs = collectInputs(document.body);
    let skillInput = null;

    for (const el of allInputs) {
      const hints = getHints(el);
      for (const hint of hints) {
        if (/skills?/i.test(hint) && !/years/i.test(hint)) {
          skillInput = el;
          break;
        }
      }
      if (skillInput) break;
    }

    // If no skill input visible, try clicking Add under Skills section
    if (!skillInput) {
      const addBtn = findAddButton(/skills?/i);
      if (addBtn) {
        addBtn.click();
        const container = findSectionContainer(/skills?/i);
        const newInputs = await waitForNewInputs(container);
        if (newInputs.length) skillInput = newInputs[0];
      }
    }

    if (!skillInput) return 0;

    // Check which skills are already present on the page (as chips/tags)
    const sectionContainer = findSectionContainer(/skills?/i) || document.body;
    const existingText = (sectionContainer.textContent || '').toLowerCase();

    // Add skills one by one
    for (const skill of skills) {
      // Skip if skill already exists on the page
      if (existingText.includes(skill.toLowerCase().trim())) {
        console.log('[ApplyPilot] Skill already present, skipping:', skill);
        continue;
      }
      setNativeValue(skillInput, skill);
      // Trigger enter key to submit the skill (Workday combobox pattern)
      skillInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
      skillInput.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
      skillInput.dispatchEvent(new KeyboardEvent('keypress', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
      filled++;
      // Small delay between skills for Workday to process
      await new Promise(r => setTimeout(r, 500));
      // Clear for next skill
      setNativeValue(skillInput, '');
    }

    return filled;
  }

  // ── AI Field Matcher: uses LLM to semantically match DOM labels to profile values ──
  async function aiMatchFields(unmatchedFields, profile) {
    // Build profile summary for AI
    const edu0 = (profile.education && profile.education[0]) || {};
    const exp0 = (profile.experience && profile.experience[0]) || {};
    const profileData = {
      firstName: profile.firstName || '',
      lastName: profile.lastName || '',
      email: profile.email || '',
      phone: profile.phone || '',
      city: profile.city || '',
      state: profile.state || '',
      zip: profile.zip || '',
      country: profile.country || '',
      linkedin: profile.linkedin || '',
      github: profile.github || '',
      portfolio: profile.portfolio || '',
      currentTitle: exp0.title || '',
      currentCompany: exp0.company || '',
      workLocation: exp0.location || '',
      university: edu0.college || '',
      degree: edu0.degree || '',
      fieldOfStudy: edu0.field || '',
      gpa: edu0.gpa || '',
      startDate: exp0.startDate || '',
      endDate: exp0.endDate || '',
      yearsExp: profile.yearsExp || '',
      salary: profile.salary || '',
      noticePeriod: profile.noticePeriod || '',
    };

    // Build field list for AI
    const fieldDescriptions = unmatchedFields.map((f, i) => 
      `${i}: label="${f.label}" | placeholder="${f.placeholder}" | name="${f.name}" | type="${f.type}"`
    ).join('\n');

    const profileSummary = Object.entries(profileData)
      .filter(([_, v]) => v)
      .map(([k, v]) => `${k}: "${v}"`)
      .join('\n');

    const prompt = `You are a job application form-filling AI. Match each form field to the best profile value.

FORM FIELDS (index: attributes):
${fieldDescriptions}

USER PROFILE DATA:
${profileSummary}

For each form field, determine which profile key's value should fill it. Consider semantic meaning:
- "Location" / "Job Location" / "Work Location" / "Office Location" → workLocation (this is the JOB's city, NOT personal address)
- "City" / "Your City" / "Where do you live?" / "Address City" → city (this is the user's PERSONAL address city)
- "Degree" / "Education Level" / "Qualification" → degree
- "Major" / "Field of Study" / "Concentration" / "Subject" → fieldOfStudy
- "School" / "University" / "College" / "Institution" → university
- "Job Title" / "Current Role" / "Position" → currentTitle
- "Company" / "Current Employer" / "Organization" → currentCompany
- "GPA" / "Grade" / "CGPA" → gpa

Return ONLY a JSON object mapping field index to profile key. Example: {"0":"workLocation","2":"degree","3":"fieldOfStudy"}
Only include fields you are confident about. Skip ambiguous fields. No explanation.`;

    try {
      const response = await rateLimitedFetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${_GROQ_KEY}`,
        },
        body: JSON.stringify({
          model: 'llama-3.3-70b-versatile',
          messages: [
            { role: 'system', content: 'You are a precise form-field matcher. Return ONLY valid JSON. No markdown, no explanation.' },
            { role: 'user', content: prompt },
          ],
          temperature: 0,
          max_tokens: 500,
        }),
      });

      if (!response.ok) return {};
      const data = await response.json();
      let content = (data?.choices?.[0]?.message?.content || '').trim();
      // Strip markdown fencing if present
      content = content.replace(/^```json?\s*/i, '').replace(/```\s*$/i, '').trim();
      const mapping = JSON.parse(content);
      return mapping || {};
    } catch (err) {
      console.error('[ApplyPilot] AI field matching failed:', err);
      return {};
    }
  }

  // Generic pass for Greenhouse, Lever, Ashby and any standard HTML form
  async function fillGeneric(profile, isWorkday) {
    const inputs = collectInputs(document.body);
    let filled = 0;

    // On Workday, skip keys that are handled by the Workday-specific handler
    const workdayHandled = new Set([
      'currentTitle', 'currentCompany', 'roleDescription', 'workLocation', 'city', 'skills',
      'university', 'degree', 'fieldOfStudy', 'gpa', 'startDate'
    ]);

    // Custom fields from user profile
    const customFields = profile.customFields || [];

    const experiences = profile.experience || [];

    for (const el of inputs) {
      if (isMeaningfulCurrentValue(el)) continue; // skip only truly filled fields
      const hints = getHints(el);
      let key = null;
      for (const hint of hints) {
        key = matchKey(hint);
        if (key) break;
      }

      // If no standard key matched, try custom fields with synonym matching
      if (!key && customFields.length) {
        const labelText = hints.join(' ').toLowerCase();
        let matched = false;
        for (const cf of customFields) {
          const synonyms = cf.synonyms || [cf.name.toLowerCase()];
          for (const syn of synonyms) {
            if (labelText.includes(syn) || new RegExp('\\b' + syn.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i').test(labelText)) {
              if (isDropdownLike(el)) {
                if (await aiSelectValue(el, cf.value, cf.name)) filled++;
              } else {
                if (fillElementValue(el, cf.value)) filled++;
              }
              matched = true;
              break;
            }
          }
          if (matched) break;
        }
        continue;
      }

      if (!key) continue;
      const joinedHints = hints.join(' ').toLowerCase();
      if (key === 'linkedin' && /twitter|\bx\b|x\.com|handle/.test(joinedHints)) continue;
      if (key === 'twitter' && /linkedin/.test(joinedHints)) continue;
      if (isWorkday && workdayHandled.has(key)) continue; // skip Workday-handled fields

      let value = getValue(key, profile);

      if (!value) {
        if (key === 'workLocation' || key === 'city') {
          console.log('[ApplyPilot] Location key matched but value is EMPTY:', key, 'hints:', hints);
        }
        continue;
      }
      if (key === 'workLocation' || key === 'city') {
        console.log('[ApplyPilot] Filling location field:', key, '=', value, 'hints:', hints);
      }

      if (key === 'workLocation' || key === 'city') {
        // Location fields: ALWAYS use fillLocationField (type + pick autocomplete suggestion)
        // even if element has aria-autocomplete/combobox attrs
        if (await fillLocationField(el, value, key)) filled++;
      } else if (key === 'currentTitle' || key === 'currentCompany') {
        // Track which experience section we're in
        if (isDropdownLike(el)) {
          if (await aiSelectValue(el, value, key)) filled++;
        } else {
          if (fillElementValue(el, value)) filled++;
        }
      } else if (isDropdownLike(el)) {
        // Try simple match first (for native SELECTs), then AI/combobox
        if (el.tagName === 'SELECT' && setSelectValue(el, value)) {
          filled++;
        } else {
          if (await aiSelectValue(el, value, key)) filled++;
        }
      } else if (key === 'degree' || key === 'university' || key === 'fieldOfStudy' || key === 'gpa') {
        // Education fields: many ATS use custom dropdowns without ARIA.
        // Strategy: try pickFromWorkdayVisibleOptions first (opens picker, collects options, matches).
        // If that fails, try plain text fill as fallback.
        const edu0 = (profile.education && profile.education[0]) || {};
        if (key === 'degree') {
          if (await pickDegreeFromVisibleOptions(el, edu0)) { filled++; }
          else if (fillElementValue(el, value)) { filled++; }
        } else if (key === 'university') {
          if (await pickFromWorkdayVisibleOptions(el, value, 'School/University')) { filled++; }
          else if (fillElementValue(el, value)) { filled++; }
        } else if (key === 'fieldOfStudy') {
          if (await pickFromWorkdayVisibleOptions(el, value, 'Field of Study/Major')) { filled++; }
          else if (fillElementValue(el, value)) { filled++; }
        } else {
          if (fillElementValue(el, value)) { filled++; }
        }
      } else {
        if (fillElementValue(el, value)) filled++;
      }
    }

    // ── AI SECOND PASS: match remaining unfilled fields using LLM semantic matching ──
    const remainingInputs = collectInputs(document.body).filter(el => !isMeaningfulCurrentValue(el));
    if (remainingInputs.length > 0 && _GROQ_KEY) {
      const unmatchedFields = [];
      const unmatchedElements = [];

      for (const el of remainingInputs) {
        const hints = getHints(el);
        const label = hints.find(h => h && h.trim().length > 1 && h.trim().length < 80) || '';
        unmatchedFields.push({
          label: label.trim(),
          placeholder: el.getAttribute('placeholder') || '',
          name: el.getAttribute('name') || el.getAttribute('id') || '',
          type: el.tagName === 'SELECT' ? 'select' : (el.type || 'text'),
        });
        unmatchedElements.push(el);
      }

      if (unmatchedFields.length > 0 && unmatchedFields.length <= 25) {
        console.log('[ApplyPilot] AI matching pass for', unmatchedFields.length, 'unmatched fields');
        const mapping = await aiMatchFields(unmatchedFields, profile);
        
        for (const [idxStr, profileKey] of Object.entries(mapping)) {
          const idx = parseInt(idxStr, 10);
          if (isNaN(idx) || idx < 0 || idx >= unmatchedElements.length) continue;
          const el = unmatchedElements[idx];
          if (isMeaningfulCurrentValue(el)) continue;

          // On Workday, skip keys handled by Workday-specific per-entry handlers
          if (isWorkday && workdayHandled.has(profileKey)) continue;

          const value = getValue(profileKey, profile);
          if (!value) continue;

          console.log('[ApplyPilot] AI matched field', unmatchedFields[idx].label || unmatchedFields[idx].name, '→', profileKey, '=', value);

          if (profileKey === 'workLocation' || profileKey === 'city') {
            if (await fillLocationField(el, value, profileKey)) filled++;
          } else if (isDropdownLike(el)) {
            if (el.tagName === 'SELECT') {
              if (await aiSelectValue(el, value, profileKey)) filled++;
            } else {
              if (await pickFromWorkdayVisibleOptions(el, value, profileKey)) filled++;
              else if (await aiSelectValue(el, value, profileKey)) filled++;
            }
          } else if (profileKey === 'degree') {
            const edu0 = (profile.education && profile.education[0]) || {};
            if (await pickDegreeFromVisibleOptions(el, edu0)) filled++;
            else if (fillElementValue(el, value)) filled++;
          } else if (profileKey === 'fieldOfStudy' || profileKey === 'university') {
            if (await pickFromWorkdayVisibleOptions(el, value, profileKey)) filled++;
            else if (fillElementValue(el, value)) filled++;
          } else {
            if (fillElementValue(el, value)) filled++;
          }
        }
      }
    }

    return filled;
  }

  function showToast(message, type = 'success') {
    const existing = document.getElementById('applypilot-toast');
    if (existing) existing.remove();
    const toast = document.createElement('div');
    toast.id = 'applypilot-toast';
    toast.style.cssText = `
      position: fixed; bottom: 28px; right: 28px;
      z-index: 2147483647;
      background: ${type === 'success' ? '#22c55e' : '#ef4444'};
      color: #fff; padding: 13px 20px; border-radius: 10px;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      font-size: 14px; font-weight: 600;
      box-shadow: 0 6px 20px rgba(0,0,0,0.18);
      transition: opacity 0.4s; max-width: 320px;
    `;
    toast.textContent = message;
    document.body.appendChild(toast);
    setTimeout(() => { toast.style.opacity = '0'; setTimeout(() => toast.remove(), 400); }, 3500);
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg.action !== 'AUTOFILL') return;
    doAutofill(sendResponse);
    return true;
  });

  // Also listen for postMessage from the floating panel (same page, different content script)
  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    if (event.data && event.data.type === 'APPLYPILOT_AUTOFILL') {
      // Check extension context is still valid before attempting autofill
      try {
        if (!chrome.runtime?.id) {
          console.warn('[ApplyPilot] Extension context invalidated. Please reload the page.');
          return;
        }
      } catch (_) {
        console.warn('[ApplyPilot] Extension context invalidated. Please reload the page.');
        return;
      }
      doAutofill((result) => {
        chrome.runtime.sendMessage({ action: 'AUTOFILL_RESULT', ...result });
      });
    }
  });

  let autofillInProgress = false;
  let lastAutofillAt = 0;

  function doAutofill(sendResponse) {
    const now = Date.now();
    if (autofillInProgress) {
      showToast('Autofill already in progress...', 'error');
      sendResponse({ success: false, reason: 'in_progress' });
      return;
    }
    if (now - lastAutofillAt < 1200) {
      sendResponse({ success: false, reason: 'cooldown' });
      return;
    }

    autofillInProgress = true;
    getProfile(async profile => {
      try {
        if (!profile || !profile.email) {
          showToast('Set up your profile in ApplyPilot settings first.', 'error');
          sendResponse({ success: false, reason: 'no_profile' });
          return;
        }
        // Debug: log location data from profile
        const exp0 = (profile.experience && profile.experience[0]) || {};
        console.log('[ApplyPilot] Profile location data:', {
          'profile.city': profile.city,
          'experience[0].location': exp0.location,
          'experience[0].title': exp0.title,
          'experience[0].company': exp0.company,
          'experience count': (profile.experience || []).length
        });
        // TEMPORARY DEBUG: show location value visually so user can verify
        const _locVal = exp0.location || '(EMPTY)';
        console.warn('[ApplyPilot] workLocation value that will be used:', _locVal);
        let filled = 0;
        const host = window.location.hostname;
        const isWorkday = host.includes('workday') || host.includes('myworkdayjobs');
        if (isWorkday) {
          // Sync: fill basic fields (name, email, etc.)
          filled += fillWorkday(profile);
          // Async: fill sections in strict order
          showToast('Filling work experience...', 'success');
          filled += await fillWorkdayExperienceAsync(profile);
          await new Promise(r => setTimeout(r, 500));
          showToast('Filling education...', 'success');
          filled += await fillWorkdayEducationAsync(profile);
          await new Promise(r => setTimeout(r, 500));
          showToast('Filling skills...', 'success');
          filled += await fillWorkdaySkillsAsync(profile);
        }
        filled += await fillGeneric(profile, isWorkday);
        if (filled > 0) {
          showToast(`ApplyPilot filled ${filled} field${filled !== 1 ? 's' : ''} ✓`);
        } else {
          showToast('No matching fields found on this page.', 'error');
        }
        sendResponse({ success: filled > 0, filled });
      } finally {
        autofillInProgress = false;
        lastAutofillAt = Date.now();
      }
    });
  }
})();
