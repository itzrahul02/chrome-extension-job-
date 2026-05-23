// ApplyPilot - Autofill Content Script
// Handles Workday (Angular/React), Greenhouse, Lever, Ashby

(function () {
  'use strict';

  // Groq API key — loaded from src/config.js (gitignored). See src/config.sample.js.
  // GROQ_API_KEY is declared as a global in config.js which loads before this script.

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
    chrome.storage.sync.get('profile', ({ profile }) => cb(profile || {}));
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
      gpa:            edu0.gpa            || '',
      skills:         (profile.skills || []).join(', '),
      // Current role
      currentTitle:   exp0.title          || '',
      currentCompany: exp0.company        || '',
      // Role description (bullets only, no title prefix)
      roleDescription: exp0.description   || '',
      // Generic location fallback: personal city first, then experience location
      city:           profile.city        || exp0.location || '',
      // Work/current location from first experience location
      workLocation:   exp0.location       || profile.city || '',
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
    await new Promise(r => setTimeout(r, 1200));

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

    // No autocomplete appeared — treat as plain text field (value is already set)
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

  // AI helper: pick the best option index from a list
  async function aiPickOptionIndex(validOptions, value, fieldContext) {
    try {
      const optionTexts = validOptions.map((o, i) => `${i}: "${o.text}"`).join('\n');
      const prompt = `A job application form has a dropdown field labeled "${fieldContext || 'unknown'}".
The user's resume data for this field is: "${value}"

The dropdown options are:
${optionTexts}

Which option number (0-indexed) best matches the user's data? Consider that:
- "B.Tech" = "Bachelor's" = "BS" = "Bachelor of Technology"
- "M.Tech" = "Master's" = "MS" = "Master of Technology"  
- "MBA" = "Master of Business Administration"
- "PhD" = "Doctorate" = "Doctor of Philosophy"
- Months can be abbreviated or full name
- Years are 4-digit numbers

Return ONLY the number (e.g. "3"). If nothing matches well, return "-1".`;

      const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${GROQ_API_KEY}`,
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

  async function pickDegreeFromVisibleOptions(el, edu) {
    const degreeSeed = [edu?.degree || '', edu?.field || '', (edu?.degree && edu?.field) ? `${edu.degree} in ${edu.field}` : '']
      .filter(Boolean)
      .join(' | ')
      .trim();
    if (!degreeSeed) return false;

    if (!(await aiSelectValue(el, degreeSeed, 'Degree/Qualification'))) return false;
    return isMeaningfulCurrentValue(el);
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
    if (el.getAttribute('aria-haspopup') === 'listbox') return true;
    if (el.getAttribute('aria-autocomplete')) return true;
    const parent = el.closest('[role="combobox"]');
    if (parent) return true;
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

  // Format date value to match what the input expects
  function formatDateForInput(dateStr, inputEl) {
    if (!dateStr) return '';
    const inputType = (inputEl.type || 'text').toLowerCase();
    const norm = dateStr.trim();

    // Already in valid format for the input type
    if (inputType === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(norm)) return norm;
    if (inputType === 'month' && /^\d{4}-\d{2}$/.test(norm)) return norm;

    // Parse the date string
    const monthMap = { jan:1, january:1, feb:2, february:2, mar:3, march:3, apr:4, april:4,
      may:5, jun:6, june:6, jul:7, july:7, aug:8, august:8, sep:9, sept:9, september:9,
      oct:10, october:10, nov:11, november:11, dec:12, december:12 };

    // Match patterns like "Jan 2023", "January 2023", "01/2023", "2023"
    let year = '', month = '', day = '';

    const fullDateMatch = norm.match(/(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/);
    if (fullDateMatch) {
      month = fullDateMatch[1].padStart(2, '0');
      day = fullDateMatch[2].padStart(2, '0');
      year = fullDateMatch[3];
    } else {
      const monthYearMatch = norm.match(/([a-z]+)\s*\.?\s*(\d{4})/i);
      if (monthYearMatch) {
        const mKey = monthYearMatch[1].toLowerCase().slice(0, 3);
        month = (monthMap[mKey] || 1).toString().padStart(2, '0');
        year = monthYearMatch[2];
      } else {
        const slashMatch = norm.match(/(\d{1,2})[\/\-](\d{4})/);
        if (slashMatch) {
          month = slashMatch[1].padStart(2, '0');
          year = slashMatch[2];
        } else {
          const yearOnly = norm.match(/(\d{4})/);
          if (yearOnly) {
            year = yearOnly[1];
            month = '01';
          }
        }
      }
    }

    if (!year) return norm; // Can't parse, return as-is

    if (inputType === 'date') return `${year}-${month || '01'}-${day || '01'}`;
    if (inputType === 'month') return `${year}-${month || '01'}`;
    // For text inputs, figure out what format is expected
    if (inputType === 'text' || inputType === '') {
      const placeholder = (inputEl.placeholder || '').toLowerCase();
      const autoId = (inputEl.getAttribute('data-automation-id') || '').toLowerCase();
      // If placeholder hints at year only
      if (/^y{2,4}$|year/i.test(placeholder) || /year/i.test(autoId)) return year;
      // If placeholder hints at month/year (MM/YYYY)
      if (/mm.*yy|month.*year/i.test(placeholder)) return `${month || '01'}/${year}`;
      // Default: return "Month Year" like "Jan 2023"
      if (month) {
        const monthNames = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
        return `${monthNames[parseInt(month, 10) - 1]} ${year}`;
      }
      return year;
    }
    return norm;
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
    if (/\b(start|end|from|to|date|month|year|expected|actual)\b/.test(text)) return true;
    if (/^(mm\/yyyy|mm\/yy|yyyy|mm-yyyy)$/i.test(placeholder)) return true;
    if (/date|month|year|from|to|start|end/.test(name) || /date|month|year|from|to|start|end/.test(id) || /date|month|year|from|to|start|end/.test(autoId)) return true;
    return false;
  }

  function inferDateRole(el, inputs) {
    const dateInputs = (inputs || []).filter(inp => isDateLikeInput(inp, getHints(inp).join(' ')));
    const idx = dateInputs.indexOf(el);
    if (idx === 0) return 'start';
    if (idx === 1) return 'end';
    return null;
  }

  function forceCheckPresent(container) {
    const presentPattern = /present|current(ly)?|still|ongoing|i\s+(currently\s+)?work/i;
    const candidates = container.querySelectorAll('input[type="checkbox"], [role="checkbox"], [role="switch"], label, span, div');
    for (const node of candidates) {
      const text = ((node.textContent || '') + ' ' + (node.getAttribute && (node.getAttribute('aria-label') || ''))).trim();
      if (!presentPattern.test(text)) continue;

      if (node.matches && node.matches('input[type="checkbox"]')) {
        if (!node.checked) node.click();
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
    const alreadyFilled = new Set(); // Track elements we've already filled

    for (let i = 0; i < experiences.length; i++) {
      const exp = experiences[i];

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

      // Fill the experience fields
      for (const el of inputs) {
        if (alreadyFilled.has(el)) continue;
        if (isMeaningfulCurrentValue(el)) continue;
        const hints = getHints(el);
        const labelText = hints.join(' ');
        const dateRole = inferDateRole(el, inputs);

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
        } else if (/^location$|work[\s_-]?location|job[\s_-]?location|^city$|office/i.test(labelText) && !/company|employer/i.test(labelText) && exp.location) {
          if (isDropdownLike(el)) {
            if (await aiSelectValue(el, exp.location, 'Location')) { filled++; alreadyFilled.add(el); }
          } else {
            if (fillElementValue(el, exp.location)) { filled++; alreadyFilled.add(el); }
          }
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
          if (isDropdownLike(el)) {
            if (/month/i.test(labelText)) {
              if (await aiSelectValue(el, extractMonth(exp.startDate), 'Start Month')) { filled++; alreadyFilled.add(el); }
            } else if (/year/i.test(labelText) || isYearInput(el)) {
              if (await aiSelectValue(el, extractYear(exp.startDate), 'Start Year')) { filled++; alreadyFilled.add(el); }
            } else {
              if (await aiSelectValue(el, exp.startDate, 'Start Date')) { filled++; alreadyFilled.add(el); }
            }
          } else {
            const formatted = formatDateForInput(exp.startDate, el);
            if (formatted && fillElementValue(el, formatted)) { filled++; alreadyFilled.add(el); }
          }
        } else if ((isEndDateLabel(labelText, el) || dateRole === 'end') && !alreadyFilled.has(el)) {
          if (isPresentExp) {
            const clicked = tryClickPresent(container, el);
            if (clicked) { filled++; alreadyFilled.add(el); presentChecked = true; }
            else if (isDropdownLike(el)) {
              if (await aiSelectValue(el, 'Present', 'End Date')) { filled++; alreadyFilled.add(el); }
            }
            else if (fillElementValue(el, 'Present')) { filled++; alreadyFilled.add(el); }
          } else if (exp.endDate) {
            if (isDropdownLike(el)) {
              if (/month/i.test(labelText)) {
                if (await aiSelectValue(el, extractMonth(exp.endDate), 'End Month')) { filled++; alreadyFilled.add(el); }
              } else if (/year/i.test(labelText) || isYearInput(el)) {
                if (await aiSelectValue(el, extractYear(exp.endDate), 'End Year')) { filled++; alreadyFilled.add(el); }
              } else {
                if (await aiSelectValue(el, exp.endDate, 'End Date')) { filled++; alreadyFilled.add(el); }
              }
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

    let filled = 0;
    const container = findSectionContainer(/education/i);
    const alreadyFilled = new Set();

    for (let i = 0; i < educationList.length; i++) {
      const edu = educationList[i];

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

      // Fill education fields
      const degreeStr = edu.degree ? (edu.degree + (edu.field ? ' in ' + edu.field : '')) : '';
      for (const el of inputs) {
        if (alreadyFilled.has(el)) continue;
        if (isMeaningfulCurrentValue(el)) continue;
        const hints = getHints(el);
        const labelText = hints.join(' ');

        if (/school|university|college|institution|institute/i.test(labelText) && edu.college) {
          if (isDropdownLike(el)) {
            if (await aiSelectValue(el, edu.college, 'School/University')) { filled++; alreadyFilled.add(el); }
          } else {
            if (fillElementValue(el, edu.college)) { filled++; alreadyFilled.add(el); }
          }
        } else if (/degree|qualification|education[\s_-]?level|program|major[\s_-]?type|course/i.test(labelText) && (degreeStr || edu.degree)) {
          if (isDropdownLike(el)) {
            if (await pickDegreeFromVisibleOptions(el, edu)) { filled++; alreadyFilled.add(el); }
          } else {
            if (fillElementValue(el, degreeStr)) { filled++; alreadyFilled.add(el); }
          }
        } else if (/field[\s_-]?of[\s_-]?study|major|specializ|concentration|discipline/i.test(labelText) && edu.field) {
          if (isDropdownLike(el)) {
            if (await aiSelectValue(el, edu.field, 'Field of Study/Major')) { filled++; alreadyFilled.add(el); }
          } else {
            if (fillElementValue(el, edu.field)) { filled++; alreadyFilled.add(el); }
          }
        } else if (/gpa|cgpa|grade|percentage|\bmarks\b|overall[\s_-]?result/i.test(labelText) && edu.gpa) {
          if (fillElementValue(el, edu.gpa)) { filled++; alreadyFilled.add(el); }
        } else if (/^location$|city|campus/i.test(labelText) && edu.location) {
          if (isDropdownLike(el)) {
            if (await aiSelectValue(el, edu.location, 'Location')) { filled++; alreadyFilled.add(el); }
          } else {
            if (fillElementValue(el, edu.location)) { filled++; alreadyFilled.add(el); }
          }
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

    // Add skills one by one
    for (const skill of skills) {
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

  // Generic pass for Greenhouse, Lever, Ashby and any standard HTML form
  async function fillGeneric(profile, isWorkday) {
    const inputs = collectInputs(document.body);
    let filled = 0;

    // On Workday, skip keys that are handled by the Workday-specific handler
    const workdayHandled = new Set([
      'currentTitle', 'currentCompany', 'roleDescription', 'workLocation', 'skills',
      'university', 'degree', 'gpa', 'startDate'
    ]);

    // Custom fields from user profile
    const customFields = profile.customFields || [];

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
      const value = getValue(key, profile);
      if (!value) {
        if (key === 'workLocation' || key === 'city') {
          console.log('[ApplyPilot] Location key matched but value is EMPTY:', key, 'hints:', hints);
        }
        continue;
      }
      if (key === 'workLocation' || key === 'city') {
        console.log('[ApplyPilot] Filling location field:', key, '=', value, 'hints:', hints);
      }

      if (isDropdownLike(el)) {
        // Try simple match first (for native SELECTs), then AI/combobox
        if (el.tagName === 'SELECT' && setSelectValue(el, value)) {
          filled++;
        } else {
          if (await aiSelectValue(el, value, key)) filled++;
        }
      } else if (key === 'workLocation' || key === 'city') {
        // Location fields are often autocomplete without proper ARIA attrs
        // Try combobox approach: type value, wait for suggestions, select
        if (await fillLocationField(el, value, key)) filled++;
      } else {
        if (fillElementValue(el, value)) filled++;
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
        let filled = 0;
        const host = window.location.hostname;
        const isWorkday = host.includes('workday') || host.includes('myworkdayjobs');
        if (isWorkday) {
          // Sync: fill basic fields (name, email, etc.)
          filled += fillWorkday(profile);
          // Async: click Add buttons, wait for forms, fill experience/education/skills
          showToast('Filling experience & education...', 'success');
          filled += await fillWorkdayExperienceAsync(profile);
          filled += await fillWorkdayEducationAsync(profile);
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
