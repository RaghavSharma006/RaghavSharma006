// Rotate the profile README to a different theme.
// Run from the repository root: node scripts/rotate-profile.mjs
// Reads the current theme from the first line of README.md
// (<!-- theme: NAME -->), picks one of the other two themes at random,
// copies that theme's README over README.md and commits it.
// A theme can never be picked twice in a row: the pick set always
// excludes the current theme. If the marker is missing or unknown,
// the current theme is "none" and any of the three can be picked.
import { copyFileSync, readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';

const THEMES = ['asteroid', 'flower', 'singularity'];
const MARKER = /^<!-- theme: (asteroid|flower|singularity) -->$/;

function currentTheme() {
  let firstLine = '';
  try {
    firstLine = readFileSync('README.md', 'utf8').split('\n')[0] ?? '';
  } catch {
    return 'none';
  }
  const match = firstLine.match(MARKER);
  return match ? match[1] : 'none';
}

function pickNext(current) {
  const others = THEMES.filter((theme) => theme !== current);
  return others[Math.floor(Math.random() * others.length)];
}

const current = currentTheme();
const next = pickNext(current);
const source = `themes/${next}/README.md`;

try {
  copyFileSync(source, 'README.md');
} catch {
  console.error(`rotate-profile: ${source} is missing, aborting with no changes`);
  process.exit(1);
}

console.log(`rotate-profile: ${current} -> ${next}`);

execSync('git add README.md', { stdio: 'inherit' });

try {
  execSync('git diff --cached --quiet', { stdio: 'inherit' });
  process.exit(0);
} catch {
  // Staged changes exist, fall through to commit.
}

execSync(`git commit -m "chore: rotate profile theme to ${next}"`, { stdio: 'inherit' });
execSync('git pull --rebase', { stdio: 'inherit' });
execSync('git push', { stdio: 'inherit' });
