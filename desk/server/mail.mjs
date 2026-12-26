/**
 * Contract notes from Gmail. This PC asks Google for mails that carry one, opens the PDF here, and puts its trades
 * into the inbox. It has a permission of its own, only to read, and only when you switch it on. Texts of mails are not
 * read or kept. What a mail says never does anything but fill the inbox, where you see it first.
 */
import fs from 'node:fs';
import path from 'node:path';
import { readShared } from '../../shared/files/toInbox.js';
import { readPrivate, writePrivate } from './auth.mjs';

export const MAIL_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';
const ROOT = 'https://gmail.googleapis.com/gmail/v1/users/me/messages', ENABLE = 'https://console.cloud.google.com/apis/library/gmail.googleapis.com', MOST = 15 * 1024 * 1024, DAY = 86_400_000;
const refuse = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
const filesIn = part => [...(/\.pdf$/i.test(part?.filename ?? '') && part.body?.attachmentId && part.body.size <= MOST ? [{ name: part.filename, id: part.body.attachmentId }] : []), ...(part?.parts ?? []).flatMap(filesIn)];

export function createMail({ folder, key, clock, store, vault, live, fetchImpl = fetch, log = () => {} }) {
  const file = path.join(folder, 'mail-words'), state = () => { const { savedAt: _, ...kept } = store.doc('mail', 'state') ?? {}; return { done: {}, ...kept }; }, setState = patch => store.putDoc('mail', 'state', { ...state(), ...patch });
  let words = [], flight = null, timer = null; try { words = JSON.parse(readPrivate(file) || '[]'); } catch { words = []; }
  const hide = text => words.reduce((all, word) => all.replaceAll(word, '[password]'), key.hide(text));
  async function ask(address) {
    const reply = await fetchImpl(address, { headers: { Authorization: 'Bearer ' + await key.token() }, signal: AbortSignal.timeout(30_000) }), said = await reply.json().catch(() => ({})); if (reply.ok) return said;
    if (reply.status === 401) { key.forgetAccess(); refuse('Google wants you to sign in again', 401); } if (/has not been used|is disabled|accessNotConfigured/i.test(JSON.stringify(said))) refuse('The Gmail API is not switched on yet in your Google project', 502);
    return refuse(`Gmail answered ${reply.status}`, 502);
  }
  /** One PDF: with no password first, then with each that is kept here. */
  async function open(name, bytes) {
    for (const password of ['', ...words]) { try { return await readShared({ name, bytes, password, now: clock.now() }); } catch (error) { if (!error.needsPassword) return { error: error.message }; } }
    return { locked: true };
  }
  async function turn({ days } = {}) {
    const old = state(), since = days ?? (old.at ? Math.min(60, Math.ceil((clock.now() - old.at) / DAY) + 5) : 30), done = { ...old.done }, count = { mails: 0, trades: 0, locked: 0, unread: 0 }; let page = '', turns = 0;
    do {
      const list = await ask(`${ROOT}?${new URLSearchParams({ q: `has:attachment filename:pdf "contract note" newer_than:${since}d`, maxResults: '50', ...(page ? { pageToken: page } : {}) })}`); page = list.nextPageToken ?? ''; turns += 1;
      for (const { id } of list.messages ?? []) {
        // A file that asked for a password is tried again once there is another one.
        if (done[id] && !(done[id].locked && done[id].tried !== words.length)) continue;
        const mail = await ask(`${ROOT}/${encodeURIComponent(id)}?format=full&fields=${encodeURIComponent('id,payload')}`), from = /@([\w.-]+)/.exec(mail.payload?.headers?.find(head => /^from$/i.test(head.name))?.value ?? '')?.[1]?.toLowerCase() ?? '', result = { t: clock.now() }; count.mails += 1;
        for (const each of filesIn(mail.payload)) {
          const { data } = await ask(`${ROOT}/${encodeURIComponent(id)}/attachments/${encodeURIComponent(each.id)}`), found = await open(each.name, new Uint8Array(Buffer.from(String(data ?? ''), 'base64url')));
          if (found.locked) { result.locked = true; result.tried = words.length; } else if (found.error || found.what !== 'note') result.other = true;
          else { count.trades += vault.receive(found.rows.map(row => ({ ...row, by: 'mail', proof: `${row.proof}, mail from ${from || 'an unknown sender'}` }))); if (found.about.unread || found.about.whole === false) count.unread += 1; }
        }
        done[id] = result; setState({ done });
      }
    } while (page && turns < 5);
    const oldest = clock.now() - 90 * DAY, kept = Object.fromEntries(Object.entries(done).filter(([, item]) => item.t > oldest)); count.locked = Object.values(kept).filter(item => item.locked).length;
    setState({ done: kept, at: clock.now(), last: count, error: null }); live.tell('vault', {}); return count;
  }
  const run = options => (flight ??= turn(options).catch(error => { setState({ error: hide(error.message) }); live.tell('vault', {}); throw error; }).finally(() => { flight = null; }));
  return {
    run, hide, key,
    status() { const { at = null, last = null, error = null } = state(); return { client: Boolean(key.status().client), ready: key.status().ready, refused: key.status().refused, at, last, error, words: words.length, links: { gmail: ENABLE } }; },
    address: () => key.address(), signedIn() { live.tell('vault', {}); run().catch(error => log('Gmail: ' + hide(error.message))); },
    addWord(word) { const clean = String(word ?? '').trim(); if (!clean || clean.length > 100) refuse('Enter the password'); if (!words.includes(clean)) { words = [...words, clean].slice(-8); writePrivate(file, JSON.stringify(words)); } },
    forgetWords() { words = []; fs.rmSync(file, { force: true }); },
    /** Contract notes come in the evening. From six on it looks once an hour, and otherwise once a day. */
    start() { const look = () => { if (!key.status().ready) return; const ago = clock.now() - (state().at ?? 0), evening = Number(new Date(clock.now() + 5.5 * 3_600_000).toISOString().slice(11, 13)) >= 18; if (ago > (evening ? 55 * 60_000 : 20 * 3_600_000)) run().catch(error => log('Gmail: ' + hide(error.message))); }; timer = setInterval(look, 10 * 60_000); timer.unref?.(); look(); },
    end() { clearInterval(timer); },
    async stop() { await key.remove(); this.forgetWords(); store.dropDoc('mail', 'state'); live.tell('vault', {}); },
  };
}
