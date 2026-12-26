/** Words of a PDF page, put together into lines. */
export function linesOf(items) {
  const kept = [];
  for (const item of items) {
    if (!item.text.trim()) continue;
    // Some statements print a date twice, a hair apart, to make it look bold.
    if (kept.some(other => other.text === item.text && Math.abs(other.x - item.x) < 2 && Math.abs(other.y - item.y) < 3)) continue;
    kept.push(item);
  }
  kept.sort((a, b) => b.y - a.y || a.x - b.x);
  const rows = [];
  for (const item of kept) { const row = rows.at(-1); if (row && row.y - item.y < 2) row.items.push(item); else rows.push({ y: item.y, items: [item] }); }
  return rows.map(({ y, items: parts }) => {
    const words = [];
    for (const item of parts.sort((a, b) => a.x - b.x)) {
      const each = item.w / item.text.length;
      for (const match of item.text.matchAll(/\S+/g)) {
        const from = item.x + each * match.index, to = from + each * match[0].length, last = words.at(-1);
        // Letters set one by one belong to one word.
        if (last && match.index === 0 && last.item !== item && from - last.to < 0.12 * (item.h || 8)) { last.text += match[0]; last.to = to; last.item = item; } else words.push({ text: match[0], from, to, item });
      }
    }
    return { y, words, text: words.map(word => word.text).join(' ') };
  });
}
