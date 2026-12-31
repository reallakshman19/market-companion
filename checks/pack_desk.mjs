/**
 * Market_Desk as one ZIP that starts without this repository: the program, its page already built, and nothing else.
 *   node checks/pack_desk.mjs <folder>     writes the ZIP and its label there. Needs desk/dist, see desk:build
 * The ZIP goes to the private releases of this repository. Only the label (a number and a date) is published, so that a copy can see that it is old.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { DESK_FILE, DESK_LABEL } from '../shared/config/publicStore.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const FOLDER = 'Market-Desk';
const STARTS = ['desk/server/index.mjs', 'desk/server/check.mjs', 'desk/prepare.mjs'];
/** A change in one of these makes a new version. Changes elsewhere in the app don't, so nobody has to download it again for them. */
const ENGINE = ['manifest.json','qwen.json','prepare_cpu.py','inference.py','weights.py','embedding.py','requirements.txt'].map(n=>'engine/thesis/'+n);
const SOURCES = [...ENGINE, 'setup_ai.bat', 'desk', 'run_ai.bat', 'run_evidence.bat', 'run_market_desk.bat', 'shared', 'web', 'db-jobs/public/jobs/words', 'checks/pack_desk.mjs', 'vite.config.js', 'package.json', 'package-lock.json'];
const posix = file => file.replaceAll('\\', '/');
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');

function filesIn(root, name) {
  const full = path.join(root, name), info = fs.statSync(full, { throwIfNoEntry: false });
  if (!info) return [];
  if (info.isFile()) return [posix(name)];
  return fs.readdirSync(full).sort().flatMap(item => filesIn(root, name + '/' + item));
}
export function versionOf(root = ROOT) {
  const hash = crypto.createHash('sha256');
  for (const file of SOURCES.flatMap(name => filesIn(root, name))) {
    if (/^(?:desk|web)\/dist\/|^desk\/test\/|^web\/public\/|\.test\.jsx?$|^desk\/packaged\.json$/.test(file)) continue;
    // Windows may check files out with other line ends.
    hash.update(file + '\n').update(fs.readFileSync(path.join(root, file), 'utf8').replaceAll('\r\n', '\n'));
  }
  return hash.digest('hex').slice(0, 16);
}

/** Code that the program shares with the page loads React, and the program opens the PDFs of mails itself, so these come along. Another library stops the packing. */
const LIBRARIES = new Set(['react', 'unpdf', 'saxes']);
/** The program's own files: everything its starting points lead to. */
export function programFiles(root = ROOT, starts = STARTS) {
  const found = new Set(), libraries = new Set(), open = [...starts];
  while (open.length) {
    const file = open.pop();
    if (found.has(file)) continue;
    found.add(file);
    const text = fs.readFileSync(path.join(root, file), 'utf8');
    const names = [...text.matchAll(/(?:^|[\s;}])(?:import|export)\s[^'"`;]*?from\s*['"]([^'"]+)['"]/g), ...text.matchAll(/(?:^|[\s;])import\s*['"]([^'"]+)['"]/g), ...text.matchAll(/\bimport\(\s*['"]([^'"]+)['"]\s*\)/g), ...text.matchAll(/new Worker\(new URL\(\s*['"]([^'"]+)['"]/g)].map(match => match[1]);
    for (const name of names) {
      if (name.startsWith('node:')) continue;
      if (LIBRARIES.has(name)) { libraries.add(name); continue; }
      if (!name.startsWith('.')) throw new Error(`${file} needs "${name}", which the download would not have`);
      open.push(path.posix.join(path.posix.dirname(file), name));
    }
  }
  if (libraries.has('saxes')) libraries.add('xmlchars');
  return [...[...found].sort(), ...[...libraries].flatMap(name => filesIn(root, 'node_modules/' + name)).filter(file => !/\.development\.js$|\.md$|\.d\.mts$/.test(file) || /\/cjs\/react\.development\.js$/.test(file))];
}

/** The licences of the libraries that are built into the page. */
function licences(root) {
  const { dependencies = {} } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')), parts = [];
  for (const name of [...Object.keys(dependencies), 'xmlchars'].sort()) {
    const folder = path.join(root, 'node_modules', name); if (!fs.existsSync(folder)) continue;
    const { version, license } = JSON.parse(fs.readFileSync(path.join(folder, 'package.json'), 'utf8'));
    const texts = fs.readdirSync(folder).filter(file => /^(?:licen[cs]e|notice)(?:\.|$)/i.test(file)).map(file => fs.readFileSync(path.join(folder, file), 'utf8').trim());
    parts.push([`${name} ${version}, ${license ?? 'see its site'}`, ...texts].join('\n\n'));
  }
  return parts.join('\n\n' + '-'.repeat(70) + '\n\n') + '\n';
}

/** A plain ZIP, as Windows Explorer opens it. */
export function zip(files, at = new Date()) {
  const time = (at.getUTCHours() << 11) | (at.getUTCMinutes() << 5) | (at.getUTCSeconds() >> 1), date = ((at.getUTCFullYear() - 1980) << 9) | ((at.getUTCMonth() + 1) << 5) | at.getUTCDate();
  const parts = [], list = []; let offset = 0;
  for (const [name, bytes] of files) {
    const title = Buffer.from(name), packed = zlib.deflateRawSync(bytes, { level: 9 }), smaller = packed.length < bytes.length, body = smaller ? packed : bytes;
    const about = Buffer.alloc(26);
    about.writeUInt16LE(20, 0); about.writeUInt16LE(0x0800, 2); about.writeUInt16LE(smaller ? 8 : 0, 4); about.writeUInt16LE(time, 6); about.writeUInt16LE(date, 8);
    about.writeUInt32LE(zlib.crc32(bytes), 10); about.writeUInt32LE(body.length, 14); about.writeUInt32LE(bytes.length, 18); about.writeUInt16LE(title.length, 22);
    parts.push(Buffer.from('PK\x03\x04', 'latin1'), about, title, body);
    const more = Buffer.alloc(14); more.writeUInt32LE(offset, 10);
    list.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), about, more, title);
    offset += 4 + about.length + title.length + body.length;
  }
  const index = Buffer.concat(list), end = Buffer.alloc(22);
  end.write('PK\x05\x06', 'latin1'); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(index.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, index, end]);
}

export function pack({ root = ROOT, out, now = new Date(), page = process.env.GITHUB_REPOSITORY ? `https://github.com/${process.env.GITHUB_REPOSITORY}/releases/latest` : null }) {
  if (!fs.existsSync(path.join(root, 'desk/dist/index.html'))) throw new Error('Build the page first: npm run desk:build');
  const id = versionOf(root), built = now.toISOString(), lines = text => Buffer.from(text.replace(/\r?\n/g, '\r\n'));
  const files = [
    ['START HERE.txt', lines(fs.readFileSync(path.join(root, 'desk/start-here.txt'), 'utf8'))],
    ...ENGINE.map(file=>[file,fs.readFileSync(path.join(root,file))]),
    ['setup_ai.bat', lines(fs.readFileSync(path.join(root,'setup_ai.bat'),'utf8'))],
    ['run_ai.bat', lines(fs.readFileSync(path.join(root, 'run_ai.bat'), 'utf8'))],
    ...['package.json', 'esm/index.js', 'esm/wasm/wllama.wasm', 'LICENCE'].map(file => {
      const item = 'node_modules/@wllama/wllama/' + file;
      return [item, fs.readFileSync(path.join(root, item))];
    }),
    ['run_evidence.bat', lines(fs.readFileSync(path.join(root, 'run_evidence.bat'), 'utf8'))],
    ['run_market_desk.bat', lines(fs.readFileSync(path.join(root, 'run_market_desk.bat'), 'utf8'))],
    ['package.json', Buffer.from(JSON.stringify({ name: 'market-desk', private: true, type: 'module' }, null, 2) + '\n')],
    ['desk/packaged.json', Buffer.from(JSON.stringify({ id, built, page }) + '\n')],
    ['LICENCES.txt', lines(licences(root))],
    ...programFiles(root).map(file => [file, fs.readFileSync(path.join(root, file))]),
    ...filesIn(root, 'desk/dist').filter(file => !/\.(?:md|map)$|\/(?:\.nojekyll|\.built-from|vite\.svg)$/i.test(file)).map(file => [file, fs.readFileSync(path.join(root, file))]),
  ];
  const keys = files.filter(([, body]) => /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})\b|eyJ[\w-]{20,}\.eyJ/.test(body.toString('latin1')));
  if (keys.length) throw new Error('A key is in: ' + keys.map(([name]) => name).join(', '));
  const bytes = zip(files.map(([name, body]) => [FOLDER + '/' + name, body]), now), label = { id, built, file: DESK_FILE, bytes: bytes.length, sha256: sha(bytes) };
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, DESK_FILE), bytes);
  fs.writeFileSync(path.join(out, DESK_LABEL), JSON.stringify({ id, built }) + '\n');
  return { ...label, files: files.length };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!process.argv[2]) throw new Error('Say where the ZIP goes');
  const { file, bytes, files, id } = pack({ out: path.resolve(process.argv[2]) });
  console.log(`${file}: ${files} files, ${(bytes / 1048576).toFixed(1)} MB, version ${id}`);
}
