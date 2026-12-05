import { readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const serverDir = path.resolve(__dirname, '..');
const repoRoot = path.resolve(serverDir, '../..');

const TARGET_DIRS = [
  path.join(serverDir, 'src'),
  path.join(serverDir, 'test'),
  path.join(serverDir, 'scripts'),
  path.join(repoRoot, 'packages', 'contracts', 'src'),
];

const IGNORED_DIRS = new Set(['node_modules', 'dist', 'build', '.git', 'coverage']);

function collectJavaScriptFiles(dirPath, acc = []) {
  let entries;
  try {
    entries = readdirSync(dirPath, { withFileTypes: true });
  } catch {
    return acc;
  }

  for (const entry of entries) {
    if (IGNORED_DIRS.has(entry.name)) {
      continue;
    }
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      collectJavaScriptFiles(fullPath, acc);
    } else if (entry.isFile() && (entry.name.endsWith('.js') || entry.name.endsWith('.mjs'))) {
      acc.push(fullPath);
    }
  }
  return acc;
}

const files = TARGET_DIRS
  .filter((dir) => {
    try {
      return statSync(dir).isDirectory();
    } catch {
      return false;
    }
  })
  .flatMap((dir) => collectJavaScriptFiles(dir))
  .sort();

if (files.length === 0) {
  console.error('[check-syntax] No JavaScript files found to validate.');
  process.exit(1);
}

let failures = 0;

for (const file of files) {
  const result = spawnSync(process.execPath, ['--check', file], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (result.status !== 0) {
    failures += 1;
    const relativePath = path.relative(repoRoot, file);
    console.error(`[check-syntax] FAIL: ${relativePath}`);
    if (result.stderr) {
      console.error(result.stderr.trim());
    }
  }
}

if (failures > 0) {
  console.error(`[check-syntax] ${failures} of ${files.length} files failed syntax validation.`);
  process.exit(1);
}

console.log(`[check-syntax] OK: Validated ${files.length} JavaScript files across server & contracts.`);
