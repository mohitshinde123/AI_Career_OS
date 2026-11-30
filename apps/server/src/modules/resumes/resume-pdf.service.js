import { validateResumeContent } from './resume-validation.service.js';
import { ResumeError } from './resume.service.js';

const A4_WIDTH = 595.28;
const A4_HEIGHT = 841.89;
const FOOTER_RESERVE = 18;

const DOT = ' \u00B7 ';
const BULLET_SEP = '  \u2022  ';
const EN_DASH = ' \u2013 ';

const ACCENTS = Object.freeze({
  navy: '#24364b',
  purple: '#6548c7',
  charcoal: '#394150',
  teal: '#147d83',
  burgundy: '#873d58',
  forest: '#35684e',
  slate: '#64748b',
  black: '#171717',
});

const MARGIN_POINTS = Object.freeze({
  narrow: 24,
  standard: 30,
  wide: 38,
});

const FONT_SIZES = Object.freeze({
  compact: 7.7,
  standard: 8.15,
  large: 8.8,
});

const DENSITY_CONFIG = Object.freeze({
  compact: { fontDelta: -0.45, marginScale: 0.85, sectionGap: 5, entryGap: 2.5, lineDelta: -0.25 },
  standard: { fontDelta: -0.25, marginScale: 0.92, sectionGap: 6.5, entryGap: 3.2, lineDelta: -0.15 },
  comfortable: { fontDelta: 0.15, marginScale: 1.0, sectionGap: 8.5, entryGap: 4.5, lineDelta: 0.1 },
});

const LINE_SPACING = Object.freeze({
  tight: 0.9,
  normal: 1.3,
  relaxed: 1.9,
});

const DEFAULT_SECTION_ORDER = Object.freeze([
  'summary',
  'experience',
  'education',
  'skills',
  'projects',
  'certifications',
  'achievements',
  'customSections',
]);

const TEMPLATE_SECTION_ORDER = Object.freeze({
  'classic-ats': DEFAULT_SECTION_ORDER,
  'modern-engineering': DEFAULT_SECTION_ORDER,
  'executive-minimal': DEFAULT_SECTION_ORDER,
  'compact-tech': [
    'projects', 'skills', 'experience', 'summary', 'education', 'certifications', 'achievements', 'customSections',
  ],
  'graduate-fresher': [
    'education', 'projects', 'skills', 'summary', 'experience', 'certifications', 'achievements', 'customSections',
  ],
  'accent-sidebar-top': DEFAULT_SECTION_ORDER,
});

const TEMPLATE_IDS = new Set(Object.keys(TEMPLATE_SECTION_ORDER));
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function safeFilename(value) {
  return String(value || 'resume')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'resume';
}

function clean(value) {
  return String(value ?? '')
    .replace(/\u00A0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeUrl(value) {
  const raw = clean(value);
  if (!raw) return '';
  return raw
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .replace(/\/+$/, '');
}

function fullHref(value) {
  const raw = clean(value);
  return /^https?:\/\//i.test(raw) ? raw : null;
}

function formatResumeDate(dateStr) {
  const raw = clean(dateStr);
  if (!raw) return '';
  const ym = /^((?:19|20)\d{2})-(0[1-9]|1[0-2])$/.exec(raw);
  if (ym) return `${MONTH_NAMES[Number(ym[2]) - 1]} ${ym[1]}`;
  if (/^(?:19|20)\d{2}$/.test(raw)) return raw;
  return raw;
}

function dateRange(startDate, endDate, isCurrent = false) {
  const start = formatResumeDate(startDate);
  const end = isCurrent ? 'Present' : formatResumeDate(endDate);
  if (start && end) return `${start}${EN_DASH}${end}`;
  return start || end;
}

function isRedundantProjectLine(text, projectName = '', technologies = []) {
  let cleaned = clean(text);
  if (!cleaned || !technologies.length) return false;

  const nameClean = clean(projectName);
  if (nameClean && cleaned.toLowerCase().startsWith(nameClean.toLowerCase())) {
    cleaned = cleaned.slice(nameClean.length).replace(/^[\s:|,\-–—]+/, '').trim();
  }
  cleaned = cleaned.replace(
    /^(?:mern\s*stack|mean\s*stack|tech\s*stack|technologies|tools|stack|built\s*with|skills)\s*[:|\-–—]?\s*/i,
    '',
  ).trim();

  if (!cleaned) return true;

  const toTokens = (value) =>
    String(value || '')
      .toLowerCase()
      .replace(/[|,;/•·–—-]+/g, ' ')
      .replace(/[^a-z0-9+#.\s]/g, ' ')
      .split(/\s+/)
      .filter(Boolean);

  const textTokens = toTokens(cleaned);
  const techTokens = toTokens(technologies.join(' '));
  if (!textTokens.length || !techTokens.length) return false;

  const techSet = new Set(techTokens);
  const overlap = textTokens.filter((token) => techSet.has(token)).length;
  return overlap / textTokens.length >= 0.75 && textTokens.length <= techTokens.length + 3;
}

function contactItems(personalInfo = {}) {
  const items = [];
  const push = (label, href = null) => {
    const text = clean(label);
    if (text) items.push({ text, href });
  };
  push(personalInfo.email, personalInfo.email ? `mailto:${clean(personalInfo.email)}` : null);
  push(personalInfo.phone);
  push(personalInfo.location);
  push(normalizeUrl(personalInfo.linkedinUrl), fullHref(personalInfo.linkedinUrl));
  push(normalizeUrl(personalInfo.githubUrl), fullHref(personalInfo.githubUrl));
  push(normalizeUrl(personalInfo.website), fullHref(personalInfo.website));
  push(normalizeUrl(personalInfo.portfolioUrl), fullHref(personalInfo.portfolioUrl));
  return items;
}

function groupSkills(skills = []) {
  const groups = new Map();
  for (const skill of skills) {
    const name = clean(skill?.name);
    if (!name) continue;
    const category = clean(skill.category) || 'Core Skills';
    if (!groups.has(category)) groups.set(category, []);
    if (!groups.get(category).includes(name)) groups.get(category).push(name);
  }
  return [...groups.entries()];
}

function resolveLayout(version) {
  const layout = version.layout || {};
  const templateId = TEMPLATE_IDS.has(version.templateId) ? version.templateId : 'classic-ats';
  const densityKey = DENSITY_CONFIG[layout.density] ? layout.density : 'standard';
  const density = DENSITY_CONFIG[densityKey];

  const baseMargin = MARGIN_POINTS[layout.pageMargins] || MARGIN_POINTS.standard;
  const compactTemplate = templateId === 'compact-tech';
  const margin = Math.max(22, Math.round(baseMargin * density.marginScale * (compactTemplate ? 0.9 : 1)));
  const accent = ACCENTS[layout.accent] || ACCENTS.navy;
  const baseFontSize = FONT_SIZES[layout.fontScale] || FONT_SIZES.standard;
  const bodyFontSize = Math.max(7.4, Number((baseFontSize + density.fontDelta - (compactTemplate ? 0.3 : 0)).toFixed(2)));
  const baseLineGap = LINE_SPACING[layout.lineSpacing] ?? LINE_SPACING.normal;
  const lineGap = Math.max(0.7, Number((baseLineGap + density.lineDelta - (compactTemplate ? 0.2 : 0)).toFixed(2)));

  const sectionOrder = Array.isArray(layout.sectionOrder) && layout.sectionOrder.length
    ? layout.sectionOrder
    : TEMPLATE_SECTION_ORDER[templateId];

  const visibleSections = {
    personalInfo: true,
    summary: true,
    experience: true,
    education: true,
    skills: true,
    projects: true,
    certifications: true,
    achievements: true,
    customSections: true,
    ...(layout.visibleSections || {}),
  };

  let bodyFont = 'Helvetica';
  let boldFont = 'Helvetica-Bold';
  let italicFont = 'Helvetica-Oblique';
  if (layout.fontFamily === 'serif') {
    bodyFont = 'Times-Roman';
    boldFont = 'Times-Bold';
    italicFont = 'Times-Italic';
  } else if (layout.fontFamily === 'mono-accent') {
    bodyFont = 'Courier';
    boldFont = 'Courier-Bold';
    italicFont = 'Courier-Oblique';
  }

  return {
    templateId,
    densityKey,
    margin,
    contentWidth: A4_WIDTH - margin * 2,
    contentBottom: A4_HEIGHT - margin - FOOTER_RESERVE,
    accent,
    bodyFont,
    boldFont,
    italicFont,
    bodyFontSize,
    lineGap,
    sectionGap: compactTemplate ? Math.max(5.5, density.sectionGap - 2) : density.sectionGap,
    entryGap: compactTemplate ? Math.max(3, density.entryGap - 1) : density.entryGap,
    visibleSections,
    sectionOrder,
  };
}

async function loadPdfDocumentClass() {
  try {
    const pdfModule = await import('pdfkit');
    const PDFDocument = pdfModule.default || pdfModule.PDFDocument;
    if (typeof PDFDocument !== 'function') throw new Error('PDFKit default export is unavailable.');
    return PDFDocument;
  } catch (error) {
    if (error instanceof ResumeError) throw error;
    throw new ResumeError(
      'The PDF export dependency is not installed. Run npm install in the project root and try again.',
      503,
      'PDF_DEPENDENCY_UNAVAILABLE',
    );
  }
}

function collectPdfBuffer(doc, render) {
  const chunks = [];
  return new Promise((resolve, reject) => {
    let settled = false;
    const fail = (error) => {
      if (settled) return;
      settled = true;
      reject(new ResumeError(
        `PDF generation failed: ${error?.message || 'Unexpected renderer error'}`,
        500,
        'PDF_GENERATION_FAILED',
      ));
    };

    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('error', fail);
    doc.on('end', () => {
      if (settled) return;
      settled = true;
      const buffer = Buffer.concat(chunks);
      if (buffer.length < 100 || buffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
        reject(new ResumeError('PDF generation did not produce a valid document.', 500, 'PDF_GENERATION_FAILED'));
        return;
      }
      resolve(buffer);
    });

    try {
      render(doc);
      doc.end();
    } catch (error) {
      try {
        doc.destroy(error);
      } catch {
        fail(error);
      }
      fail(error);
    }
  });
}

function drawPageFooters(doc, margin, contentWidth, color = '#94A3B8', templateId = 'classic-ats') {
  const range = doc.bufferedPageRange();
  if (!range || range.count < 1) return;

  for (let index = range.start; index < range.start + range.count; index += 1) {
    doc.switchToPage(index);
    const prevBottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;

    const y = A4_HEIGHT - Math.max(14, margin * 0.55);
    doc.save();
    doc.moveTo(margin, y - 4)
      .lineTo(A4_WIDTH - margin, y - 4)
      .lineWidth(0.4)
      .strokeColor('#E2E8F0')
      .stroke();

    const label = range.count === 1
      ? (templateId === 'graduate-fresher' ? 'Candidate Profile' : 'Resume')
      : `Page ${index - range.start + 1} of ${range.count}`;

    doc.font('Helvetica').fontSize(6.8).fillColor(color)
      .text(label, margin, y, {
        width: contentWidth,
        align: range.count === 1 ? 'center' : 'right',
        lineBreak: false,
      });
    doc.restore();
    doc.page.margins.bottom = prevBottom;
  }
}

function createResumeRenderer(doc, version, options) {
  const content = version.content || {};
  const personal = content.personalInfo || {};
  const {
    templateId,
    margin,
    contentWidth,
    contentBottom,
    accent,
    bodyFont,
    boldFont,
    bodyFontSize,
    lineGap,
    sectionGap,
    entryGap,
    visibleSections,
    sectionOrder,
  } = options;

  const modern = templateId === 'modern-engineering';
  const executive = templateId === 'executive-minimal';
  const compact = templateId === 'compact-tech';
  const accentBanner = templateId === 'accent-sidebar-top';
  const classic = templateId === 'classic-ats';

  function ensureSpace(height = 20) {
    if (doc.y + height > contentBottom) {
      doc.addPage({ size: 'A4', margins: { top: margin, bottom: margin, left: margin, right: margin } });
      doc.x = margin;
      doc.y = margin;
    }
  }

  function writeText(value, config = {}) {
    const textValue = clean(value);
    if (!textValue) return 0;
    const font = config.font || bodyFont;
    const fontSize = config.fontSize || bodyFontSize;
    const width = config.width ?? contentWidth;
    const currentLineGap = config.lineGap ?? lineGap;
    doc.font(font).fontSize(fontSize);
    const height = doc.heightOfString(textValue, {
      width,
      lineGap: currentLineGap,
      paragraphGap: config.paragraphGap || 0,
    });
    if (!Number.isFinite(config.y)) ensureSpace(height + (config.reserve || 2));
    const x = config.x ?? margin;
    const y = Number.isFinite(config.y) ? config.y : doc.y;
    doc.fillColor(config.color || '#2D3748').text(textValue, x, y, {
      width,
      lineGap: currentLineGap,
      paragraphGap: config.paragraphGap || 0,
      align: config.align || 'left',
      characterSpacing: config.characterSpacing || 0,
      continued: false,
    });
    doc.x = margin;
    return height;
  }

  function drawContactRow(items, config = {}) {
    if (!items.length) return;
    const font = config.font || bodyFont;
    const maxWidth = config.width ?? contentWidth;
    const startX = config.x ?? margin;
    const color = config.color || '#64748B';
    const sep = BULLET_SEP;

    // Auto-scale slightly so standard 5 contact items sit cleanly on 1 line like Live Preview
    let fontSize = config.fontSize || Math.max(7.2, bodyFontSize - 0.95);
    doc.font(font).fontSize(fontSize);
    const fullLineWidth = items.reduce((acc, item, i) =>
      acc + (i ? doc.widthOfString(sep) : 0) + doc.widthOfString(item.text), 0);
    if (fullLineWidth > maxWidth && fullLineWidth <= maxWidth * 1.16) {
      fontSize = Math.max(6.5, Number((fontSize * (maxWidth / fullLineWidth) * 0.98).toFixed(2)));
    }

    doc.font(font).fontSize(fontSize);
    const sepWidth = doc.widthOfString(sep);
    const rowHeight = fontSize + 2.2;

    const lines = [];
    let currentLine = [];
    let currentWidth = 0;

    for (const item of items) {
      const itemWidth = doc.widthOfString(item.text);
      const needed = currentLine.length ? sepWidth + itemWidth : itemWidth;
      if (currentLine.length && currentWidth + needed > maxWidth) {
        lines.push(currentLine);
        currentLine = [item];
        currentWidth = itemWidth;
      } else {
        currentLine.push(item);
        currentWidth += needed;
      }
    }
    if (currentLine.length) lines.push(currentLine);

    if (!Number.isFinite(config.y)) ensureSpace(lines.length * rowHeight + 4);
    let y = Number.isFinite(config.y) ? config.y : doc.y;

    for (const line of lines) {
      let x = startX;
      for (let i = 0; i < line.length; i += 1) {
        const item = line[i];
        if (i > 0) {
          doc.font(font).fontSize(fontSize).fillColor('#94A3B8')
            .text(sep, x, y, { lineBreak: false });
          x += sepWidth;
        }
        const itemWidth = doc.widthOfString(item.text);
        doc.font(font).fontSize(fontSize).fillColor(color)
          .text(item.text, x, y, {
            lineBreak: false,
            link: item.href || undefined,
          });
        x += itemWidth;
      }
      y += rowHeight;
    }

    doc.x = margin;
    doc.y = y;
  }

  function sectionTitle(title) {
    ensureSpace(28);
    if (doc.y > margin + 8) doc.y += sectionGap;
    const y = doc.y;
    const label = clean(title).toUpperCase();
    const size = compact ? 8.1 : 8.5;

    if (modern) {
      // Matches Live Preview Modern Engineering: small vertical left bar + uppercase bold title, no underline
      doc.save();
      doc.rect(margin, y - 0.5, 2.2, size + 2).fill(accent);
      doc.restore();
      writeText(label, {
        x: margin + 7,
        y,
        width: contentWidth - 7,
        font: boldFont,
        fontSize: size,
        color: accent,
        characterSpacing: 0.65,
        lineGap: 1,
      });
      doc.y = y + size + 5;
    } else if (accentBanner) {
      doc.save();
      doc.rect(margin, y - 0.5, 2.5, size + 2).fill(accent);
      doc.restore();
      writeText(label, {
        x: margin + 7.5,
        y,
        width: contentWidth - 7.5,
        font: boldFont,
        fontSize: size,
        color: accent,
        characterSpacing: 0.65,
        lineGap: 1,
      });
      const ruleY = y + size + 3;
      doc.moveTo(margin, ruleY).lineTo(A4_WIDTH - margin, ruleY)
        .lineWidth(0.6).strokeColor(accent).stroke();
      doc.y = ruleY + 4;
    } else if (executive) {
      writeText(label, {
        x: margin,
        y,
        width: contentWidth,
        font: boldFont,
        fontSize: size,
        color: '#1E293B',
        characterSpacing: 0.75,
        lineGap: 1,
      });
      const ruleY = y + size + 3;
      doc.moveTo(margin, ruleY).lineTo(A4_WIDTH - margin, ruleY)
        .lineWidth(0.5).strokeColor('#CBD5E1').stroke();
      doc.y = ruleY + 4.5;
    } else {
      writeText(label, {
        x: margin,
        y,
        width: contentWidth,
        font: boldFont,
        fontSize: size,
        color: classic ? '#1E293B' : accent,
        characterSpacing: 0.5,
        lineGap: 1,
      });
      const ruleY = y + size + 3;
      doc.moveTo(margin, ruleY).lineTo(A4_WIDTH - margin, ruleY)
        .lineWidth(0.7)
        .strokeColor(classic ? '#475569' : accent)
        .stroke();
      doc.y = ruleY + 4;
    }
    doc.x = margin;
  }

  function drawHeader() {
    const showPersonal = visibleSections.personalInfo !== false;
    const fullName = showPersonal ? clean(personal.fullName) : '';
    const roleTitle = clean(version.targetRole?.roleTitle);
    const contacts = showPersonal ? contactItems(personal) : [];
    const nameText = modern ? fullName.toUpperCase() : fullName;
    const nameFont = classic ? 'Times-Bold' : boldFont;
    const nameSize = executive ? 21 : (compact ? 16.5 : 18.8);

    if (accentBanner) {
      const startY = Math.max(16, margin * 0.75);
      const estimatedLines = contacts.length > 5 ? 2 : (contacts.length ? 1 : 0);
      const bannerHeight = Math.max(
        68,
        startY + (fullName || roleTitle ? 22 : 0) + (fullName && roleTitle ? 14 : 0) + (estimatedLines * 12) + 12,
      );
      doc.save();
      doc.rect(0, 0, A4_WIDTH, bannerHeight).fill(accent);
      doc.restore();

      doc.y = startY;
      const primary = nameText || roleTitle;
      if (primary) {
        writeText(primary, {
          x: margin,
          y: startY,
          width: contentWidth,
          font: nameFont,
          fontSize: fullName ? nameSize : 14,
          color: '#FFFFFF',
          lineGap: 1,
          reserve: 0,
        });
      }
      if (fullName && roleTitle) {
        doc.y += 2;
        writeText(roleTitle, {
          x: margin,
          width: contentWidth,
          font: boldFont,
          fontSize: 9.2,
          color: '#F1F5F9',
          lineGap: 1,
          reserve: 0,
        });
      }
      if (contacts.length) {
        doc.y += 3.5;
        drawContactRow(contacts, { x: margin, width: contentWidth, color: '#E2E8F0' });
      }
      doc.y = Math.max(doc.y + 8, bannerHeight + 10);
      doc.x = margin;
      return;
    }

    const primary = nameText || roleTitle;
    if (primary) {
      writeText(primary, {
        font: nameFont,
        fontSize: fullName ? nameSize : 14,
        color: '#172033',
        lineGap: 1,
        reserve: 3,
      });
    }

    if (fullName && roleTitle) {
      doc.y += 1.5;
      writeText(roleTitle, {
        font: boldFont,
        fontSize: compact ? 8.6 : 9.2,
        color: accent,
        lineGap: 1,
      });
    }

    if (contacts.length) {
      doc.y += 3.5;
      drawContactRow(contacts, { color: '#697386' });
    }

    doc.y += 4;
    const ruleColor = modern ? accent : (classic ? '#AEB6C2' : '#DFE3EA');
    doc.moveTo(margin, doc.y).lineTo(A4_WIDTH - margin, doc.y)
      .lineWidth(modern ? 1.5 : 0.75)
      .strokeColor(ruleColor)
      .stroke();
    doc.y += 5.5;
    doc.x = margin;
  }

  function entryHeading(title, dates = '', subtitle = '') {
    const titleText = clean(title);
    const dateText = clean(dates);
    const supportingText = clean(subtitle);
    if (!titleText && !dateText && !supportingText) return;

    const headingSize = bodyFontSize + 0.55;
    const dateSize = Math.max(7.2, bodyFontSize - 0.55);

    doc.font(bodyFont).fontSize(dateSize);
    const dateWidth = dateText ? Math.min(135, doc.widthOfString(dateText) + 6) : 0;
    const headingWidth = Math.max(120, contentWidth - (dateWidth ? dateWidth + 10 : 0));

    doc.font(boldFont).fontSize(headingSize);
    const headingHeight = titleText
      ? doc.heightOfString(titleText, { width: headingWidth, lineGap: 1.1 })
      : 0;
    const rowHeight = Math.max(headingHeight, dateText ? dateSize + 1.5 : 0, headingSize + 1.5);

    ensureSpace(rowHeight + (supportingText ? 12 : 3));
    const y = doc.y;

    if (titleText) {
      doc.font(boldFont).fontSize(headingSize).fillColor('#0F172A')
        .text(titleText, margin, y, { width: headingWidth, lineGap: 1.1 });
    }
    const leftEndY = doc.y;

    if (dateText) {
      doc.font(bodyFont).fontSize(dateSize).fillColor('#64748B')
        .text(dateText, A4_WIDTH - margin - dateWidth, y + 0.6, {
          width: dateWidth,
          align: 'right',
          lineBreak: false,
        });
    }

    doc.x = margin;
    doc.y = Math.max(leftEndY, y + rowHeight) + 1;

    if (supportingText) {
      metadata(supportingText);
    }
  }

  function metadata(value, config = {}) {
    const line = clean(value);
    if (!line) return;
    writeText(line, {
      font: config.font || bodyFont,
      fontSize: config.fontSize || Math.max(7.3, bodyFontSize - 0.45),
      color: config.color || '#475569',
      lineGap: config.lineGap ?? 1.1,
    });
    doc.y += 1.4;
  }

  function bullet(value) {
    const line = clean(value);
    if (!line) return;
    const bulletColor = '#334155';
    const textX = margin + 11;
    const textWidth = contentWidth - 11;

    doc.font(bodyFont).fontSize(bodyFontSize);
    const textHeight = doc.heightOfString(line, { width: textWidth, lineGap });
    ensureSpace(Math.min(textHeight, bodyFontSize * 2.2) + 2);

    const startY = doc.y;
    doc.save();
    doc.rect(margin + 2.5, startY + bodyFontSize * 0.34, 2.2, 2.2).fill(bulletColor);
    doc.restore();

    doc.font(bodyFont).fontSize(bodyFontSize).fillColor('#2D3748')
      .text(line, textX, startY, {
        width: textWidth,
        lineGap,
        continued: false,
      });
    doc.x = margin;
    doc.y += 0.45;
  }

  function drawSummary() {
    if (visibleSections.summary === false || !clean(content.summary)) return;
    sectionTitle('Professional Summary');
    writeText(content.summary, { lineGap: lineGap + 0.3, color: '#2D3748' });
  }

  function drawExperience() {
    if (visibleSections.experience === false || !content.experience?.length) return;
    sectionTitle('Experience');
    content.experience.forEach((entry, idx) => {
      const dates = dateRange(entry.startDate, entry.endDate, entry.isCurrent);
      const subtitle = [entry.company, entry.location, entry.employmentType]
        .map(clean).filter(Boolean).join(DOT);
      entryHeading(entry.jobTitle, dates, subtitle);
      for (const item of entry.bullets || []) bullet(item);
      if (idx < content.experience.length - 1) doc.y += entryGap;
    });
  }

  function drawEducation() {
    if (visibleSections.education === false || !content.education?.length) return;
    sectionTitle('Education');
    content.education.forEach((entry, idx) => {
      const dates = dateRange(entry.startDate, entry.endDate, false);
      const institution = clean(entry.institution);
      const loc = clean(entry.location);
      const dedupedLoc = loc && institution.toLowerCase().includes(loc.toLowerCase()) ? '' : loc;
      const subtitle = [institution, entry.fieldOfStudy, dedupedLoc, entry.grade]
        .map(clean).filter(Boolean).join(DOT);
      entryHeading(entry.qualification, dates, subtitle);
      if (entry.details) writeText(entry.details, { lineGap, color: '#475569' });
      if (idx < content.education.length - 1) doc.y += entryGap;
    });
  }

  function drawSkills() {
    if (visibleSections.skills === false) return;
    const groups = groupSkills(content.skills || []);
    if (!groups.length) return;
    sectionTitle('Skills');
    for (const [category, names] of groups) {
      const label = `${category}: `;
      const skillsText = names.join(', ');
      doc.font(bodyFont).fontSize(bodyFontSize);
      const rowHeight = doc.heightOfString(`${label}${skillsText}`, { width: contentWidth, lineGap });
      ensureSpace(rowHeight + 2);
      const rowY = doc.y;
      doc.font(boldFont).fontSize(bodyFontSize).fillColor('#0F172A')
        .text(label, margin, rowY, { width: contentWidth, lineGap, continued: true });
      doc.font(bodyFont).fontSize(bodyFontSize).fillColor('#2D3748')
        .text(skillsText, { lineGap, continued: false });
      doc.x = margin;
      doc.y = Math.max(doc.y, rowY + rowHeight) + 1.5;
    }
  }

  function drawProjects() {
    if (visibleSections.projects === false || !content.projects?.length) return;
    sectionTitle('Projects');
    content.projects.forEach((project, idx) => {
      const dates = dateRange(project.startDate, project.endDate, false);
      const technologies = (project.technologies || []).map(clean).filter(Boolean);
      const role = isRedundantProjectLine(project.role, project.name, technologies) ? '' : clean(project.role);
      const description = isRedundantProjectLine(project.description, project.name, technologies)
        ? ''
        : clean(project.description);

      entryHeading(project.name, dates, role);
      if (description) {
        writeText(description, { lineGap, color: '#475569' });
        doc.y += 1.2;
      }
      const techLine = technologies.join(', ');
      const urlText = normalizeUrl(project.projectUrl);
      const metaParts = [techLine, urlText].filter(Boolean);
      if (metaParts.length) metadata(metaParts.join(DOT), { color: '#475569' });
      for (const item of project.bullets || []) bullet(item);
      if (idx < content.projects.length - 1) doc.y += entryGap;
    });
  }

  function drawCertifications() {
    if (visibleSections.certifications === false) return;
    const certifications = (content.certifications || []).filter((cert) => clean(cert?.name || cert?.title));
    if (!certifications.length) return;
    sectionTitle('Certifications');
    certifications.forEach((cert, idx) => {
      const credentialTitle = clean(cert.name || cert.title);
      const issuer = clean(cert.issuer || cert.organization);
      entryHeading(credentialTitle, formatResumeDate(cert.issueDate || cert.date), issuer);
      if (cert.description) writeText(cert.description, { lineGap, color: '#475569' });
      if (cert.url) metadata(normalizeUrl(cert.url));
      if (idx < certifications.length - 1) doc.y += entryGap * 0.8;
    });
  }

  function drawAchievements() {
    if (visibleSections.achievements === false) return;
    const achievements = (content.achievements || []).filter((item) => clean(item?.title));
    if (!achievements.length) return;
    sectionTitle('Achievements');
    achievements.forEach((item, idx) => {
      entryHeading(item.title, formatResumeDate(item.date), clean(item.issuer));
      if (item.description) writeText(item.description, { lineGap, color: '#475569' });
      if (item.url) metadata(normalizeUrl(item.url));
      if (idx < achievements.length - 1) doc.y += entryGap * 0.8;
    });
  }

  function drawCustomSections() {
    if (visibleSections.customSections === false || !content.customSections?.length) return;
    for (const customSection of content.customSections) {
      const title = clean(customSection.title);
      if (!title) continue;
      sectionTitle(title);
      (customSection.entries || []).forEach((entry, idx) => {
        entryHeading(entry.title, clean(entry.date), clean(entry.subtitle));
        if (entry.description) writeText(entry.description, { lineGap, color: '#475569' });
        if (entry.url) metadata(normalizeUrl(entry.url));
        for (const item of entry.bullets || []) bullet(item);
        if (idx < customSection.entries.length - 1) doc.y += entryGap * 0.85;
      });
    }
  }

  const renderers = {
    summary: drawSummary,
    experience: drawExperience,
    education: drawEducation,
    skills: drawSkills,
    projects: drawProjects,
    certifications: drawCertifications,
    achievements: drawAchievements,
    customSections: drawCustomSections,
  };

  return () => {
    drawHeader();
    for (const sectionId of sectionOrder) {
      const render = renderers[sectionId];
      if (render) render();
    }
  };
}

export async function renderResumePdf(version) {
  const content = version.content || {};
  const report = validateResumeContent(content);
  if (!report.exportAllowed) {
    throw new ResumeError(
      'Fix the highlighted date or contact errors before exporting this resume.',
      422,
      'RESUME_VALIDATION_BLOCKED',
      report,
    );
  }

  const PDFDocument = await loadPdfDocumentClass();
  const options = resolveLayout(version);
  const isDraft = Boolean(version.isDraft) || !version.versionNumber;
  const doc = new PDFDocument({
    size: 'A4',
    margins: {
      top: options.margin,
      bottom: options.margin,
      left: options.margin,
      right: options.margin,
    },
    bufferPages: true,
    compress: true,
    info: {
      Title: isDraft ? 'Resume Draft' : `Resume v${version.versionNumber}`,
      Author: clean(content.personalInfo?.fullName) || 'TalentBridge user',
      Subject: 'Resume',
      Creator: 'TalentBridge Resume Studio',
    },
  });

  const render = createResumeRenderer(doc, version, options);
  const buffer = await collectPdfBuffer(doc, (document) => {
    render();
    drawPageFooters(doc, options.margin, options.contentWidth, '#94A3B8', options.templateId);
  });

  const baseName = safeFilename(content.personalInfo?.fullName || version.targetRole?.roleTitle);
  const suffix = isDraft ? 'resume' : `resume-v${version.versionNumber}`;
  return {
    buffer,
    filename: `${baseName}-${suffix}.pdf`,
  };
}
export async function renderCoverLetterPdf(coverLetter = {}, options = {}) {
  const PDFDocument = await loadPdfDocumentClass();
  const margin = Number(options.margin) > 0 ? Number(options.margin) : 54;
  const contentWidth = Number(options.contentWidth) > 0 ? Number(options.contentWidth) : (A4_WIDTH - margin * 2);
  const templateId = String(options.templateId || "cover-letter").slice(0, 60);
  const applicantName = clean(coverLetter.applicantName || options.applicantName || "");
  const roleTitle = clean(coverLetter.roleTitle || options.roleTitle || "");
  const companyName = clean(coverLetter.companyName || options.companyName || "");
  const subjectText = clean(coverLetter.subject || "");

  const doc = new PDFDocument({
    size: "A4",
    margins: { top: margin, bottom: margin, left: margin, right: margin },
    bufferPages: true,
    compress: true,
    info: {
      Title: subjectText || "Cover Letter",
      Author: applicantName || "TalentBridge user",
      Subject: roleTitle ? `Application for ${roleTitle}` : "Cover Letter",
      Creator: "TalentBridge Resume Studio",
    },
  });

  const buffer = await collectPdfBuffer(doc, (document) => {
    const accent = ACCENTS[coverLetter.accent] || ACCENTS.navy;
    if (applicantName) {
      document.font("Helvetica-Bold").fontSize(19).fillColor("#17212F")
        .text(applicantName, margin, margin, { width: contentWidth, lineGap: 1.5 });
    }
    if (roleTitle) {
      document.moveDown(0.3);
      document.font("Helvetica-Bold").fontSize(10.5).fillColor(accent)
        .text(roleTitle, { width: contentWidth });
    }
    if (companyName) {
      document.moveDown(0.18);
      document.font("Helvetica").fontSize(9.5).fillColor("#5B6470")
        .text(companyName, { width: contentWidth });
    }
    if (subjectText) {
      document.moveDown(0.35);
      document.font("Helvetica-Bold").fontSize(10).fillColor("#334155")
        .text(`Subject: ${subjectText}`, { width: contentWidth });
    }
    document.moveDown(0.45);
    document.moveTo(margin, document.y).lineTo(A4_WIDTH - margin, document.y)
      .lineWidth(0.7).strokeColor("#D4DAE3").stroke();
    document.moveDown(1.4);
    const paragraphs = String(coverLetter.body || "").split(/\n{2,}/).map(clean).filter(Boolean);
    for (const paragraph of paragraphs) {
      const height = document.heightOfString(paragraph, { width: contentWidth, lineGap: 4.2 });
      if (document.y + Math.min(height, 80) > A4_HEIGHT - margin - FOOTER_RESERVE) document.addPage();
      document.font("Times-Roman").fontSize(11).fillColor("#26313F")
        .text(paragraph, { width: contentWidth, lineGap: 4.2, paragraphGap: 5, align: "left" });
      document.moveDown(0.7);
    }
    drawPageFooters(doc, margin, contentWidth, "#94A3B8", templateId);
  });

  return {
    buffer,
    filename: `${safeFilename(companyName || "application")}-cover-letter.pdf`,
  };
}
