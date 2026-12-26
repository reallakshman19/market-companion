/** A stand-in for Google's sign-in, Drive and Sheets, as far as Market_Vault uses them. */
export const CLIENT = 'made-up.apps.googleusercontent.com', SECRET = 'made-up-secret-0123', REFRESH = 'made-up-refresh', MAIL_ACCESS = 'made-up-mail-access', ACCESS = 'made-up-access';
const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } });
const column = letters => [...letters].reduce((sum, letter) => sum * 26 + letter.charCodeAt(0) - 64, 0) - 1;

export function madeUpGoogle() {
  const files = [], asked = [], mails = []; let mailOff = false; let down = false, refused = false, loseNext = 0;
  const sheetOf = id => files.find(file => file.id === id && (!file.trashed || file.readable));
  const place = range => { const [, title, from, line, to] = /^'(.+)'!([A-Z]+)(\d+)(?::([A-Z]+)\d*)?$/.exec(range); return { title: title.replaceAll("''", "'"), from: column(from), line: Number(line), to: to ? column(to) : null }; };
  const trim = row => { const out = [...row]; while (out.length && (out.at(-1) === '' || out.at(-1) === undefined)) out.pop(); return out; };
  const linesOf = tab => { const out = tab.cells.map(row => trim(row ?? [])); while (out.length && !out.at(-1).length) out.pop(); return out; };
  const read = (file, range) => { const at = place(range), tab = file.tabs.find(item => item.title === at.title); if (!tab) return null; return linesOf(tab).slice(at.line - 1); };
  function put(file, range, rows) { const at = place(range), tab = file.tabs.find(item => item.title === at.title); rows.forEach((row, index) => { const line = tab.cells[at.line - 1 + index] ??= []; tab.size = Math.max(tab.size, at.line + index); row.forEach((value, offset) => { line[at.from + offset] = value; }); }); }

  async function fetchImpl(address, { method = 'GET', headers = {}, body } = {}) {
    const url = new URL(address); asked.push(`${method} ${url.host}${decodeURIComponent(url.pathname)}`);
    if (down) throw new TypeError('fetch failed');
    if (url.host === 'oauth2.googleapis.com') {
      if (url.pathname === '/revoke') return json({});
      const said = new URLSearchParams(body); if (said.get('client_id') !== CLIENT || said.get('client_secret') !== SECRET) return json({ error: 'invalid_client' }, 401); if (refused) return json({ error: 'invalid_grant' }, 400);
      if (said.get('code') === 'made-up-mail-code') return json({ access_token: MAIL_ACCESS, refresh_token: 'made-up-mail-refresh', expires_in: 3600, scope: 'https://www.googleapis.com/auth/gmail.readonly' }); if (said.get('refresh_token') === 'made-up-mail-refresh') return json({ access_token: MAIL_ACCESS, expires_in: 3600 });
      if (said.get('grant_type') === 'authorization_code') return said.get('code') === 'made-up-code' && said.get('code_verifier') ? json({ access_token: ACCESS, refresh_token: REFRESH, expires_in: 3600, scope: 'https://www.googleapis.com/auth/drive.file' }) : json({ error: 'invalid_grant' }, 400);
      return said.get('refresh_token') === REFRESH ? json({ access_token: ACCESS, expires_in: 3600 }) : json({ error: 'invalid_grant' }, 400);
    }
    if (url.host === 'gmail.googleapis.com') {
      if (headers.Authorization !== 'Bearer ' + MAIL_ACCESS) return json({ error: { message: 'Insufficient Permission' } }, 403); if (method !== 'GET') return json({}, 405); if (mailOff) return json({ error: { message: 'Gmail API has not been used in project 1 before or it is disabled.' } }, 403);
      const [, id, file] = /^\/gmail\/v1\/users\/me\/messages(?:\/([^/]+))?(?:\/attachments\/([^/]+))?$/.exec(url.pathname) ?? [], mail = mails.find(item => item.id === id);
      if (!id) { const at = Number(url.searchParams.get('pageToken') ?? 0), part = mails.slice(at, at + 2); return json({ messages: part.map(item => ({ id: item.id })), ...(at + 2 < mails.length ? { nextPageToken: String(at + 2) } : {}) }); }
      if (file) return json({ data: mail.files[Number(file)].bytes.toString('base64url') });
      return json({ id, payload: { headers: [{ name: 'From', value: mail.from }], parts: [{ mimeType: 'text/plain', body: { data: 'c2VjcmV0' } }, { parts: mail.files.map((item, index) => ({ filename: item.name, body: { attachmentId: String(index), size: item.bytes.length } })) }] } });
    }
    if (headers.Authorization !== 'Bearer ' + ACCESS) return json({ error: { message: 'Invalid Credentials' } }, 401);
    const sent = body ? JSON.parse(body) : null, lose = () => { if (loseNext > 0 && method !== 'GET') { loseNext -= 1; throw new TypeError('the answer was lost'); } };
    if (url.host === 'www.googleapis.com' && url.pathname === '/drive/v3/files') {
      if (method === 'POST') { const file = { id: 'sheet' + (files.length + 1), name: sent.name, appProperties: sent.appProperties, tabs: [{ id: 0, title: 'Sheet1', cells: [], size: 1000 }] }; files.push(file); lose(); return json({ id: file.id }); }
      return json({ files: files.filter(file => !file.trashed && file.appProperties?.marketVault === '1').map(({ id, name }) => ({ id, name })) });
    }
    const [, id, , rest] = /^\/v4\/spreadsheets\/([^/:]+)((?:\/|:)(.*))?$/.exec(url.pathname) ?? [], file = sheetOf(id); if (!file) return json({ error: { message: 'Requested entity was not found.' } }, 404);
    if (!rest) return json({ sheets: file.tabs.map((tab, index) => ({ properties: { sheetId: tab.id, title: tab.title, index } })) });
    if (rest === 'batchUpdate') {
      for (const request of sent.requests) {
        if (request.addSheet) { const { sheetId, title, gridProperties } = request.addSheet.properties; if (file.tabs.some(tab => tab.title === title || tab.id === sheetId)) return json({ error: { message: 'exists' } }, 400); file.tabs.push({ id: sheetId, title, cells: [], size: gridProperties?.rowCount ?? 1000 }); }
        if (request.updateSheetProperties) file.tabs.find(tab => tab.id === request.updateSheetProperties.properties.sheetId).title = request.updateSheetProperties.properties.title;
      }
      return json({});
    }
    if (rest === 'values:batchUpdate') { for (const part of sent.data) put(file, part.range, part.values); return json({}); }
    if (rest === 'values:batchGet') return json({ valueRanges: url.searchParams.getAll('ranges').map(range => ({ range, values: read(file, range) ?? [] })) });
    const [, range, verb] = /^values\/(.*?)(?::(append|clear))?$/.exec(decodeURIComponent(rest)), at = place(range), tab = file.tabs.find(item => item.title === at.title); if (!tab) return json({ error: { message: 'Unable to parse range' } }, 400);
    // As the real one does: a tab grows with what is written, but a look or a clean-up below its last line is refused.
    if ((method === 'GET' || verb === 'clear') && at.line > tab.size) return json({ error: { message: `Range ('${at.title}'!A${at.line}:Z) exceeds grid limits. Max rows: ${tab.size}, max columns: 26` } }, 400);
    if (method === 'GET') { const values = read(file, range); return json(values.length ? { values } : {}); }
    if (url.searchParams.get('valueInputOption') !== 'RAW' && verb !== 'clear') return json({ error: { message: 'only RAW here' } }, 400);
    if (verb === 'append') { const lines = linesOf(tab); tab.cells = [...lines, ...sent.values]; tab.size += sent.values.length; } else if (verb === 'clear') tab.cells.length = Math.min(tab.cells.length, at.line - 1); else put(file, range, sent.values);
    lose(); return json({});
  }
  return { fetchImpl, files, asked, mails, mailOff: value => { mailOff = value; }, tab: title => { const found = files.find(file => !file.trashed)?.tabs.find(tab => tab.title === title); return found ? linesOf(found) : []; }, cells: title => files.find(file => !file.trashed).tabs.find(tab => tab.title === title).cells, down: value => { down = value; }, refuse: value => { refused = value; }, loseAnswers: count => { loseNext = count; } };
}
