/**
 * The tone of a headline: a whole number from -3 (bad) to 3 (good). It only counts words and
 * phrases, so the same headline always gets the same number. 0 means neutral, or not clear.
 */
const PHRASES = [
  [3, 'record profit|bags? (?:.{0,40} )?orders?|wins? (?:.{0,40} )?(?:orders?|contracts?)|secures? (?:.{0,40} )?(?:orders?|contracts?)|rating upgraded|upgrades? to buy|swings? to profit|turns? profitable'],
  [2, 'record high|all[- ]time high|life(?:time)? high|52[- ]week high|raises? target|target raised|raises? (?:.{0,20} )?guidance|beats? (?:.{0,20} )?estimates|debt[- ]free|buy rating|bonus issue|profit (?:rises?|jumps?|surges?|grows?|soars?|zooms?|doubles?|up)|upper circuit|order win'],
  [1, 'rate cuts?|cuts? (?:repo|rates?|interest rates?)|loss(?:es)? narrows?|narrows? loss(?:es)?|recovers? loss(?:es)?|pares? loss(?:es)?|erases? loss(?:es)?|inflation (?:eases?|cools?|falls?|slows?|drops?|dips?)|cuts? debt|reduces? debt|tax cuts?|duty cuts?|snaps? losing (?:streak|run)|lower inflation|in (?:the )?green'],
  [-1, 'rate hikes?|hikes? (?:repo|rates?|interest rates?)|inflation (?:rises?|jumps?|accelerates?|surges?|spikes?|climbs?)|profit booking|erases? gains?|pares? gains?|gives? up gains?|show[- ]cause notice|tax (?:demand|notice)|fresh low|wider deficit|deficit widens?|in (?:the )?red'],
  [-2, '52[- ]week low|record low|all[- ]time low|life(?:time)? low|cuts? target|target cut|cuts? (?:.{0,20} )?guidance|miss(?:es)? (?:.{0,20} )?estimates|sell rating|profit (?:falls?|declines?|drops?|slips?|plunges?|tumbles?|slumps?|dips?|down)|loss(?:es)? widens?|lower circuit|job cuts?|sell[- ]?offs?|form 483|import alert'],
  [-3, 'rating downgraded|net loss|swings? to loss|warning letter|loan default|defaults? on|files? for bankruptcy|insolvency proceedings'],
];
const WORDS = {
  3: 'multibagger',
  2: 'surge surges surged surging soar soars soared soaring rally rallies rallied zoom zooms zoomed skyrockets outperform outperforms upgrade upgrades upgraded doubles triples turnaround buyback',
  1: 'rise rises rose rising gain gains gained gaining jump jumps jumped higher climb climbs climbed climbing advance advances advanced rebound rebounds rebounded recover recovers recovered recovery grow grows grew growing growth boost boosts boosted strong stronger strength robust expand expands expansion approval approves approved dividend positive bullish optimistic optimism improve improves improved accelerates beats tops wins relief upbeat resilient healthy attractive',
  '-1': 'fall falls fell falling drop drops dropped dropping slip slips slipped slipping decline declines declined declining dip dips dipped lower ease weak weaker weakens weakness weigh weighs drag drags dragged loses lost loss losses miss misses missed concern concerns worry worries fear fears delay delays delayed bearish resign resigns resigned quits warns warning halt halts halted strike slows slowdown pressure volatile uncertainty risk risks subdued muted sluggish shortfall penalty fined fine dispute lawsuit crunch',
  '-2': 'plunge plunges plunged plunging tumble tumbles tumbled tumbling tank tanks tanked slump slumps slumped slumping sink sinks sank nosedives downgrade downgrades downgraded probe raid raids raided ban bans banned evasion irregularities recall layoffs layoff crisis selloff underperform recession',
  '-3': 'crash crashes crashed crashing fraud scam default defaults defaulted bankruptcy bankrupt insolvency embezzlement collapse collapses collapsed',
};
const WORTH = new Map(Object.entries(WORDS).flatMap(([worth, words]) => words.split(' ').map(word => [word, Number(worth)])));
const PATTERNS = PHRASES.map(([worth, text]) => [worth, new RegExp(`\\b(?:${text})\\b`, 'gi')]);
const TURNS = new Set(['no', 'not', 'without', 'never', "don't", "won't", "isn't", "doesn't", 'unlikely', 'avoids', 'avoid', 'denies', 'rejects']);

export function toneOf(title) {
  let sum = 0, rest = String(title ?? '').normalize('NFKC').replace(/[’‘]/g, "'");
  for (const [worth, pattern] of PATTERNS) rest = rest.replace(pattern, () => { sum += worth; return ' ; '; });
  const words = rest.toLowerCase().split(/[^a-z0-9';-]+/).filter(Boolean);
  words.forEach((word, index) => {
    const worth = WORTH.get(word);
    if (worth) sum += TURNS.has(words[index - 1]) || TURNS.has(words[index - 2]) ? 0 : worth;
  });
  return Math.max(-3, Math.min(3, sum));
}
