const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

function monthIndex(value, isEnd = false) {
  const trimmed = String(value || '').trim();
  const ym = /^((?:19|20)\d{2})-(0[1-9]|1[0-2])$/.exec(trimmed);
  if (ym) return Number(ym[1]) * 12 + Number(ym[2]);
  const y = /^((?:19|20)\d{2})$/.exec(trimmed);
  if (y) return Number(y[1]) * 12 + (isEnd ? 12 : 1);
  return null;
}

function addIssue(list, code, message, path = '') {
  list.push({ code, message, path });
}

function textLines(text, width = 92) {
  if (!text) return 0;
  return String(text).split('\n').reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / width)), 0);
}

export function validateResumeContent(content) {
  const errors = [];
  const warnings = [];
  const info = content || {};
  const personal = info.personalInfo || {};

  if (!personal.fullName?.trim()) addIssue(warnings, 'MISSING_NAME', 'Add your name to the resume.', 'personalInfo.fullName');
  if (!personal.email?.trim() && !personal.phone?.trim()) addIssue(warnings, 'MISSING_CONTACT', 'Add at least one contact method: email or phone.', 'personalInfo');
  if (personal.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(personal.email)) addIssue(errors, 'INVALID_EMAIL', 'Enter a valid email address.', 'personalInfo.email');
  if (personal.phone && !/^[+()\d .-]{7,40}$/.test(personal.phone)) addIssue(warnings, 'INVALID_PHONE', 'Check the phone number format.', 'personalInfo.phone');

  const sectionCount = [info.summary, info.experience?.length, info.education?.length, info.skills?.length, info.projects?.length, info.achievements?.length]
    .reduce((total, value) => total + (Array.isArray(value) ? (value.length > 0 ? 1 : 0) : (String(value || '').trim() ? 1 : 0)), 0);
  if (sectionCount === 0) addIssue(warnings, 'EMPTY_RESUME', 'Add at least one section of resume content.', 'content');
  if (!String(info.summary || '').trim()) addIssue(warnings, 'EMPTY_SUMMARY', 'Consider adding a professional summary.', 'summary');
  if (!(info.experience || []).length) addIssue(warnings, 'EMPTY_EXPERIENCE', 'No work experience is listed. This is fine for a fresher; add this section only when you have real experience.', 'experience');
  if (!(info.education || []).length) addIssue(warnings, 'EMPTY_EDUCATION', 'No education entry is listed. Add your confirmed qualification and institution details.', 'education');
  if (!(info.skills || []).length) addIssue(warnings, 'EMPTY_SKILLS', 'Consider adding skills you can confidently discuss and demonstrate.', 'skills');
  if (!(info.projects || []).length) addIssue(warnings, 'EMPTY_PROJECTS', 'Consider adding projects you have actually completed.', 'projects');
  if (!(info.achievements || []).length) addIssue(warnings, 'EMPTY_ACHIEVEMENTS', 'No achievements are listed. Add this section only when you have accurate details.', 'achievements');

  for (const [index, entry] of (info.experience || []).entries()) {
    const path = `experience.${index}`;
    if (!entry.jobTitle?.trim() || !entry.company?.trim()) {
      addIssue(warnings, 'INCOMPLETE_EXPERIENCE', 'Add both a job title and company, or remove this draft entry.', path);
    }
    const start = entry.startDate ? monthIndex(entry.startDate) : null;
    const end = entry.endDate ? monthIndex(entry.endDate, true) : null;
    if (entry.startDate && start === null) addIssue(errors, 'INVALID_START_DATE', 'Use YYYY or YYYY-MM for the start date.', `${path}.startDate`);
    if (entry.endDate && end === null) addIssue(errors, 'INVALID_END_DATE', 'Use YYYY or YYYY-MM for the end date.', `${path}.endDate`);
    if (start !== null && end !== null && end < start) addIssue(errors, 'INVERTED_DATE_RANGE', 'The end date cannot be earlier than the start date.', `${path}.endDate`);
    if (entry.isCurrent && entry.endDate) addIssue(warnings, 'CURRENT_ROLE_HAS_END_DATE', 'A current role should not have an end date.', `${path}.endDate`);
  }

  for (const [index, entry] of (info.education || []).entries()) {
    const path = `education.${index}`;
    const start = entry.startDate ? monthIndex(entry.startDate) : null;
    const end = entry.endDate ? monthIndex(entry.endDate, true) : null;
    if (entry.startDate && start === null) addIssue(errors, 'INVALID_START_DATE', 'Use YYYY or YYYY-MM for the start date.', `${path}.startDate`);
    if (entry.endDate && end === null) addIssue(errors, 'INVALID_END_DATE', 'Use YYYY or YYYY-MM for the end date.', `${path}.endDate`);
    if (start !== null && end !== null && end < start) addIssue(errors, 'INVERTED_DATE_RANGE', 'The end date cannot be earlier than the start date.', `${path}.endDate`);
    if (!entry.qualification?.trim() && !entry.institution?.trim()) addIssue(warnings, 'INCOMPLETE_EDUCATION', 'Add a qualification or institution, or remove this draft entry.', path);
  }

  for (const [index, entry] of (info.projects || []).entries()) {
    const path = `projects.${index}`;
    const start = entry.startDate ? monthIndex(entry.startDate) : null;
    const end = entry.endDate ? monthIndex(entry.endDate, true) : null;
    if (entry.startDate && start === null) addIssue(errors, 'INVALID_START_DATE', 'Use YYYY or YYYY-MM for the start date.', `${path}.startDate`);
    if (entry.endDate && end === null) addIssue(errors, 'INVALID_END_DATE', 'Use YYYY or YYYY-MM for the end date.', `${path}.endDate`);
    if (start !== null && end !== null && end < start) addIssue(errors, 'INVERTED_DATE_RANGE', 'The end date cannot be earlier than the start date.', `${path}.endDate`);
  }

  for (const [index, skill] of (info.skills || []).entries()) {
    if (!skill.name?.trim()) addIssue(warnings, 'EMPTY_SKILL', 'Add a skill name or remove this entry.', `skills.${index}.name`);
  }
  for (const [index, project] of (info.projects || []).entries()) {
    if (!project.name?.trim()) addIssue(warnings, 'EMPTY_PROJECT', 'Add a project name or remove this entry.', `projects.${index}.name`);
  }
  for (const [index, achievement] of (info.achievements || []).entries()) {
    if (!achievement.title?.trim()) addIssue(warnings, 'EMPTY_ACHIEVEMENT', 'Add an achievement title or remove this entry.', `achievements.${index}.title`);
  }

  const estimatedLines = 5
    + textLines(personal.fullName, 50)
    + textLines([personal.email, personal.phone, personal.location, personal.website, personal.linkedinUrl, personal.githubUrl, personal.portfolioUrl].filter(Boolean).join(' Â· '), 95)
    + textLines(info.summary, 92)
    + (info.experience || []).reduce((sum, item) => sum + 2 + textLines(`${item.jobTitle} ${item.company} ${item.location} ${item.startDate} ${item.endDate}`, 92) + (item.bullets || []).reduce((subtotal, bullet) => subtotal + textLines(bullet, 88), 0), 0)
    + (info.education || []).reduce((sum, item) => sum + 2 + textLines(`${item.qualification} ${item.institution} ${item.fieldOfStudy} ${item.startDate} ${item.endDate} ${item.details}`, 92), 0)
    + (info.skills || []).length + (info.projects || []).reduce((sum, item) => sum + 2 + textLines(`${item.name} ${item.description} ${(item.technologies || []).join(', ')}`, 92) + (item.bullets || []).reduce((subtotal, bullet) => subtotal + textLines(bullet, 88), 0), 0)
    + (info.achievements || []).reduce((sum, item) => sum + 2 + textLines(`${item.title} ${item.issuer} ${item.description}`, 92), 0);

  const estimatedPages = Math.max(1, Math.ceil(estimatedLines / 42));
  if (estimatedPages > 1) addIssue(warnings, 'A4_OVERFLOW', `Estimated content spans approximately ${estimatedPages} A4 pages. Review spacing and content length.`, 'layout');

  return { errors, warnings, estimatedPages, exportAllowed: errors.length === 0 };
}

