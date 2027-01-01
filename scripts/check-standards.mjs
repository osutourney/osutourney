// Checks the rules of docs/standards.md that a machine can check. The same file lives in every
// repository; what differs is in scripts/standards.json. No dependencies of its own.
//
//   node scripts/check-standards.mjs              commits, versions, tags, language, styling and lint
//   node scripts/check-standards.mjs --no-lint    the same without installing ESLint
//   node scripts/check-standards.mjs --message F  one commit message (the commit-msg hook)
//
// BASE sets where the new commits start (default origin/main).
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const HEADER = /^(feat|add|fix|refactor|delete|docs|test|chore)(\([a-z0-9._/,-]+\))?!?: (?![A-Z][a-z])\S/;
const HEADER_LIMIT = 72;
const TOOL_TRAILER = /^co-authored-by:|claude\.ai\/code|^claude-session:|generated with \[/im;
const TOOL_AUTHOR = /claude|anthropic|copilot|cursor ?agent|codex/i;
const VERSION = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;

const SOURCE = /\.(tsx?|jsx?|mjs|cjs|astro|vue|css|go|rs|sh|ya?ml|toml|sql)$|(^|\/)Dockerfile$/;
const COMMENT = /(^\s*(\/\/|\/\*|\*|#|<!--))|\s\/\/\s|\{\/\*/;
const TRANSLATIONS = /(^|\/)(es|locales|legal)\/|[.-]es\.\w+$|(^|\/)es\.ts$|(^|\/)CHANGELOG\.md$/;
const SPANISH = /(?<![\p{L}\w-])(que|para|los|las|una|del|por|cuando|porque|como|cada|este|esta|pero|también|más|según|desde)(?![\p{L}\w-])/giu;

const config = existsSync('scripts/standards.json') ? JSON.parse(readFileSync('scripts/standards.json', 'utf8')) : {};
const failures = [];
const fail = (rule, detail) => failures.push(`${rule}: ${detail}`);

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).trim();
const gitOk = (...args) => spawnSync('git', args, { stdio: 'ignore' }).status === 0;
const tracked = (...specs) => git('ls-files', '-z', '--', ...specs).split('\0').filter(Boolean);
const read = (file) => (existsSync(file) ? readFileSync(file, 'utf8') : '');

function checkMessage(label, message) {
  const header = message.split('\n')[0];
  if (/^(fixup|squash)! /.test(header)) return fail('commit', `${label} is a fixup that was never folded`);
  if (!HEADER.test(header)) fail('commit', `${label} is not "type(scope): description": ${header}`);
  const length = header.replace(/ \(#\d+\)$/, '').length;
  if (length > HEADER_LIMIT) fail('commit', `${label} header has ${length} characters (max ${HEADER_LIMIT})`);
  if (TOOL_TRAILER.test(message)) fail('commit', `${label} carries a tool trailer or session link`);
}

function checkCommits() {
  const base = process.env.BASE || 'origin/main';
  if (!gitOk('cat-file', '-e', `${base}^{commit}`)) {
    console.log(`commits: skipped, ${base} is not available`);
    return;
  }
  for (const hash of git('rev-list', `${base}..HEAD`).split('\n').filter(Boolean)) {
    const [parents, author, committer, message] = git('show', '-s', '--format=%P%x00%an <%ae>%x00%cn <%ce>%x00%B', hash).split('\0');
    const label = hash.slice(0, 7);
    if (parents.split(' ').length > 1) fail('commit', `${label} is a merge commit: rebase instead`);
    if (TOOL_AUTHOR.test(author) || TOOL_AUTHOR.test(committer)) fail('commit', `${label} is signed by a tool: ${author}`);
    checkMessage(label, message);
  }
}

function versionOf(file) {
  const text = read(file);
  if (file.endsWith('.json')) return JSON.parse(text).version;
  if (file.endsWith('.toml')) return text.match(/^version\s*=\s*"([^"]+)"/m)?.[1];
  return text.trim();
}

function checkVersions() {
  const specs = config.versionFiles ?? ['VERSION', 'package.json'];
  const versions = new Map();
  for (const file of tracked(...specs)) {
    const version = versionOf(file);
    if (version) versions.set(file, version);
  }
  const distinct = new Set(versions.values());
  if (distinct.size > 1) fail('version', [...versions].map(([file, version]) => `${file}=${version}`).join(', '));
  for (const version of distinct) {
    if (!VERSION.test(version)) fail('version', `${version} is not SemVer`);
  }
  const extra = new Set(config.extraTags ?? []);
  for (const tag of git('tag').split('\n').filter(Boolean)) {
    if (!extra.has(tag) && !/^v\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(tag)) fail('tag', `${tag} is not vX.Y.Z`);
  }
}

function checkLanguage() {
  for (const file of tracked()) {
    const isDoc = file.endsWith('.md');
    if (TRANSLATIONS.test(file) || file.endsWith('check-standards.mjs') || (!isDoc && !SOURCE.test(file))) continue;
    read(file).split('\n').forEach((line, index) => {
      const comment = isDoc ? { index: 0 } : COMMENT.exec(line);
      if (!comment) return;
      const words = new Set((line.slice(comment.index).match(SPANISH) ?? []).map((word) => word.toLowerCase()));
      if (words.size >= (isDoc ? 3 : 2)) fail('english', `${file}:${index + 1}`);
    });
  }
}

function checkStyling() {
  if (config.tailwind) return;
  for (const file of tracked('package.json', '*/package.json')) {
    if (/"(@tailwindcss\/[\w-]+|tailwindcss)"\s*:/.test(read(file))) fail('styling', `${file} depends on Tailwind`);
  }
}

function checkNode() {
  const major = read('.node-version').trim().split('.')[0];
  if (!major) return fail('node', '.node-version is missing');
  for (const file of tracked('.github/*.yml', '.github/*.yaml')) {
    if (/node-version:\s*['"]?\d/.test(read(file))) fail('node', `${file} hardcodes Node: use node-version-file: .node-version`);
  }
  for (const file of tracked('*Dockerfile*')) {
    for (const [, used] of read(file).matchAll(/^FROM node:(\d+)/gm)) {
      if (used !== major) fail('node', `${file} uses Node ${used}, .node-version says ${major}`);
    }
  }
}

const LINT_CONFIG = (ignores) => `import tseslint from 'typescript-eslint';
export default [
  { ignores: ${JSON.stringify(ignores)} },
  {
    files: ['**/*.{ts,tsx,js,jsx,mjs,cjs}'],
    languageOptions: { parser: tseslint.parser, parserOptions: { ecmaFeatures: { jsx: true } } },
    linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: 'off' },
    rules: {
      'no-else-return': ['error', { allowElseIf: false }],
      'no-nested-ternary': 'error',
      'no-lonely-if': 'error',
      'no-empty': ['error', { allowEmptyCatch: false }],
    },
  },
];
`;

function checkLint() {
  if (tracked('*.ts', '*.tsx', '*.js', '*.mjs').length === 0) return;
  const dir = mkdtempSync(join(tmpdir(), 'standards-'));
  const ignores = ['**/dist/**', '**/dist-*/**', '**/node_modules/**', '**/.next/**', '**/.astro/**', '**/target/**', '**/vendor/**',
    '**/wasm*/**', '**/*.d.ts', ...(config.lintIgnore ?? [])];
  writeFileSync(join(dir, 'eslint.config.mjs'), LINT_CONFIG(ignores));
  writeFileSync(join(dir, 'package.json'), '{"private":true}');
  const install = spawnSync('npm', ['install', '--prefix', dir, '--silent', '--no-audit', '--no-fund',
    'eslint@9', 'typescript-eslint@8', 'typescript@5'], { stdio: 'inherit' });
  if (install.status !== 0) return fail('lint', 'could not install ESLint');
  const lint = spawnSync(join(dir, 'node_modules/.bin/eslint'), ['-c', join(dir, 'eslint.config.mjs'), '.'], { stdio: 'inherit' });
  if (lint.status !== 0) fail('lint', 'see the ESLint report above');
}

const [flag, messageFile] = process.argv.slice(2);
if (flag === '--message') {
  checkMessage('message', read(messageFile).replace(/^#.*$/gm, '').trim());
} else {
  checkCommits();
  checkVersions();
  checkLanguage();
  checkStyling();
  checkNode();
  if (flag !== '--no-lint') checkLint();
}

for (const failure of failures) console.error(failure);
if (failures.length > 0) process.exit(1);
console.log('standards: ok');
