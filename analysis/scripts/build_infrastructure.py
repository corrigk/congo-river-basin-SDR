"""
Existing infrastructure in the basin (brief v3 §8.1): what speakers can mount on or draw power from, and what the
crews travel on. Reads the large raw files from SDR_RAW (default C:/Users/kevin/sdr-raw, outside OneDrive; see
analysis/README.md for the downloads):

  osm/*.osm.pbf            OpenStreetMap, Geofabrik country extracts (ODbL), nine basin countries
      power lines          power=line / minor_line / cable                       (OBSERVED distribution and transmission)
      masts and towers     man_made=mast / tower / communications_tower, tower:type=communication   (cell sites proxy)
      structures           amenity=school / hospital / clinic / doctors / place_of_worship, healthcare=*,
                           building=school / church / mosque / hospital                        (mount candidates)
      roads                highway=trunk / primary / secondary / tertiary
  gridfinder/grid.gpkg     gridfinder predicted MV network (Arderne et al. 2020, CC BY 4.0; about 75% accurate)
  hydrorivers/*.zip        HydroRIVERS v1.0 Africa (HydroSHEDS): rivers with a mean flow over 100 m3/s as navigable

Clipped to the basin's grid cells. Writes:
  raw/infra/infra.npz      full-detail points and line vertices for classify_gap.py (not committed)
  data/infrastructure.json simplified layers for the page (lines simplified to about 1 km, points per type)
"""
import json, os, sys, time, zipfile
import numpy as np
import osmium
import geopandas as gpd
from shapely.geometry import LineString, box
from shapely.ops import unary_union

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "..", "data")
RAW = os.path.join(HERE, "..", "raw")
SDR_RAW = os.environ.get("SDR_RAW", "C:/Users/kevin/sdr-raw")
P = json.load(open(os.path.join(DATA, "population.json")))
idx = np.array(P["cells"]["i"]); nx, res = P["nx"], P["res_deg"]
CLON = P["lon0"] + (idx % nx) * res; CLAT = P["lat0"] + (idx // nx) * res
POS = {int(g): k for k, g in enumerate(idx)}
BBOX = (CLON.min() - res, CLAT.min() - res, CLON.max() + res, CLAT.max() + res)
in_basin = lambda lon, lat: POS.get(int(round((lat - P["lat0"]) / res)) * nx + int(round((lon - P["lon0"]) / res))) is not None

MOUNT_AMENITY = {"school": "school", "hospital": "health", "clinic": "health", "doctors": "health", "health_post": "health", "place_of_worship": "worship"}
MOUNT_BUILDING = {"school": "school", "church": "worship", "mosque": "worship", "cathedral": "worship", "chapel": "worship", "hospital": "health"}
ROADS = {"trunk": 0, "trunk_link": 0, "primary": 1, "primary_link": 1, "secondary": 2, "secondary_link": 2, "tertiary": 3}


class H(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.power, self.roads, self.towers, self.struct = [], [], [], []

    def _pt(self, lon, lat, tags):
        if not (BBOX[0] <= lon <= BBOX[2] and BBOX[1] <= lat <= BBOX[3]): return
        mm, tt = tags.get("man_made"), tags.get("tower:type")
        if mm in ("mast", "communications_tower") or (mm == "tower" and tt in ("communication", None)) or tt == "communication":
            self.towers.append((lon, lat))
        kind = MOUNT_AMENITY.get(tags.get("amenity")) or MOUNT_BUILDING.get(tags.get("building")) or ("health" if tags.get("healthcare") else None)
        if kind: self.struct.append((lon, lat, kind))

    def node(self, n):
        if n.tags and n.location.valid(): self._pt(n.location.lon, n.location.lat, n.tags)

    def way(self, w):
        t = w.tags
        pw, hw = t.get("power"), t.get("highway")
        want_line = pw in ("line", "minor_line", "cable") or hw in ROADS
        want_pt = t.get("man_made") or t.get("amenity") in MOUNT_AMENITY or t.get("building") in MOUNT_BUILDING or t.get("healthcare")
        if not (want_line or want_pt): return
        try:
            c = [(nd.lon, nd.lat) for nd in w.nodes if nd.location.valid()]
        except osmium.InvalidLocationError:
            return
        if len(c) < 1: return
        xs = [p[0] for p in c]; ys = [p[1] for p in c]
        if max(xs) < BBOX[0] or min(xs) > BBOX[2] or max(ys) < BBOX[1] or min(ys) > BBOX[3]: return
        if want_line and len(c) >= 2:
            if pw in ("line", "minor_line", "cable"): self.power.append((pw, c))
            else: self.roads.append((ROADS[hw], c))
        if want_pt: self._pt(sum(xs) / len(xs), sum(ys) / len(ys), t)


def lines_in_basin(lines):
    """Keep the parts of each line whose vertices fall in basin cells."""
    out = []
    for attr, c in lines:
        run = []
        for p in c:
            if in_basin(*p): run.append(p)
            else:
                if len(run) >= 2: out.append((attr, run))
                run = []
        if len(run) >= 2: out.append((attr, run))
    return out


def simplify(lines, tol):
    res_ = []
    for attr, c in lines:
        s = LineString(c).simplify(tol)
        if s.length >= tol: res_.append((attr, [[round(x, 3), round(y, 3)] for x, y in s.coords]))
    return res_


def km(lines):
    return sum(LineString(c).length * 111.32 * np.cos(np.radians(np.mean([p[1] for p in c]))) for _, c in lines)


def main():
    os.makedirs(os.path.join(RAW, "infra"), exist_ok=True)
    h = H()
    for f in sorted(os.listdir(os.path.join(SDR_RAW, "osm"))):
        if not f.endswith(".osm.pbf"): continue
        t0 = time.time(); before = (len(h.power), len(h.roads), len(h.towers), len(h.struct))
        h.apply_file(os.path.join(SDR_RAW, "osm", f), locations=True, idx="flex_mem")
        print(f"  {f}: +{len(h.power) - before[0]} power lines, +{len(h.roads) - before[1]} roads, +{len(h.towers) - before[2]} towers, "
              f"+{len(h.struct) - before[3]} structures ({time.time() - t0:.0f} s)", flush=True)
    power = lines_in_basin(h.power); roads = lines_in_basin(h.roads)
    towers = [p for p in h.towers if in_basin(*p)]; struct = [p for p in h.struct if in_basin(p[0], p[1])]
    print(f"OSM in the basin: {len(power):,} power line parts ({km(power):,.0f} km), {len(roads):,} road parts ({km(roads):,.0f} km), "
          f"{len(towers):,} masts and towers, {len(struct):,} structures", flush=True)

    # gridfinder: predicted MV lines in the basin box, then clipped to basin cells
    g = gpd.read_file(os.path.join(SDR_RAW, "gridfinder", "grid.gpkg"), bbox=BBOX)
    pred = []
    for geom in g.geometry:
        for part in (geom.geoms if geom.geom_type.startswith("Multi") else [geom]):
            pred.append(("predicted", list(part.coords)))
    pred = lines_in_basin(pred)
    print(f"gridfinder in the basin: {len(pred):,} parts ({km(pred):,.0f} km)", flush=True)

    # HydroRIVERS: navigable proxy = mean flow over 100 m3/s
    zf = os.path.join(SDR_RAW, "hydrorivers", "HydroRIVERS_v10_af_shp.zip")
    shp = [n for n in zipfile.ZipFile(zf).namelist() if n.endswith(".shp")][0]
    r = gpd.read_file(f"zip://{zf}!{shp}", bbox=BBOX, where="DIS_AV_CMS > 100")
    rivers = lines_in_basin([(float(d), list(geom.coords)) for d, geom in zip(r.DIS_AV_CMS, r.geometry) if geom is not None])
    print(f"HydroRIVERS navigable (>100 m3/s) in the basin: {len(rivers):,} reaches ({km(rivers):,.0f} km)", flush=True)

    # full detail for the gap classification
    def verts(lines, step_km=0.2):
        """Points every 200 m along the lines (vertices alone can be kilometres apart on straight lines)."""
        out = []
        for _, c in lines:
            c = np.asarray(c, float)
            for (x0, y0), (x1, y1) in zip(c[:-1], c[1:]):
                d = np.hypot((x1 - x0) * 111.32 * np.cos(np.radians(y0)), (y1 - y0) * 110.57)
                k = max(1, int(np.ceil(d / step_km)))
                t = np.arange(k) / k
                out.append(np.c_[x0 + t * (x1 - x0), y0 + t * (y1 - y0)])
            out.append(c[-1:])
        return np.vstack(out) if out else np.zeros((0, 2))
    np.savez_compressed(os.path.join(RAW, "infra", "infra.npz"), power=verts(power), pred=verts(pred),
                        towers=np.array(towers).reshape(-1, 2), struct=np.array([p[:2] for p in struct]).reshape(-1, 2),
                        struct_kind=np.array([p[2] for p in struct]))
    # simplified layers for the page
    kinds = {"school": [], "health": [], "worship": []}
    for lon, lat, k in struct: kinds[k].append([round(lon, 3), round(lat, 3)])
    out = {
        "_note": "Existing infrastructure in the basin: OpenStreetMap (ODbL; completeness varies), gridfinder predicted MV grid (CC BY 4.0, about 75% accurate), HydroRIVERS (navigable proxy: mean flow over 100 m3/s). Lines simplified to about 1 km.",
        "power_observed": [c for _, c in simplify(power, 0.01)],
        "power_predicted": [c for _, c in simplify(pred, 0.01)],
        "roads": [[cls, c] for cls, c in simplify(roads, 0.01) if cls <= 2],
        "rivers": [c for _, c in simplify(rivers, 0.01)],
        "towers": [[round(x, 3), round(y, 3)] for x, y in towers],
        "structures": kinds,
        "stats": {"power_observed_km": round(km(power)), "power_predicted_km": round(km(pred)), "roads_km": round(km(roads)),
                  "roads_main_km": round(km([l for l in roads if l[0] <= 2])), "rivers_km": round(km(rivers)), "towers": len(towers),
                  "structures": {k: len(v) for k, v in kinds.items()}},
        "sources": ["OpenStreetMap contributors, Geofabrik extracts 2026-11-21 (ODbL)", "gridfinder (Arderne et al. 2020, Scientific Data), Zenodo 3628142 (CC BY 4.0)",
                    "HydroRIVERS v1.0 (Lehner & Grill 2013, HydroSHEDS)"],
    }
    with open(os.path.join(DATA, "infrastructure_layers.json"), "w") as f:
        json.dump(out, f, separators=(",", ":"))
    print(f"infrastructure_layers.json {os.path.getsize(os.path.join(DATA, 'infrastructure_layers.json')) / 1e6:.2f} MB; stats {out['stats']}")


if __name__ == "__main__":
    main()
