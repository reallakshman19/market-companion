"""Replay locked estimates without a model, network access or third-party packages."""
import csv
import hashlib
import json
from pathlib import Path
from statistics import mean

from combine import blend, signals

HERE = Path(__file__).resolve().parent
CONTROLS = ("flat", "trend", "runRate", "D", "AI", "S", "core", "coreGuide",
            "noAI", "noSector")


def read(name):
    return json.loads((HERE / name).read_bytes())


def check_inputs():
    for name, digest in read("manifest.json")["published_inputs"].items():
        assert hashlib.sha256((HERE / name).read_bytes()).hexdigest() == digest, name
    policy = read("policy.json")
    assert policy["publication"] == dict(rank="within_complete_comparable_group",
                                         action="withheld", confidencePct=None, autoTrade=False)
    assert policy["control"]["points"] == [6, 7, 6, 0, 15]
    assert not any(policy["control"]["otherRankPoints"].values())
    assert not policy["forward"]["enabled"]


def score(phase):
    with (HERE / f"phase{phase}.csv").open(encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))
    assert len({(r["symbol"], r["cutoff_year"]) for r in rows}) == len(rows)
    cases = []
    for r in rows:
        prior = dict(revenue=float(r["previous_sales"]), op=float(r["previous_op"]),
                     q=dict(revenue=float(r["previous_march_sales"])))
        base = dict(revenue=float(r["base_sales"]), op=float(r["base_op"]),
                    q=dict(revenue=float(r["march_sales"]), op=float(r["march_op"])))
        cases.append(dict(year=int(r["cutoff_year"]), sector=r["sector"], symbol=r["symbol"],
                          previous=prior, base=base, guidancePct=float(r["guide_pct"])))
    scored = []
    for row, case in zip(rows, cases):
        # Missing outcomes must never change the peer set available at the cutoff.
        features = signals(case, cases)
        matched = case["guidancePct"] if row["guide_kind"] != "no matched guide" else None
        assert (matched is not None) == bool(row["guide_sources"])
        ai = float(row["ai_pct"])
        if row["status"] == "deterministic-fallback":
            assert ai == case["guidancePct"]
        else:
            assert row["status"] == "model-accepted"
        estimates = blend(features, matched is not None, ai)
        assert all(-300 <= p <= 300 for p in estimates.values())
        if not row["actual_op"]:
            assert row["exclusion"]
            continue
        growth = 100 * (float(row["actual_op"]) / case["base"]["op"] - 1)
        scored.append(dict(symbol=case["symbol"], year=case["year"], sector=case["sector"],
                           matched=matched is not None,
                           error={k: abs(v - growth) for k, v in estimates.items()}))
    return scored


def mae(rows, arm):
    return mean(x["error"][arm] for x in rows)


def beats_controls(rows):
    return all(mae(rows, "hybrid") < mae(rows, k) for k in CONTROLS)


def robust(rows, key):
    return all(beats_controls([x for x in rows if x[key] != value])
               for value in {x[key] for x in rows})


def main():
    if not __debug__:
        raise RuntimeError("Run with assertions enabled.")
    check_inputs()
    previous, all_rows = score(30), score(31)
    primary = [r for r in all_rows if r["year"] == 2025]
    assert {r["symbol"] for r in previous}.isdisjoint(r["symbol"] for r in all_rows)
    print("Mean absolute growth error (pp)       n    no-AI       AI   hybrid")
    for name, rows, n, expected in [
        ("Phase 30 bounded", previous, 73, (40.703, 39.285, 40.049)),
        ("Phase 31 pooled", all_rows, 49, (23.372, 22.643, 22.259)),
        ("FY2026 holdout", primary, 16, (13.470, 12.554, 12.537)),
        ("FY2026 matched", [r for r in primary if r["matched"]], 4, (12.677, 16.444, 12.860)),
        ("Pooled matched", [r for r in all_rows if r["matched"]], 12, (13.299, 18.155, 13.559)),
    ]:
        values = tuple(round(mae(rows, k), 3) for k in ("noAI", "AI", "hybrid"))
        assert (len(rows), values) == (n, expected), (name, values)
        print(f"{name:35} {n:2}", *(f"{v:8.3f}" for v in values))
    for rows in (primary, all_rows):
        assert beats_controls(rows)
        matched = [r for r in rows if r["matched"]]
        assert mae(matched, "noAI") < mae(matched, "hybrid") < mae(matched, "D")
    gain = {r["symbol"]: r["error"]["noAI"] - r["error"]["hybrid"] for r in primary}
    assert round(100 * gain["PNCINFRA"] / sum(gain.values()), 1) == 82.5
    assert round(mean(v for k, v in gain.items() if k != "PNCINFRA"), 3) == 0.174
    assert not robust(all_rows, "year")
    assert not robust(all_rows, "sector")
    print("Checkpoint reproduced. Both omission checks fail. Keep the blend experimental.")


if __name__ == "__main__":
    main()
