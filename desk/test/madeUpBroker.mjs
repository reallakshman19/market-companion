/** A stand-in for Zerodha's own access, as far as Market_Desk reads from it. All figures are invented. */
import { createHash } from 'node:crypto';

export const KITE_KEY = 'madeupkey0123456', KITE_SECRET = 'madeupsecret0123456789abcdefghij';
const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } }), data = value => json({ status: 'success', data: value }), no = (error_type, message, status) => json({ status: 'error', error_type, message }, status);
export function madeUpBroker() {
  const asked = [], state = { trades: [], holdings: [], funds: [], ended: false };
  return { state, asked, async fetchImpl(address, { method = 'GET', headers = {}, body } = {}) {
    const url = new URL(address); asked.push(`${method} ${url.pathname}`); if (headers['X-Kite-Version'] !== '3') return no('InputException', 'version', 400);
    if (method === 'POST' && url.pathname === '/session/token') { const said = new URLSearchParams(body), good = createHash('sha256').update(KITE_KEY + 'made-up-request' + KITE_SECRET).digest('hex'); return said.get('api_key') === KITE_KEY && said.get('checksum') === good ? data({ access_token: 'madeupaccess', user_name: 'Someone Invented' }) : no('TokenException', 'Token is invalid or has expired.', 403); }
    if (method !== 'GET') return no('PermissionException', 'nothing else is asked for', 400); if (state.ended || headers.Authorization !== `token ${KITE_KEY}:madeupaccess`) return no('TokenException', 'Incorrect `api_key` or `access_token`.', 403);
    return { '/trades': () => data(state.trades), '/portfolio/holdings': () => data(state.holdings), '/mf/holdings': () => (state.funds ? data(state.funds) : no('GeneralException', 'no funds here', 500)) }[url.pathname]?.() ?? no('GeneralException', 'no such route', 404);
  } };
}
