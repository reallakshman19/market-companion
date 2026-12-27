const present = v => v != null && String(v).trim() !== '' && Number.isFinite(Number(v));
// Work in decimal integers through multiplication and fee subtraction. Round once per line.
export function paise(value, quantity = 1, fee = 0) {
  function parts(n) {
    const [number, exponent = '0'] = Number(n).toString().split('e');
    const decimals = number.split('.')[1]?.length ?? 0;
    return [BigInt(number.replace('.', '')), decimals - Number(exponent)];
  }
  const [v, a] = parts(value), [q, b] = parts(quantity), [f, c] = parts(fee);
  const scale = Math.max(2, a + b, c);
  const divisor = 10n ** BigInt(scale - 2);
  const net = v * q * 10n ** BigInt(scale - a - b) - f * 10n ** BigInt(scale - c);
  const rounded = (net + (net < 0 ? -1n : 1n) * (divisor / 2n)) / divisor;
  return Number(rounded);
}

export function settlement(rows) {
  return rows.map(r => {
    const sign = { buy: -1, sip: -1, sell: 1, dividend: 1, charge: -1, withdraw: -1, deposit: 1 }[r.kind];
    const fees = ['buy', 'sip', 'sell', 'dividend'].includes(r.kind) ? r.charges : 0;
    const expected = sign && present(fees) && present(r.price) && present(r.qty) ? paise(sign * r.price, r.qty, fees) : null;
    const actual = present(r.reported) ? paise(r.reported) : null;
    const delta = expected == null || actual == null ? null : actual - expected;
    return { line: r.row, account: r.account, symbol: r.name, kind: r.kind,
      reported: actual == null ? null : actual / 100, expected: expected == null ? null : expected / 100,
      gap: delta == null ? null : delta / 100, status: actual == null ? 'No signed amount' :
        expected == null ? 'Check fees or entry' : delta ? 'Difference' : 'Agrees' };
  });
}

export function deduction(event, input) {
  if (!present(input.withheld) || !present(input.otherFees) || !present(input.credit)) return null;
  if (+input.withheld < 0 || +input.otherFees < 0 || +input.credit < 0) return null;
  const costs = paise(input.withheld) + paise(input.otherFees);
  return { creditGap: (paise(input.credit) + costs - paise(event.gross)) / 100,
    feeGap: present(event.charges) ? (costs - paise(event.charges)) / 100 : null };
}

export function adjustedMultiple(quote, basis, input) {
  if (![quote, basis, input.factor, input.adjustment, input.reference].every(present) ||
    !(+quote > 0 && +input.factor > 0 && +input.reference > 0)) return null;
  const adjusted = Number(basis) / Number(input.factor) + Number(input.adjustment);
  return adjusted > 0 ? { adjusted, gap: adjusted - Number(input.reference), ratio: quote / adjusted } : null;
}

export function rollingEarnings(annual, previous, current, factor) {
  if (![annual, previous, current, factor].every(present) || +factor <= 0) return null;
  return (+annual - Number(previous) + Number(current)) / +factor;
}
