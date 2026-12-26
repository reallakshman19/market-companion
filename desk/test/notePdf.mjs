/** Made-up contract notes and depository statements, laid out the way brokers, NSDL and CDSL print them. Every name and figure is invented. */
const rs = value => Math.abs(value).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** trades: [side, name, isin, qty, gross, brokerage a unit]. Column edges are those of a wide page turned to fit. */
export function notePages(trades, { broker = 'Zerodha Broking Limited', day = '24/12/2026', number = 'CNT-26/27-1234567', wrap = false, net = 0, options = [], off = 0, brackets = false } = {}) {
  const page = [], put = (x, y, text, side) => page.push([x, y, String(text), side]); let y = 800;
  put(200, y, 'CONTRACT NOTE CUM TAX INVOICE'); put(28, y -= 14, broker); put(28, y -= 12, `Contract Note No: ${number}`); put(300, y, `Trade Date: ${day}`); put(28, y -= 12, 'Someone Invented'); put(300, y, 'PAN: ABCDE1234F'); put(28, y -= 12, 'UCC: ZZ9999'); y -= 20;
  for (const [x, text] of [[28, 'Order No.'], [90, 'Trade No.'], [140, 'Trade Time'], [186, 'Security / Contract'], [306, 'Buy(B) /'], [350, 'Quantity'], [400, 'Gross Rate'], [450, 'Brokerage'], [490, 'Net Rate'], [540, 'Net Total']]) put(x, y, text); y -= 16;
  let sum = 0, turn = 0;
  const line = ([side, name, isin, qty, gross, fee = 0]) => {
    const rate = side === 'B' ? gross + fee : gross - fee, total = (side === 'B' ? -1 : 1) * Math.round(qty * rate * 100) / 100; sum += total; turn += 1;
    put(28, y, 1100000000000000 + turn); put(100, y, 70000000 + turn); put(146, y, `10:${String(14 + turn).padStart(2, '0')}:33`);
    if (wrap) { put(186, y + 5, `${name} - EQ /`); put(186, y - 5, isin); } else put(186, y, isin ? `${name}-EQ/${isin}` : name);
    put(310, y, side); put(372, y, qty, 'right'); put(430, y, gross.toFixed(4), 'right'); put(470, y, fee.toFixed(4), 'right'); put(515, y, rate.toFixed(4), 'right'); put(575, y, brackets && total < 0 ? `(${rs(total)})` : `${total < 0 ? '-' : ''}${rs(total)}`, 'right'); y -= wrap ? 24 : 13; return total;
  };
  put(28, y, 'NSE - Capital Market - Normal'); y -= 14; trades.forEach(line); const cash = sum;
  if (options.length) { put(28, y, 'NSE - Derivatives - Normal'); y -= 14; options.forEach(line); }
  const levies = [['Taxable value of supply (Brokerage)', net ? 20 : 0], ['Exchange transaction charges', 1.52], ['CGST (@9% of Brok, SEBI, Trans & Clearing Charges)', 0], ['IGST (@18% of Brok, SEBI, Trans & Clearing Charges)', 0.27], ['Securities transaction tax', 51], ['SEBI turnover fees', 0.05], ['Stamp duty', 7.4]], cost = levies.reduce((all, [, value]) => all + value, 0);
  y -= 10; put(28, y, 'Pay in/Pay out obligation'); put(575, y, `${sum < 0 ? '-' : ''}${rs(sum)}`, 'right'); for (const [text, value] of levies) { y -= 12; put(28, y, text); put(575, y, rs(value), 'right'); }
  y -= 12; put(28, y, 'Net amount receivable/(payable by client)'); put(575, y, `${sum - cost < 0 ? '-' : ''}${rs(sum - cost + off)}`, 'right');
  return { pages: [page], cost: Math.round(cost * 100) / 100, sum: cash };
}
/** accounts: [{ broker, kind: 'NSDL' | 'CDSL', shares: [[isin, name, qty, price]], funds }], folios: [[isin, name, folio, units, average, nav]] */
export function dematPages(accounts, folios = [], { extra = [], total = null } = {}) {
  const pages = []; let page, y; const put = (x, text, side) => page.push([x, y, String(text), side]), fresh = () => { page = []; pages.push(page); y = 800; }, down = (step = 14) => { y -= step; if (y < 60) fresh(); };
  fresh(); put(180, 'NSDL Consolidated Account Statement'); down(); put(160, 'Statement for the period from 01-Nov-2026 to 30-Nov-2026'); down(); put(28, 'Someone Invented (PAN:ABCDE1234F)'); down(30); let sum = 0;
  for (const { broker, kind = 'NSDL', shares } of accounts) {
    put(28, `${kind} Demat Account`); down(); if (kind === 'CDSL') put(28, `DP Name : ${broker} DP ID : 12099900 CLIENT ID : 00000001`); else { put(28, broker); down(); put(28, 'DP ID: IN300999 Client ID: 10000001'); } down(); put(28, 'Equity Shares'); down();
    if (kind === 'CDSL') for (const [x, text] of [[28, 'ISIN'], [110, 'Security'], [280, 'Current Bal'], [340, 'Frozen Bal'], [400, 'Free Bal'], [460, 'Market Price'], [520, 'Value']]) put(x, text); else for (const [x, text] of [[28, 'ISIN'], [110, 'Company Name'], [300, 'Face Value'], [360, 'No. of Shares'], [430, 'Market Price'], [510, 'Value in']]) put(x, text); down();
    for (const [isin, name, qty, price] of shares) { const value = Math.round(qty * price * 100) / 100; sum += value; put(28, isin); put(110, name); if (kind === 'CDSL') { put(320, qty.toFixed(3), 'right'); put(380, '0.000', 'right'); put(440, qty.toFixed(3), 'right'); } else { put(340, '2.00', 'right'); put(400, qty.toLocaleString('en-IN'), 'right'); } put(500, rs(price), 'right'); put(570, rs(value), 'right'); down(10); put(110, 'Equity shares of face value'); down(16); }
    for (const [isin, name, ...numbers] of extra) { put(28, isin); put(110, name); numbers.forEach((text, at) => put(360 + at * 70, text, 'right')); down(26); }
  }
  if (folios.length) { put(28, 'Mutual Fund Folios (F)'); down(); for (const [x, text] of [[28, 'ISIN'], [110, 'ISIN Description'], [240, 'Folio No.'], [310, 'No. of Units'], [360, 'Average Cost'], [420, 'Total Cost'], [480, 'Current NAV'], [530, 'Current Value']]) put(x, text); down();
    for (const [isin, name, folio, units, average, nav] of folios) { const cost = Math.round(units * average * 100) / 100, value = Math.round(units * nav * 100) / 100; sum += value; put(28, isin); put(110, name); put(296, folio, 'right'); put(350, units.toFixed(3), 'right'); put(400, average.toFixed(4), 'right'); put(460, rs(cost), 'right'); put(508, nav.toFixed(4), 'right'); put(570, rs(value), 'right'); down(24); } }
  put(28, 'Grand Total'); put(570, rs(total ?? sum), 'right'); down(30); put(28, 'Transactions for the period'); down(); const first = accounts[0]?.shares[0]; if (first) { put(28, first[0]); put(110, first[1]); put(360, '5.000', 'right'); put(430, '2.000', 'right'); put(500, '10.000', 'right'); }
  return { pages, sum: Math.round(sum * 100) / 100 };
}
