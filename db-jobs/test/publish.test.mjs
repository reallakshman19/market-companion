/** Publishing, against a repository on this disk. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { privateIn, publishPrograms, publishSite } from '../publish.mjs';

const PUBLIC = path.resolve(import.meta.dirname, '../public');
const folder = t => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'publish-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true })); return dir; };
const git = (dir, ...args) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8' }).trim();

test('nothing in the public folder names a private repository or its owner', () => assert.deepEqual(privateIn(PUBLIC), []));

test('the programs are renewed, the data stays, and commits carry only the archive\'s name', t => {
  const store = folder(t); git(store, 'init', '-q', '--bare', '-b', 'main');
  assert.equal(publishPrograms(store, 'made-up-key'), 'Published'); assert.equal(publishPrograms(store, 'made-up-key'), 'Nothing new');
  const names = git(store, 'ls-tree', '-r', '--name-only', 'main').split('\n'); assert.ok(names.includes('jobs/collect.mjs') && names.includes('.github/workflows/collect.yml') && names.includes('official/releases-2026.jsonl')); assert.ok(!names.some(name => /publish|seed|test/.test(name)));
  assert.equal(git(store, 'log', '--format=%an %ae %cn %ce %B', 'main'), 'Market_DB Market_DB@localhost Market_DB Market_DB@localhost Update');
  // A file of the archive's own job must survive the next renewal, and a program that is gone here goes there too.
  const copy = folder(t); git(copy, 'clone', '-q', store, '.'); fs.mkdirSync(path.join(copy, 'news/2026'), { recursive: true }); fs.writeFileSync(path.join(copy, 'news/2026/2026-12-24.jsonl'), '{}\n'); fs.writeFileSync(path.join(copy, 'jobs/old.mjs'), ''); fs.writeFileSync(path.join(copy, 'official/releases-2026.jsonl'), 'newer\n');
  git(copy, 'add', '-A'); git(copy, '-c', 'user.name=x', '-c', 'user.email=x@localhost', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'x'); git(copy, 'push', '-q'); assert.equal(publishPrograms(store, 'made-up-key'), 'Published');
  const after = git(store, 'ls-tree', '-r', '--name-only', 'main').split('\n'); assert.ok(after.includes('news/2026/2026-12-24.jsonl') && !after.includes('jobs/old.mjs')); assert.equal(git(store, 'show', 'main:official/releases-2026.jsonl'), 'newer');
});

test('the page goes out whole and without a past, and a private name stops it', t => {
  const store = folder(t), site = folder(t); git(store, 'init', '-q', '--bare', '-b', 'main'); fs.writeFileSync(path.join(site, 'index.html'), '<p>one'); fs.mkdirSync(path.join(site, 'assets')); fs.writeFileSync(path.join(site, 'assets/a.js'), '1');
  assert.equal(publishSite(store, 'k', site), 'Published'); assert.equal(publishSite(store, 'k', site), 'Nothing new'); fs.rmSync(path.join(site, 'assets/a.js')); fs.writeFileSync(path.join(site, 'index.html'), '<p>two'); assert.equal(publishSite(store, 'k', site), 'Published');
  assert.deepEqual(git(store, 'ls-tree', '-r', '--name-only', 'site').split('\n'), ['.nojekyll', 'index.html']); assert.equal(git(store, 'rev-list', '--count', 'site'), '1');
  for (const words of ['NWv-7', 'see market-companion', 'by someone@example.com', 'reallakshman19']) { fs.writeFileSync(path.join(site, 'index.html'), words); assert.throws(() => publishSite(store, 'k', site), /Not published/, words); }
  fs.writeFileSync(path.join(site, 'index.html'), 'https://raw.githubusercontent.com/reallakshman-web/Market_DB/main/a'); assert.equal(publishSite(store, 'k', site), 'Published');
});

test('the archive saves its data under its own name, also while a folder is still missing', t => {
  const store = folder(t), copy = folder(t); git(store, 'init', '-q', '--bare', '-b', 'main'); publishPrograms(store, 'made-up-key', { seed: 'none' }); git(copy, 'clone', '-q', store, '.');
  const save = () => execFileSync('bash', ['jobs/save.sh'], { cwd: copy, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  fs.mkdirSync(path.join(copy, 'news/2026'), { recursive: true }); fs.writeFileSync(path.join(copy, 'news/2026/2026-12-24.jsonl'), '{}\n'); fs.writeFileSync(path.join(copy, 'stray.txt'), 'x'); save();
  const names = git(store, 'ls-tree', '-r', '--name-only', 'main').split('\n'); assert.ok(names.includes('news/2026/2026-12-24.jsonl') && !names.includes('stray.txt')); assert.equal(git(store, 'log', '-1', '--format=%an %ae', 'main'), 'Market_DB Market_DB@localhost'); assert.match(save(), /Nothing new/);
});
