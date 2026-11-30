"""
The pilot's contrast (brief v3 decision: pilot Mbandaka, contrast Kinshasa): what the same alerting rules do in a
river town in the forest and in a megacity. Both on GRID3 settlement blocks (build_settlements.py), 2041.

For each area:
  people             in blocks, and the share in urban centres (Degree of Urbanisation, build_urbanisation.py)
  design rule        urban centres get phones and radio first; village speakers go on the other blocks
                     (site_speakers.py's siting: voice radius out of a village into forest, 534 m at night)
  voice everywhere   what it would take to cover the urban centres by voice too: a speaker heard indoors with the
                     windows open (town ambient 55 dBA + 10 dB margin + 12 dB building loss = 77 dB) over open built-up
                     ground (8 dB per doubling, air absorption, no forest)
  cost               speakers at the basin's mean gap-class cost per speaker (classify_gap.py)

Writes data/pilot_contrast.json. No new downloads: terrain and canopy profiles for Kinshasa would need two more tile
windows (Copernicus GLO-30 S05 E015, ETH canopy S06E015), not read yet.
"""
import json, os, math
import numpy as np
from site_speakers import greedy_blocks, village_radius, AP, R0
from build_urbanisation import load_worldpop, classify

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "..", "data")
BLOCKS = os.path.join(HERE, "..", "raw", "grid3", "blocks.npz")
AREAS = [{"name": "Mbandaka", "lon0": 18.0, "lon1": 18.7, "lat0": 0.0, "lat1": 0.6, "note": "river town in the forest, Équateur"},
         {"name": "Kinshasa", "lon0": 15.1, "lon1": 15.6, "lat0": -4.6, "lat1": -4.2, "note": "megacity on the Congo"}]
v = lambda k: AP[k]["base"]


def town_radius_m():
    """Open built-up ground, indoor with windows open: the level falls below 77 dB at this distance."""
    thr = v("ambient_town_dba") + v("margin_db") + v("building_open_db")
    L0, D, air = v("src_t1_db"), v("d_land_db"), v("air_db_km")
    r = R0
    while L0 - D * math.log2(r / R0) - air * (r - R0) / 1000 >= thr and r < 5000: r += 5
    return r - 5, thr


def main():
    B = np.load(BLOCKS)
    P = json.load(open(os.path.join(DATA, "population.json"))); G = json.load(open(os.path.join(DATA, "gaps.json")))
    a, tr, km2 = load_worldpop(); centre = classify(a, km2)[0]
    f = float(np.sum(P["pop"]["2041"])) / float(a.sum())
    usd_each = G["usd"] / G["speakers"]
    r_v = village_radius("base"); r_t, thr_t = town_radius_m()
    out = []
    for A in AREAS:
        m = (B["lon"] >= A["lon0"]) & (B["lon"] <= A["lon1"]) & (B["lat"] >= A["lat0"]) & (B["lat"] <= A["lat1"])
        lon, lat = B["lon"][m].astype(float), B["lat"][m].astype(float)
        pop = B["pop2020"][m].astype(float) * f; area = B["area_km2"][m].astype(float)
        bc, br = (~tr) * (lon, lat)
        urb = centre[np.clip(np.floor(br).astype(int), 0, a.shape[0] - 1), np.clip(np.floor(bc).astype(int), 0, a.shape[1] - 1)]
        xy = np.c_[lon * 111.32 * np.cos(np.radians(lat)), lat * 110.57]
        k = ~urb
        _, nn, hh, _ = greedy_blocks(xy[k], pop[k], area[k], r_v / 1000, v("t1_cutoff_people"))
        _, nu, hu, _ = greedy_blocks(xy[urb], pop[urb], area[urb], r_t / 1000, v("t1_cutoff_people")) if urb.any() else (None, np.zeros(0), np.zeros(0), None)
        km2_ = float(area.sum())
        row = {**A, "people": int(pop.sum()), "urban_share": round(float(pop[urb].sum() / pop.sum()), 3), "area_km2": round(km2_, 1),
               "density": round(float(pop.sum() / km2_)), "design_people": int(pop[k].sum()),
               "speakers": int(nn.sum()), "heard": int(hh.sum()), "heard_pct": round(float(hh.sum() / max(pop[k].sum(), 1) * 100), 1),
               "people_per_speaker": round(float(hh.sum() / max(nn.sum(), 1))), "usd": int(nn.sum() * usd_each),
               "urban_speakers": int(nu.sum()), "urban_heard": int(hu.sum()), "urban_usd": int(nu.sum() * usd_each),
               "urban_people_per_speaker": round(float(hu.sum() / max(nu.sum(), 1)))}
        out.append(row)
        print(f"{A['name']}: {row['people']:,} people (2041), {row['urban_share']:.0%} in urban centres; design rule: {row['speakers']:,} speakers reach "
              f"{row['heard_pct']}% of the other {row['design_people']:,} ({row['people_per_speaker']} each), ${row['usd'] / 1e6:.1f}M; "
              f"voice in the urban centres too: +{row['urban_speakers']:,} speakers ({row['urban_people_per_speaker']} each), +${row['urban_usd'] / 1e6:.1f}M")
    res = {"_note": "Mbandaka (pilot) and Kinshasa (contrast) on GRID3 blocks, 2041. Speaker costs at the basin's mean gap-class cost.",
           "_method": __doc__.strip(), "village_radius_m": round(r_v), "town_radius_m": round(r_t), "town_threshold_db": thr_t,
           "usd_per_speaker": round(usd_each), "areas": out}
    with open(os.path.join(DATA, "pilot_contrast.json"), "w") as fh:
        json.dump(res, fh, indent=1)
    print(f"village voice radius {r_v:.0f} m (night, into forest); town radius {r_t:.0f} m (indoors, windows open, {thr_t} dB)")


if __name__ == "__main__":
    main()
