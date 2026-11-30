"""
What fills the gap: a class for every village speaker (brief v3 §8.2), from the existing infrastructure
(build_infrastructure.py) and the speakers' places (site_speakers.py, raw/infra/speaker_points.npz).

  A  mount on an existing tall structure with power   a mast or tower within mount_km, or a school, health site or
                                                      place of worship within mount_km that has an observed power
                                                      line within mount_power_km
  B  mount on an existing structure, add solar        a school, health site or place of worship within mount_km
  C  new mast near power                              an observed or predicted MV line within grid_km
  D  new mast, off-grid                               everything else
  E  at a major ranger hub                            the speaker nearest each major hub of the hub design
Rules, distances and costs: analysis/data/gap_params.json (TBR). OpenStreetMap completeness varies a lot across the
basin, so the share that can reuse something is a lower bound.

Writes data/gaps.json: counts and cost per class, per country and per major-hub area, and each cell's mix for the map.
"""
import json, os, base64
import numpy as np
from scipy.spatial import cKDTree

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "..", "data")
RAW = os.path.join(HERE, "..", "raw")
load = lambda f: json.load(open(os.path.join(DATA, f), encoding="utf-8"))
KM = lambda lon, lat: np.c_[np.asarray(lon) * 111.32 * np.cos(np.radians(np.asarray(lat))), np.asarray(lat) * 110.57]
CL = "ABCDE"


def main():
    G = load("gap_params.json"); P = load("population.json"); H = load("hubs.json")
    S = np.load(os.path.join(RAW, "infra", "speaker_points.npz")); I = np.load(os.path.join(RAW, "infra", "infra.npz"))
    lon, lat, n = S["lon"], S["lat"], S["n"]
    xy = KM(lon, lat)
    mount, mpow, grid = G["mount_km"]["base"], G["mount_power_km"]["base"], G["grid_km"]["base"]
    near = lambda pts, r: (cKDTree(KM(pts[:, 0], pts[:, 1])).query(xy, distance_upper_bound=r)[0] <= r) if len(pts) else np.zeros(len(xy), bool)

    tower = near(I["towers"], mount)
    st = I["struct"]
    powered = np.zeros(len(st), bool)
    if len(st) and len(I["power"]):
        powered = cKDTree(KM(I["power"][:, 0], I["power"][:, 1])).query(KM(st[:, 0], st[:, 1]), distance_upper_bound=mpow)[0] <= mpow
    struct_any = near(st, mount)
    struct_pow = near(st[powered], mount) if powered.any() else np.zeros(len(xy), bool)
    lines = np.vstack([a for a in (I["power"], I["pred"]) if len(a)])
    near_grid = near(lines, grid)
    cls = np.where(tower | struct_pow, 0, np.where(struct_any, 1, np.where(near_grid, 2, 3)))

    # E: one speaker per major hub (the nearest speaker place)
    mj = np.array([[m[0], m[1]] for m in H["majors"]])
    _, e_idx = cKDTree(xy).query(KM(mj[:, 0], mj[:, 1]))
    nE = np.zeros(len(xy)); np.add.at(nE, e_idx, 1); nE = np.minimum(nE, n)

    # counts per class, speakers weighted (a place can hold several speakers)
    w = np.zeros((len(xy), 5)); w[np.arange(len(xy)), cls] = n - nE; w[:, 4] = nE
    usd = np.array([G["classes"][c]["usd"] for c in CL])
    tot = w.sum(0)
    print("speakers by class: " + ", ".join(f"{c} {int(t):,}" for c, t in zip(CL, tot)) + f"  (total {int(tot.sum()):,})")
    flat = float(load("acoustic_params.json")["params"]["t1_installed_usd"]["base"])
    cost, flat_cost = float((tot * usd).sum()), float(tot.sum() * flat)
    print(f"installed cost ${cost / 1e6:,.0f}M against ${flat_cost / 1e6:,.0f}M at a flat ${flat:,.0f}; reuse (A+B+E) {(tot[0] + tot[1] + tot[4]) / tot.sum():.1%}")

    # per grid cell, country and major-hub area
    idx = np.array(P["cells"]["i"]); nx, res = P["nx"], P["res_deg"]; pos = {int(g): k for k, g in enumerate(idx)}
    cell = np.array([pos.get(int(round((la - P["lat0"]) / res)) * nx + int(round((lo - P["lon0"]) / res)), -1) for lo, la in zip(lon, lat)])
    ok = cell >= 0
    per_cell = np.zeros((len(idx), 5)); np.add.at(per_cell, cell[ok], w[ok])
    np.save(os.path.join(RAW, "infra", "speaker_class_per_cell.npy"), per_cell)   # speakers per class per grid cell (cap_design.py)
    country = np.array(P["cells"]["country"]); cc = np.where(ok, country[np.maximum(cell, 0)], "?")
    by_country = {}
    for c in sorted(set(cc)):
        m = cc == c; t = w[m].sum(0)
        if t.sum() < 1: continue
        by_country[c] = {"speakers": int(round(t.sum())), **{k: int(round(v)) for k, v in zip(CL, t)}, "usd": int((t * usd).sum()), "reuse": round(float((t[0] + t[1] + t[4]) / t.sum()), 3)}
    _, hub = cKDTree(KM(mj[:, 0], mj[:, 1])).query(xy)
    per_hub = np.zeros((len(mj), 5)); np.add.at(per_hub, hub, w)
    dom = np.where(per_cell.sum(1) > 0, per_cell.argmax(1) + 1, 0)            # 0 none, 1..5 = A..E
    reuse = np.where(per_cell.sum(1) > 0, (per_cell[:, 0] + per_cell[:, 1] + per_cell[:, 4]) / np.maximum(per_cell.sum(1), 1e-9), 0)
    b64 = lambda a: base64.b64encode(np.asarray(a, np.uint8).tobytes()).decode()
    out = {
        "_note": "Gap classes for the village speakers (2041, base). OpenStreetMap completeness varies, so reuse is a lower bound. Rules and costs: gap_params.json (TBR).",
        "_method": __doc__.strip(), "params": G,
        "totals": {k: int(round(v)) for k, v in zip(CL, tot)}, "speakers": int(round(tot.sum())),
        "usd": int(cost), "usd_flat": int(flat_cost), "flat_usd_each": flat, "reuse": round(float((tot[0] + tot[1] + tot[4]) / tot.sum()), 4),
        "by_country": by_country,
        "hubs": {"reuse_median": round(float(np.median((per_hub[:, 0] + per_hub[:, 1] + per_hub[:, 4]) / np.maximum(per_hub.sum(1), 1))), 3),
                 "speakers": per_hub.sum(1).round().astype(int).tolist(), "D_share": np.round(per_hub[:, 3] / np.maximum(per_hub.sum(1), 1), 3).tolist()},
        "cells": {"dominant_b64": b64(dom), "reuse_b64": b64(np.round(reuse * 255)), "speakers_b64": b64(np.minimum(255, per_cell.sum(1).round()))},
        "inputs": {"towers": int(len(I["towers"])), "structures": int(len(st)), "structures_powered": int(powered.sum()),
                   "power_points": int(len(I["power"])), "predicted_points": int(len(I["pred"]))},
    }
    with open(os.path.join(DATA, "gaps.json"), "w") as f:
        json.dump(out, f, separators=(",", ":"))
    for c, v in by_country.items(): print(f"  {c}: {v['speakers']:,} speakers, A {v['A']:,} B {v['B']:,} C {v['C']:,} D {v['D']:,} E {v['E']:,}; reuse {v['reuse']:.0%}")
    print(f"gaps.json {os.path.getsize(os.path.join(DATA, 'gaps.json')) / 1e3:.0f} kB")


if __name__ == "__main__":
    main()
