import { readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const serverDir = path.resolve(__dirname, '..');
const repoRoot = path.resolve(serverDir, '../..');

const includeClient = process.argv.includes('--all');
const includeIntegration = process.argv.includes('--integration');
const IGNORED_DIRS = new Set(['node_modules', 'dist', 'build', '.git', 'coverage']);
const INTEGRATION_DIR = path.join(serverDir, 'test', 'integration');

function collectTestFiles(dirPath, acc = []) {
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
      if (!includeIntegration && path.resolve(fullPath) === path.resolve(INTEGRATION_DIR)) {
        continue;
      }
      collectTestFiles(fullPath, acc);
    } else if (
      entry.isFile()
      && (entry.name.endsWith('.test.js') || entry.name.endsWith('.test.mjs'))
      && (includeIntegration || !entry.name.endsWith('.integration.test.js'))
    ) {
      acc.push(fullPath);
    }
  }
  return acc;
}

const searchRoots = [
  path.join(serverDir, 'test'),
  path.join(serverDir, 'src'),
];

if (includeClient) {
  searchRoots.push(path.join(repoRoot, 'apps', 'client', 'src'));
}

const testFiles = searchRoots
  .filter((dir) => {
    try {
      return statSync(dir).isDirectory();
    } catch {
      return false;
    }
  })
  .flatMap((dir) => collectTestFiles(dir))
  .sort();

if (testFiles.length === 0) {
  console.error('[run-hermetic-tests] No hermetic test files found.');
  process.exit(1);
}

const suites = [includeClient ? 'server + client' : 'server'];
if (includeIntegration) {
  suites.push('DB integration');
}
console.log(`[run-hermetic-tests] Executing ${testFiles.length} test files (${suites.join(' + ')})...`);

const result = spawnSync(process.execPath, ['--experimental-test-module-mocks', '--test', ...testFiles], {
  cwd: repoRoot,
  stdio: 'inherit',
  env: process.env,
});

process.exit(result.status ?? 1);
