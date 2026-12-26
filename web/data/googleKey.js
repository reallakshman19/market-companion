/** Signing in to Google from this page. The key Google gives lasts about an hour and is only ever in memory. */
import { SCOPE } from '../../shared/vault/google.js';

const SCRIPT = 'https://accounts.google.com/gsi/client', CLIENT = 'newsapp.market-google-client.v1';
export const isClient = text => /^[\w.-]{3,120}\.apps\.googleusercontent\.com$/.test(text ?? '');

export function createGoogleKey({ store = globalThis.localStorage, now = Date.now } = {}) {
  let access = null, loading = null; const listeners = new Set(), tell = () => { for (const listener of listeners) listener(); };
  const client = () => { try { const kept = store?.getItem(CLIENT); return isClient(kept) ? kept : null; } catch { return null; } };
  const load = () => (loading ??= new Promise((resolve, reject) => {
    if (globalThis.google?.accounts?.oauth2) { resolve(); return; }
    const script = document.createElement('script'); script.src = SCRIPT; script.async = true; script.onload = () => resolve(); script.onerror = () => { loading = null; script.remove(); reject(new Error('Google did not answer. Check the connection')); }; document.head.append(script);
  }));
  const refuse = text => { throw Object.assign(new Error(text), { status: 401 }); };
  return {
    client, link(id) { if (isClient(id)) try { store.setItem(CLIENT, id); } catch { /* The next visit asks again. */ } }, unlink() { try { store.removeItem(CLIENT); } catch { /* Nothing was kept. */ } access = null; },
    onChange: listener => listeners.add(listener), ready: () => Boolean(client()) && access?.until > now(), token: async () => (access?.until > now() ? access.token : refuse('Press Sync to sign in to Google again')),
    /** Loads Google's own sign-in code ahead, so that its window opens with the press itself. */
    prepare: () => (client() ? load().catch(() => {}) : null),
    async signIn() {
      if (!client()) refuse('This phone is not linked to your sheet yet'); await load();
      await new Promise((resolve, reject) => {
        const asker = globalThis.google.accounts.oauth2.initTokenClient({
          client_id: client(), scope: SCOPE, prompt: '',
          callback: said => { if (!said.access_token || !String(said.scope ?? '').split(' ').includes(SCOPE)) { reject(new Error('Google did not get your permission to use the app’s own sheet')); return; } access = { token: said.access_token, until: now() + (Number(said.expires_in) - 120) * 1000 }; tell(); resolve(); },
          error_callback: said => reject(new Error(said?.type === 'popup_failed_to_open' ? 'The browser blocked Google’s window. Allow pop-ups for this page' : 'Google’s window was closed before it was done')),
        });
        asker.requestAccessToken();
      });
    },
  };
}
