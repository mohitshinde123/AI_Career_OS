const clean = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();

export function resumeContentToFacts(content = {}) {
  const facts = [];
  if (content.summary) facts.push(`Professional summary: ${clean(content.summary)}`);
  for (const item of content.experience || []) {
    const heading = [item.jobTitle, item.company, item.employmentType, item.location, item.startDate, item.endDate, item.isCurrent ? 'current role' : ''].map(clean).filter(Boolean).join(' | ');
    if (heading) facts.push(`Experience: ${heading}`);
    for (const bullet of item.bullets || []) if (clean(bullet)) facts.push(`Experience bullet: ${clean(bullet)}`);
  }
  for (const item of content.education || []) {
    const value = [item.qualification, item.fieldOfStudy, item.institution, item.location, item.startDate, item.endDate, item.grade, item.details].map(clean).filter(Boolean).join(' | ');
    if (value) facts.push(`Education: ${value}`);
  }
  for (const item of content.skills || []) if (clean(item.name)) facts.push(`Skill: ${clean(item.name)}`);
  for (const item of content.projects || []) {
    const value = [item.name, item.role, item.description, ...(item.technologies || []), item.projectUrl].map(clean).filter(Boolean).join(' | ');
    if (value) facts.push(`Project: ${value}`);
    for (const bullet of item.bullets || []) if (clean(bullet)) facts.push(`Project bullet: ${clean(bullet)}`);
  }
  for (const item of content.achievements || []) {
    const value = [item.title, item.issuer, item.date, item.description, item.url].map(clean).filter(Boolean).join(' | ');
    if (value) facts.push(`Achievement: ${value}`);
  }
  for (const section of content.customSections || []) {
    for (const entry of section.entries || []) {
      const value = [section.title, entry.title, entry.subtitle, entry.date, entry.description, ...(entry.bullets || [])].map(clean).filter(Boolean).join(' | ');
      if (value) facts.push(`Custom section: ${value}`);
    }
  }
  return facts.slice(0, 180);
}

export function resumeTextForMatching(content = {}) {
  return resumeContentToFacts(content).join('\n');
}

export function normalizeMatchText(value) {
  return clean(value).toLowerCase().replace(/[^a-z0-9+#.]+/g, ' ').replace(/\s+/g, ' ').trim();
}

export function keywordMatchesText(keyword, text) {
  const normalizedKeyword = normalizeMatchText(keyword);
  const normalizedText = normalizeMatchText(text);
  if (!normalizedKeyword || !normalizedText) return false;
  const paddedText = ` ${normalizedText} `;
  if (paddedText.includes(` ${normalizedKeyword} `)) return true;
  const tokens = normalizedKeyword.split(' ').filter((token) => token.length > 2);
  const hasToken = (token) => paddedText.includes(` ${token} `)
    || paddedText.includes(` ${token}s `)
    || (token.endsWith('s') && paddedText.includes(` ${token.slice(0, -1)} `));
  return tokens.length > 1 && tokens.every(hasToken);
}

export function findUnsupportedNumbers(candidate, sourceFacts) {
  const factText = sourceFacts.join(' ');
  const numberPattern = /\d+(?:[.,]\d+)?\s?(?:%|x|k|m|million|billion|hours?|days?|weeks?|months?|years?)?/gi;
  const sourceNumbers = new Set((factText.match(numberPattern) || []).map((value) => value.toLowerCase().replace(/\s+/g, '')));
  const candidateNumbers = (String(candidate || '').match(numberPattern) || []).map((value) => value.toLowerCase().replace(/\s+/g, ''));
  return [...new Set(candidateNumbers.filter((value) => !sourceNumbers.has(value)))];
}

export function containsUnsupportedNumericClaims(candidate, sourceFacts) {
  return findUnsupportedNumbers(candidate, sourceFacts).length > 0;
}
