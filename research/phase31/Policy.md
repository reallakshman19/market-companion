# Market Companion architecture checkpoint

The Phase 20 structure stays frozen through Phase 31. This is a summary of the reviewed design with the Phase 29 authority decision applied. The [reviewed settings](policy.json) retain their historical research status. They describe experiments and do not configure the deployed app. The original full design and reference engine are identified by digest in [the manifest](manifest.json).

## Two entry routes

| Request | Lock before analysis | Return |
| --- | --- | --- |
| Five named stocks | Requested order, dated identities, horizon, comparable groups and one research share per slot | One evidence card per slot. Keep ambiguous or unresolved names visible. Never replace them with other securities. |
| Sector and outlook | Dated membership, weights, eligibility, business groups and separate common research budget | Coverage, comparable company research and separately supported scenarios. A basket must be labeled as such. Without verified membership, withhold the index list. |

Use one local evidence and calculation service. A security with identical cutoff, peer set and policy must have the same financial calculation through either route. Record source, publication time, currency, units, reporting scope, period, page or field, and calculation. Keep reported facts distinct from estimates, counterevidence and questions for follow-up.

## Authority and failure behavior

- Use local validation to admit evidence. Models may extract facts, propose explanations and challenge assumptions. Model memory carries no evidentiary or ranking weight.
- Keep research effort separate from financial ordering, scenario analysis and investment decisions. For named stocks the research budget is split equally by slot. For sectors the historical setting reserves 40% for shared research and 60% for members. A failed branch leaves its share unused.
- If a model is unavailable, retain independently verified calculations and mark the missing analysis. If the validator is unavailable, withhold new claims that depend on it. Preserve dated prior results with their original status. Never silently substitute another period, peer set or evidence threshold.
- Use F34 only for historical comparison. Its points are 6 for sales growth, 7 for profit growth, 6 for margin, 0 for cash conversion and 15 for relative P/E. Forward F34-Q remains disabled. No automatic stock selector qualified in Phase 29.
- Keep the Phase 31 blend experimental. Forecast fallbacks in the replay are a trial policy only. No automatic Buy, Sell or Hold decisions, confidence percentages or orders. An abstention remains an abstention.

A future structural change needs a separate reviewed decision. This checkpoint changes no product configuration, model connections or production routes.
