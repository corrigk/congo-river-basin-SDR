"""
Under-canopy sensors: the risk map (brief v3 §11), on the basin grid (0.125 deg cells).

  risk_h(x)   = likelihood_h(x) x exposure_h(x) x (1 + w_PA x in_protected_area(x))
  priority(x) = sum over h of weight_h x normalize(risk_h(x))           (equal weights, team decision; poaching later)

  fire     likelihood: NASA FIRMS MODIS 2024 active fires (confidence >= 50, vegetation fires), all nine basin countries
           exposure:   rural and peri-urban people in the cell (2041; urban centres have other systems)
  flood    likelihood: GDACS flood alerts within 50 km (hazards.json), x1 near a river (within 7 km), x0.4 elsewhere;
           HAND (height above nearest drainage) not used yet
           exposure:   people in the cell and its eight neighbours (downstream proxy)
  mining   likelihood: IPIS artisanal mining sites (2018 release, World Bank mirror; eastern DRC only), workers per
           cell, x1.5 where armed presence was reported
           exposure:   rural and peri-urban people in the cell plus the miners
  normalize: log(1 + risk), divided by the 99th percentile of the cells with any risk, capped at 1
  w_PA = 1 (inside a WDPA protected area the risk doubles: sensors there also protect the park)

Also per cell: on a river, in a protected area, mining sites and those within 20 km of a protected area, so the page can
turn priority zones into sensor counts (fire meshes, water-level gauges, acoustic sensors and camera traps).

Writes data/sensor_priority.json (scores as base64 uint8, 0-255).
"""
import json, os, glob, base64, math
import numpy as np
import pandas as pd
import geopandas as gpd
from shapely.geometry import shape
from shapely.strtree import STRtree
from scipy.spatial import cKDTree

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "..", "data")
RAW = os.path.join(HERE, "..", "raw")
GEO = os.path.join(HERE, "..", "..", "src", "s3", "v2", "data", "geo.json")
load = lambda f: json.load(open(os.path.join(DATA, f), encoding="utf-8"))
b64 = lambda a: base64.b64encode(np.asarray(a, np.uint8).tobytes()).decode()


def norm(x):
    x = np.log1p(np.maximum(0, np.asarray(x, float)))
    top = np.percentile(x[x > 0], 99) if (x > 0).any() else 1
    return np.clip(x / top, 0, 1)


def main():
    P = load("population.json"); H = load("hazards.json")
    idx = np.array(P["cells"]["i"]); nx, res = P["nx"], P["res_deg"]
    lon = P["lon0"] + (idx % nx) * res; lat = P["lat0"] + (idx // nx) * res
    pos = {int(g): k for k, g in enumerate(idx)}; n = len(idx)
    pop = np.array(P["pop"]["2041"], float); d_river = np.array(P["cells"]["river_km"], float)
    cell = lambda lo, la: pos.get(int(np.round((la - P["lat0"]) / res)) * nx + int(np.round((lo - P["lon0"]) / res)))

    # ----- fire: FIRMS 2024, all countries -----
    fires = np.zeros(n)
    files = sorted(glob.glob(os.path.join(RAW, "firms", "modis_2024_*.csv")))
    det = 0
    for f in files:
        d = pd.read_csv(f, usecols=["latitude", "longitude", "confidence", "type"])
        d = d[(d.confidence >= 50) & (d["type"] == 0)]
        for lo, la in zip(d.longitude.values, d.latitude.values):
            k = cell(lo, la)
            if k is not None: fires[k] += 1; det += 1
    print(f"fires: {det:,} detections in the basin from {len(files)} country files")

    # ----- flood: GDACS alerts within 50 km, river proximity -----
    alerts = np.zeros(n)
    for e in H["floods"]["events"]:
        dkm = np.hypot((lon - e["lon"]) * 111.32 * np.cos(np.radians(lat)), (lat - e["lat"]) * 110.57)
        alerts += dkm <= 50
    river = d_river <= 7
    flood_l = alerts * np.where(river, 1.0, 0.4)
    # exposure: the cell and its neighbours
    xy = np.c_[lon * 111.32 * np.cos(np.radians(lat)), lat * 110.57]
    tree = cKDTree(xy)
    nb = tree.query_ball_point(xy, r=res * 111.32 * 1.5)
    pop_nb = np.array([pop[j].sum() for j in nb])

    # ----- mining: IPIS sites -----
    g = gpd.read_file("zip://" + os.path.join(RAW, "ipis", "cod_artisanal_mining_2018.zip") + "!COD_Arthisanal_Mining_2018/COD_ArthisanalMining_2018.shp")
    g = g.drop_duplicates(subset=["pcode"], keep="last")
    workers = np.zeros(n); sites = np.zeros(n, int); armed = np.zeros(n, bool)
    for _, s in g.iterrows():
        k = cell(float(s["longitude"]), float(s["latitude"]))
        if k is None: continue
        sites[k] += 1; workers[k] += float(s["workers_nu"]) if s["workers_nu"] == s["workers_nu"] else 50.0
        if s.get("presence") == 1: armed[k] = True                    # armed presence reported at the visit (army or armed group)
    mine_l = workers * np.where(armed, 1.5, 1.0)
    print(f"mining: {int(sites.sum()):,} sites in {int((sites > 0).sum())} cells, {int(workers.sum()):,} workers, armed presence in {int(armed.sum())} cells")

    # ----- protected areas (WDPA, the page's simplified layer) -----
    geo = json.load(open(GEO, encoding="utf-8"))
    polys = [shape(a["geometry"] if isinstance(a["geometry"], dict) else json.loads(a["geometry"].replace("'", '"'))) for a in geo["pa"]["areas"]]
    tr = STRtree(polys)
    pts = gpd.points_from_xy(lon, lat)
    in_pa = np.zeros(n, bool)
    for k, p in enumerate(pts):
        for j in tr.query(p):
            if polys[j].contains(p): in_pa[k] = True; break
    pa_cells = np.nonzero(in_pa)[0]
    near_pa = np.zeros(n, bool)
    if len(pa_cells): near_pa[np.unique(np.concatenate(tree.query_ball_point(xy[pa_cells], r=20)))] = True
    print(f"protected areas: {in_pa.sum():,} cells inside, {near_pa.sum():,} within 20 km")

    w_pa = 1.0
    rural = np.maximum(0, pop - np.array(load("speakers.json")["cells"]["urban"], float))   # urban centres: other systems
    risk = {
        "fire": fires * rural * (1 + w_pa * in_pa),
        "flood": flood_l * pop_nb * (1 + w_pa * in_pa),
        "mining": mine_l * (rural + workers) * (1 + w_pa * in_pa),
    }
    score = {h: norm(v) for h, v in risk.items()}
    pri = (score["fire"] + score["flood"] + score["mining"]) / 3
    for h, s_ in score.items(): print(f"  {h}: {int((s_ > 0).sum()):,} cells with risk; top-100 cells hold {pop[np.argsort(-s_)[:100]].sum() / 1e6:.1f}M people, {int(in_pa[np.argsort(-s_)[:100]].sum())} in protected areas")

    out = {
        "_note": "Sensor priority per grid cell (2041). Inputs: NASA FIRMS 2024, GDACS flood alerts, IPIS 2018 mining sites (eastern DRC), WDPA. Scores are 0-255.",
        "_method": __doc__.strip(), "weights": {"fire": 1, "flood": 1, "mining": 1}, "w_pa": w_pa,
        "scores_b64": {h: b64(np.round(s * 255)) for h, s in score.items()},
        "flags_b64": b64(river * 1 + in_pa * 2 + near_pa * 4),          # bit 0 river, bit 1 inside a protected area, bit 2 within 20 km
        "sites_b64": b64(np.minimum(255, sites)), "workers_b64": b64(np.minimum(255, np.round(workers / 100))),  # workers in hundreds
        "stats": {"fire_detections": det, "fire_files": [os.path.basename(f) for f in files], "flood_alerts": len(H["floods"]["events"]),
                  "mining_sites": int(sites.sum()), "mining_cells": int((sites > 0).sum()), "mining_workers": int(workers.sum()),
                  "mining_sites_near_pa": int(sites[near_pa].sum()), "pa_cells": int(in_pa.sum())},
        "sources": ["NASA FIRMS MODIS C6.1 2024 country files", "GDACS flood alerts (hazards.json)",
                    "IPIS artisanal mining sites 2018 (ODbL/CC BY 4.0 via World Bank Data Catalog 0038469)", "WDPA (page layer)"],
    }
    with open(os.path.join(DATA, "sensor_priority.json"), "w") as f:
        json.dump(out, f, separators=(",", ":"))
    print(f"sensor_priority.json {os.path.getsize(os.path.join(DATA, 'sensor_priority.json')) / 1e3:.0f} kB")


if __name__ == "__main__":
    main()
