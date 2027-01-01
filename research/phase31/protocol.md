# Phase 31 | Pre-scoring protocol

This is a research experiment only. No model tuning, price signals or deployment. The 20 symbols in universe.json were fixed before collection, screened for absence from previous research rosters and disjoint from Phase 30. No replacements. This is a deliberately selected survivor sample, not random. June 30 IST cutoffs in 2023–25, subsequent March consolidated operating profit in INR crore. Primary holdout is FY2026, a new target year on new companies. Do not collect its label filings until Sol locks and verifies every forecast. Earlier years are secondary historical replays. Earlier outcomes can be subsequent packets’ public inputs. No joint forecasts, no outcome joins before sealing. Issuer and year masking mitigates model recall but cannot rule it out. Never describe this as a live forward trial.

## Controls carried forward

Reuse Phase 30's March consolidated XBRL checks, prior and current annual positive sales and operating profit, 31 March period ends, public filing by June 30, no restatement backfills or price data. Revenue from operations minus expenses plus finance costs, excluding exceptional items, other income and tax. Reconcile pretax within INR 0.05 crore on annual and March quarter. Require a verified subsequent filing for scoring, log every exclusion. Count losses in primary error. Score every method on identical rows.

Use the same Phase 30 model module, model, effort, prompt, packet schema, 4,600 byte ceiling, time and response limits. One signed-in GPT-6.2-sol high request per eligible cutoff, up to 80 jobs, concurrency three, 90 seconds each, zero retries. Rejected or missing forecasts use D. Check IDs and response format, not the truth of every rationale. All individual growth forecasts including deterministic inputs bounded at ±300% before blending, no limit on outcomes. Report Phase 30's original controls as well as the matched bounded replay.

Sample one contemporaneous Q4 transcript or results release per issuer and cutoff from NSE spring disclosures. Check issuer, timestamp, page and literal extract. Use dated operational excerpts and verified company-wide numerical projections only, excluding clearly standalone-only, segment-only, multi-year targets, analyst assertions, qualitative claims and bookings as sales. D is a management-derived estimate, not reported profit guidance. At a revenue growth midpoint use unchanged operating margin. At an operating margin midpoint use flat revenue unless both inputs exist. For EBITDA margin use the same sales assumption then deduct last annual depreciation and amortization. A stated annual sales amount can replace growth. Keep partial estimates and EBITDA proxies distinct from a complete operating-margin and growth pair. No matched guide means D repeats last profit for the benchmark and fallback, and the guide block is omitted from the blend. Disclosure coverage is sampled, not exhaustive.

## Prespecified combinations

Work in year-on-year growth percentage points. Core is median of zero growth, last annual operating profit growth and four times March quarter operating profit converted to annual growth. Hybrid is the arithmetic mean of core, S, AI and D when matched. Drop one block and average the others for ablations. Also test core with D when available. AI sees D, so dropping D removes its explicit weight only.

S projects annual sales times operating margin. P is the median prior annual sales growth among other eligible companies in the sector at the same cutoff, zero if none, fixed before outcome matching. Q is the issuer's March quarter year-on-year sales growth, annual growth if the denominator is nonpositive. Use these accounting proxies for sector drivers.

- Software uses mean of Q and P at current annual margin for demand momentum.
- Gas uses flat sales at the mean of the two annual margins for spread normalization.
- Defence uses P and the combined two-year operating margin to smooth milestone deliveries.
- Engineering and construction (EPC) uses median of annual sales growth, Q and P at the mean of March and annual margins for execution and cost recovery. Use annual margin if March revenue is nonpositive.

The same four formulas in that order are mapped to IT, Energy, Pharma and Consumer only for a Phase 30 sensitivity replay. These are hypotheses, not direct measurements of contracts, gas volumes or order conversion. The model sees its own dated figures, D and disclosures as before. The sector block is separate. No learned weights. Forecasts can be correlated.

## Decision

Report paired mean absolute growth error in percentage points (lower wins), medians, signed bias, positive-outcome percentage errors, wins, accepted-only, by cutoff, sector and guidance status and leave-one-out checks. No promotion unless the hybrid beats every standalone and the no-AI, no-sector, core-with-guide alternatives in the primary holdout and pooled panel, remains ahead dropping each year and each sector in the pooled panel, and beats D on matched guidance. Separate matched tests for genuine four-block coverage and complete guidance. Zero coverage is unresolved. AI's incremental test is hybrid vs no-AI. No inference of stock performance, calibrated confidence or forecast authority from this small retrospective exercise.
