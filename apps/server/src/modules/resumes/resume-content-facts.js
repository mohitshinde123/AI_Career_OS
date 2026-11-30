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

  const hasToken = (token) => {
    const cleanToken = normalizeMatchText(token);
    if (!cleanToken) return false;
    return (
      paddedText.includes(` ${cleanToken} `)
      || paddedText.includes(` ${cleanToken}s `)
      || (cleanToken.endsWith("s") && paddedText.includes(` ${cleanToken.slice(0, -1)} `))
    );
  };

  const tokens = normalizedKeyword.split(" ").filter((token) => token.length > 2);
  if (tokens.length > 1 && tokens.every(hasToken)) return true;

  // Match canonical technical/domain terms embedded inside long JD requirement clauses
  // without treating generic filler words ("understanding", "experience", "knowledge") as matches.
  const canonicalTerms = [
    "python", "javascript", "typescript", "html", "html5", "css", "css3",
    "sql", "mysql", "postgresql", "postgres", "mongodb", "sqlite", "redis",
    "rest", "restful", "api", "apis", "graphql", "json", "jwt",
    "node.js", "nodejs", "express", "express.js", "react", "react.js", "reactjs",
    "git", "github", "docker", "kubernetes", "aws", "azure", "gcp",
    "oop", "object oriented", "dsa", "data structures", "algorithms",
    "pytest", "unittest", "jest", "ci/cd", "agile", "scrum", "linux",
  ];

  const fillerWords = new Set([
    "strong", "good", "basic", "familiarity", "understanding", "knowledge",
    "experience", "ability", "skills", "skill", "concepts", "concept",
    "framework", "frameworks", "technologies", "technology", "tools", "tool",
    "such", "like", "with", "and", "or", "for", "of", "in", "to", "a", "an", "the",
  ]);

  const rawParts = String(keyword || "")
    .toLowerCase()
    .split(/[,/()|]+/)
    .map((part) => normalizeMatchText(part))
    .filter(Boolean);

  for (const part of rawParts) {
    if (canonicalTerms.includes(part) && hasToken(part)) {
      return true;
    }
    const partWords = part.split(" ").filter((w) => w.length > 1 && !fillerWords.has(w));
    if (partWords.length === 1 && canonicalTerms.includes(partWords[0]) && hasToken(partWords[0])) {
      return true;
    }
  }

  return false;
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
