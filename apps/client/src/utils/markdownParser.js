/**
 * Pure, XSS-safe Markdown AST parser for Career Coach responses.
 * Zero browser/DOM dependencies so `node --test` can execute unit tests directly.
 *
 * Supports:
 * - Headings (#, ##, ###)
 * - Paragraphs
 * - Unordered lists (-, *) & Ordered lists (1., 2., ...)
 * - Blockquotes (> ...)
 * - Fenced code blocks (```lang ... ```)
 * - GFM pipe tables
 * - Inline tokens: **bold**, *italic*, `code`, [label](safe-url)
 */

const SAFE_LINK_PATTERN = /^(https?:\/\/|\/[a-zA-Z0-9/_?=&%#.-]*$)/;

export function isSafeMarkdownHref(href) {
  const cleaned = String(href || '').trim();
  if (!cleaned) return false;
  if (/^javascript:/i.test(cleaned) || /^data:/i.test(cleaned)) return false;
  return SAFE_LINK_PATTERN.test(cleaned);
}

/**
 * Parses inline markdown syntax into typed tokens.
 * Never leaves stray raw `**` or `` ` `` around valid spans.
 */
export function parseInlineMarkdown(text) {
  const source = String(text || '');
  if (!source) return [];

  const tokens = [];
  // Matches: `code` | ***bolditalic*** | **bold** | __bold__ | *italic* | [label](url)
  const pattern =
    /(`[^`\n]+`|\*\*\*[^*\n]+?\*\*\*|\*\*[^*\n]+?\*\*|__[^_\n]+?__|(?<!\*)\*[^*\n]+?\*(?!\*)|\[([^\]\n]+)\]\(([^)\s]+)\))/g;

  let lastIndex = 0;
  let match;

  while ((match = pattern.exec(source)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'text', value: source.slice(lastIndex, match.index) });
    }

    const raw = match[0];
    if (raw.startsWith('`') && raw.endsWith('`')) {
      tokens.push({ type: 'code', value: raw.slice(1, -1) });
    } else if (raw.startsWith('***') && raw.endsWith('***')) {
      tokens.push({ type: 'bold_italic', value: raw.slice(3, -3) });
    } else if (
      (raw.startsWith('**') && raw.endsWith('**'))
      || (raw.startsWith('__') && raw.endsWith('__'))
    ) {
      tokens.push({ type: 'bold', value: raw.slice(2, -2) });
    } else if (raw.startsWith('*') && raw.endsWith('*')) {
      tokens.push({ type: 'italic', value: raw.slice(1, -1) });
    } else if (raw.startsWith('[')) {
      const label = match[2] || '';
      const href = match[3] || '';
      if (isSafeMarkdownHref(href)) {
        tokens.push({ type: 'link', label, href });
      } else {
        tokens.push({ type: 'text', value: label });
      }
    } else {
      tokens.push({ type: 'text', value: raw });
    }

    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < source.length) {
    tokens.push({ type: 'text', value: source.slice(lastIndex) });
  }

  return tokens;
}

function isTableSeparatorLine(line) {
  const trimmed = line.trim();
  if (!trimmed.includes('|')) return false;
  const cells = trimmed.replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
  return cells.length >= 2 && cells.every((cell) => /^:?-{2,}:?$/.test(cell));
}

function splitTableRow(line) {
  return line
    .trim()
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((cell) => cell.trim());
}

/**
 * Parses a markdown string into block-level AST nodes.
 */
export function parseMarkdownBlocks(markdownText) {
  const normalized = String(markdownText || '').replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const lines = normalized.split('\n');
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const language = trimmed.slice(3).trim().toLowerCase();
      const codeLines = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length && lines[i].trim().startsWith('```')) {
        i += 1;
      }
      blocks.push({
        type: 'code_block',
        language,
        code: codeLines.join('\n'),
      });
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i += 1;
      continue;
    }

    // Headings (#, ##, ###)
    const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      blocks.push({
        type: 'heading',
        level: headingMatch[1].length,
        tokens: parseInlineMarkdown(headingMatch[2].trim()),
      });
      i += 1;
      continue;
    }

    // GFM Table
    if (
      trimmed.includes('|')
      && i + 1 < lines.length
      && isTableSeparatorLine(lines[i + 1])
    ) {
      const headers = splitTableRow(lines[i]).map((cell) => parseInlineMarkdown(cell));
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
        rows.push(splitTableRow(lines[i]).map((cell) => parseInlineMarkdown(cell)));
        i += 1;
      }
      blocks.push({ type: 'table', headers, rows });
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push({
        type: 'blockquote',
        tokens: parseInlineMarkdown(quoteLines.join(' ')),
      });
      continue;
    }

    // Unordered list (- or * or •)
    if (/^[-*•]\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(parseInlineMarkdown(lines[i].trim().replace(/^[-*•]\s+/, '')));
        i += 1;
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    // Ordered list (1. 2. ...)
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) {
        items.push(parseInlineMarkdown(lines[i].trim().replace(/^\d+[.)]\s+/, '')));
        i += 1;
      }
      blocks.push({ type: 'ol', items });
      continue;
    }

    // Paragraph (collect consecutive plain lines)
    const paraLines = [];
    while (
      i < lines.length
      && lines[i].trim()
      && !lines[i].trim().startsWith('```')
      && !/^#{1,3}\s+/.test(lines[i].trim())
      && !/^[-*•]\s+/.test(lines[i].trim())
      && !/^\d+[.)]\s+/.test(lines[i].trim())
      && !lines[i].trim().startsWith('>')
      && !/^(-{3,}|\*{3,}|_{3,})$/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim());
      i += 1;
    }
    blocks.push({
      type: 'paragraph',
      tokens: parseInlineMarkdown(paraLines.join('\n')),
    });
  }

  return blocks;
}
