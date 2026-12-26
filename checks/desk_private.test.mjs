/**
 * Market_Desk is private: it runs on the owner's PC and its data may not reach the public page.
 * This check reads the code, and the build of Market_Web when there is one.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');
const files = folder => fs.readdirSync(path.join(ROOT, folder), { recursive: true, withFileTypes: true }).filter(item => item.isFile()).map(item => path.relative(ROOT, path.join(item.parentPath, item.name)).replaceAll('\\', '/')).filter(file => !file.includes('/dist/'));

test('nothing in Market_Web or in the shared files leads to Market_Desk', () => {
  // Tests may name these files. They are in no build.
  const callers = [...files('web'), ...files('shared')].filter(file => /(?<!\.test)\.jsx?$/.test(file)).filter(file => /['"][^'"]*\bdesk\//.test(read(file)));
  assert.deepEqual(callers, []);
});

test('the build of Market_Web holds none of it', { skip: !fs.existsSync(path.join(ROOT, 'web/dist/index.html')) && 'no build here' }, () => {
  const signs = /\/api\/mb\/v1|X-Market-B|127\.0\.0\.1:4310|api\.upstox\.com|react-grid-layout|tv-lightweight-charts/;
  const built = fs.readdirSync(path.join(ROOT, 'web/dist'), { recursive: true }).filter(file => /\.(?:js|css|html|json|webmanifest)$/.test(file));
  assert.ok(built.length > 10); assert.deepEqual(built.filter(file => signs.test(read(path.join('web/dist', file)))), []);
});

test('the program listens to this PC only, and no token is in the repository', () => {
  assert.match(read('desk/server/config.mjs'), /export const HOST = '127\.0\.0\.1'/);
  assert.match(read('desk/server/server.mjs'), /\.listen\(port, HOST/);
  const texts = ['web', 'desk', 'shared'].flatMap(files).filter(file => /\.(?:m?jsx?|json|md|txt)$/.test(file)).map(file => [file, read(file)]);
  assert.deepEqual(texts.filter(([, text]) => /eyJ[\w-]{20,}\./.test(text)).map(([file]) => file), [], 'a real token looks like this');
});

test('the page of Market_Desk never asks an outside address itself', () => {
  for (const file of files('desk/page').filter(name => /\.(?:jsx?|css|html)$/.test(name))) for (const [url] of read(file).matchAll(/https?:\/\/[^\s'"`)]+/g)) assert.fail(`${file} names ${url}`);
});
