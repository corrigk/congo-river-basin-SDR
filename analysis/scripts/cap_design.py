"""
Within the cap (brief v3 decision: show the over-cap design and cost-constrained options side by side): what part of
the Design chain fits the $400M cap?

The village speakers roll out hazard-first (site_speakers.py's order: people heard per speaker x (1 + hazard score),
by grid cell). For each share of the speakers, from the first 2% to all of them:
  speakers      how many, the people they reach (2041, rural and peri-urban design population), mean hazard
  install cost  each cell's speakers at their gap-class cost (classify_gap.py; raw/infra/speaker_class_per_cell.npy)
  receivers     the hamlets' receivers (site_speakers.py) plus one $10-25 receiver in each village whose speaker is
                not built yet, so S3-05 still holds everywhere (receivers alone meet it)
  ranger hubs   the hub derivation (hubs_from_speakers.py) re-run on just those speakers, for the default trip
                (12 h to a minor hub); the page and the Trades engine cost them with the station design's settings

Writes data/cap_chain.json. The Trades engine (design.chain.share) and the "Within the cap" page read it.
"""
import json, os, math
import numpy as np
import travel as T
import hubs_from_speakers as HB

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "..", "data")
RAW = os.path.join(HERE, "..", "raw")
load = lambda f: json.load(open(os.path.join(DATA, f), encoding="utf-8"))
SHARES = [0.02, 0.05, 0.1, 0.15, 0.2, 0.3, 0.4, 0.5, 0.65, 0.8, 1.0]
XS = [200, 400, 800, 1500, 3000]
TD = 12


def main():
    S = load("speakers.json"); G = load("gap_params.json"); HJ = load("hubs.json")
    c = S["cells"]; t1 = np.array(c["t1"], float); heard = np.array(c["heard"], float); hz = np.array(c["hazard"], float)
    design_pop = S["by_year"]["2041"]["design_pop"]; t2 = S["by_year"]["2041"]["t2"]
    per_cell = np.load(os.path.join(RAW, "infra", "speaker_class_per_cell.npy"))
    usd = np.array([G["classes"][k]["usd"] for k in "ABCDE"])
    cost = per_cell @ usd                                             # install cost per cell, all its speakers
    with np.errstate(divide="ignore", invalid="ignore"):
        pr = np.where(t1 > 0, heard / t1 * (1 + hz), -1)
    order = np.argsort(-pr); order = order[t1[order] > 0]
    cum = np.cumsum(t1[order]); total = t1.sum()

    HB.T_DAY_RUN[0] = TD * 60
    R8 = T.reach(T.cand, TD * 60, times=True)
    out = []
    for share in SHARES:
        k = int(np.searchsorted(cum, share * total - 1e-9)) + 1
        cells = order[:k]
        sub = np.zeros_like(t1); sub[cells] = t1[cells]
        n = int(round(sub.sum()))
        hubs, hub_of = HB.service_hubs(sub)
        hub_cells = np.array(sorted({h[0] for h in hubs}))
        Rr = T.reach(np.setdiff1d(hub_cells, T.cand), TD * 60, times=True)
        Rfar = T.reach(hub_cells, HB.T_FAR, times=True)
        rows = []
        for X in XS:
            M, ch, un = HB.majors(hubs, X, R8, Rr, Rfar)
            s, _ = HB.summarise(hubs, M, ch, un)
            rows.append({"X": X, **s})
        out.append({
            "share": share, "speakers": n, "cells": int(k), "heard": int(heard[cells].sum()),
            "heard_pct": round(float(heard[cells].sum() / design_pop * 100), 1), "hazard": round(float((hz[cells] * t1[cells]).sum() / t1[cells].sum()), 3),
            "usd": int(cost[cells].sum()), "receivers": int(t2 + (total - n)),
            "hubs": {"speakers": n, "t_local_h": HB.T_LOCAL / 60, "t_day_h": TD, "t_days": [TD], "min_minor": HB.MIN_MINOR,
                     "sweep": {str(TD): rows}, "trip_modes": HJ["trip_modes"]},
        })
        r0 = rows[2]
        print(f"  {share:>5.0%}: {n:>7,} speakers in {k:>5,} cells reach {out[-1]['heard_pct']:>5.1f}% (hazard {out[-1]['hazard']:.2f}), install ${out[-1]['usd'] / 1e6:>5.0f}M; "
              f"hubs at X 800: {r0['majors']} major, {r0['minors']} minor, {r0['village_stays']} village", flush=True)
    res = {"_note": "Hazard-first rollouts of the village speakers with the ranger hubs each needs (12 h to a minor hub). Costs with the station design's settings are computed on the page and in the Trades engine.",
           "_method": __doc__.strip(), "design_pop": design_pop, "t2": t2, "speakers_total": int(total), "shares": out}
    with open(os.path.join(DATA, "cap_chain.json"), "w") as f:
        json.dump(res, f, separators=(",", ":"))
    print(f"cap_chain.json {os.path.getsize(os.path.join(DATA, 'cap_chain.json')) / 1e3:.0f} kB")


if __name__ == "__main__":
    main()
