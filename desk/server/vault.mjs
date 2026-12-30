/**
 * Market_Vault on this PC: signs in to Google, keeps the log of the book, and brings log and sheet together.
 * The key to Google stays in the private folder. It goes to Google and nowhere else.
 */
import { localAliases, crossingEdits } from './reconnect.mjs';
import { missingProjections } from './restore.mjs';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { checkHeadings, fromCells, newId, rulesFor } from '../../shared/vault/format.js';
import { createGoogle, SCOPE } from '../../shared/vault/google.js';
import { aboutRoot, doubles, fromAbout, fromTrade, lastWords, newRow, sayingOf, toAbout, toTrade, waitingIn, withoutNumbers } from '../../shared/vault/log.js';
import { readInboxRow, twinOf } from '../../shared/vault/inbox.js';
import { reconcile } from '../../shared/vault/reconcile.js';
import { createSync } from '../../shared/vault/sync.js';
import { API, HOST } from './config.mjs';
import { readPrivate, writePrivate } from './auth.mjs';

const SIGN_IN = 'https://accounts.google.com/o/oauth2/v2/auth', TOKENS = 'https://oauth2.googleapis.com/token', REVOKE = 'https://oauth2.googleapis.com/revoke';
const CONSOLE = 'https://console.cloud.google.com', LINKS = { start: `${CONSOLE}/auth/overview/personal`, sheets: `${CONSOLE}/apis/library/sheets.googleapis.com`, drive: `${CONSOLE}/apis/library/drive.googleapis.com` };
const refuse = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };

/** `lender`: another key whose client is used, for a permission that is asked for on its own. */
export function createGoogleKey({ folder, port, now = Date.now, fetchImpl = fetch, name = 'google', scope = SCOPE, unticked = 'The box for Google Drive was not ticked. Sign in again and tick it', lender = null }) {
  const file = path.join(folder, name); let kept = {}, access = null, asked = null, refused = false;
  try { kept = JSON.parse(readPrivate(file) || '{}'); } catch { kept = {}; }
  const keep = patch => { kept = { ...kept, ...patch }; writePrivate(file, JSON.stringify(kept)); }, back = () => `http://${HOST}:${port}${API}/google/back`, client = () => (lender ? lender.lend().client : kept.client), secret = () => (lender ? lender.lend().secret : kept.secret);
  // A key belongs to the client it was given for.
  const fits = () => Boolean(kept.refresh) && (!lender || kept.of === client());
  async function tokens(body) {
    const reply = await fetchImpl(TOKENS, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: client(), client_secret: secret(), ...body }).toString(), signal: AbortSignal.timeout(20_000) }), said = await reply.json().catch(() => ({}));
    if (reply.ok && said.access_token) return said;
    if (said.error === 'invalid_grant') { refused = true; refuse('Google wants you to sign in again', 401); }
    refuse(['invalid_client', 'unauthorized_client'].includes(said.error) ? 'Google doesn\'t know this client ID and secret. Copy both again' : `Google answered ${reply.status}`, 502);
    return null;
  }
  const self = {
    back, port, lend: () => ({ client: kept.client, secret: kept.secret }), another: more => createGoogleKey({ folder, port, now, fetchImpl, ...more, lender: self }), asks: state => Boolean(asked) && state === asked.state,
    status: () => ({ client: client() ?? null, ready: fits() && !refused, refused }),
    save(client, secret) {
      const [id, key] = [client, secret].map(value => String(value ?? '').trim());
      if (!/^[\w.-]+\.apps\.googleusercontent\.com$/.test(id)) refuse('The client ID ends with .apps.googleusercontent.com'); if (!/^[\w-]{10,200}$/.test(key)) refuse('That does not look like a client secret');
      kept = {}; access = null; refused = false; keep({ client: id, secret: key });
    },
    /** Where the browser goes to sign in. The answer comes back to this program only when it carries the same words. */
    address() {
      if (!client()) refuse('Enter the client ID and the secret first');
      asked = { state: crypto.randomBytes(24).toString('base64url'), proof: crypto.randomBytes(48).toString('base64url'), until: now() + 10 * 60_000 };
      return `${SIGN_IN}?${new URLSearchParams({ client_id: client(), redirect_uri: back(), response_type: 'code', scope, access_type: 'offline', prompt: 'consent', state: asked.state, code_challenge: crypto.createHash('sha256').update(asked.proof).digest('base64url'), code_challenge_method: 'S256' })}`;
    },
    async take(query) {
      const waiting = asked; if (!waiting || now() > waiting.until || query.get('state') !== waiting.state) refuse('This sign-in is too old. Start it again in Market_Desk', 403); asked = null;
      if (query.get('error') || !query.get('code')) refuse('Google did not get your permission');
      const said = await tokens({ grant_type: 'authorization_code', code: query.get('code'), redirect_uri: back(), code_verifier: waiting.proof });
      if (!String(said.scope ?? scope).split(' ').includes(scope)) refuse(unticked);
      if (!said.refresh_token) refuse('Google gave no lasting key. Sign in again'); refused = false; access = { token: said.access_token, until: now() + (said.expires_in - 120) * 1000 }; keep({ refresh: said.refresh_token, ...(lender ? { of: client() } : {}) });
    },
    async token() {
      if (!fits()) refuse('Sign in to Google first', 401); if (access?.until > now()) return access.token;
      const said = await tokens({ grant_type: 'refresh_token', refresh_token: kept.refresh }); access = { token: said.access_token, until: now() + (said.expires_in - 120) * 1000 }; return access.token;
    },
    forgetAccess() { access = null; },
    async remove() { const old = kept.refresh; kept = {}; access = null; refused = false; fs.rmSync(file, { force: true }); if (old) await fetchImpl(`${REVOKE}?token=${encodeURIComponent(old)}`, { method: 'POST', signal: AbortSignal.timeout(10_000) }).catch(() => {}); },
    hide: text => [secret(), kept.refresh, access?.token].filter(Boolean).reduce((all, word) => all.replaceAll(word, '[key]'), String(text)),
  };
  return self;
}

export function createDeskLog(store) {
  // ---- this PC's copy of the log ----
  const parse = row => ({ ...JSON.parse(row.json), sent: Boolean(row.sent) }), all = () => store.all('SELECT json,sent FROM book_log').map(parse);
  return {
    all, unsent: () => store.all('SELECT json,sent FROM book_log WHERE sent=0 ORDER BY made,id').map(parse).map(({ sent: _, ...row }) => row),
    add(rows, sent) { store.together(() => { for (const { sent: _, ...row } of rows) store.run('INSERT OR IGNORE INTO book_log (id,made,json,sent) VALUES (?,?,?,?)', row.id, row.made, JSON.stringify(row), sent ? 1 : 0); }); },
    // Desktop applies incoming receipts and their ledger projection in one SQLite transaction.
    receive(rows, project) {
      store.together(() => {
        for (const edit of crossingEdits(this.unsent(), rows)) store.putDoc('crossingEdit', edit.incoming, edit);
        this.add(rows, true);
        if (project(rows)?.then) throw new Error('Desktop receipt projection must finish in the same transaction');
      });
    },
    sent(ids, match) {
      store.together(() => {
        for (const id of ids) store.run('UPDATE book_log SET sent=1 WHERE id=? AND sent=0', id);
        // Keep proof of a prior write even when the next append is interrupted again.
        for (const id of match?.found ?? []) store.putDoc('bookReadback', id, {
          receipt: id, at: match.started, retries: match.retries,
        });
      });
    },
    resend: () => store.run('UPDATE book_log SET sent=0'),
    state: () => store.doc('vault', 'state') ?? {}, setState(patch) { const { savedAt: _, ...old } = store.doc('vault', 'state') ?? {}; store.putDoc('vault', 'state', { ...old, ...patch }); },
  };
}

export function createVault({ store, clock, symbols, key, portfolio, live, docId, ranking = () => null, answers = () => null, fetchImpl = fetch, log: say = () => {} }) {
  const google = createGoogle({ token: key.token, fetchImpl });
  const log = createDeskLog(store), { all } = log;
  const plainOf = row => { const trade = toTrade(row); return trade ? sayingOf(fromTrade(trade)) : null; }, aboutSaying = row => { const about = toAbout(row); return about ? sayingOf(fromAbout(about)) : null; };
  let taking = false;
  /** Whatever changed in the book since the last time becomes new rows of the log, however it was changed. */
  function record() {
    // Before the sheet exists there is nothing to tell. The first sync then starts with the book as it is.
    if (taking || (!log.state().sheet && !key.status().ready)) return 0;
    // The phone knows shares by their symbol only. Here they get the number that prices and tax go by.
    for (const { key: code } of store.all("SELECT DISTINCT key FROM trades WHERE key LIKE 'SYMBOL|%'")) { const share = symbols.bySymbol(code.slice(7)); if (share) { store.run('UPDATE trades SET key=?,name=? WHERE key=?', share.key, share.symbol, code); portfolio.changed(); } }
    const last = lastWords(all()), fresh = [], now = clock.now(), row = (saying, before, replaces) => { const made = newRow(saying, { id: newId('B', now), by: 'pc', now, before }); fresh.push({ ...made, replaces: replaces ?? '' }); return fresh.at(-1); }, seen = new Set();
    store.together(() => {
      for (const kept of store.all('SELECT * FROM trades')) {
        const trade = { ...kept, terms: kept.terms ? JSON.parse(kept.terms) : null }, saying = fromTrade(trade), before = trade.uid ? last.get(trade.uid) : null;
        if (!trade.uid) { const { id } = row(saying, null); store.run('UPDATE trades SET uid=? WHERE id=?', id, trade.id); seen.add(id); continue; }
        seen.add(trade.uid); if (!before || plainOf(before) !== sayingOf(saying)) row(saying, before, trade.uid);
      }
      const holdings = new Set();
      for (const { id: _, savedAt: __, ...about } of store.docs('holding')) { if (!about.key) continue; const root = aboutRoot(about.key), before = last.get(root), saying = fromAbout(about); holdings.add(root); if (!before || aboutSaying(before) !== sayingOf(saying)) row(saying, before, root); }
      for (const intent of store.docs('pendingRemoval')) {
        const root = intent.id, before = last.get(root);
        if (before?.id === intent.receipt && !holdings.has(root) && !seen.has(root)) {
          row({ act: 'remove', name: before.name, code: before.code }, before, root);
        }
        store.dropDoc('pendingRemoval', root);
      }
      log.add(fresh, false);
    });
    return fresh.length;
  }
  /** Rows from the sheet change the book here. */
  function take(rows, restoring = false) {
    const every = all(), last = lastWords(every), twice = doubles(every), roots = new Set([...rows.map(row => row.replaces || row.id), ...(restoring ? [] : twice)]); let left = 0; taking = true;
    // Trades that only this PC knows so far. When the sheet has the same one, after an old backup came back for example, they are one trade.
    const own = new Map(); for (const row of log.unsent()) if (!row.replaces && toTrade(row)) { const words = sayingOf({ ...fromTrade(toTrade(row)), proof: '', note: '' }); own.set(words, [...(own.get(words) ?? []), row.id]); }
    try {
      store.together(() => {
        for (const root of roots) {
          const row = last.get(root);
          if (root.startsWith('about ')) { const about = toAbout(row), id = docId(root.slice(6)); if (about) store.putDoc('holding', id, about); else if (row.act === 'remove') store.dropDoc('holding', id); continue; }
          if (row.act === 'remove' || twice.has(root)) { store.run('DELETE FROM trades WHERE uid=?', root); continue; }
          const trade = toTrade(row, root); if (!trade) { if (row.act !== 'leave') left += 1; continue; }
          let old = store.get('SELECT id,note FROM trades WHERE uid=?', root);
          if (!old && !restoring) { const twin = own.get(sayingOf({ ...fromTrade(trade), proof: '', note: '' }))?.shift(); if (twin && store.run('UPDATE trades SET uid=? WHERE uid=?', root, twin).changes) { store.run('DELETE FROM book_log WHERE id=? AND sent=0', twin); old = store.get('SELECT id,note FROM trades WHERE uid=?', root); } }
          const note = old && withoutNumbers(old.note) === trade.note ? old.note : trade.note, values = [trade.account, trade.day, trade.kind, trade.asset, trade.key, trade.name, trade.qty, trade.price, trade.charges, note, trade.seq, trade.bought, trade.terms ? JSON.stringify(trade.terms) : null, trade.proof];
          if (old) store.run('UPDATE trades SET account=?,day=?,kind=?,asset=?,key=?,name=?,qty=?,price=?,charges=?,note=?,seq=?,bought=?,terms=?,proof=? WHERE id=?', ...values, old.id);
          else store.run('INSERT INTO trades (account,day,kind,asset,key,name,qty,price,charges,note,seq,bought,terms,proof,uid) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', ...values, root);
        }
      });
      portfolio.changed();
    } finally { taking = false; }
    if (left) say(`${left} rows of the sheet can't be read`);
    live.tell('vault', {});
  }
  function bookExchange(transport) {
    return createSync({ log, google: transport, onRows: take, now: clock.now,
      reconcileLocal(remote, held) {
        if (!log.unsent().some(row => row.by === "pc" && row.replaces)) return 0;
        const aliases = localAliases(all(), remote, held, symbol =>
          symbols.bySymbol(symbol) ?? store.get("SELECT key,symbol FROM instruments WHERE symbol=? AND key LIKE 'NSE_EQ|%' LIMIT 1", symbol));
        if (aliases.length) store.together(() => {
          for (const row of aliases) {
            store.putDoc('localAlias', row.id, { receipt: row });
            store.run('DELETE FROM book_log WHERE id=? AND sent=0', row.id);
          }
          take(aliases, true);
        });
        return aliases.length;
      } });
  }
  const sync = bookExchange(google);

  // ---- the tabs that only the app fills ----
  function portfolioRows() {
    const { holdings, loans, totals } = portfolio.overview(null), today = clock.today(), one = value => (value === null || value === undefined ? '' : Number(value.toFixed(2)));
    return [
      ...holdings.map(item => ({ name: item.name || item.symbol, kind: { share: 'share', etf: 'ETF', fund: 'fund', gold: item.symbol.toLowerCase().startsWith('silver') ? 'silver' : 'gold', cash: 'cash', coin: 'coin', interest: 'deposit' }[item.asset] ?? 'other', qty: Number(item.qty.toFixed(6)), price: item.price === null ? '' : Number(item.price.toFixed(4)), value: one(item.value), day: item.typedOn ? String(item.typedOn).replace(/^(\d{4})(\d\d)(\d\d)$/, '$1-$2-$3') : item.t ? new Date(item.t + 19_800_000).toISOString().slice(0, 16).replace('T', ' ') : item.price === null ? '' : today, account: item.accounts.map(withoutNumbers).join(', '), share: item.value !== null && totals.value > 0 ? one(item.value / totals.value * 100) : '', paid: one(item.paid), gain: one(item.gain), since: item.since, isin: item.isin ?? '', code: item.key })),
      ...loans.map(item => ({ name: item.name, kind: 'loan', qty: 1, value: -one(item.owed), day: today, account: withoutNumbers(item.account), code: item.key })),
    ];
  }
  let shown = '', shownAt = 0, rulesOf = '', ranked = '';
  /** Facts come in, own ones go out, and the ranking goes into its tab when it has changed. */
  async function showRanking(id) {
    const own = ranking(); if (!own) return; const cells = await google.read(id, 'facts'), headings = checkHeadings('facts', cells[0]);
    const facts = fromCells('facts', cells, { needs: ['name', 'field'] }), mine = own.unsent(), there = new Set((facts ?? []).map(row => String(row.id))), out = mine.filter(row => !there.has(row.id));
    if (out.length) await google.append(id, 'facts', out, headings); own.sent(mine.map(row => row.id)); if (facts) own.takeFacts([...facts, ...out]);
    const rows = own.sheetRows(), text = id + JSON.stringify(rows); if (rows && text !== ranked) { await google.replace(id, 'ranking', rows); ranked = text; }
    const kept = answers(); if (!kept) return;
    const responses = await google.read(id, 'answers'), columns = checkHeadings('answers', responses[0]);
    const told = fromCells('answers', responses, { needs: ['name', 'side'] });
    const have = new Set(told.map(row => String(row.id))), fresh = kept.unsent(); if (fresh.some(row => !have.has(row.id))) await google.append(id, 'answers', fresh.filter(row => !have.has(row.id)), columns); kept.sent(fresh.map(row => row.id)); await kept.take([...told, ...fresh.filter(row => !have.has(row.id))], { whole: true });
  }
  async function show(id) {
    const rows = portfolioRows(), text = JSON.stringify(rows.map(({ day: _, ...row }) => row)); if (id + text === shown || (clock.now() - shownAt < 5 * 60_000 && shown.startsWith(id) && JSON.parse(shown.slice(id.length)).length === rows.length)) return;
    await google.replace(id, 'portfolio', rows); shown = id + text; shownAt = clock.now();
  }

  // ---- the inbox ----
  let inbox = [];
  // Rows that this PC found itself, in a mail or at the broker. They wait here, and in the sheet too when there is one.
  const own = () => store.docs('inbox').map(({ savedAt: _, ...row }) => row), setOwn = (id, patch) => { const row = store.doc('inbox', id); if (row) { const { savedAt: _, ...old } = row; store.putDoc('inbox', id, { ...old, ...patch }); } };
  const taken = () => store.all("SELECT proof,charges,id FROM trades WHERE proof LIKE 'Inbox %'"), fromInbox = (id, trade) => trade.proof.slice(6).split(/[ ,]/)[0] === id;
  /** Each row once, however often it is found. A paper with the costs of a trade that has none yet is worth a second look. */
  function receive(rows) {
    const every = all(), trades = taken(); let fresh = 0;
    store.together(() => {
      for (const row of rows) {
        const known = store.doc('inbox', row.id) || inbox.some(each => each.id === row.id) || !waitingIn([row], [...every, ...trades]).length;
        if (!known) { store.putDoc('inbox', row.id, { ...row, sent: false }); fresh += 1; continue; }
        if (!(row.charges > 0)) continue; const held = store.doc('inbox', row.id), id = row.id + 'c';
        if (held?.state === 'waiting' && !(held.charges > 0) && !held.sent) { setOwn(row.id, { charges: row.charges, proof: row.proof, by: row.by }); continue; }
        if (!store.doc('inbox', id) && trades.some(trade => trade.charges === null && fromInbox(row.id, trade))) { store.putDoc('inbox', id, { ...row, id, sent: false }); fresh += 1; }
      }
    });
    if (fresh) { live.tell('vault', {}); if (key.status().ready && timer) { clearTimeout(soon); soon = setTimeout(quietly, 3_000); soon.unref?.(); } }
    return fresh;
  }
  async function look(row, change = {}) {
    const said = readInboxRow(row, change), { act, money } = said, out = { id: row.id, act, name: said.name, kind: said.kind, qty: said.qty, price: said.price, day: said.day, account: said.account, made: row.made, by: row.by, proof: row.proof }, bad = text => ({ ...out, state: 'bad', text });
    if (said.bad) return bad(said.bad); let found = said.key ? { key: said.key } : money ? { key: 'CASH|INR' } : portfolio.mean({ name: String(said.name), isin: said.isin || null, kind: /fund|mf/i.test(said.kind) ? 'fund' : /share|stock|equity|etf/i.test(said.kind) ? 'share' : null });
    if (!found.key) return { ...out, state: 'ask', text: 'which one is it?', options: found.options ?? [] };
    let trade; try { trade = portfolio.check({ kind: act, key: found.key, name: said.name, account: said.account || 'Main', day: said.day, qty: said.qty, price: said.price, charges: said.charges === '' ? null : said.charges, bought: '', note: '' }); } catch (error) { return bad(error.message.toLowerCase()); }
    const twin = twinOf(portfolio.tradeRows(), trade);
    return { ...out, state: twin ? 'here' : 'ok', text: twin ? 'already in your book' : 'ready', ...(twin && twin.charges === null && said.charges > 0 ? { costs: said.charges, twin: twin.id } : {}), shows: portfolio.describe(trade.key, trade.name).symbol, trade: { ...trade, proof: `Inbox ${row.id}${row.proof ? ', ' + withoutNumbers(row.proof).slice(0, 200) : ''}` } };
  }
  const waiting = () => waitingIn([...new Map([...own(), ...inbox].map(row => [row.id, row])).values()], [...all(), ...taken()]), hideTrade = ({ trade: _, ...row }) => row;

  async function run(options) {
    if (!key.status().ready) return { note: 'Not signed in' };
    try {
      record(); const result = await sync.run(options); record(); if (log.unsent().length) await sync.run(); const id = await sync.sheetId(); inbox = await sync.inbox();
      const there = new Set(inbox.map(row => row.id)), mine = own().filter(row => !row.sent && row.state === 'waiting'), out = mine.filter(row => !there.has(row.id)); if (out.length) await google.append(id, 'inbox', out); for (const row of mine) setOwn(row.id, { sent: true });
      const list = ranking(), weights = list && { ...list.weights(), ...(list.reviews() && { review: true }) }, wanted = id + JSON.stringify(weights ?? {}); if (rulesOf !== wanted) { await google.rules(id, rulesFor(weights)); rulesOf = wanted; }
      await show(id); await showRanking(id); live.tell('vault', {}); return { ...result, note: `${result.came} in, ${result.went} out` };
    } catch (error) { if (error.status === 401) key.forgetAccess(); log.setState({ error: error.message }); live.tell('vault', {}); throw error; }
  }
  let timer = null, soon = null;
  const quietly = options => run(options).catch(error => say('Market_Vault: ' + key.hide(error.message)));
  return {
    /** Read the Book once a minute. Periodically verify the canonical Drive file. A change here goes out after a few seconds. */
    start() { const turn = () => quietly({ whole: clock.now() - (log.state().wholeAt ?? 0) > 20 * 3_600_000 }); timer = setInterval(turn, 60_000); timer.unref?.(); turn(); },
    end() { clearInterval(timer); clearTimeout(soon); },
    changed() { if (record() && timer && key.status().ready) { clearTimeout(soon); soon = setTimeout(quietly, 3_000); soon.unref?.(); } },
    /** Something for the sheet has changed that isn't part of the book. */
    nudge() { if (timer && key.status().ready) { clearTimeout(soon); soon = setTimeout(quietly, 3_000); soon.unref?.(); } },
    record, run, bookExchange, look: async () => ({ rows: (await Promise.all(waiting().map(row => look(row)))).map(hideTrade) }), check: async (id, change) => hideTrade(await look(waiting().find(row => row.id === String(id)) ?? refuse('That row is no longer waiting', 404), change)),
    receive,
    async decide({ add = [], leave = [], costs = [], changes = {} }) {
      const rows = waiting(), wanted = rows.filter(row => add.includes(row.id)), seen = await Promise.all(wanted.map(row => look(row, changes[row.id]))), good = seen.filter(row => row.state === 'ok' || (row.state === 'here' && changes[row.id]?.again)), here = seen.filter(row => row.state === 'here' && !good.includes(row)).map(row => row.id), out = [...rows.filter(row => leave.includes(row.id)).map(row => row.id), ...here];
      if (good.length) portfolio.keepBatch('From the inbox', good.map(row => row.trade));
      // Only the costs of a trade that is in the book already.
      let costly = 0; for (const row of rows.filter(each => costs.includes(each.id))) { const found = await look(row, changes[row.id]), trade = found.costs && portfolio.tradeRows().find(each => each.id === found.twin); if (trade) { portfolio.save({ ...trade, charges: found.costs }); out.push(row.id); costly += 1; } }
      for (const row of good) setOwn(row.id, { state: 'added' }); for (const id of out) setOwn(id, { state: 'left out' });
      if (out.length) { const now = clock.now(); log.add(out.map(id => newRow({ act: 'leave', name: rows.find(row => row.id === id).name, proof: 'Inbox ' + id }, { id: newId('B', now), by: 'pc', now })), false); }
      live.tell('vault', {});
      if (key.status().ready) { const marks = [[good.map(row => row.id), 'added'], [out, 'left out']]; run().then(async () => { for (const [ids, word] of marks) if (ids.length) await sync.mark(ids, word); }).catch(error => say('Market_Vault: ' + key.hide(error.message))); }
      return { added: good.length, left: out.length - costly, ...(costly ? { costly } : {}), waiting: waiting().length };
    },
    waiting: () => waiting().length,
    signedIn: () => { live.tell('vault', {}); quietly({ whole: true }); },
    receipts() {
      const rows = all(), state = log.state();
      const summary = reconcile(rows, state);
      const byId = new Map(summary.items.map(i => [i.id, i.local]));
      const active = lastWords(rows);
      const crossings = store.docs('crossingEdit').map(e => ({
        id: e.id, local: byId.get(e.local), incoming: byId.get(e.incoming), active: active.get(e.root)?.id,
        reviewed: Boolean(e.reviewed),
      }));
      const readbacks = store.docs('bookReadback').filter(r => byId.has(r.receipt)).map(r =>
        [r.receipt, byId.get(r.receipt)?.name, r.at, r.retries]);
      return { ...summary, crossings, readbacks, archivedAliases: store.get("SELECT count(*) AS n FROM docs WHERE kind='localAlias'").n, missing: missingProjections(store, rows, state) };
    },
    reviewEdit(id) {
      const edit = typeof id === 'string' && store.doc('crossingEdit', id);
      if (!edit) refuse('Refresh the receipt list');
      store.putDoc('crossingEdit', id, { ...edit, reviewed: true });
      return { reviewed: true };
    },
    restoreLocal(receipt) {
      const rows = all(), state = log.state();
      const item = missingProjections(store, rows, state).find(r => r.id === receipt);
      if (!item) refuse('Receipt changed or already restored. Refresh the preview.');
      const source = rows.find(r => r.id === receipt);
      take([source], true);
      return { restored: item.name };
    },
    putBack: async receipt => { const count = await sync.putBack(receipt); live.tell('vault', {}); return { count }; },
    status() { const state = log.state(); return { ...key.status(), back: key.back(), links: LINKS, sheet: state.sheet ? `https://docs.google.com/spreadsheets/d/${state.sheet}/edit` : null, at: state.at ?? null, error: state.error ?? null, review: [...new Set((state.review ?? []).map(r => r.id))], altered: state.altered?.length ?? 0, gone: state.gone?.length ?? 0, unsent: store.get('SELECT COUNT(*) AS count FROM book_log WHERE sent=0').count, inbox: waiting().length, rows: store.get('SELECT COUNT(*) AS count FROM book_log').count }; },
    /** The sheet stays in the Drive. This PC only stops using it. */
    async stop() { await key.remove(); live.tell('vault', {}); },
  };
}
