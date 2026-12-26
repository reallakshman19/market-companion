/** Google Sheets and Drive, as far as Market_Vault needs them. The permission covers only files that this app made. */
import { RULES, SHEET_NAME, TABS, toCells } from './format.js';

export const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets', DRIVE = 'https://www.googleapis.com/drive/v3/files', MARK = 'marketVault';
const quoted = title => `'${title.replaceAll("'", "''")}'`;
const WORDS = { 401: 'Google wants you to sign in again', 403: 'Google refused. Check that you allowed the app to use its own files', 404: 'The Google Sheet is gone. If it is in the trash of your Drive, put it back', 429: 'Google asks to wait a minute' };

/** `token()` gives an access token, or throws. */
export function createGoogle({ token, fetchImpl = fetch }) {
  async function ask(address, { method = 'GET', body } = {}) {
    const reply = await fetchImpl(address, { method, headers: { Authorization: 'Bearer ' + await token(), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(30_000) });
    if (reply.ok) return reply.status === 204 ? null : reply.json();
    const said = await reply.json().then(value => value?.error?.message ?? '', () => ''), off = /has not been used|is disabled/i.test(said);
    throw Object.assign(new Error(off ? 'The Google Sheets API or the Google Drive API is not switched on yet in your Google project' : WORDS[reply.status] ?? `Google answered ${reply.status}`), { status: reply.status, said });
  }
  /** Google refuses a range that starts below the last line of a tab. There is nothing there. */
  const nothingThere = instead => error => { if (error.status === 400 && /exceeds grid limits/i.test(error.said)) return instead; throw error; };
  const values = (id, range) => `${SHEETS}/${id}/values/${encodeURIComponent(range)}`;
  const api = {
    /** The oldest one counts, so that two devices that start together agree. */
    async find() {
      const query = new URLSearchParams({ q: `appProperties has { key='${MARK}' and value='1' } and trashed=false`, orderBy: 'createdTime', pageSize: '10', fields: 'files(id,name,webViewLink)', spaces: 'drive' });
      return (await ask(`${DRIVE}?${query}`)).files?.[0]?.id ?? null;
    },
    async create() {
      const { id } = await ask(`${DRIVE}?fields=id`, { method: 'POST', body: { name: SHEET_NAME, mimeType: 'application/vnd.google-apps.spreadsheet', appProperties: { [MARK]: '1' } } });
      await api.prepare(id); return id;
    },
    /** Adds the tabs that are missing, with their headings. What is there stays. */
    async prepare(id) {
      const sheet = await ask(`${SHEETS}/${id}?fields=sheets.properties(sheetId,title,index)`), there = new Map(sheet.sheets.map(item => [item.properties.title, item.properties.sheetId])), missing = Object.values(TABS).filter(tab => !there.has(tab.title)); if (!missing.length) return;
      const used = new Set(there.values()), blank = there.size === 1 && missing.length === Object.keys(TABS).length ? [...there.values()][0] : null, requests = []; let next = 100;
      for (const tab of missing) {
        const reuse = blank !== null && tab === missing[0]; let sheetId = blank; if (!reuse) { while (used.has(next)) next += 1; sheetId = next; used.add(next); }
        requests.push(reuse ? { updateSheetProperties: { properties: { sheetId, title: tab.title }, fields: 'title' } } : { addSheet: { properties: { sheetId, title: tab.title, index: Object.values(TABS).indexOf(tab), gridProperties: { rowCount: 200, columnCount: Math.max(4, tab.columns?.length ?? 4), ...(tab.columns ? { frozenRowCount: 1 } : {}) } } } });
        requests.push({ repeatCell: { range: { sheetId, startRowIndex: 0, endRowIndex: 1 }, cell: { userEnteredFormat: { textFormat: { bold: true } } }, fields: 'userEnteredFormat.textFormat.bold' } });
        if (!tab.columns) requests.push({ updateDimensionProperties: { range: { sheetId, dimension: 'COLUMNS', startIndex: 1, endIndex: 2 }, properties: { pixelSize: 760 }, fields: 'pixelSize' } }, { repeatCell: { range: { sheetId, startColumnIndex: 1, endColumnIndex: 2 }, cell: { userEnteredFormat: { wrapStrategy: 'WRAP', verticalAlignment: 'TOP' } }, fields: 'userEnteredFormat.wrapStrategy,userEnteredFormat.verticalAlignment' } });
      }
      await ask(`${SHEETS}/${id}:batchUpdate`, { method: 'POST', body: { requests } });
      await ask(`${SHEETS}/${id}/values:batchUpdate`, { method: 'POST', body: { valueInputOption: 'RAW', data: missing.map(tab => ({ range: `${quoted(tab.title)}!A1`, values: tab.columns ? [tab.columns.map(([, heading]) => heading)] : RULES })) } });
    },
    /** Lines of a tab as they are kept, from line `from` on. */
    read: async (id, tab, from = 1) => (await ask(`${values(id, `${quoted(TABS[tab].title)}!A${from}:Z`)}?valueRenderOption=UNFORMATTED_VALUE`).catch(nothingThere({}))).values ?? [],
    /** Several tabs at once. */
    async readAll(id, tabs) { const query = new URLSearchParams({ valueRenderOption: 'UNFORMATTED_VALUE' }); for (const tab of tabs) query.append('ranges', `${quoted(TABS[tab].title)}!A1:Z`); return (await ask(`${SHEETS}/${id}/values:batchGet?${query}`)).valueRanges.map(range => range.values ?? []); },
    /** New lines below the last one, exactly as given: Google turns nothing into a date or a formula. */
    append: (id, tab, rows, headings) => ask(`${values(id, `${quoted(TABS[tab].title)}!A1`)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, { method: 'POST', body: { values: toCells(tab, rows, headings) } }),
    /** A tab that only the app fills is written anew: first the new lines, then what is left below them goes. */
    async replace(id, tab, rows) {
      const cells = toCells(tab, rows); await ask(`${values(id, `${quoted(TABS[tab].title)}!A1`)}?valueInputOption=RAW`, { method: 'PUT', body: { values: [TABS[tab].columns.map(([, heading]) => heading), ...cells] } });
      await ask(`${values(id, `${quoted(TABS[tab].title)}!A${cells.length + 2}:Z`)}:clear`, { method: 'POST', body: {} }).catch(nothingThere(null));
    },
    /** Lines that an older text had below the new one are emptied. */
    rules: (id, rules = RULES) => ask(`${values(id, `${quoted(TABS.rules.title)}!A1`)}?valueInputOption=RAW`, { method: 'PUT', body: { values: Array.from({ length: Math.max(90, rules.length) }, (_, at) => [0, 1, 2, 3].map(column => rules[at]?.[column] ?? '')) } }),
    writeRow: (id, tab, line, row, headings) => ask(`${values(id, `${quoted(TABS[tab].title)}!A${line}`)}?valueInputOption=RAW`, { method: 'PUT', body: { values: toCells(tab, [row], headings) } }),
    write: (id, tab, cell, value) => ask(`${values(id, `${quoted(TABS[tab].title)}!${cell}`)}?valueInputOption=RAW`, { method: 'PUT', body: { values: [[value]] } }),
  };
  return api;
}
