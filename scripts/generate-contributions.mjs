// Generate the Botanical (Garden) and Singularity contribution animations
// from the user's real GitHub contribution calendar.
// Vendored from CommitVerse (scripts/generate.mjs) — personal variant:
// only the two themes this profile uses, with per-theme canvas colours.
// Data: GitHub GraphQL when a token is available, otherwise the public
// contributions API (github-contributions-api.jogruber.de). No sample data
// is ever substituted: a failed fetch aborts without touching the SVGs.
//
// Usage (from the repository root):
//   node scripts/generate-contributions.mjs [--username NAME] [--data file.json]
//   GITHUB_TOKEN / CONTRIBUTION_TOKEN are honoured when present.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { renderSVG } from './commitverse-engine.mjs';

const { values: o } = parseArgs({
  options: {
    username: { type: 'string' },
    data: { type: 'string' },
    help: { type: 'boolean' },
  },
});
if (o.help) {
  console.log('node scripts/generate-contributions.mjs [--username NAME] [--data file.json]');
  process.exit(0);
}
const user = o.username || process.env.GITHUB_REPOSITORY_OWNER || 'RaghavSharma006';
const token = process.env.CONTRIBUTION_TOKEN || process.env.GITHUB_TOKEN;

async function load() {
  if (o.data) return JSON.parse(await readFile(o.data, 'utf8'));
  if (token) {
    try {
      const to = new Date(), from = new Date(to);
      from.setUTCDate(from.getUTCDate() - 364);
      const response = await fetch('https://api.github.com/graphql', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'User-Agent': 'profile-contributions' },
        signal: AbortSignal.timeout(20000),
        body: JSON.stringify({
          query: 'query($login:String!,$from:DateTime!,$to:DateTime!){user(login:$login){contributionsCollection(from:$from,to:$to){contributionCalendar{weeks{contributionDays{date contributionCount contributionLevel}}}}}}',
          variables: { login: user, from: from.toISOString(), to: to.toISOString() },
        }),
      });
      const result = await response.json();
      const calendar = result?.data?.user?.contributionsCollection?.contributionCalendar;
      if (response.ok && calendar?.weeks?.length) return calendar;
      throw Error(result?.errors?.[0]?.message || `GraphQL HTTP ${response.status}`);
    } catch (e) {
      console.warn(`GitHub GraphQL unavailable (${e.message}); trying public contributions API.`);
    }
  }
  const response = await fetch(`https://github-contributions-api.jogruber.de/v4/${encodeURIComponent(user)}?y=last`, {
    headers: { 'User-Agent': 'profile-contributions' },
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw Error(`Public contributions API returned HTTP ${response.status}. No SVGs were overwritten.`);
  const data = await response.json();
  if (!Array.isArray(data.contributions) || !data.contributions.length) throw Error('Public contribution calendar unavailable. No SVGs were overwritten.');
  return data;
}

const raw = await load();
const jobs = [
  {
    theme: 'garden',
    out: join('themes', 'flower', 'contributions.svg'),
    options: { theme: 'garden', username: user, mode: 'light', speed: 1, bg: '#faf6ef', ink: '#3a4436', muted: '#6b7a63' },
  },
  {
    theme: 'singularity',
    out: join('themes', 'singularity', 'contributions.svg'),
    options: { theme: 'singularity', username: user, mode: 'dark', speed: 1, bg: '#07060a', ink: '#e8ecf2', muted: '#8a94a6' },
  },
];
for (const job of jobs) {
  await mkdir(join('themes', job.theme === 'garden' ? 'flower' : 'singularity'), { recursive: true });
  await writeFile(job.out, renderSVG(raw, job.options));
  console.log(`Generated ${job.out}`);
}
