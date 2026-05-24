// ApplyPilot - Options Page Script (Comprehensive Resume Parser)

/* ═══════════════════════════════════════════════════════
   STATE - arrays for dynamic lists
   ═══════════════════════════════════════════════════════ */
let educationList = [];
let experienceList = [];
let projectsList = [];
let achievementsList = [];
let skillsList = [];
let certsList = [];
let customSections = {}; // dynamic: { "Publications": [...], "Languages": [...] }
let customFields = []; // [{name: "Visa Status", value: "H1B", synonyms: ["work authorization", ...]}]

/* ═══════════════════════════════════════════════════════
   AI AGENT - LLM-powered resume parsing
   ═══════════════════════════════════════════════════════ */
// GROQ_API_KEY is loaded from src/config.js (gitignored). See src/config.sample.js.

const AI_PARSE_PROMPT = `You are a resume parsing AI. Extract ALL structured information from the following resume text. Return ONLY valid JSON with this exact structure (no markdown, no explanation):
{
  "personal": {
    "firstName": "",
    "lastName": "",
    "email": "",
    "phone": "",
    "city": "",
    "state": "",
    "zip": "",
    "country": "",
    "address": ""
  },
  "links": {
    "linkedin": "",
    "github": "",
    "portfolio": "",
    "other": ""
  },
  "education": [
    {
      "degree": "",
      "field": "",
      "college": "",
      "location": "",
      "gpa": "",
      "startYear": "",
      "endYear": ""
    }
  ],
  "experience": [
    {
      "title": "",
      "company": "",
      "location": "",
      "startDate": "",
      "endDate": "",
      "description": ""
    }
  ],
  "projects": [
    {
      "title": "",
      "techStack": "",
      "date": "",
      "description": ""
    }
  ],
  "achievements": [],
  "skills": [],
  "certifications": [],
  "yearsExp": "",
  "customSections": {}
}

Rules:
- Only fill fields that are explicitly mentioned in the resume
- Leave fields as empty string "" if not found
- For education: STRICTLY one entry per institution. Combine degree and college into ONE object. Include location (city, state) if mentioned.
- For experience: ONLY actual jobs/internships. Include ALL bullet points as the description field, joined by newline characters (\\n). Include the COMPLETE text of each bullet point, do not truncate or summarize. Include location if mentioned. If currently working there, set endDate to "Present".
- For projects: ONLY items under "Projects" section. Include project name as title, tech stack used, date if mentioned, and full bullet description joined by newlines.
- For achievements: items under "Achievements", "Activities", "Awards", "Honours" sections as simple strings.
- Skills should be individual items (e.g. "React.js", "Python", "MongoDB"), not category names
- Do NOT guess or infer data that isn't in the resume
- city/state/zip/country should ONLY be filled if explicitly written in the resume
- Do NOT put projects inside experience array or vice versa
- customSections: For ANY other section in the resume not covered above (e.g. "Publications", "Languages", "Volunteer Work", "Hobbies", "References", "Interests", "Courses", etc.), add them as key-value pairs in customSections. Key = section name (e.g. "Publications"), Value = array of strings (each item/bullet as a string). Only include sections that actually exist in the resume.

Resume text:
`;

async function parseWithAI(resumeText, apiKey) {
  const maxLen = 8000;
  const trimmed = resumeText.length > maxLen ? resumeText.slice(0, maxLen) : resumeText;

  const url = 'https://api.groq.com/openai/v1/chat/completions';
  const headers = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${apiKey}`,
  };
  const body = JSON.stringify({
    model: 'llama-3.3-70b-versatile',
    messages: [
      { role: 'system', content: 'You are a precise resume parser. Return only valid JSON and no markdown.' },
      { role: 'user', content: AI_PARSE_PROMPT + trimmed },
    ],
    temperature: 0.1,
    max_tokens: 4000,
  });

  const response = await fetch(url, { method: 'POST', headers, body });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`API error ${response.status}: ${errText.slice(0, 200)}`);
  }

  const data = await response.json();
  let content = data?.choices?.[0]?.message?.content || '';

  // Extract JSON from response (strip markdown code blocks if present)
  content = content.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim();

  const jsonMatch = content.match(/\{[\s\S]*\}/);
  if (!jsonMatch) throw new Error('Model returned non-JSON content.');

  const parsed = JSON.parse(jsonMatch[0]);
  return parsed;
}

function normalizeExperienceDescription(description) {
  if (!description) return '';
  const lines = String(description)
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean);

  const mergedLines = [];
  for (const raw of lines) {
    const line = raw.replace(/^[-*•·▪]\s*/, '').trim();
    if (!line) continue;

    if (!mergedLines.length) {
      mergedLines.push(line);
      continue;
    }

    // Join obvious wrapped fragments from PDF extraction.
    const prev = mergedLines[mergedLines.length - 1];
    const looksWrapped =
      /[-,]$/.test(prev) ||
      /^[a-z(]/.test(line) ||
      /^(and|or|with|to|for|in|on|of)\b/i.test(line);

    if (looksWrapped) mergedLines[mergedLines.length - 1] += ' ' + line;
    else mergedLines.push(line);
  }

  return mergedLines.join('\n');
}

function formatExperienceDescriptionHtml(description) {
  if (!description) return '';

  const lines = String(description)
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean);

  if (!lines.length) return '';

  // If there are multiple lines, render as bullet points.
  if (lines.length > 1) {
    const items = lines
      .map(line => `<li>${esc(line.replace(/^[-*•·▪]\s*/, '').trim())}</li>`)
      .join('');
    return `<div class="exp-desc"><ul class="exp-desc-list">${items}</ul></div>`;
  }

  return `<div class="exp-desc exp-desc-para">${esc(lines[0])}</div>`;
}

function normalizeDegreeField(rawDegree, rawField) {
  let degree = (rawDegree || '').trim();
  let field = (rawField || '').trim();

  // Remove GPA tokens accidentally appended to degree/field text.
  degree = degree.replace(/\b(?:cgpa|gpa|grade|percentage)\b[:\s-]*/ig, '').trim();
  field = field.replace(/\b(?:cgpa|gpa|grade|percentage)\b[:\s-]*/ig, '').trim();

  // If degree is partial and field starts with common degree suffix, merge them.
  if (/^(bachelor|master|b\.?tech|m\.?tech|b\.?e\.?|m\.?e\.?)$/i.test(degree)) {
    const mergeMatch = field.match(/^(of\s+)?(technology|engineering|science|arts|commerce)\b\s*(.*)$/i);
    if (mergeMatch) {
      const connector = /^(bachelor|master)$/i.test(degree) ? ' of ' : ' ';
      degree = degree + connector + mergeMatch[2];
      field = (mergeMatch[3] || '').trim();
    }
  }

  // If field is only noise after cleanup, clear it.
  if (/^(?:-|–|—|and|&|n\/a|na)?$/i.test(field)) field = '';

  return { degree: degree.trim(), field: field.trim() };
}

function normalizeEducation(entries) {
  const merged = [];

  for (const raw of (entries || [])) {
    const e = {
      degree: (raw?.degree || '').trim(),
      field: (raw?.field || '').trim(),
      college: (raw?.college || '').trim(),
      location: (raw?.location || '').trim(),
      gpa: (raw?.gpa || '').trim(),
      startYear: (raw?.startYear || '').trim(),
      endYear: (raw?.endYear || '').trim(),
    };

    const cleaned = normalizeDegreeField(e.degree, e.field);
    e.degree = cleaned.degree;
    e.field = cleaned.field;

    if (!e.degree && !e.college && !e.field && !e.gpa) continue;

    const last = merged[merged.length - 1];
    const sameCollege = last && e.college && last.college && last.college.toLowerCase() === e.college.toLowerCase();
    const complementPair = last && ((last.college && !last.degree && e.degree) || (!last.college && e.college));

    if (sameCollege || complementPair) {
      last.degree = last.degree || e.degree;
      last.field = last.field || e.field;
      last.college = last.college || e.college;
      last.location = last.location || e.location;
      last.gpa = last.gpa || e.gpa;
      last.startYear = last.startYear || e.startYear;
      last.endYear = last.endYear || e.endYear;

      const mergedCleaned = normalizeDegreeField(last.degree, last.field);
      last.degree = mergedCleaned.degree;
      last.field = mergedCleaned.field;
      continue;
    }

    merged.push(e);
  }

  return merged;
}

function splitRoleCompany(rawTitle, rawCompany) {
  let title = (rawTitle || '').trim().replace(/^[-•*]\s*/, '');
  let company = (rawCompany || '').trim().replace(/^[-•*]\s*/, '');

  if (title) {
    const m = title.match(/^(.+?)\s(?:-|–|—|\||@|at)\s(.+)$/i);
    if (m && !company) {
      title = m[1].trim();
      company = m[2].trim();
    } else if (m && company && m[2].trim().toLowerCase() === company.toLowerCase()) {
      title = m[1].trim();
    }
  }

  if (company && title && company.toLowerCase() === title.toLowerCase()) {
    company = '';
  }

  return { title, company };
}

function normalizeParsedResult(parsed) {
  const safe = parsed || {};

  const education = normalizeEducation(safe.education || []);
  const experience = (safe.experience || [])
    .map(exp => {
      const split = splitRoleCompany(exp?.title || '', exp?.company || '');
      return {
        title: split.title,
        company: split.company,
        location: (exp?.location || '').trim(),
        startDate: (exp?.startDate || '').trim(),
        endDate: (exp?.endDate || '').trim(),
        description: normalizeExperienceDescription(exp?.description || ''),
      };
    })
    .filter(exp => exp.title || exp.company || exp.description);

  const projects = (safe.projects || [])
    .map(proj => ({
      title: (proj?.title || '').trim(),
      techStack: (proj?.techStack || '').trim(),
      date: (proj?.date || '').trim(),
      description: normalizeExperienceDescription(proj?.description || ''),
    }))
    .filter(p => p.title || p.description);

  const achievements = (safe.achievements || []).map(a => String(a).trim()).filter(Boolean);
  const skills = [...new Set((safe.skills || []).map(s => String(s).trim()).filter(Boolean))];
  const certifications = [...new Set((safe.certifications || []).map(s => String(s).trim()).filter(Boolean))];

  // Dynamic custom sections - normalize each to array of strings
  const rawCustom = safe.customSections || {};
  const normalizedCustom = {};
  for (const [key, val] of Object.entries(rawCustom)) {
    const sectionName = String(key).trim();
    if (!sectionName) continue;
    const items = Array.isArray(val) ? val.map(v => String(v).trim()).filter(Boolean) : (val ? [String(val).trim()] : []);
    if (items.length) normalizedCustom[sectionName] = items;
  }

  return {
    personal: safe.personal || {},
    links: safe.links || {},
    education,
    experience,
    projects,
    achievements,
    skills,
    certifications,
    yearsExp: (safe.yearsExp || '').toString().trim(),
    customSections: normalizedCustom,
  };
}

/* ═══════════════════════════════════════════════════════
   UTILITY HELPERS
   ═══════════════════════════════════════════════════════ */
function extractMatch(text, regex) {
  const m = text.match(regex);
  return m && m[1] ? m[1].trim() : '';
}

function extractAllMatches(text, regex) {
  const results = [];
  let m;
  while ((m = regex.exec(text)) !== null) results.push(m[1].trim());
  return results;
}

/* ═══════════════════════════════════════════════════════
   RESUME PARSER - Comprehensive extraction
   ═══════════════════════════════════════════════════════ */

function guessName(lines) {
  for (const raw of lines.slice(0, 10)) {
    const line = raw.trim();
    if (!line) continue;
    if (/@|https?:\/\/|phone|mobile|\d{5}/i.test(line)) continue;
    if (/resume|curriculum|profile|summary|objective|experience|education/i.test(line)) continue;
    if (/^[A-Za-z][A-Za-z\s.'-]{2,40}$/.test(line)) {
      const parts = line.split(/\s+/).filter(Boolean);
      if (parts.length >= 2 && parts.length <= 4) {
        return { firstName: parts[0], lastName: parts.slice(1).join(' ') };
      }
    }
  }
  return { firstName: '', lastName: '' };
}

function extractEducation(text) {
  const entries = [];

  // Degree patterns
  const degreePatterns = /\b(B\.?Tech|B\.?E\.?|B\.?Sc|B\.?A\.?|M\.?Tech|M\.?S\.?|M\.?Sc|M\.?A\.?|MBA|Ph\.?D|Bachelor'?s?|Master'?s?|Diploma|Associate|B\.?Com|M\.?Com|BCA|MCA|B\.?B\.?A|LLB|MD|12th|10th|HSC|SSC|CBSE|ICSE|High School|Intermediate|Senior Secondary|Secondary)\b/gi;
  const collegeKeywords = /university|institute|college|school|iit|nit|iiit|bits|vit|srm|academy|vidyalaya|vidyapeeth/i;

  // Find education section
  let eduSection = '';
  const eduStart = text.search(/\n\s*(education|academic|qualification|scholastic)/i);
  if (eduStart !== -1) {
    const afterEdu = text.slice(eduStart);
    const nextSection = afterEdu.slice(1).search(/\n\s*(experience|work|project|skill|certification|achievement|award|interest|hobby|reference|publication|language)/i);
    eduSection = nextSection !== -1 ? afterEdu.slice(0, nextSection + 1) : afterEdu;
  }

  const searchText = eduSection || text;
  const eduLines = searchText.split('\n');

  let currentEntry = {};

  const pushEntry = () => {
    if (currentEntry.degree || currentEntry.college) {
      entries.push({ ...currentEntry });
    }
    currentEntry = {};
  };

  for (let i = 0; i < eduLines.length; i++) {
    const line = eduLines[i].trim();
    if (!line || /^(education|academic|qualification)/i.test(line)) continue;

    // Check for degree
    const degreeMatch = line.match(degreePatterns);
    if (degreeMatch) {
      // If we already have an entry being built, push it
      if (currentEntry.degree || currentEntry.college) pushEntry();
      currentEntry.degree = degreeMatch[0];
      // Check field of study on same line
      const afterDeg = line.slice(line.indexOf(degreeMatch[0]) + degreeMatch[0].length);
      const fieldMatch = afterDeg.match(/(?:\s+in\s+|\s+of\s+|\s*[-–(]\s*)([A-Za-z][A-Za-z\s&.,]+)/i);
      if (fieldMatch) currentEntry.field = fieldMatch[1].replace(/[,.]$/, '').trim();
    }

    // Check for college/university
    if (collegeKeywords.test(line)) {
      const collegeName = line.replace(/^[-•*·▪]\s*/, '').trim();
      if (!currentEntry.college) {
        // If no degree yet, this might be entry start
        if (!currentEntry.degree && (currentEntry.college || entries.length === 0)) {
          if (currentEntry.degree || currentEntry.college) pushEntry();
        }
        currentEntry.college = collegeName;
      }
    }

    // Check for GPA/CGPA/percentage
    let gpa = line.match(/(?:cgpa|gpa|grade|percentage|score|marks)\s*[:\-]?\s*([0-9]+\.?[0-9]*(?:\s*\/\s*[0-9]+\.?[0-9]*)?%?)/i);
    if (!gpa) gpa = line.match(/\b([0-9]\.[0-9]{1,2})\s*(?:\/\s*(?:10|4(?:\.0)?))/i);
    if (!gpa) gpa = line.match(/\b(\d{2,3}(?:\.\d+)?)\s*%/);
    if (gpa && !currentEntry.gpa) currentEntry.gpa = gpa[1] || gpa[0];

    // Check for year ranges
    const yrMatch = line.match(/(20\d{2}|19\d{2})\s*[-–—to]+\s*(20\d{2}|19\d{2}|present|current|expected|pursuing)/i);
    if (yrMatch) {
      currentEntry.startYear = yrMatch[1];
      currentEntry.endYear = yrMatch[2];
    } else {
      // Single year (graduation year)
      const singleYears = line.match(/\b(20\d{2}|19\d{2})\b/g);
      if (singleYears && !currentEntry.endYear) {
        if (singleYears.length === 2) {
          currentEntry.startYear = singleYears[0];
          currentEntry.endYear = singleYears[1];
        } else {
          currentEntry.endYear = singleYears[singleYears.length - 1];
        }
      }
    }
  }
  pushEntry();

  return entries;
}

function extractExperience(text) {
  const entries = [];
  // Find experience section
  const expStart = text.search(/\n\s*(experience|work\s*history|employment|professional\s*experience)/i);
  if (expStart === -1) return entries;

  const afterExp = text.slice(expStart);
  const nextSection = afterExp.slice(1).search(/\n\s*(education|project|skill|certification|achievement|award|interest|hobby|reference)/i);
  const expSection = nextSection !== -1 ? afterExp.slice(0, nextSection + 1) : afterExp;
  const expLines = expSection.split('\n');

  let currentEntry = {};
  const titlePatterns = /\b(engineer|developer|analyst|manager|designer|consultant|intern|associate|lead|director|architect|scientist|coordinator|specialist|executive|officer|administrator|technician|programmer)\b/i;
  const datePattern = /((?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s*\d{4}|(?:20|19)\d{2})\s*[-–—to]+\s*((?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s*\d{4}|(?:20|19)\d{2}|present|current)/i;

  for (let i = 1; i < expLines.length; i++) {
    const line = expLines[i].trim();
    if (!line) continue;

    const dateMatch = line.match(datePattern);
    const hasTitleWord = titlePatterns.test(line);

    if ((hasTitleWord || dateMatch) && line.length < 120) {
      if (currentEntry.title || currentEntry.company) {
        entries.push({ ...currentEntry });
        currentEntry = {};
      }
      if (hasTitleWord && !dateMatch) {
        // Line has title, maybe company separated by | or , or "at"
        const split = splitRoleCompany(line, '');
        currentEntry.title = split.title;
        currentEntry.company = split.company;
      } else if (dateMatch) {
        currentEntry.startDate = dateMatch[1];
        currentEntry.endDate = dateMatch[2];
        const beforeDate = line.slice(0, line.indexOf(dateMatch[0])).trim();
        if (beforeDate) {
          const split = splitRoleCompany(beforeDate, '');
          currentEntry.title = split.title;
          currentEntry.company = split.company;
        }
      }
    } else if (currentEntry.title && !currentEntry.description) {
      // Possible company line or description
      if (!currentEntry.company && line.length < 60 && !/^[-•*]/.test(line)) {
        currentEntry.company = line.replace(/^[-•*]\s*/, '');
      } else if (/^[-•*]/.test(line)) {
        currentEntry.description = (currentEntry.description || '') + line.replace(/^[-•*]\s*/, '') + '\n';
      }
    } else if (currentEntry.title && currentEntry.description && /^[-•*]/.test(line)) {
      currentEntry.description += line.replace(/^[-•*]\s*/, '') + '\n';
    } else if (currentEntry.title && currentEntry.description) {
      // Join wrapped lines from PDF extraction to previous bullet text.
      currentEntry.description += line + '\n';
    }
  }
  if (currentEntry.title || currentEntry.company) entries.push(currentEntry);

  return entries;
}

function extractSkills(text) {
  const skills = new Set();
  // Find skills section
  const skillStart = text.search(/\n\s*(skills?|technical\s*skills?|core\s*competenc|technologies)/i);
  let skillSection = '';
  if (skillStart !== -1) {
    const afterSkill = text.slice(skillStart);
    const nextSection = afterSkill.slice(1).search(/\n\s*(education|experience|work|project|certification|achievement|award|interest|hobby|reference)/i);
    skillSection = nextSection !== -1 ? afterSkill.slice(0, nextSection + 1) : afterSkill;
  }

  const searchText = skillSection || text;

  // Common tech skills to look for globally
  const knownSkills = [
    'JavaScript', 'TypeScript', 'Python', 'Java', 'C\\+\\+', 'C#', 'Go', 'Rust', 'Ruby', 'PHP', 'Swift', 'Kotlin',
    'React', 'Angular', 'Vue', 'Next\\.js', 'Node\\.js', 'Express', 'Django', 'Flask', 'Spring', 'Rails',
    'AWS', 'Azure', 'GCP', 'Docker', 'Kubernetes', 'Terraform', 'Jenkins', 'Git', 'Linux',
    'SQL', 'PostgreSQL', 'MongoDB', 'MySQL', 'Redis', 'GraphQL', 'REST',
    'HTML', 'CSS', 'Sass', 'Tailwind', 'Bootstrap',
    'TensorFlow', 'PyTorch', 'Pandas', 'NumPy', 'Scikit-learn',
    'Figma', 'Photoshop', 'Illustrator',
    'Agile', 'Scrum', 'JIRA', 'CI/CD',
    'Machine Learning', 'Deep Learning', 'NLP', 'Computer Vision',
    'Data Structures', 'Algorithms', 'System Design',
  ];

  // Extract from skill section (comma/pipe/bullet separated)
  if (skillSection) {
    const lines = skillSection.split('\n').slice(1); // skip header
    for (const line of lines) {
      const cleaned = line.replace(/^[-•*]\s*/, '').trim();
      if (!cleaned) continue;
      // Split by comma, pipe, semicolon
      const parts = cleaned.split(/[,;|•]/).map(s => s.trim()).filter(s => s && s.length < 40);
      parts.forEach(p => {
        // Remove category label like "Languages: "
        const afterColon = p.includes(':') ? p.split(':').slice(1).join(':').trim() : p;
        afterColon.split(/[,;]/).map(s => s.trim()).filter(Boolean).forEach(s => {
          if (s.length > 1 && s.length < 35) skills.add(s);
        });
      });
    }
  }

  // Also scan whole text for known skills
  for (const skill of knownSkills) {
    const re = new RegExp('\\b' + skill + '\\b', 'i');
    if (re.test(text)) {
      // Use canonical casing from our list
      skills.add(skill.replace(/\\\+/g, '+').replace(/\\\./g, '.'));
    }
  }

  return [...skills];
}

function extractCertifications(text) {
  const certs = [];
  const certStart = text.search(/\n\s*(certification|certificate|accreditation|license)/i);
  if (certStart === -1) return certs;

  const afterCert = text.slice(certStart);
  const nextSection = afterCert.slice(1).search(/\n\s*(education|experience|work|project|skill|achievement|award|interest|hobby|reference)/i);
  const certSection = nextSection !== -1 ? afterCert.slice(0, nextSection + 1) : afterCert;

  const lines = certSection.split('\n').slice(1);
  for (const line of lines) {
    const cleaned = line.replace(/^[-•*]\s*/, '').trim();
    if (cleaned && cleaned.length > 3 && cleaned.length < 100) {
      certs.push(cleaned);
    }
  }
  return certs;
}

function extractURLs(text) {
  const normalizeUrl = (u) => {
    if (!u) return '';
    const trimmed = u.trim().replace(/[),.;]+$/, '');
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    if (/^(?:www\.)?(linkedin\.com|github\.com|leetcode\.com)\//i.test(trimmed)) {
      return 'https://' + trimmed.replace(/^www\./i, '');
    }
    return '';
  };

  const httpUrls = text.match(/\bhttps?:\/\/[\w.-]+(?:\/[\w\-./?=&%#]*)?/gi) || [];
  const domainUrls = text.match(/\b(?:www\.)?(?:linkedin\.com|github\.com|leetcode\.com)\/[\w\-./?=&%#]+/gi) || [];
  const urls = [...httpUrls, ...domainUrls].map(normalizeUrl).filter(Boolean);

  const result = { linkedin: '', github: '', portfolio: '', other: '' };
  for (const url of urls) {
    if (/linkedin\.com/i.test(url) && !result.linkedin) result.linkedin = url;
    else if (/github\.com/i.test(url) && !result.github) result.github = url;
    else if (/leetcode\.com/i.test(url) && !result.other) result.other = url;
    else if (!result.portfolio) result.portfolio = url;
    else if (!result.other) result.other = url;
  }

  // Fallback for labeled URLs like "GitHub: github.com/user" or "LeetCode - https://..."
  const labeled = [...text.matchAll(/\b(linkedin|github|leetcode|portfolio|website)\b\s*[:\-]\s*([^\s\n]+)/gi)];
  for (const m of labeled) {
    const label = (m[1] || '').toLowerCase();
    const url = normalizeUrl(m[2] || '');
    if (!url) continue;
    if (label === 'linkedin' && !result.linkedin) result.linkedin = url;
    else if (label === 'github' && !result.github) result.github = url;
    else if (label === 'leetcode' && !result.other) result.other = url;
    else if (!result.portfolio) result.portfolio = url;
  }

  return result;
}

function extractLocation(text, lines) {
  let city = '', state = '', zip = '', country = '', address = '';

  // Only extract location if there's a clear address-like line
  // Look for lines that explicitly have location keywords or city, state, zip pattern
  const locationPatterns = [
    /\b(?:address|location|city|residing)\s*[:\-]\s*(.+)/i,
    /^([A-Za-z\s]+),\s*([A-Za-z\s]+),?\s*(\d{5,6}(?:-\d{4})?)?/,
  ];

  for (const line of lines.slice(0, 12)) {
    if (/@|https?:\/\/|phone|mobile|experience|education|skill/i.test(line)) continue;
    if (line.length > 80 || line.length < 5) continue;

    // Explicit "Address:" or "Location:" label
    const labelMatch = line.match(/(?:address|location|city)\s*[:\-]\s*(.+)/i);
    if (labelMatch) {
      address = labelMatch[1].trim();
      const parts = address.split(',').map(p => p.trim());
      if (parts.length >= 2) {
        city = parts[0];
        state = parts[1] || '';
        if (parts.length >= 3) country = parts[parts.length - 1];
      }
      break;
    }

    // City, State, Zip pattern (must have known location word)
    const knownCities = /\b(delhi|mumbai|bangalore|bengaluru|hyderabad|chennai|pune|kolkata|noida|gurgaon|gurugram|new york|san francisco|seattle|austin|chicago|boston|london|toronto)\b/i;
    if (knownCities.test(line) && /,/.test(line)) {
      const parts = line.split(',').map(p => p.trim());
      city = parts[0].replace(/^[^a-zA-Z]+/, '');
      state = parts[1] || '';
      if (parts.length >= 3) country = parts[parts.length - 1];
      address = line;
      break;
    }
  }

  // Extract zip only if it looks like a real postal code near location context
  if (address) {
    const zipInAddr = address.match(/\b(\d{6})\b/) || address.match(/\b(\d{5}(?:-\d{4})?)\b/);
    if (zipInAddr) zip = zipInAddr[1];
  }

  // Detect country only if explicitly mentioned near top
  const topText = lines.slice(0, 15).join(' ');
  if (!country) {
    if (/\bindia\b/i.test(topText)) country = 'India';
    else if (/\bunited states\b|usa/i.test(topText)) country = 'United States';
    else if (/\bunited kingdom\b/i.test(topText)) country = 'United Kingdom';
    else if (/\bcanada\b/i.test(topText)) country = 'Canada';
  }

  return { city, state, zip, country, address };
}

function parseResumeText(text) {
  const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = normalized.split('\n').map(l => l.trim()).filter(Boolean);

  // === Personal ===
  const nameGuess = guessName(lines);
  const email = extractMatch(normalized, /\b([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})\b/i);
  const phone = extractMatch(normalized, /\b(\+?\d[\d\s().-]{7,}\d)\b/);
  const location = extractLocation(normalized, lines);

  // === Years of experience ===
  const yearsCandidates = [];
  const yearsRegex = /(\d{1,2})\+?\s+years?/gi;
  let ym;
  while ((ym = yearsRegex.exec(normalized)) !== null) yearsCandidates.push(Number(ym[1]));
  const yearsExp = yearsCandidates.length ? String(Math.max(...yearsCandidates)) : '';

  // === URLs ===
  const urls = extractURLs(normalized);

  // === Education ===
  const education = extractEducation(normalized);

  // === Experience ===
  const experience = extractExperience(normalized);

  // === Skills ===
  const skills = extractSkills(normalized);

  // === Certifications ===
  const certifications = extractCertifications(normalized);

  return normalizeParsedResult({
    personal: {
      firstName: nameGuess.firstName,
      lastName: nameGuess.lastName,
      email,
      phone,
      city: location.city,
      state: location.state,
      zip: location.zip,
      country: location.country,
      address: location.address,
    },
    links: urls,
    education,
    experience,
    skills,
    certifications,
    yearsExp,
  });
}

/* ═══════════════════════════════════════════════════════
   UI RENDERING
   ═══════════════════════════════════════════════════════ */

function renderEducation() {
  const container = document.getElementById('educationList');
  container.innerHTML = '';
  educationList.forEach((edu, idx) => {
    const item = document.createElement('div');
    item.className = 'exp-item';
    const locationStr = edu.location ? ' • ' + esc(edu.location) : '';
    item.innerHTML = `
      <div class="exp-header">
        <div style="flex:1;cursor:pointer;" data-edit-idx="${idx}" data-edit-type="edu">
          <div class="exp-title">${esc(edu.degree || 'Degree')}${edu.field ? ' in ' + esc(edu.field) : ''}</div>
          <div class="exp-sub">${esc(edu.college || '')}${edu.gpa ? ' • GPA: ' + esc(edu.gpa) : ''}${locationStr}${edu.endYear ? ' • ' + (edu.startYear || '') + (edu.startYear ? '–' : '') + esc(edu.endYear) : ''}</div>
        </div>
        <button class="edit-btn" data-edit-idx="${idx}" data-edit-type="edu" title="Edit">✎</button>
        <button class="remove-btn" data-idx="${idx}" data-type="edu" title="Remove">×</button>
      </div>`;
    container.appendChild(item);
  });
}

function renderExperience() {
  const container = document.getElementById('experienceList');
  container.innerHTML = '';
  experienceList.forEach((exp, idx) => {
    const item = document.createElement('div');
    item.className = 'exp-item';
    const desc = formatExperienceDescriptionHtml(exp.description);
    const locationStr = exp.location ? ' • ' + esc(exp.location) : '';
    item.innerHTML = `
      <div class="exp-header">
        <div style="flex:1;cursor:pointer;" data-edit-idx="${idx}" data-edit-type="exp">
          <div class="exp-title">${esc(exp.title || 'Role')}${exp.company ? ' at ' + esc(exp.company) : ''}</div>
          <div class="exp-sub">${esc(exp.startDate || '')}${exp.startDate ? ' – ' : ''}${esc(exp.endDate || '')}${locationStr}</div>
          ${desc}
        </div>
        <button class="edit-btn" data-edit-idx="${idx}" data-edit-type="exp" title="Edit">✎</button>
        <button class="remove-btn" data-idx="${idx}" data-type="exp" title="Remove">×</button>
      </div>`;
    container.appendChild(item);
  });
}

// Escape HTML to prevent XSS in rendered cards
function esc(str) {
  const d = document.createElement('div');
  d.textContent = str || '';
  return d.innerHTML;
}

function renderTags(list, containerId, type) {
  const container = document.getElementById(containerId);
  if (!container) return;
  container.innerHTML = '';
  list.forEach((item, idx) => {
    const tag = document.createElement('span');
    tag.className = 'tag';
    tag.innerHTML = `${esc(item)}<span class="remove-tag" data-idx="${idx}" data-type="${type}">×</span>`;
    container.appendChild(tag);
  });
}

function renderProjects() {
  const container = document.getElementById('projectsList');
  if (!container) return;
  container.innerHTML = '';
  projectsList.forEach((proj, idx) => {
    const item = document.createElement('div');
    item.className = 'exp-item';
    const desc = formatExperienceDescriptionHtml(proj.description);
    item.innerHTML = `
      <div class="exp-header">
        <div style="flex:1;cursor:pointer;" data-edit-idx="${idx}" data-edit-type="proj">
          <div class="exp-title">${esc(proj.title || 'Project')}</div>
          <div class="exp-sub">${esc(proj.techStack || '')}${proj.date ? ' • ' + esc(proj.date) : ''}</div>
          ${desc}
        </div>
        <button class="edit-btn" data-edit-idx="${idx}" data-edit-type="proj" title="Edit">✎</button>
        <button class="remove-btn" data-idx="${idx}" data-type="proj" title="Remove">×</button>
      </div>`;
    container.appendChild(item);
  });
}

function renderAchievements() {
  const container = document.getElementById('achievementsTags');
  if (!container) return;
  renderTags(achievementsList, 'achievementsTags', 'achievement');
}

function renderCustomSections() {
  const container = document.getElementById('customSectionsContainer');
  if (!container) return;
  container.innerHTML = '';
  const hasContent = Object.keys(customSections).some(k => customSections[k] && customSections[k].length);
  const card = document.getElementById('customSectionsCard');
  if (card) card.style.display = hasContent ? 'block' : 'none';
  for (const [sectionName, items] of Object.entries(customSections)) {
    if (!items || !items.length) continue;
    const section = document.createElement('div');
    section.className = 'custom-section-block';
    section.innerHTML = `<div class="custom-section-title">${esc(sectionName)}</div>`;
    const tagList = document.createElement('div');
    tagList.className = 'tag-list';
    items.forEach((item, idx) => {
      const tag = document.createElement('span');
      tag.className = 'tag';
      tag.innerHTML = `${esc(item)}<span class="remove-tag" data-idx="${idx}" data-type="custom_${sectionName}">×</span>`;
      tagList.appendChild(tag);
    });
    section.appendChild(tagList);
    container.appendChild(section);
  }
}

function renderAll() {
  renderEducation();
  renderExperience();
  renderProjects();
  renderAchievements();
  renderTags(skillsList, 'skillTags', 'skill');
  renderTags(certsList, 'certTags', 'cert');
  renderCustomSections();
  renderCustomFields();
}

/* ═══════════════════════════════════════════════════════
   PARSED PREVIEW
   ═══════════════════════════════════════════════════════ */
let lastParsed = null;

function showParsedPreview(parsed) {
  const grid = document.getElementById('parsedGrid');
  const preview = document.getElementById('parsedPreview');
  grid.innerHTML = '';

  const items = [];
  if (parsed.personal.firstName) items.push(['Name', parsed.personal.firstName + ' ' + parsed.personal.lastName]);
  if (parsed.personal.email) items.push(['Email', parsed.personal.email]);
  if (parsed.personal.phone) items.push(['Phone', parsed.personal.phone]);
  if (parsed.personal.city) items.push(['Location', [parsed.personal.city, parsed.personal.state, parsed.personal.country].filter(Boolean).join(', ')]);
  if (parsed.education.length) items.push(['Education', parsed.education.length + ' entries found']);
  if (parsed.experience.length) items.push(['Experience', parsed.experience.length + ' entries found']);
  if (parsed.projects && parsed.projects.length) items.push(['Projects', parsed.projects.length + ' found']);
  if (parsed.achievements && parsed.achievements.length) items.push(['Achievements', parsed.achievements.length + ' found']);
  if (parsed.skills.length) items.push(['Skills', parsed.skills.length + ' detected']);
  if (parsed.certifications.length) items.push(['Certifications', parsed.certifications.length + ' found']);
  if (parsed.links.linkedin) items.push(['LinkedIn', '✓ Found']);
  if (parsed.links.github) items.push(['GitHub', '✓ Found']);
  if (parsed.yearsExp) items.push(['Years Exp', parsed.yearsExp + ' years']);
  if (parsed.customSections && Object.keys(parsed.customSections).length) items.push(['Other Sections', Object.keys(parsed.customSections).length + ' found']);

  for (const [k, v] of items) {
    grid.innerHTML += `<span class="pk">${k}</span><span class="pv">${v}</span>`;
  }

  if (parsed.education.length) {
    const eduCards = parsed.education.map((edu, idx) => `
      <div class="parsed-item">
        <div class="parsed-item-head">
          <div style="flex:1;">
            <div class="parsed-item-title">${esc(edu.degree || 'Degree')}${edu.field ? ' in ' + esc(edu.field) : ''}</div>
            <div class="parsed-item-sub">${esc(edu.college || '')}${edu.gpa ? ' • GPA: ' + esc(edu.gpa) : ''}${edu.endYear ? ' • ' + (edu.startYear || '') + (edu.startYear ? '–' : '') + esc(edu.endYear) : ''}</div>
          </div>
          <button class="parsed-remove-btn" data-parsed-remove="1" data-parsed-type="edu" data-parsed-idx="${idx}" title="Remove">×</button>
        </div>
      </div>
    `).join('');

    grid.innerHTML += `<div class="parsed-section"><div class="parsed-section-title">Education Cards</div>${eduCards}</div>`;
  }

  if (parsed.experience.length) {
    const expCards = parsed.experience.map((exp, idx) => `
      <div class="parsed-item">
        <div class="parsed-item-head">
          <div style="flex:1;">
            <div class="parsed-item-title">${esc(exp.title || 'Role')}${exp.company ? ' at ' + esc(exp.company) : ''}</div>
            <div class="parsed-item-sub">${esc(exp.startDate || '')}${exp.startDate ? ' – ' : ''}${esc(exp.endDate || '')}</div>
          </div>
          <button class="parsed-remove-btn" data-parsed-remove="1" data-parsed-type="exp" data-parsed-idx="${idx}" title="Remove">×</button>
        </div>
      </div>
    `).join('');

    grid.innerHTML += `<div class="parsed-section"><div class="parsed-section-title">Experience Cards</div>${expCards}</div>`;
  }

  if (parsed.projects && parsed.projects.length) {
    const projCards = parsed.projects.map((proj, idx) => `
      <div class="parsed-item">
        <div class="parsed-item-head">
          <div style="flex:1;">
            <div class="parsed-item-title">${esc(proj.title || 'Project')}</div>
            <div class="parsed-item-sub">${esc(proj.techStack || '')}${proj.date ? ' • ' + esc(proj.date) : ''}</div>
          </div>
          <button class="parsed-remove-btn" data-parsed-remove="1" data-parsed-type="proj" data-parsed-idx="${idx}" title="Remove">×</button>
        </div>
      </div>
    `).join('');

    grid.innerHTML += `<div class="parsed-section"><div class="parsed-section-title">Project Cards</div>${projCards}</div>`;
  }

  preview.style.display = 'block';
}

function handleParsedPreviewRemoveClick(e) {
  const btn = e.target.closest('[data-parsed-remove]');
  if (!btn || !lastParsed) return;

  const idx = parseInt(btn.dataset.parsedIdx, 10);
  const type = btn.dataset.parsedType;

  if (type === 'edu' && Array.isArray(lastParsed.education)) {
    lastParsed.education.splice(idx, 1);
  } else if (type === 'exp' && Array.isArray(lastParsed.experience)) {
    lastParsed.experience.splice(idx, 1);
  } else if (type === 'proj' && Array.isArray(lastParsed.projects)) {
    lastParsed.projects.splice(idx, 1);
  } else {
    return;
  }

  showParsedPreview(lastParsed);
}

function applyParsedToForm(parsed) {
  // Personal
  const p = parsed.personal;
  const setVal = (id, val) => { if (val) { const el = document.getElementById(id); if (el) el.value = val; } };
  setVal('firstName', p.firstName);
  setVal('lastName', p.lastName);
  setVal('email', p.email);
  setVal('phone', p.phone);
  setVal('city', p.city);
  setVal('state', p.state);
  setVal('zip', p.zip);
  setVal('country', p.country);
  setVal('address', p.address);

  // Links
  setVal('linkedin', parsed.links.linkedin);
  setVal('github', parsed.links.github);
  setVal('portfolio', parsed.links.portfolio);
  setVal('otherUrl', parsed.links.other);

  // Additional
  setVal('yearsExp', parsed.yearsExp);

  // Education
  if (parsed.education.length) {
    educationList = parsed.education.map(e => ({ ...e }));
  }

  // Experience
  if (parsed.experience.length) {
    experienceList = parsed.experience.map(e => ({ ...e }));
  }

  // Projects
  if (parsed.projects && parsed.projects.length) {
    projectsList = parsed.projects.map(p => ({ ...p }));
  }

  // Achievements
  if (parsed.achievements && parsed.achievements.length) {
    achievementsList = [...new Set([...achievementsList, ...parsed.achievements])];
  }

  // Skills
  if (parsed.skills.length) {
    skillsList = [...new Set([...skillsList, ...parsed.skills])];
  }

  // Certifications
  if (parsed.certifications.length) {
    certsList = [...new Set([...certsList, ...parsed.certifications])];
  }

  // Custom Sections (dynamic)
  if (parsed.customSections && Object.keys(parsed.customSections).length) {
    for (const [key, items] of Object.entries(parsed.customSections)) {
      if (!customSections[key]) customSections[key] = [];
      customSections[key] = [...new Set([...customSections[key], ...items])];
    }
  }

  renderAll();
}

/* ═══════════════════════════════════════════════════════
   FILE READING
   ═══════════════════════════════════════════════════════ */
async function readResumeFile(file) {
  const name = (file.name || '').toLowerCase();
  const type = (file.type || '').toLowerCase();

  const isTextLike =
    type.startsWith('text/') ||
    /\.(txt|text|md|markdown|csv|json|yaml|yml|xml|log)$/i.test(name);

  if (isTextLike) {
    const text = await file.text();
    return { text, warning: '' };
  }

  if (type.includes('html') || /\.(html|htm)$/i.test(name)) {
    const raw = await file.text();
    const doc = new DOMParser().parseFromString(raw, 'text/html');
    return { text: (doc.body?.innerText || doc.body?.textContent || '').trim(), warning: '' };
  }

  if (type.includes('rtf') || /\.rtf$/i.test(name)) {
    const raw = await file.text();
    const text = raw
      .replace(/\\par[d]?/g, '\n')
      .replace(/\\tab/g, '\t')
      .replace(/\\'[0-9a-fA-F]{2}/g, ' ')
      .replace(/\\[a-z]+-?\d*\s?/gi, ' ')
      .replace(/[{}]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return { text, warning: '' };
  }

  const arrayBuffer = await file.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);

  if (type.includes('pdf') || /\.pdf$/i.test(name)) {
    const pdfText = await extractTextFromPdfBytes(bytes);
    return {
      text: pdfText,
      warning: pdfText ? '' : 'Could not extract text from this PDF. Please paste your resume text instead.',
    };
  }

  if (/\.docx$/i.test(name) || type.includes('officedocument.wordprocessingml.document')) {
    const docxText = await extractTextFromDocxBytes(bytes);
    return {
      text: docxText,
      warning: docxText ? 'DOCX parsed successfully.' : 'DOCX extraction was limited. Paste resume text for best results.',
    };
  }

  // Legacy .doc or any other binary format: fallback heuristic.
  const fallbackText = extractReadableTextFromBytes(bytes);
  return {
    text: fallbackText,
    warning: fallbackText ? 'File parsed in fallback mode. Please review extracted content.' : 'Unsupported binary format. Paste resume text for reliable parsing.',
  };
}

function extractReadableTextFromBytes(bytes) {
  let text = '';
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    const isPrintable = (b >= 32 && b <= 126) || b === 9 || b === 10 || b === 13;
    text += isPrintable ? String.fromCharCode(b) : ' ';
  }
  return text
    .replace(/\s+/g, ' ')
    .replace(/([.?!])\s+/g, '$1\n')
    .trim();
}

async function extractTextFromPdfBytes(bytes) {
  // Use pdf.js library for reliable PDF text extraction
  if (typeof pdfjsLib === 'undefined') {
    return '';
  }

  try {
    pdfjsLib.GlobalWorkerOptions.workerSrc = '../../lib/pdf.worker.min.js';

    const pdf = await pdfjsLib.getDocument({ data: bytes }).promise;
    const textParts = [];
    const pdfUrls = new Set();

    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      let lastY = null;
      let lineText = '';

      for (const item of content.items) {
        if (item.str === undefined) continue;
        // Detect line breaks by Y position change
        const y = item.transform ? item.transform[5] : null;
        if (lastY !== null && y !== null && Math.abs(y - lastY) > 2) {
          if (lineText.trim()) textParts.push(lineText.trim());
          lineText = '';
        }
        lineText += item.str + (item.hasEOL ? '\n' : ' ');
        lastY = y;
      }
      if (lineText.trim()) textParts.push(lineText.trim());

      // Capture embedded hyperlinks from PDF annotations (common for LinkedIn/GitHub text links).
      const annotations = await page.getAnnotations();
      for (const ann of annotations || []) {
        const uri = ann?.url || ann?.unsafeUrl || ann?.a?.uri || '';
        if (/^https?:\/\//i.test(uri)) pdfUrls.add(uri.trim());
      }

      textParts.push(''); // page break
    }

    if (pdfUrls.size) {
      textParts.push('');
      textParts.push('Extracted Links:');
      for (const u of pdfUrls) textParts.push(u);
    }

    return textParts.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  } catch (err) {
    console.error('PDF.js extraction failed:', err);
    return '';
  }
}

async function extractTextFromDocxBytes(bytes) {
  try {
    const xmlFiles = await extractDocxXmlFiles(bytes, [
      'word/document.xml',
      'word/header1.xml',
      'word/header2.xml',
      'word/footer1.xml',
      'word/footer2.xml',
    ]);

    const combined = xmlFiles.join('\n');
    if (!combined) return '';

    return combined
      .replace(/<w:tab\/?\s*>/g, '\t')
      .replace(/<w:br\/?\s*>/g, '\n')
      .replace(/<w:p[^>]*>/g, '\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/\s+/g, ' ')
      .replace(/\n\s+/g, '\n')
      .trim();
  } catch (_) {
    return '';
  }
}

async function extractDocxXmlFiles(bytes, targetNames) {
  const out = [];
  const lowerTargets = new Set(targetNames.map(n => n.toLowerCase()));

  let i = 0;
  while (i + 30 < bytes.length) {
    const sig =
      bytes[i] |
      (bytes[i + 1] << 8) |
      (bytes[i + 2] << 16) |
      (bytes[i + 3] << 24);

    // Local file header signature PK\x03\x04
    if ((sig >>> 0) !== 0x04034b50) {
      i += 1;
      continue;
    }

    const flags = bytes[i + 6] | (bytes[i + 7] << 8);
    const compression = bytes[i + 8] | (bytes[i + 9] << 8);
    const compressedSize =
      bytes[i + 18] |
      (bytes[i + 19] << 8) |
      (bytes[i + 20] << 16) |
      (bytes[i + 21] << 24);
    const fileNameLen = bytes[i + 26] | (bytes[i + 27] << 8);
    const extraLen = bytes[i + 28] | (bytes[i + 29] << 8);

    const nameStart = i + 30;
    const nameEnd = nameStart + fileNameLen;
    const dataStart = nameEnd + extraLen;

    if (nameEnd > bytes.length || dataStart > bytes.length) break;

    const fileName = new TextDecoder('utf-8').decode(bytes.slice(nameStart, nameEnd)).toLowerCase();

    // Bit 3 means data descriptor is used; unsupported in this lightweight parser.
    if (flags & 0x08) {
      i = dataStart + Math.max(0, compressedSize);
      continue;
    }

    const dataEnd = dataStart + compressedSize;
    if (dataEnd > bytes.length) break;

    if (lowerTargets.has(fileName)) {
      const payload = bytes.slice(dataStart, dataEnd);
      let decompressed = null;

      if (compression === 0) {
        decompressed = payload;
      } else if (compression === 8 && 'DecompressionStream' in globalThis) {
        try {
          const ds = new DecompressionStream('deflate-raw');
          const stream = new Blob([payload]).stream().pipeThrough(ds);
          const buf = await new Response(stream).arrayBuffer();
          decompressed = new Uint8Array(buf);
        } catch (_) {
          decompressed = null;
        }
      }

      if (decompressed && decompressed.length) {
        out.push(new TextDecoder('utf-8').decode(decompressed));
      }
    }

    i = dataEnd;
  }

  return out;
}

/* ═══════════════════════════════════════════════════════
   EVENT HANDLERS
   ═══════════════════════════════════════════════════════ */

async function handleParseResume() {
  const statusEl = document.getElementById('parseStatus');
  statusEl.style.display = 'none';

  let rawText = '';
  const fileInput = document.getElementById('resumeFile');

  if (fileInput.files && fileInput.files[0]) {
    try {
      const extracted = await readResumeFile(fileInput.files[0]);
      rawText = (extracted.text || '').trim();

      if (extracted.warning) {
        statusEl.textContent = extracted.warning;
        statusEl.style.color = '#92400e';
        statusEl.style.display = 'block';
      }
    } catch (err) {
      // Fallback: plain text read
      try {
        rawText = (await fileInput.files[0].text()).trim();
        statusEl.textContent = 'File read in plain-text mode. Review extracted content.';
        statusEl.style.color = '#92400e';
        statusEl.style.display = 'block';
      } catch (_) {
        statusEl.textContent = '⚠ Could not read this file. Please try a different format.';
        statusEl.style.color = '#b91c1c';
        statusEl.style.display = 'block';
        return;
      }
    }
  }

  if (!rawText) {
    statusEl.textContent = '⚠ Please upload a resume file first.';
    statusEl.style.color = '#b91c1c';
    statusEl.style.display = 'block';
    return;
  }

  statusEl.textContent = 'Parsing resume...';
  statusEl.style.color = '#1d4ed8';
  statusEl.style.display = 'block';

  // Small delay for UI feedback
  await new Promise(r => setTimeout(r, 100));

  const apiKey = GROQ_API_KEY;

  if (apiKey) {
    statusEl.textContent = '🤖 AI Agent parsing resume...';
    statusEl.style.color = '#1d4ed8';
    statusEl.style.display = 'block';
    try {
      lastParsed = normalizeParsedResult(await parseWithAI(rawText, apiKey));
    } catch (aiErr) {
      console.error('AI parse failed:', aiErr);
      statusEl.textContent = '❌ AI Error: ' + (aiErr.message || 'unknown error').slice(0, 150) + ' — Falling back to local parser.';
      statusEl.style.color = '#b91c1c';
      statusEl.style.display = 'block';
      await new Promise(r => setTimeout(r, 2500));
      lastParsed = parseResumeText(rawText);
    }
  } else {
    lastParsed = parseResumeText(rawText);
  }

  showParsedPreview(lastParsed);

  // Store raw text
  chrome.storage.local.set({ resumeRawText: rawText });

  const total = (lastParsed.personal.email ? 1 : 0) + lastParsed.education.length + lastParsed.experience.length + lastParsed.skills.length + lastParsed.certifications.length;
  const method = apiKey ? '🤖 AI Agent' : '📋 Rule-based';
  statusEl.textContent = `✓ ${method} parsed successfully! Found ${total} data points. Review below and click "Apply to Profile".`;
  statusEl.style.color = '#15803d';
}

function handleApplyParsed() {
  if (!lastParsed) return;
  applyParsedToForm(lastParsed);
  // Hide the preview section after applying
  const previewEl = document.getElementById('parsedPreview');
  if (previewEl) previewEl.style.display = 'none';
  const statusEl = document.getElementById('parseStatus');
  statusEl.textContent = '✓ Applied to form! Review details below and click "Save All Settings".';
  statusEl.style.color = '#15803d';
  statusEl.style.display = 'block';
}

function handleAddEducation() {
  const degree = document.getElementById('addEduDegree').value.trim();
  const field = document.getElementById('addEduField').value.trim();
  const college = document.getElementById('addEduCollege').value.trim();
  const gpa = document.getElementById('addEduGPA').value.trim();
  const location = document.getElementById('addEduLocation').value.trim();
  const startYear = document.getElementById('addEduStart').value.trim();
  const endYear = document.getElementById('addEduEnd').value.trim();
  if (!degree && !college) return;
  if (editingEduIdx !== null) {
    educationList[editingEduIdx] = { degree, field, college, gpa, location, startYear, endYear };
    editingEduIdx = null;
  } else {
    educationList.push({ degree, field, college, gpa, location, startYear, endYear });
  }
  renderEducation();
  ['addEduDegree', 'addEduField', 'addEduCollege', 'addEduGPA', 'addEduLocation', 'addEduStart', 'addEduEnd'].forEach(id => { document.getElementById(id).value = ''; });
  toggleFormVisibility('eduFormSection', false);
}

function handleAddExperience() {
  const title = document.getElementById('addExpTitle').value.trim();
  const company = document.getElementById('addExpCompany').value.trim();
  const location = document.getElementById('addExpLocation').value.trim();
  const startDate = document.getElementById('addExpStart').value.trim();
  const presentChecked = document.getElementById('addExpPresent').checked;
  const endDate = presentChecked ? 'Present' : document.getElementById('addExpEnd').value.trim();
  const description = document.getElementById('addExpDesc').value.trim();
  if (!title && !company) return;
  if (editingExpIdx !== null) {
    experienceList[editingExpIdx] = { title, company, location, startDate, endDate, description };
    editingExpIdx = null;
  } else {
    experienceList.push({ title, company, location, startDate, endDate, description });
  }
  renderExperience();
  ['addExpTitle', 'addExpCompany', 'addExpLocation', 'addExpStart', 'addExpEnd', 'addExpDesc'].forEach(id => { document.getElementById(id).value = ''; });
  document.getElementById('addExpPresent').checked = false;
  toggleFormVisibility('expFormSection', false);
}

let editingEduIdx = null;
let editingExpIdx = null;
let editingProjIdx = null;

function toggleFormVisibility(id, show) {
  const el = document.getElementById(id);
  if (!el) return;
  if (show === undefined) {
    el.style.display = el.style.display === 'none' ? 'block' : 'none';
  } else {
    el.style.display = show ? 'block' : 'none';
  }
}

function handleEditClick(e) {
  const btn = e.target.closest('[data-edit-type]');
  if (!btn) return;
  const idx = parseInt(btn.dataset.editIdx, 10);
  const type = btn.dataset.editType;

  if (type === 'edu' && educationList[idx]) {
    const edu = educationList[idx];
    document.getElementById('addEduDegree').value = edu.degree || '';
    document.getElementById('addEduField').value = edu.field || '';
    document.getElementById('addEduCollege').value = edu.college || '';
    document.getElementById('addEduGPA').value = edu.gpa || '';
    document.getElementById('addEduLocation').value = edu.location || '';
    document.getElementById('addEduStart').value = edu.startYear || '';
    document.getElementById('addEduEnd').value = edu.endYear || '';
    editingEduIdx = idx;
    toggleFormVisibility('eduFormSection', true);
  } else if (type === 'exp' && experienceList[idx]) {
    const exp = experienceList[idx];
    document.getElementById('addExpTitle').value = exp.title || '';
    document.getElementById('addExpCompany').value = exp.company || '';
    document.getElementById('addExpLocation').value = exp.location || '';
    document.getElementById('addExpStart').value = exp.startDate || '';
    document.getElementById('addExpEnd').value = exp.endDate === 'Present' ? '' : (exp.endDate || '');
    document.getElementById('addExpPresent').checked = (exp.endDate || '').toLowerCase() === 'present';
    document.getElementById('addExpDesc').value = exp.description || '';
    editingExpIdx = idx;
    toggleFormVisibility('expFormSection', true);
  } else if (type === 'proj' && projectsList[idx]) {
    const proj = projectsList[idx];
    document.getElementById('addProjTitle').value = proj.title || '';
    document.getElementById('addProjTech').value = proj.techStack || '';
    document.getElementById('addProjDate').value = proj.date || '';
    document.getElementById('addProjDesc').value = proj.description || '';
    editingProjIdx = idx;
    toggleFormVisibility('projFormSection', true);
  }
}

function handleAddSkill() {
  const input = document.getElementById('addSkillInput');
  const val = input.value.trim();
  if (!val) return;
  // Support comma-separated
  val.split(',').map(s => s.trim()).filter(Boolean).forEach(s => {
    if (!skillsList.includes(s)) skillsList.push(s);
  });
  input.value = '';
  renderTags(skillsList, 'skillTags', 'skill');
}

function handleAddCert() {
  const input = document.getElementById('addCertInput');
  const val = input.value.trim();
  if (!val) return;
  if (!certsList.includes(val)) certsList.push(val);
  input.value = '';
  renderTags(certsList, 'certTags', 'cert');
}

function handleAddProject() {
  const title = document.getElementById('addProjTitle').value.trim();
  const techStack = document.getElementById('addProjTech').value.trim();
  const date = document.getElementById('addProjDate').value.trim();
  const description = document.getElementById('addProjDesc').value.trim();
  if (!title) return;
  if (editingProjIdx !== null) {
    projectsList[editingProjIdx] = { title, techStack, date, description };
    editingProjIdx = null;
  } else {
    projectsList.push({ title, techStack, date, description });
  }
  renderProjects();
  ['addProjTitle', 'addProjTech', 'addProjDate', 'addProjDesc'].forEach(id => { document.getElementById(id).value = ''; });
  toggleFormVisibility('projFormSection', false);
}

function handleAddAchievement() {
  const input = document.getElementById('addAchievementInput');
  const raw = input.value.trim();
  if (!raw) return;
  // Split by newlines OR commas, trim each
  const items = raw.split(/[\n,]/).map(s => s.trim()).filter(Boolean);
  items.forEach(item => {
    if (!achievementsList.includes(item)) achievementsList.push(item);
  });
  input.value = '';
  renderAchievements();
}

function handleCancelForm(e) {
  const btn = e.target.closest('[data-cancel]');
  if (!btn) return;
  const formId = btn.dataset.cancel;
  toggleFormVisibility(formId, false);
  // Reset editing state
  editingEduIdx = null;
  editingExpIdx = null;
  editingProjIdx = null;
}

function handleRemoveClick(e) {
  const btn = e.target.closest('[data-type]');
  if (!btn) return;
  const idx = parseInt(btn.dataset.idx, 10);
  const type = btn.dataset.type;
  if (type === 'edu') { educationList.splice(idx, 1); renderEducation(); }
  else if (type === 'exp') { experienceList.splice(idx, 1); renderExperience(); }
  else if (type === 'proj') { projectsList.splice(idx, 1); renderProjects(); }
  else if (type === 'achievement') { achievementsList.splice(idx, 1); renderAchievements(); }
  else if (type === 'skill') { skillsList.splice(idx, 1); renderTags(skillsList, 'skillTags', 'skill'); }
  else if (type === 'cert') { certsList.splice(idx, 1); renderTags(certsList, 'certTags', 'cert'); }
  else if (type === 'customField') { customFields.splice(idx, 1); renderCustomFields(); }
  else if (type.startsWith('custom_')) {
    const sectionName = type.slice(7);
    if (customSections[sectionName]) {
      customSections[sectionName].splice(idx, 1);
      if (!customSections[sectionName].length) delete customSections[sectionName];
      renderCustomSections();
      if (!Object.keys(customSections).length) {
        const card = document.getElementById('customSectionsCard');
        if (card) card.style.display = 'none';
      }
    }
  }
}

/* ═══════════════════════════════════════════════════════
   CUSTOM AUTOFILL FIELDS + SYNONYM GENERATION
   ═══════════════════════════════════════════════════════ */

function renderCustomFields() {
  const container = document.getElementById('customFieldsList');
  if (!container) return;
  container.innerHTML = '';
  customFields.forEach((cf, idx) => {
    const item = document.createElement('div');
    item.className = 'exp-item';
    const synText = (cf.synonyms && cf.synonyms.length) ? cf.synonyms.join(', ') : '<em style="color:#94a3b8;">generating...</em>';
    item.innerHTML = `
      <div class="exp-header">
        <div style="flex:1;">
          <div class="exp-title">${esc(cf.name)}</div>
          <div class="exp-sub">Value: <strong>${esc(cf.value)}</strong></div>
          <div class="exp-sub" style="margin-top:2px;">Matches: ${synText}</div>
        </div>
        <button class="remove-btn" data-idx="${idx}" data-type="customField" title="Remove">×</button>
      </div>`;
    container.appendChild(item);
  });
}

function handleAddCustomField() {
  const nameInput = document.getElementById('addCustomFieldName');
  const valueInput = document.getElementById('addCustomFieldValue');
  const name = nameInput.value.trim();
  const value = valueInput.value.trim();
  if (!name || !value) return;
  // Check for duplicates
  if (customFields.some(cf => cf.name.toLowerCase() === name.toLowerCase())) return;
  customFields.push({ name, value, synonyms: [] });
  nameInput.value = '';
  valueInput.value = '';
  renderCustomFields();
  // Generate synonyms in background
  generateSynonymsForField(customFields.length - 1);
}

async function generateSynonymsForField(idx) {
  const cf = customFields[idx];
  if (!cf) return;
  try {
    const url = 'https://api.groq.com/openai/v1/chat/completions';
    const headers = {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${GROQ_API_KEY}`,
    };
    const body = JSON.stringify({
      model: 'llama-3.3-70b-versatile',
      messages: [
        { role: 'system', content: 'You generate synonyms and alternative labels for form fields. Return ONLY a JSON array of strings.' },
        { role: 'user', content: `Generate 8-12 alternative labels/synonyms that a web form might use for a field called "${cf.name}". Include variations with different words, abbreviations, and phrasings. Return ONLY a JSON array like ["synonym1","synonym2",...]. No explanation.` },
      ],
      temperature: 0.3,
      max_tokens: 200,
    });
    const response = await fetch(url, { method: 'POST', headers, body });
    if (!response.ok) throw new Error('API error');
    const data = await response.json();
    let content = data?.choices?.[0]?.message?.content || '[]';
    content = content.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim();
    const jsonMatch = content.match(/\[[\s\S]*\]/);
    if (jsonMatch) {
      const synonyms = JSON.parse(jsonMatch[0]).map(s => String(s).trim().toLowerCase()).filter(Boolean);
      // Also add the original field name as a synonym
      synonyms.unshift(cf.name.toLowerCase());
      customFields[idx].synonyms = [...new Set(synonyms)];
      renderCustomFields();
    }
  } catch (err) {
    console.error('Synonym generation failed for', cf.name, err);
    // Fallback: just use the name itself split into tokens
    customFields[idx].synonyms = [cf.name.toLowerCase(), ...cf.name.toLowerCase().split(/[\s_-]+/).filter(s => s.length > 2)];
    renderCustomFields();
  }
}

/* ═══════════════════════════════════════════════════════
   SAVE / LOAD
   ═══════════════════════════════════════════════════════ */

const SIMPLE_FIELDS = ['firstName', 'lastName', 'email', 'phone', 'city', 'state', 'zip', 'country', 'address', 'linkedin', 'github', 'portfolio', 'otherUrl', 'yearsExp', 'salary', 'noticePeriod', 'coverLetter'];

function saveSettings() {
  const profile = {};
  SIMPLE_FIELDS.forEach(key => {
    const el = document.getElementById(key);
    if (el) profile[key] = el.value.trim();
  });

  profile.education = educationList;
  profile.experience = experienceList;
  profile.projects = projectsList;
  profile.achievements = achievementsList;
  profile.skills = skillsList;
  profile.certifications = certsList;
  profile.customSections = customSections;
  profile.customFields = customFields;

  const settings = {
    autoQueue: document.getElementById('autoQueue').checked,
    dailyLimit: parseInt(document.getElementById('dailyLimit').value, 10),
  };

  chrome.storage.sync.set({ profile, settings }, () => {
    // Also store Groq API key in local storage for content script access
    if (typeof GROQ_API_KEY !== 'undefined' && GROQ_API_KEY && GROQ_API_KEY !== 'your_groq_api_key_here') {
      chrome.storage.local.set({ groqApiKey: GROQ_API_KEY });
    }
    const msg = document.getElementById('saveMsg');
    msg.style.display = 'inline';
    setTimeout(() => { msg.style.display = 'none'; }, 2500);
  });
}

function loadSettings() {
  // Store API key on first load so content scripts can access it
  if (typeof GROQ_API_KEY !== 'undefined' && GROQ_API_KEY && GROQ_API_KEY !== 'your_groq_api_key_here') {
    chrome.storage.local.set({ groqApiKey: GROQ_API_KEY });
  }
  chrome.storage.sync.get(['profile', 'settings'], ({ profile = {}, settings = {} }) => {
    SIMPLE_FIELDS.forEach(key => {
      const el = document.getElementById(key);
      if (el && profile[key] !== undefined) el.value = profile[key];
    });

    educationList = profile.education || [];
    experienceList = profile.experience || [];
    projectsList = profile.projects || [];
    achievementsList = profile.achievements || [];
    skillsList = profile.skills || [];
    certsList = profile.certifications || [];
    customSections = profile.customSections || {};
    customFields = profile.customFields || [];
    renderAll();

    // Show custom sections card if there's data
    const customCard = document.getElementById('customSectionsCard');
    if (customCard && Object.keys(customSections).length) customCard.style.display = 'block';

    const autoQueue = document.getElementById('autoQueue');
    const dailyLimit = document.getElementById('dailyLimit');
    if (autoQueue) autoQueue.checked = !!settings.autoQueue;
    if (dailyLimit && settings.dailyLimit) dailyLimit.value = settings.dailyLimit;
  });


}

/* ═══════════════════════════════════════════════════════
   INIT
   ═══════════════════════════════════════════════════════ */
document.addEventListener('DOMContentLoaded', () => {
  loadSettings();

  // Buttons
  document.getElementById('saveBtn').addEventListener('click', saveSettings);
  document.getElementById('parseResumeBtn').addEventListener('click', handleParseResume);
  document.getElementById('applyParsedBtn').addEventListener('click', handleApplyParsed);
  document.getElementById('addEduBtn').addEventListener('click', handleAddEducation);
  document.getElementById('addExpBtn').addEventListener('click', handleAddExperience);
  document.getElementById('addProjBtn').addEventListener('click', handleAddProject);
  document.getElementById('addAchievementBtn').addEventListener('click', handleAddAchievement);
  document.getElementById('addSkillBtn').addEventListener('click', handleAddSkill);
  document.getElementById('addCertBtn').addEventListener('click', handleAddCert);
  document.getElementById('addCustomFieldBtn').addEventListener('click', handleAddCustomField);

  // "Currently working here" checkbox disables end date
  document.getElementById('addExpPresent').addEventListener('change', (e) => {
    const endInput = document.getElementById('addExpEnd');
    if (e.target.checked) { endInput.value = ''; endInput.disabled = true; }
    else { endInput.disabled = false; }
  });

  // Toggle add-form visibility buttons
  document.getElementById('showEduFormBtn').addEventListener('click', () => toggleFormVisibility('eduFormSection'));
  document.getElementById('showExpFormBtn').addEventListener('click', () => toggleFormVisibility('expFormSection'));
  document.getElementById('showProjFormBtn').addEventListener('click', () => toggleFormVisibility('projFormSection'));

  // Enter key for tag inputs (not for achievement textarea - Enter adds new lines there)
  document.getElementById('addSkillInput').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); handleAddSkill(); } });
  document.getElementById('addCertInput').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); handleAddCert(); } });
  document.getElementById('addCustomFieldValue').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); handleAddCustomField(); } });

  // Delegation for remove, edit, and cancel buttons
  document.addEventListener('click', handleRemoveClick);
  document.addEventListener('click', handleEditClick);
  document.addEventListener('click', handleParsedPreviewRemoveClick);
  document.addEventListener('click', handleCancelForm);
});
