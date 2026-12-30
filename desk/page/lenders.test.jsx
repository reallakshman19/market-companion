// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MarketBContext } from './context.js';
import { Ranking } from './parts/Ranking.jsx';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
it('shows what the safety check says of a bank, and why an insurer has no view', async () => {
  const parts = { business: 'Business', price: 'Price', trend: 'Trend and risk', events: 'Events', news: 'News', web: 'Web' }, weights = { business: 25, price: 15, trend: 10, events: 10, news: 10, web: 30, ranked: 75, sell: 55 }, points = { business: 17, price: 8, trend: 5, events: 5, news: 5 };
  const row = { symbol: 'ALPHA', name: 'Alpha Bank', total: 55, stored: 40, web: 15, data: 90, ranked: true, held: true, place: 1, parts: points, measures: [], missing: [], good: [], bad: [], note: '', wanted: { first: [], more: [], machine: [] }, facts: [], happened: [], announcements: [], headlines: [], research: [], sources: [] };
  const rows = [{ ...row, id: 'A', blocked: true, safety: { state: 'unchecked', words: 'no buy yet: the safety check couldn\'t be made, with no figure of its own, or only an old one, for total capital' } }, { ...row, id: 'C', symbol: 'GAMMA', name: 'Gamma Bank', blocked: false, safety: { state: 'clear', words: 'the safety check found nothing. That is no reason to buy' } }, { ...row, id: 'B', symbol: 'BETA', name: 'Beta Life', ranked: true, noView: 'no view: an insurer needs a scorecard of its own' }];
  vi.stubGlobal('fetch', async address => { const [path, query] = address.replace('/api/mb/v1', '').split('?'), body = path === '/ranking' ? { rows, funds: [], notes: [], buy: [], sell: ['A', 'B', 'C'], parts, weights, usual: weights, facts: [{ name: 'ROE', unit: '%' }], versions: [], day: '2026-12-21', newsDays: 30, figures: 2, announcedSince: null, run: 'r' } : path === '/ranking/one' ? rows.find(item => item.id === new URLSearchParams(query).get('key')) : {}; return { ok: true, status: 200, json: async () => body }; });
  render(<MarketBContext.Provider value={{ now: Date.parse('2026-12-21T12:00:00Z'), go() {} }}><Ranking /></MarketBContext.Provider>);
  fireEvent.click(await screen.findByRole('button', { name: /ALPHA, 55 points/ })); expect(screen.getByText('What has enough points is kept out by the safety check.')).toBeTruthy(); expect(await screen.findByText(/^Safety check: no buy yet: .*It takes no points and makes no sale\.$/)).toBeTruthy(); fireEvent.click(screen.getAllByText('Close').at(-1));
  fireEvent.click(screen.getByRole('button', { name: /BETA, 55 points/ })); expect(await screen.findByText(/It gets no view: an insurer/)).toBeTruthy(); expect(screen.queryByText(/Safety check/)).toBeNull(); fireEvent.click(screen.getAllByText('Close').at(-1));
  fireEvent.click(screen.getByRole('button', { name: /GAMMA, 55 points/ })); expect((await screen.findByText(/That is no reason to buy/)).className).toBe('ms-note'); expect(screen.queryByText(/makes no sale/)).toBeNull();
});
