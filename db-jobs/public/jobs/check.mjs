/** Looks at every file before it is published. Anything that isn't a headline with its link, a count or an official figure stops the run. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PLACES = [/^(?:README|LICENSE)(?:\.md)?$/, /^coverage\.csv$/, /^news\/\d{4}\/\d{4}-\d{2}-\d{2}\.jsonl$/, /^news\/latest\.json$/, /^official\/(?:releases-\d{4}\.jsonl|latest\.json|policy-rates\.csv|inflation\.csv)$/, /^companies\/[\w-]+\.md$/, /^funds\/[\w-]+\.md$/, /^mood\/(?:market|sectors|companies-\d{4}-\d{2})\.csv$/, /^jobs\/[\w./-]+\.(?:m?js|json|sh)$/, /^\.github\/workflows\/[\w-]+\.yml$/];
const STORY = { id: /^n[0-9a-f]{10}$/, at: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}\+05:30$/, title: /^[^<>\p{Cc}]{10,240}$/u, site: /^[a-z0-9.-]{4,60}$/, url: /^https:\/\/[^\s"<>]{8,500}$/ };
const RELEASE = { id: /^(?:pib|rbi)\d{3,10}$/, day: /^\d{4}-\d{2}-\d{2}$/, office: /^(?:Ministry of [A-Z][A-Za-z ]+|Reserve Bank of India)$/, title: /^[^<>\p{Cc}]{5,500}$/u, url: /^https:\/\/(?:www\.)?(?:pib\.gov\.in|rbi\.org\.in)\/[^\s"<>]+$/ };
const lists = { companies: 'string', funds: 'string', topics: 'string', events: 'string' };
const PERSONAL = /[\w.+-]+@(?!localhost)[\w-]+\.[a-z]{2,}|\b[A-Z]{5}\d{4}[A-Z]\b|(?<![\w/.-])(?:\+91[ -]?)?[6-9]\d{9}(?![\w/.-])/;

function rowProblem(row, shape, more = {}) {
  for (const [key, pattern] of Object.entries(shape)) if (typeof row[key] !== 'string' || !pattern.test(row[key])) return `${key} is not as it should be`;
  for (const [key, value] of Object.entries(row)) {
    if (key in shape) continue;
    if (key in more ? !(Array.isArray(value) && value.length && value.every(item => typeof item === 'string' && item.length < 40)) : !(shape === STORY && ['tone', 'article_tone'].includes(key) && Number.isFinite(value))) return `${key} doesn't belong here`;
  }
  return shape === STORY && !(Number.isInteger(row.tone) && Math.abs(row.tone) <= 3) ? 'tone is not as it should be' : null;
}
/** What is wrong with one line of the news, or null. The programs ask this before they keep a line, so one odd headline never holds up the rest. */
export const storyProblem = row => rowProblem(row, STORY, lists) ?? (PERSONAL.test(row.title) ? 'holds something personal' : null);
/** What is wrong with a file, or null. */
export function problemIn(name, text) {
  if (!PLACES.some(place => place.test(name))) return 'has no place here';
  if (text.length > 20 * 1024 * 1024) return 'is too large';
  if (name.startsWith('jobs/') || name.startsWith('.github/')) return null;
  const story = /^news\/\d{4}\//.test(name), release = /^official\/releases/.test(name);
  if (story || release) {
    const ids = new Set();
    for (const [index, line] of text.split('\n').entries()) {
      if (!line) continue;
      let row; try { row = JSON.parse(line); } catch { return `line ${index + 1} can't be read`; }
      const problem = rowProblem(row, story ? STORY : RELEASE, story ? lists : {}) ?? (ids.has(row.id) ? 'is there twice' : story && row.at.slice(0, 10) !== name.slice(-16, -6) ? 'belongs to another day' : PERSONAL.test(row.title) ? 'holds something personal' : null);
      if (problem) return `line ${index + 1}: ${problem}`;
      ids.add(row.id);
    }
  }
  return null;
}
export function checkFolder(root) {
  const names = fs.readdirSync(root, { recursive: true, withFileTypes: true }).filter(item => item.isFile()).map(item => path.relative(root, path.join(item.parentPath, item.name)).replaceAll('\\', '/')).filter(name => !name.startsWith('.git/'));
  return names.map(name => [name, problemIn(name, fs.readFileSync(path.join(root, name), 'utf8'))]).filter(([, problem]) => problem);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const problems = checkFolder(process.argv[2] ?? '.');
  for (const [name, problem] of problems) console.error(`${name} ${problem}`);
  if (problems.length) process.exit(1);
  console.log('Every file is as it should be');
}
