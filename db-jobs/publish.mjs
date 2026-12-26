/**
 * Puts the public parts into the public repository Market_DB. This file itself stays private.
 *   node db-jobs/publish.mjs programs    README, programs and timed jobs. The data there is left alone.
 *   node db-jobs/publish.mjs site        the built Market_Web, on the branch `site`, without a past
 *   node db-jobs/publish.mjs look        what the last runs over there did
 * The key comes from MARKET_DB_TOKEN. It is never part of a command, an address or a file.
 * Nothing goes out that names a private repository or its owner, and commits carry only the archive's own name.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MARKET_DB } from '../shared/config/publicStore.js';
import { problemIn } from './public/jobs/check.mjs';

const ROOT = path.resolve(import.meta.dirname, '..'), NAME = MARKET_DB.split('/')[1];
/** Names that may not appear in public, whatever repository this runs in. */
export const PRIVATE = /nwv-?7|reallaksh(?!man-web\b)\w*|market-companion|claude\.ai\/code|anthropic\.com|[\w.+-]+@(?!localhost\b)[\w-]+\.(?:com|in|org|net)\b/i;
const list = folder => fs.readdirSync(folder, { recursive: true, withFileTypes: true }).filter(item => item.isFile()).map(item => path.relative(folder, path.join(item.parentPath, item.name)).replaceAll('\\', '/')).sort();

/** Every reason not to publish these files. */
export function privateIn(folder, names = list(folder)) {
  return names.flatMap(name => {
    const found = PRIVATE.exec(name)?.[0] ?? (/\.(?:png|ico|woff2?)$/.test(name) ? null : PRIVATE.exec(fs.readFileSync(path.join(folder, name), 'utf8'))?.[0]);
    return found ? [`${name} holds "${found}"`] : /\.map$/.test(name) ? [`${name} is a source map`] : [];
  });
}

function openStore(url, key) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'archive-'));
  const git = (...args) => execFileSync('git', ['-c', 'credential.helper=', '-c', 'credential.helper=!f() { echo username=key; echo "password=$STORE_KEY"; }; f', '-c', `user.name=${NAME}`, '-c', `user.email=${NAME}@localhost`, '-c', 'commit.gpgsign=false', ...args],
    { cwd: dir, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, STORE_KEY: key, GIT_TERMINAL_PROMPT: '0' } });
  git('init', '-q', '-b', 'main'); git('config', 'core.autocrlf', 'false'); git('remote', 'add', 'origin', url);
  return {
    dir, git, close: () => fs.rmSync(dir, { recursive: true, force: true }),
    /** False when the branch isn't there yet. */
    fetch(branch) { if (!git('ls-remote', 'origin', `refs/heads/${branch}`)) return false; git('fetch', '-q', '--depth', '1', 'origin', branch); return true; },
  };
}

/** README, programs and timed jobs become exactly those of db-jobs/public. The first official releases go in when there are none. */
export function publishPrograms(url, key, { from = path.join(ROOT, 'db-jobs/public'), seed = path.join(ROOT, 'db-jobs/seed') } = {}) {
  const names = list(from), wrong = [...privateIn(from, names), ...names.map(name => [name, problemIn(name, fs.readFileSync(path.join(from, name), 'utf8'))]).filter(([, problem]) => problem).map(row => row.join(' '))];
  if (wrong.length) throw new Error('Not published: ' + wrong.join('; '));
  for (let turn = 1; ; turn += 1) {
    const store = openStore(url, key);
    try {
      if (store.fetch('main')) store.git('checkout', '-q', '-f', '-B', 'main', 'FETCH_HEAD');
      for (const old of ['jobs', '.github', 'README.md']) fs.rmSync(path.join(store.dir, old), { recursive: true, force: true });
      fs.cpSync(from, store.dir, { recursive: true });
      for (const name of fs.existsSync(seed) ? list(seed) : []) {
        const target = path.join(store.dir, 'official', name), text = fs.readFileSync(path.join(seed, name), 'utf8'), problem = problemIn('official/' + name, text) ?? (PRIVATE.test(text) ? 'names something private' : null);
        if (problem) throw new Error(`Not published: ${name} ${problem}`);
        if (!fs.existsSync(target)) { fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, text); }
      }
      store.git('add', '-A');
      if (!store.git('status', '--porcelain').trim()) return 'Nothing new';
      store.git('commit', '-q', '-m', 'Update');
      store.git('push', '-q', 'origin', 'HEAD:refs/heads/main');
      return 'Published';
    } catch (error) { if (turn >= 4 || !/fetch first|non-fast-forward|cannot lock ref/i.test(error.stderr ?? '')) throw error; } finally { store.close(); }
  }
}

/** The branch holds exactly this folder, as one commit without a past. */
export function publishSite(url, key, folder = path.join(ROOT, 'web/dist')) {
  if (!fs.existsSync(path.join(folder, 'index.html'))) throw new Error('Build Market_Web first');
  const wrong = privateIn(folder); if (wrong.length) throw new Error('Not published: ' + wrong.join('; '));
  const store = openStore(url, key);
  try {
    const before = store.fetch('site') ? store.git('rev-parse', 'FETCH_HEAD^{tree}').trim() : null;
    fs.cpSync(folder, store.dir, { recursive: true }); fs.writeFileSync(path.join(store.dir, '.nojekyll'), '');
    store.git('add', '-A', '-f', '.'); const tree = store.git('write-tree').trim();
    if (tree === before) return 'Nothing new';
    store.git('push', '-q', '--force', 'origin', `${store.git('commit-tree', tree, '-m', 'Update').trim()}:refs/heads/site`);
    return 'Published';
  } finally { store.close(); }
}

async function look(key) {
  const ask = async place => { const reply = await fetch(`https://api.github.com/repos/${MARKET_DB}/${place}`, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': NAME, Authorization: 'Bearer ' + key } }); return reply.ok ? reply.json() : { problem: reply.status }; };
  const runs = await ask('actions/runs?per_page=8');
  for (const run of runs.workflow_runs ?? []) {
    console.log(run.created_at, run.name, run.event, run.status, run.conclusion ?? '');
    if (run.conclusion && run.conclusion !== 'success') for (const job of (await ask(`actions/runs/${run.id}/jobs`)).jobs ?? []) for (const step of job.steps ?? []) if (step.conclusion === 'failure') console.log('   failed:', job.name, '>', step.name);
  }
  if (runs.problem) console.log('The list of runs answered', runs.problem);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const key = process.env.MARKET_DB_TOKEN, url = `https://github.com/${MARKET_DB}.git`;
  if (!key) { console.error('::error::The secret MARKET_DB_TOKEN is missing'); process.exit(1); }
  try {
    const what = process.argv[2];
    if (what === 'programs') console.log(publishPrograms(url, key)); else if (what === 'site') console.log(publishSite(url, key)); else if (what === 'look') await look(key); else throw new Error('Say programs, site or look');
  } catch (error) { console.error('::error::' + String(error.stderr || error.message).replaceAll(key, '***').replace(/\s+/g, ' ').trim().slice(0, 400)); process.exit(1); }
}
