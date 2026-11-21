"""
Ranger reach (brief v3 §10): REACH(T) = share of the target population whose travel time from the nearest ranger
station is at most T, for T = 30 min, 1 h, 4 h and 24 h. Rangers arrive from staffed stations only, so the stations
are the MAJOR hubs of the hub design (minor hubs are empty most of the time).

Travel: the SRR model (travel.py: boat 25 km/h on rivers, road 30, foot 3; 14 km cells, so within a cell the time is
taken as zero and "30 min" means about the same cell). Target population: 2041, rural and peri-urban (the design
denominator; urban centres excluded); all people reported too.

Curves: REACH(T) as stations are added in each design's order:
  hubs      the major hubs of the hub design (default: a long day out), in derivation order
  day       every speaker-derived site a full station (stations_from_speakers.py)
  srr       the SRR's coverage-optimised stations (mix mode)
Partner assumptions (other teams' systems, TBR with them):
  A-3 River Lift   faster river boats, 45 km/h instead of 25
  A-2 Ranger Wing  a drone overhead within 45 min of the alert anywhere within 60 km of a major hub (eyes on, not a
                   ranger arriving: reported as its own curve)

Outputs data/reach.json: the curves, the stations each target needs (80% within 4 h, 95% within 24 h, both TBR),
and each cell's band for the default design (rangers alone, with River Lift).
"""
import json, os, math
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra
from scipy.spatial import cKDTree
import travel as T

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "..", "data")
load = lambda f: json.load(open(os.path.join(DATA, f), encoding="utf-8"))
TS = [30, 60, 240, 1440]
LIFT_KMH, DRONE_KM = 45, 60
TARGETS = [(240, 0.80), (1440, 0.95)]


def graph(boat_kmh):
    tv = T.tv
    speed = np.where(T.d_river <= tv["corridor_km"], boat_kmh, np.where(T.d_road <= tv["corridor_km"], tv["road_kmh"], tv["foot_kmh"]))
    G = T.G.tocoo()
    r, c = G.row, G.col
    dist = np.hypot((np.cos(np.radians(T.lat[r])) * (T.lon[c] - T.lon[r])), (T.lat[c] - T.lat[r])) * T.KM_PER_DEG
    w = 0.5 * dist / speed[r] * 60 + 0.5 * dist / speed[c] * 60
    return coo_matrix((w, (r, c)), shape=G.shape).tocsr()


def cell_of(lon, lat):
    g = int(round((lat - T.P["lat0"]) / T.res)) * T.nx + int(round((lon - T.P["lon0"]) / T.res))
    return T.pos.get(g)


def curves(cells, G, pops, step):
    """REACH(T) after each `step` stations in order, for each population."""
    best = np.full(T.n, np.inf)
    out = {"n": [], **{f"{k}_{t}": [] for k in pops for t in TS}}
    for s in range(0, len(cells), 200):
        D = dijkstra(G, indices=cells[s:s + 200], limit=1440)
        for j in range(D.shape[0]):
            np.minimum(best, D[j], out=best)
            n = s + j + 1
            if n % step == 0 or n == len(cells) or n <= 10:
                out["n"].append(n)
                for k, p in pops.items():
                    for t in TS: out[f"{k}_{t}"].append(round(float(p[best <= t].sum() / p.sum()), 4))
    return out, best


def needed(cur, key_pop):
    res = {}
    for t, share in TARGETS:
        ys = cur[f"{key_pop}_{t}"]
        k = next((i for i, v in enumerate(ys) if v >= share), None)
        res[f"{share:.0%} within {t // 60} h" if t >= 60 else f"{share:.0%} within {t} min"] = cur["n"][k] if k is not None else None
    return res


def main():
    P = load("population.json"); S = load("speakers.json"); H = load("hubs.json"); SS = load("stations_speaker.json"); ST = load("stations.json")
    pop = np.array(P["pop"]["2041"], float); urban = np.array(S["cells"]["urban"], float)
    target = np.maximum(0, pop - urban)
    pops = {"target": target, "all": pop}
    order = lambda pts: np.array([c for c in (cell_of(lon, lat) for lon, lat in pts) if c is not None])
    designs = {
        "hubs": order([(m[0], m[1]) for m in H["majors"]]),
        "day": order([(s["lon"], s["lat"]) for s in SS["stations"]]),
        "srr": order([(s["lon"], s["lat"]) for s in ST["runs"]["mix_2041"]["stations"]]),
    }
    G0, GL = T.G, graph(LIFT_KMH)
    out = {"_note": "Travel times on the SRR travel model (14 km cells). Partner assumptions are TBR with A-2 and A-3.", "_method": __doc__.strip(),
           "T_min": TS, "targets": [{"T_min": t, "share": s} for t, s in TARGETS], "lift_kmh": LIFT_KMH, "drone_km": DRONE_KM,
           "pop_target": int(target.sum()), "pop_all": int(pop.sum()), "curves": {}, "needed": {}}
    for name, cells in designs.items():
        step = max(1, len(cells) // 120)
        cur, best = curves(cells, G0, pops, step)
        out["curves"][name] = cur; out["needed"][name] = needed(cur, "target")
        if name == "hubs":
            curL, bestL = curves(cells, GL, pops, step)
            out["curves"]["hubs_lift"] = curL; out["needed"]["hubs_lift"] = needed(curL, "target")
            # drones: within 60 km straight-line of a major hub, as hubs are added
            xy = np.c_[T.lon * np.cos(np.radians(T.lat)), T.lat] * T.KM_PER_DEG
            near = np.zeros(T.n, bool); dr = {"n": [], "target": [], "all": []}
            tree = cKDTree(xy)
            for j, c in enumerate(cells):
                near[tree.query_ball_point(xy[c], DRONE_KM)] = True
                n = j + 1
                if n % step == 0 or n == len(cells) or n <= 10:
                    dr["n"].append(n); dr["target"].append(round(float(target[near].sum() / target.sum()), 4)); dr["all"].append(round(float(pop[near].sum() / pop.sum()), 4))
            out["curves"]["hubs_drone"] = dr
            band = lambda b: "".join(str(next((i for i, t in enumerate(TS) if v <= t), 4)) for v in b)
            out["bands"] = {"alone": band(best), "lift": band(bestL), "drone": "".join("1" if v else "0" for v in near)}
            # people in each band (the map's legend), so the page prints the same shares as this script
            share = lambda b, p: [round(float(p[np.array([int(c) for c in b]) == i].sum() / p.sum()), 4) for i in range(5)]
            out["band_share"] = {f"{v}_{k}": share(out["bands"][v], p) for v in ("alone", "lift") for k, p in pops.items()}
            out["band_share"].update({f"drone_{k}": round(float(p[near].sum() / p.sum()), 4) for k, p in pops.items()})
            out["hubs_n"] = len(cells)
        last = {t: cur[f"target_{t}"][-1] for t in TS}
        print(f"{name:5}: {len(cells):5} stations; REACH 30 min {last[30]:.1%}, 1 h {last[60]:.1%}, 4 h {last[240]:.1%}, 24 h {last[1440]:.1%}; needed {out['needed'][name]}")
    L = out["curves"]["hubs_lift"]; D = out["curves"]["hubs_drone"]
    print(f"hubs + River Lift: 4 h {L['target_240'][-1]:.1%}, 24 h {L['target_1440'][-1]:.1%}; needed {out['needed']['hubs_lift']}; drones within {DRONE_KM} km: {D['target'][-1]:.1%}")
    with open(os.path.join(DATA, "reach.json"), "w") as f:
        json.dump(out, f, separators=(",", ":"))
    print(f"reach.json {os.path.getsize(os.path.join(DATA, 'reach.json')) / 1e3:.0f} kB")


if __name__ == "__main__":
    main()
