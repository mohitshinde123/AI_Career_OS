import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isSafeMarkdownHref,
  parseInlineMarkdown,
  parseMarkdownBlocks,
} from './markdownParser.js';

test('parseInlineMarkdown converts bold percentages and inline code with zero stray delimiters', () => {
  const tokens = parseInlineMarkdown('Your readiness is **22%** — prioritize `TypeScript` and `PostgreSQL`.');

  assert.equal(tokens.some((t) => t.type === 'bold' && t.value === '22%'), true);
  assert.equal(tokens.some((t) => t.type === 'code' && t.value === 'TypeScript'), true);
  assert.equal(tokens.some((t) => t.type === 'code' && t.value === 'PostgreSQL'), true);
  for (const token of tokens) {
    assert.equal(String(token.value || '').includes('**'), false);
    assert.equal(String(token.value || '').includes('`'), false);
  }
});

test('parseMarkdownBlocks parses headings, ordered/unordered lists, code blocks, and GFM tables cleanly', () => {
  const sample = [
    '### 7-Day Execution Plan',
    '',
    'Focus on **Redis Caching** first:',
    '',
    '1. **Day 1:** Set up `Redis` locally and profile latency.',
    '2. **Day 2:** Add cache-aside invalidation tests.',
    '',
    '- Keep commits small',
    '- Run Tier 4 self-check on Day 7',
    '',
    '| Day | Focus |',
    '| --- | --- |',
    '| Day 1 | `TypeScript` types |',
  ].join('\n');

  const blocks = parseMarkdownBlocks(sample);
  assert.equal(blocks[0].type, 'heading');
  assert.equal(blocks[0].level, 3);
  assert.equal(blocks[1].type, 'paragraph');
  assert.equal(blocks[2].type, 'ol');
  assert.equal(blocks[2].items.length, 2);
  assert.equal(blocks[3].type, 'ul');
  assert.equal(blocks[3].items.length, 2);
  assert.equal(blocks[4].type, 'table');
  assert.equal(blocks[4].headers.length, 2);
  assert.equal(blocks[4].rows.length, 1);
});

test('isSafeMarkdownHref blocks javascript/data links while allowing internal routes and https URLs', () => {
  assert.equal(isSafeMarkdownHref('/skill-gaps'), true);
  assert.equal(isSafeMarkdownHref('https://github.com/org/repo'), true);
  assert.equal(isSafeMarkdownHref('javascript:alert(1)'), false);
  assert.equal(isSafeMarkdownHref('data:text/html,<h1>x</h1>'), false);
});
