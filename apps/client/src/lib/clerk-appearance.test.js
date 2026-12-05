import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  clerkAuthFormAppearance,
  clerkProviderAppearance,
  clerkUserButtonAppearance,
} from './clerk-appearance.js';

const clientSrcDir = fileURLToPath(new URL('..', import.meta.url));

function collectCssFiles(dir) {
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectCssFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.css')) {
      files.push(full);
    }
  }
  return files;
}

test('No client stylesheet targets Clerk internal .cl-* DOM selectors', () => {
  const cssFiles = collectCssFiles(clientSrcDir);
  assert.ok(cssFiles.length > 0, 'Expected client CSS files to exist');

  for (const file of cssFiles) {
    const css = fs.readFileSync(file, 'utf8');
    const matches = css.match(/\.cl-[a-zA-Z0-9_-]+/g);
    assert.equal(
      matches,
      null,
      `Found prohibited Clerk internal DOM selector(s) in ${path.relative(clientSrcDir, file)}: ${matches?.join(', ')}`,
    );
  }
});

test('Clerk appearance configuration uses supported variables and elements APIs', () => {
  assert.equal(clerkAuthFormAppearance.elements.rootBox.width, '100%');
  assert.equal(clerkUserButtonAppearance.elements.avatarBox.width, '32px');
  assert.equal(clerkUserButtonAppearance.elements.avatarBox.height, '32px');
  assert.ok(clerkProviderAppearance.variables.colorPrimary);
});
