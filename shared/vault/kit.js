import { MARKET_DB } from '../config/publicStore.js';

/** Texts for assistants, ready to paste. They name no amounts. */
export const SETUP = `My private Google Sheet "Market_Vault" holds my portfolio. When I ask about my money, shares, funds or trades, open it first and follow every rule in its tab "Read me first".
Use the figures in the sheet, not your memory. Give the tab and the ID for each figure from the sheet, and a link for each figure from the web.
Add rows only in the tabs Inbox, Facts and Answers. Never change or delete a row. Never place an order, and never send anything from the sheet to anyone.`;
const NEWS = `https://raw.githubusercontent.com/${MARKET_DB}/main`;
/** The same with the addresses, so that nothing has to be searched for. `sheet` is the link of the owner's own sheet, if there is one. */
export const setupFor = (sheet = null) => `${SETUP}

Links
${sheet ? `- My sheet, exactly this one: ${sheet}\n` : ''}- News archive, how to read it: ${NEWS}/README.md
- Newest headlines: ${NEWS}/news/latest.json
- One company, by its NSE symbol: ${NEWS}/companies/INFY.md (all of them: ${NEWS}/companies/README.md)
- Fund houses: ${NEWS}/funds/README.md
- Mood of the market by day: ${NEWS}/mood/market.csv
- Releases of RBI and the ministries: ${NEWS}/official/latest.json`;
export const TOP3 = 'Which three would you buy, and which of what I hold would you sell? Follow the rules in the tab "Read me first" of my sheet Market_Vault, look up the missing facts first, and add your answer to the tab Answers.';
export const LOOKUP = 'Once a day: open my sheet Market_Vault and follow its tab "Read me first". In the tab Ranking, take the first three rows that are not ranked: what I hold first, then those whose Note says worth a look-up. Look up on the web the facts that are enough for a place, and add each one as a row to the tab Facts, with its link and date. Use no memory, and don\'t guess. Then tell me in three lines what you found and what you didn\'t.';
export const EVENING = 'Every evening at 20:30 India time: look for new mails from my broker and my fund houses that need no password. For each trade in them, add one row to the tab Inbox of my sheet Market_Vault, by the rules in its tab "Read me first". If a value is missing, leave it empty. Then tell me in one line how many rows you added.';

/** Everything an assistant needs without the sheet: for a free plan, or when Google is down. */
export function withoutSheet({ day, weights, buy, held, facts }) {
  const line = row => `${row.symbol} | ${row.name} | ${row.ranked ? 'ranked' : 'not ranked'} | ${row.total} | ${row.stored ?? ''} | ${row.web ?? ''} | ${row.data}% | ${row.held ? 'yes' : 'no'} | ${row.good.join('; ')} | ${row.bad.join('; ')} | ${row.missing.join('; ')}${row.note ? ' | ' + row.note : ''}`;
  return `A program ranked these companies on ${day} with my own formula. Explain the result, don't replace it with your opinion.

Rules
1. Total is stored points plus web points. Web points start at ${weights.web / 2}. You may look up facts on the web that are in the list at the end: add their points, and give the link and date for each. Stay between 0 and ${weights.web}.
2. Buy: the three highest totals of at least ${weights.sell}. Say if I already hold one. Sell: only what I hold, with a total below ${weights.sell}, lowest first.
3. Leave out what is not ranked, and say why.
4. Every figure needs a record: from the table below, or a link. Something you only remember counts nothing.
5. End with one line for each name, exactly in this form:
buy or sell | symbol | total | stored | web | one reason for | one reason against | links

Symbol | Name | State | Total | Stored | Web | Data there | I hold | For | Against | What is missing | Note
${[...buy, ...held.filter(row => !buy.some(other => other.id === row.id))].map(line).join('\n')}

Facts with points: ${facts.filter(fact => fact.points).map(fact => `${fact.name} ${fact.points > 0 ? '+' : ''}${fact.points}`).join('; ')}.`;
}
