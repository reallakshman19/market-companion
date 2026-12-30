// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MarketBContext } from './context.js';
import { Ranking } from './parts/Ranking.jsx';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
it('puts a held bank below the line in a box of its own, apart from what may be sold', async () => {
  const parts = { business: 'Business', price: 'Price', trend: 'Trend and risk', events: 'Events', news: 'News', web: 'Web' }, weights = { business: 25, price: 15, trend: 10, events: 10, news: 10, web: 30, ranked: 75, sell: 55 };
  const safety = { state: 'fails', words: 'no buy: it fails the safety check with net bad loans of 4%, and 3% is the most' }, review = 'Review this one first: it fails the safety check with net bad loans of 4%, and 3% is the most. It has 48 points, and your line is 55';
  const row = { id: 'A', symbol: 'ALPHA', name: 'Alpha Bank', total: 48, stored: 33, web: 15, data: 90, ranked: true, held: true, place: 1, parts: { business: 10, price: 8, trend: 5, events: 5, news: 5 }, measures: [], missing: [], good: [], bad: [safety.words, 'profit −3% a year'], blocked: true, safety, review, note: '', wanted: { first: [], more: [], machine: [] }, facts: [], happened: [], announcements: [], headlines: [], research: [], sources: [] };
  vi.stubGlobal('fetch', async address => { const path = address.replace('/api/mb/v1', '').split('?')[0], body = path === '/ranking' ? { rows: [row], funds: [], notes: [], buy: [], sell: [], review: ['A'], parts, weights, usual: weights, facts: [{ name: 'ROE', unit: '%' }], versions: [], day: '2026-12-21', newsDays: 30, figures: 1, announcedSince: null, run: 'r' } : path === '/ranking/one' ? row : {}; return { ok: true, status: 200, json: async () => body }; });
  render(<MarketBContext.Provider value={{ now: Date.parse('2026-12-21T12:00:00Z'), go() {} }}><Ranking /></MarketBContext.Provider>);
  expect(await screen.findByText('Banks and other lenders you hold, to review below 55')).toBeTruthy(); expect(screen.getByText('Nothing else you hold is below the line.')).toBeTruthy(); expect(screen.getByText(/Against: profit/).textContent).not.toMatch(/no buy/);
  fireEvent.click(screen.getByRole('button', { name: /ALPHA, 48 points/ })); expect((await screen.findByText(review + '.', { selector: 'p' })).className).toBe('ms-warn');
});
