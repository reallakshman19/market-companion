# Phase 31 | Architecture freeze and earnings forecast checkpoint

**Decision** — Retain the [two research routes and authority boundaries](Policy.md). Keep the combined forecast experimental. The apparent advantage over AI alone disappeared when individual years or sectors were omitted. This checkpoint does not start another experiment or change application behavior.

## Evidence

The [protocol](protocol.md) set equal weight for each available block. These were a median of three calculations, a sector accounting proxy, AI and a matched management estimate when available. All forecasts use the same ±300% bounds. Outcomes remain unrestricted. Lower mean absolute error of operating profit growth in percentage points is better.

| Sample | Cases | Without AI | AI with fallback | Combined |
| --- | ---: | ---: | ---: | ---: |
| Phase 30 bounded replay | 73 | 40.703 | 39.285 | 40.049 |
| Phase 31 pooled | 49 | 23.372 | 22.643 | 22.259 |
| FY2026 primary holdout | 16 | 13.470 | 12.554 | 12.537 |
| FY2026 with matched management inputs | 4 | 12.677 | 16.444 | 12.860 |
| All matched management inputs | 12 | 13.299 | 18.155 | 13.559 |

The primary sample covered new issuers and a new target year. Outcomes were retrieved after the forecast lock. Earlier labels can appear in later base filings. The companies were selected retrospectively and model recall cannot be excluded. Absolute results across phases reflect different sectors and periods. The original Phase 30 simple controls were uncapped.

Of 60 issuer-years, nine failed input checks. There were 46 accepted forecasts, two route errors and three possibly dispatched jobs lost during an interruption. All five used the deterministic fallback with no retries. GSPL FY2026 lacked a qualifying filing and KNRCON FY2025 failed its period check. Both remain in the inputs for peer calculations. The other 49 outcomes cover 18 issuers across software, gas, defence and engineering. Six management estimates used growth and EBITDA margins, five used EBITDA margins only and one used growth only. No case had both revenue growth and a directly usable operating margin.

**Interpretation.** [PNC Infratech, page 9](https://nsearchives.nseindia.com/corporate/PNCINFRA_10062025113400_EarningCallTRanscript.pdf#page=9) accounted for 82.5% of the holdout improvement over the combination without AI. The model saw a gross revenue and margin outlook excluded from the benchmark because consolidated scope was uncertain. A mechanical conversion of that outlook yields −53.97%, close to AI’s −54%. Dropping PNC leaves a 0.174-point mean advantage. Any subsequent attribution test should apply the same evidence admission rules to both paths. This trial cannot establish investment returns.

## Offline verification

From the repository root, run `python -B research/phase31/replay.py` with Python 3.10 or newer. Use the standard library with assertions enabled. The script verifies input hashes, compares cohorts, reconstructs the bounded calculations and checks the omission results. Success means the recorded decision was reproduced, including the failed robustness checks.

[Phase 30 inputs](phase30.csv) and [Phase 31 inputs](phase31.csv) contain crore amounts, year-on-year percentage estimates and linked filings. The cutoff is 30 June IST and the target ends the following March. The model and management-derived estimates are fixed inputs. The replay does not call a provider, refetch evidence or revalidate the source documents. [The manifest](manifest.json) distinguishes published input hashes from the private workspace archive. Line endings for published files use LF. Provider logs, full disclosure extracts, raw filings and private workspace paths stay outside this PR.
