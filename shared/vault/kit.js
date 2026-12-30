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
export const LOOKUP = `Every day at 22:45 India time (21:15 in Muscat): fill in missing company figures in my sheet Market_Vault. Read its tab "Read me first" and follow it. If you can't open the sheet, tell me and stop.

1. Choose three companies in the tab Ranking whose State says not ranked. Take those with "yes" under I hold first, then those whose Note says worth a look-up. Skip a company that got a figure in the tab Facts in the last 30 days.
2. Look up these figures on the web for each of them, for the whole group (consolidated):
   - Every company: Sales growth, 3 years, a year; Profit growth, 3 years, a year; P/E; P/E of its sector
   - Also, if it is not a bank or lender: ROCE; Operating cash to profit; Liabilities to assets
   - Also, if it is a bank or lender: ROE; ROA
   - Spare, if one of these can't be found: Promoters, change in a year; Foreign funds, change in a year. Without a spare, one missing figure keeps the company without a place. If a company has no promoters, the change is 0.
   One page often has most of them, such as https://www.screener.in/company/ITC/consolidated/ with the company's NSE symbol in place of ITC.
   Careful with Liabilities to assets: many pages count the shareholders' money under Total liabilities. Take off equity capital and reserves first, then divide by total assets. A result of 100 is wrong.
   P/E of its sector must come from a page that names the sector or industry. The middle of a few similar companies is not enough.
3. Add one row to the tab Facts for each figure:
   - ID: F-, today's date and a number, such as F-20261227-1
   - Name and ISIN: copied from the tab Ranking
   - Fact: the name exactly as written above. Value: only the number
   - Link: the page that shows it, or that has the numbers you worked it out from
   - Date of the fact: the last day of the business year, such as 2026-03-31. For both P/E figures, today. For the spare figures, the last day of the newest quarter
   - Unit: use the exact unit from Read me first. Include the consolidated period and calculation basis under Period.
   - Points: empty
4. Check that the page is about the same company. If two pages clearly disagree, trust the company's own report. If you still can't tell, or there was a loss that makes the figure meaningless, leave it out. Use no memory, and don't guess.
5. For these three and for every company I hold, look at the last 7 days in the news archive. If something from the list "What happened" in the tab "Read me first" took place, open the article, and add it to Facts with its link and date, unless it is there already.
6. If fewer than three companies are left in step 1, renew the P/E of the companies I hold when it is older than 30 days.

At the end, tell me in one line for each company what you added and what you didn't find.`;
export const EVENING = 'Every evening at 20:30 India time: look for new mails from my broker and my fund houses that need no password. For each trade in them, add one row to the tab Inbox of my sheet Market_Vault, by the rules in its tab "Read me first". If a value is missing, leave it empty. Then tell me in one line how many rows you added.';

/** Everything an assistant needs without the sheet: for a free plan, or when Google is down. */
export function withoutSheet({ day, run, weights, buy, held, facts }) {
  const line = row => `${row.symbol} | ${row.name} | ${row.ranked ? 'ranked' : 'not ranked'} | ${row.total} | ${row.stored ?? ''} | ${row.web ?? ''} | ${row.data}% | ${row.held ? 'yes' : 'no'} | ${row.good.join('; ')} | ${row.bad.join('; ')} | ${row.missing.join('; ')}${row.review || row.note ? ' | ' + [row.review, row.note].filter(Boolean).join('. ') : ''}`, review = held.some(row => row.review);
  return `A program ranked these companies for ${day} (Run ${run}) with my own formula. Explain the result, don't replace it with your opinion.

Rules
1. Total is stored points plus web points. Web points start at ${weights.web / 2}. Use the displayed scores. Report any additional facts separately for review.
2. Buy: the three highest totals of at least ${weights.sell}. Leave out a bank whose Against begins with "no buy". Say if I already hold one. Sell: only what I hold, with a total below ${weights.sell}, lowest first.${review ? ' Review: a bank or other lender I hold whose Note begins with "Review". It is no sale. Say why it needs a look.' : ''}
3. Leave out what is not ranked, and say why.
4. Every figure needs a record: from the table below, or a link. Something you only remember counts nothing.
5. End with one line for each name, exactly in this form:
${review ? 'buy, sell or review' : 'buy or sell'} | symbol | total | stored | web | one reason for | one reason against | Run ${run} and cited IDs

Symbol | Name | State | Total | Stored | Web | Data there | I hold | For | Against | What is missing | Note
${[...buy, ...held.filter(row => !buy.some(other => other.id === row.id))].map(line).join('\n')}

Accepted evidence by company
${[...new Set([...buy, ...held].flatMap(row => row.sources ?? []))].join('\n')}

Facts with points: ${facts.filter(fact => fact.points).map(fact => `${fact.name} ${fact.points > 0 ? '+' : ''}${fact.points}`).join('; ')}.`;
}
