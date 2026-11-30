// The basin map: stacked canvases over the same projection. Base (borders, basin, rivers) never moves; one layer per
// step of the story crossfades in: "why" (people, conflict, fire, floods, protected areas, infrastructure), "today"
// (who existing networks reach: a modeled proxy), "alerts" (village speakers and receivers, placed where people and
// hazards meet), "stations" (ranger stations derived from those speakers, each speaker wired to its station) and
// "what", the S-3 network (coverage, stations, repeaters, sensors, databases, footprints, data flow). Each step keeps
// the one before it faintly on the map (src/s3/conops/conops.css), and play() animates the new layer in.
import { D } from '../v2/data.js';
import { el, css, fmt, kv, showTip, hideTip } from '../v2/ui.js';

const BB = { lon0: 11.3, lon1: 34.6, lat0: -14.2, lat1: 10.2 };
const ASPECT = (BB.lat1 - BB.lat0) / (BB.lon1 - BB.lon0);
const DENS = [1, 5, 15, 40, 100, 300, 1000];
const densClass = d => { let k = 0; while (k < DENS.length && d >= DENS[k]) k++; return k; };
// Sensors on the map come in three families, so they read at a glance; hover still names the type.
export const FAMILY = {
  water: { name: 'Water: gauges, rain, water quality', col: '--s1', types: ['gauge', 'rain', 'water_q'] },
  forest: { name: 'Forest and wildlife: tags, cameras, acoustic', col: '--s6', types: ['tag', 'camera', 'acoustic', 'ranger'] },
  fire: { name: 'Fire', col: '--s2', types: ['fire'] },
};
export const familyOf = id => Object.keys(FAMILY).find(f => FAMILY[f].types.includes(id)) || 'forest';

// opts: { onNode(name) } ; draw(G, S, R): G = loaded data, S = ConOps state, R = model result
export function createConopsMap(holder, opts = {}) {
  const wrap = el('div', { class: 'co-mapwrap', role: 'img' });
  const cvs = ['base', 'why', 'today', 'alerts', 'stations', 'what', 'flow'].map(k => el('canvas', { class: `co-cv co-${k}`, 'aria-hidden': 'true' }));
  wrap.append(...cvs);
  holder.replaceChildren(wrap);
  const ctxs = cvs.map(c => c.getContext('2d'));
  const [cb, cw, ct, ca, cs, cx, cf] = ctxs;
  let W = 500, H = 500, G = null, S = null, hits = { why: [], today: [], alerts: [], stations: [], what: [] };

  function size() {
    const maxW = holder.clientWidth || 500, maxH = holder.clientHeight || maxW * ASPECT;
    W = Math.max(260, Math.min(maxW, maxH / ASPECT)); H = W * ASPECT;
    const dpr = devicePixelRatio || 1;
    wrap.style.width = `${W}px`; wrap.style.height = `${H}px`;
    for (const [c, x] of cvs.map((c, i) => [c, ctxs[i]])) {
      c.width = W * dpr; c.height = H * dpr; c.style.width = `${W}px`; c.style.height = `${H}px`;
      x.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }
  const px = (lon, lat) => [((lon - BB.lon0) / (BB.lon1 - BB.lon0)) * W, ((BB.lat1 - lat) / (BB.lat1 - BB.lat0)) * H];
  // A circle of `km` on the ground, as an ellipse in this plate carrée projection.
  function ring(ctx, lon, lat, km) {
    const [x, y] = px(lon, lat);
    const rx = (km / (111.32 * Math.cos((lat * Math.PI) / 180)) / (BB.lon1 - BB.lon0)) * W, ry = (km / 110.57 / (BB.lat1 - BB.lat0)) * H;
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, 7);
  }
  function geoPath(ctx, fc) {
    ctx.beginPath();
    const line = (pts, close) => { pts.forEach(([lon, lat], i) => { const [a, b] = px(lon, lat); i ? ctx.lineTo(a, b) : ctx.moveTo(a, b); }); if (close) ctx.closePath(); };
    for (const f of fc.features) {
      const g = f.geometry;
      if (g.type === 'Polygon') g.coordinates.forEach(r => line(r, true));
      else if (g.type === 'MultiPolygon') g.coordinates.forEach(p => p.forEach(r => line(r, true)));
      else if (g.type === 'LineString') line(g.coordinates, false);
      else if (g.type === 'MultiLineString') g.coordinates.forEach(l => line(l, false));
    }
  }
  const stroke = (ctx, fc, col, w, dash) => { geoPath(ctx, fc); ctx.strokeStyle = col; ctx.lineWidth = w; ctx.setLineDash(dash || []); ctx.stroke(); ctx.setLineDash([]); };
  const fill = (ctx, fc, col) => { geoPath(ctx, fc); ctx.fillStyle = col; ctx.fill('evenodd'); };
  const cellRect = (ctx, k, col) => {
    const res = G.grid.res_deg, [x, y] = px(G.cellLL[k][0] - res / 2, G.cellLL[k][1] + res / 2);
    ctx.fillStyle = col; ctx.fillRect(x, y, (res / (BB.lon1 - BB.lon0)) * W + 0.6, (res / (BB.lat1 - BB.lat0)) * H + 0.6);
  };
  const label = (ctx, text, x, y, col, size = 11, weight = 600) => {
    ctx.font = `${weight} ${size}px Inter, sans-serif`; ctx.lineWidth = 3; ctx.strokeStyle = css('--bg'); ctx.strokeText(text, x, y);
    ctx.fillStyle = col; ctx.fillText(text, x, y);
  };
  const shape = (ctx, kind, x, y, r) => {
    ctx.beginPath();
    if (kind === 'river') ctx.arc(x, y, r, 0, 7);
    else if (kind === 'road') ctx.rect(x - r * 0.9, y - r * 0.9, r * 1.8, r * 1.8);
    else if (kind === 'diamond') { ctx.moveTo(x, y - r * 1.2); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r * 1.2); ctx.lineTo(x - r, y); ctx.closePath(); }
    else { ctx.moveTo(x, y - r * 1.2); ctx.lineTo(x + r * 1.1, y + r * 0.8); ctx.lineTo(x - r * 1.1, y + r * 0.8); ctx.closePath(); }
  };

  // ---------- base: the same in both steps ----------
  function drawBase() {
    const g = G.geo;
    cb.clearRect(0, 0, W, H);
    fill(cb, g.basin, css('--card-3'));
    stroke(cb, g.countries, css('--line-2'), 0.8);
    stroke(cb, g.rivers, css('--river'), 1);
    fill(cb, g.lakes, css('--river'));
  }

  // ---------- why: what S-3 is up against ----------
  function drawWhy() {
    const L = S.why, g = G.geo, hz = G.hz;
    cw.clearRect(0, 0, W, H);
    const h = hits.why = [];
    if (L.pop) {
      const seq = [...Array(8).keys()].map(i => css(`--seq-${i}`));
      for (let k = 0; k < G.grid.i.length; k++) cellRect(cw, k, seq[densClass(G.pop[k] / G.grid.km2[k])]);
    }
    if (L.fire) {
      // Dots, not filled cells, so the people underneath stay readable. Size and strength follow the detections.
      const col = css('--s2'), cellPx = (G.grid.res_deg / (BB.lon1 - BB.lon0)) * W;
      cw.fillStyle = col;
      for (const [i, c] of Object.entries(hz.fires.cells)) {
        const k = G.cellIdx.get(+i); if (k == null || c < 3) continue;
        const [x, y] = px(G.cellLL[k][0], G.cellLL[k][1]), r = Math.min(cellPx * 0.55, 0.5 + Math.log10(c) * cellPx * 0.22);
        cw.globalAlpha = Math.min(0.6, 0.12 + Math.log10(c) / 5);
        cw.beginPath(); cw.arc(x, y, r, 0, 7); cw.fill();
      }
      cw.globalAlpha = 1;
    }
    if (L.pa) for (const a of g.pa.areas) if (a.geometry) {
      const fc = { features: [{ geometry: a.geometry }] };
      fill(cw, fc, 'rgba(47,158,68,.16)'); stroke(cw, fc, css('--s6'), 1.1, [3, 3]);
      const [x, y] = px(a.lon, a.lat);
      h.push({ x, y, r: 7, tip: () => [el('b', { text: a.name }), kv('Protected area ·', `${a.desig || 'protected area'}, ${a.country}`), a.area_km2_in_basin ? kv('In basin', `${fmt(a.area_km2_in_basin)} km²`) : null] });
    }
    stroke(cw, g.basin, css('--accent'), 1.6);
    if (L.infra) {
      stroke(cw, g.roads, css('--neu-4'), 0.7);
      for (const it of D.infra.items) {
        if (it.type === 'conflict') continue; // the UCDP layer shows conflict
        const [x, y] = px(it.lon, it.lat);
        if (x < 0 || x > W) continue;
        cw.beginPath();
        if (it.type.startsWith('data_centre')) cw.rect(x - 4, y - 4, 8, 8); else if (it.type === 'hydro') shape(cw, 'remote', x, y, 4.5); else cw.arc(x, y, 4, 0, 7);
        cw.fillStyle = it.type === 'data_centre_planned' ? css('--bg') : css('--text'); cw.fill(); cw.strokeStyle = css('--bg'); cw.lineWidth = 1.5; cw.stroke();
        h.push({ x, y, r: 8, tip: () => [el('b', { text: it.name }), el('div', { class: 'k', text: it.type.replace(/_/g, ' ') })] });
      }
    }
    if (L.conflict) {
      const col = css('--critical');
      for (const [i, [ev, deaths]] of Object.entries(hz.conflict.cells)) {
        const k = G.cellIdx.get(+i); if (k == null) continue;
        const [x, y] = px(G.cellLL[k][0], G.cellLL[k][1]), r = Math.min(16, 2 + Math.sqrt(deaths) * 0.32);
        cw.beginPath(); cw.arc(x, y, r, 0, 7); cw.globalAlpha = 0.3; cw.fillStyle = col; cw.fill(); cw.globalAlpha = 0.85; cw.strokeStyle = col; cw.lineWidth = 1; cw.stroke(); cw.globalAlpha = 1;
        h.push({ x, y, r: Math.max(5, r), tip: () => [el('b', { text: `${fmt(ev)} violent event${ev === 1 ? '' : 's'}, 2015–2024` }), kv('Deaths (best estimate)', fmt(deaths)), el('div', { class: 'k', text: 'UCDP GED v25.1' })] });
      }
    }
    if (L.flood) {
      const col = css('--river');
      for (const f of hz.floods.events) {
        const [x, y] = px(f.lon, f.lat), r = f.alert === 'Red' ? 6 : f.alert === 'Orange' ? 5 : 3.8;
        cw.beginPath(); cw.moveTo(x, y - r * 1.3); cw.bezierCurveTo(x + r, y - r * 0.2, x + r, y + r, x, y + r); cw.bezierCurveTo(x - r, y + r, x - r, y - r * 0.2, x, y - r * 1.3);
        cw.fillStyle = col; cw.fill(); cw.strokeStyle = css('--bg'); cw.lineWidth = 1.2; cw.stroke();
        h.push({ x, y, r: 8, tip: () => [el('b', { text: f.name || 'Flood' }), kv('When', f.to && f.to !== f.from ? `${f.from} to ${f.to}` : f.from), kv('GDACS alert', f.alert || '–'), el('div', { class: 'k', text: f.country })] });
      }
    }
    for (const c of D.db.candidates.filter(c => !c.excluded)) { const [x, y] = px(c.lon, c.lat); label(cw, c.name, x + 5, y - 4, css('--muted'), 10.5, 500); }
  }

  // ---------- today: who existing networks reach, with no S-3 (a MODELED PROXY around the towns we hold) ----------
  function drawToday() {
    const T = S.today, reach = G.todayReach.flags, h = hits.today = [];
    ct.clearRect(0, 0, W, H);
    const blue = css('--river'), warm = css('--rust-hi');
    for (let k = 0; k < G.grid.i.length; k++) {
      const c = densClass(G.pop[k] / G.grid.km2[k]);
      if (reach[k]) { if (T.reached) { ct.globalAlpha = 0.55 + 0.06 * c; cellRect(ct, k, blue); } }
      else if (T.unreached && c > 0) { ct.globalAlpha = 0.1 + 0.11 * Math.min(c, 5); cellRect(ct, k, warm); }
    }
    ct.globalAlpha = 1;
    stroke(ct, G.geo.basin, css('--accent'), 1.6);
    if (T.rings) {
      ct.lineWidth = 1; ct.strokeStyle = blue; ct.globalAlpha = 0.75;
      for (const t of G.today.towns) { ring(ct, t.lon, t.lat, t.r); ct.stroke(); }
      ct.globalAlpha = 1;
    }
    if (T.infra) {
      for (const it of D.infra.items) {
        if (it.type === 'conflict') continue;
        const [x, y] = px(it.lon, it.lat); if (x < 0 || x > W) continue;
        ct.beginPath();
        if (it.type.startsWith('data_centre')) ct.rect(x - 4, y - 4, 8, 8); else if (it.type === 'hydro') shape(ct, 'remote', x, y, 4.5); else ct.arc(x, y, 4, 0, 7);
        ct.fillStyle = it.type === 'data_centre_planned' ? css('--bg') : css('--text'); ct.fill(); ct.strokeStyle = css('--bg'); ct.lineWidth = 1.5; ct.stroke();
        h.push({ x, y, r: 8, tip: () => [el('b', { text: it.name }), el('div', { class: 'k', text: it.type.replace(/_/g, ' ') })] });
      }
    }
    for (const t of G.today.towns) {
      const [x, y] = px(t.lon, t.lat);
      if (t.pop >= 5e4) { ct.beginPath(); ct.arc(x, y, t.pop >= 1e6 ? 3.2 : 2.2, 0, 7); ct.fillStyle = css('--text'); ct.fill(); ct.strokeStyle = css('--bg'); ct.lineWidth = 1; ct.stroke(); }
      if (t.pop >= 5e5) label(ct, t.name, x + 5, y - 4, css('--muted'), 10.5, 500);
      h.push({ x, y, r: 6, tip: () => [el('b', { text: t.name }), kv('Population', fmt(t.pop)), kv('Network reach (modeled)', `${t.r} km`), el('div', { class: 'k', text: 'Proxy: radius set by town size' })] });
    }
  }

  // ---------- alerts: village speakers and receivers, where people and hazards meet ----------
  // Speakers (gold) appear in rollout order: people heard x (1 + hazard), so the crowded, high-hazard places come
  // first. Receivers (blue) cover the villages too small for a speaker; urban centres (outlined) rely on phones first.
  let alertsP = 1, stationsP = 1, play_ = 0;
  function drawAlerts() {
    const C = G.cov.cells, L = S.alerts, h = hits.alerts = [];
    ca.clearRect(0, 0, W, H);
    if (L.hazard) { const warm = css('--rust-hi'); for (let k = 0; k < C.hazard.length; k++) if (C.hazard[k] > 0.12) { ca.globalAlpha = Math.min(0.42, C.hazard[k] * 0.5); cellRect(ca, k, warm); } ca.globalAlpha = 1; }
    stroke(ca, G.geo.basin, css('--accent'), 1.4);
    const cellPx = (G.grid.res_deg / (BB.lon1 - BB.lon0)) * W;
    if (L.receivers) {
      ca.fillStyle = css('--river');
      for (let k = 0; k < C.t2.length; k++) if (C.t2[k] >= 1 && !C.t1[k]) { const [x, y] = px(...G.cellLL[k]); ca.globalAlpha = Math.min(0.75, 0.18 + Math.log10(C.t2[k]) * 0.2); ca.beginPath(); ca.arc(x, y, Math.max(0.8, cellPx * 0.28), 0, 7); ca.fill(); }
      ca.globalAlpha = 1;
    }
    if (L.urban) {
      ca.strokeStyle = css('--s2'); ca.lineWidth = 1.2;
      for (let k = 0; k < C.t1.length; k++) if (G.cov.urbanCells.has(k)) { const res = G.grid.res_deg, [x, y] = px(G.cellLL[k][0] - res / 2, G.cellLL[k][1] + res / 2); ca.strokeRect(x, y, cellPx, cellPx); }
    }
    if (L.speakers) {
      // Cells shaded by how many speakers they hold (log scale), so crowded areas stand out and the hazard tint shows.
      // the design's speakers: the first cells of the hazard-first rollout (none in the bare minimum)
      const gold = css('--gold'), order = G.cov.order, nShow = Math.round(Math.min(order.length, S.shareCells ?? order.length) * alertsP);
      for (let j = 0; j < nShow; j++) {
        const k = order[j];
        ca.globalAlpha = 0.18 + 0.62 * Math.min(1, Math.log10(1 + C.t1[k]) / 2.6); cellRect(ca, k, gold);
      }
      ca.globalAlpha = 1;
    }
    for (const c of D.db.candidates.filter(c => !c.excluded)) { const [x, y] = px(c.lon, c.lat); label(ca, c.name, x + 5, y - 4, css('--muted'), 10.5, 500); }
  }

  // ---------- stations: derived from the speakers; every speaker cell wired to the station that looks after it ----------
  function drawStations() {
    const st = G.cov.stations, L = S.stationsShow, h = hits.stations = [];
    cs.clearRect(0, 0, W, H);
    stroke(cs, G.geo.basin, css('--accent'), 1.4);
    const nShow = Math.round(st.list.length * stationsP), owner = G.cov.owner;
    if (L.links) {
      cs.strokeStyle = css('--text'); cs.lineWidth = 0.6; cs.globalAlpha = 0.42; // ink on the gold speaker cells
      cs.beginPath();
      for (let k = 0; k < owner.length; k++) {
        const o = owner[k]; if (o === 65535 || o >= nShow) continue;
        const [a, b] = px(...G.cellLL[k]), s = st.list[o], [c, d] = px(s[0], s[1]);
        cs.moveTo(a, b); cs.lineTo(c, d);
      }
      cs.stroke(); cs.globalAlpha = 1;
    }
    if (L.srr) {
      cs.strokeStyle = css('--muted'); cs.lineWidth = 1.2;
      for (const s of G.cov.srr) { const [x, y] = px(s.lon, s.lat); shape(cs, s.type, x, y, 4.4); cs.stroke(); }
    }
    const text = css('--text'), edge = css('--bg'), hubs = (S.step === 'kit' || S.step === 'what') && G.cov.hubs;
    if (hubs) {
      // The ranger-station design (default: a long day out): major stations, minor stations linked to their major, village stays.
      // the design chosen on the Design bar: Bare minimum, Practical or Maximum
      const Hb = S.places || { majors: [], minors: [], village: [] }, s5 = css('--s5'), dn = { bare: 'bare minimum', practical: 'practical design', max: 'maximum design' }[S.design] || 'design';
      if (S.step === 'kit') {
        cs.strokeStyle = s5; cs.lineWidth = 0.7; cs.globalAlpha = 0.55; cs.beginPath();
        for (const m of Hb.minors) { const j = Hb.majors[m.m]; if (!j) continue; const [a, b] = px(m.lon, m.lat), [c, d] = px(j.lon, j.lat); cs.moveTo(a, b); cs.lineTo(c, d); }
        cs.stroke(); cs.globalAlpha = 0.5; cs.fillStyle = s5;
        for (const v of Hb.village || []) { const [x, y] = px(v[0], v[1]); cs.fillRect(x - 0.9, y - 0.9, 1.8, 1.8); }
        cs.globalAlpha = 1; cs.lineWidth = 1.3;
        for (const m of Hb.minors) {
          const [x, y] = px(m.lon, m.lat); shape(cs, m.type || Hb.majors[m.m]?.type || 'remote', x, y, 2.6); cs.stroke();
          h.push({ x, y, r: 5, tip: () => [el('b', { text: 'Minor ranger station' }), m.n ? kv('Speakers worked from it', fmt(m.n)) : null, m.t ? kv('From its major station', `${fmt(m.t, 1)} h`) : null, el('div', { class: 'k', text: `Rangers stop here for a night; nobody lives here (${dn})` })].filter(Boolean) });
        }
      }
      Hb.majors.forEach((m, i) => {
        const [x, y] = px(m.lon, m.lat), r = 2.4 + Math.min(2.6, (m.n || 400) / 400);
        shape(cs, m.type, x, y, r); cs.fillStyle = text; cs.fill(); cs.strokeStyle = edge; cs.lineWidth = 1; cs.stroke();
        h.push({ x, y, r: Math.max(5, r + 2), tip: () => [el('b', { text: `Major ranger station #${i + 1} · ${m.type} access` }), m.n ? kv('Speakers it looks after', fmt(m.n)) : null, el('div', { class: 'k', text: `Crews live here (${dn})` })].filter(Boolean) });
      });
      return;
    }
    for (let i = 0; i < nShow; i++) {
      const [lon, lat, type, nsp, maxH, meanH] = st.list[i], [x, y] = px(lon, lat), r = 2.2 + Math.min(2.6, nsp / 120);
      shape(cs, type, x, y, r); cs.fillStyle = text; cs.fill(); cs.strokeStyle = edge; cs.lineWidth = 1; cs.stroke();
      h.push({ x, y, r: Math.max(5, r + 2), tip: () => [el('b', { text: `Ranger station #${i + 1} · ${type} access` }), kv('Village speakers it looks after', fmt(nsp)), kv('Longest trip', `${fmt(maxH, 1)} h`), kv('Average trip', `${fmt(meanH, 1)} h`), el('div', { class: 'k', text: 'Derived from the speakers (GRID3)' })] });
    }
  }
  // Animate the new step's layer in. A timer, not animation frames, so it also finishes in a background tab.
  function play(step) {
    clearInterval(play_);
    const run = (set, draw, ms) => { const t0 = performance.now(); set(0); draw(); play_ = setInterval(() => { const p = Math.min(1, (performance.now() - t0) / ms); set(p * p * (3 - 2 * p)); draw(); if (p >= 1) clearInterval(play_); }, 33); };
    if (step === 'alerts') run(v => { alertsP = v; }, drawAlerts, 1700);
    else if (step === 'stations') { alertsP = 1; drawAlerts(); run(v => { stationsP = v; }, drawStations, 1500); }
    else { alertsP = 1; stationsP = 1; drawAlerts(); drawStations(); }
  }

  // ---------- what: what S-3 builds, where, and how many ----------
  // Colours: people reached gold; stations white (shape = access) with light-blue reach; repeaters periwinkle;
  // database nodes pink; sensors in three families (water blue, forest and wildlife green, fire orange); misses red.
  function drawWhat(R) {
    const L = S.show, run = G.st.runs[S.mode];
    cx.clearRect(0, 0, W, H);
    const h = hits.what = [];
    const fc = G.first(run, `${S.mode}_${S.year}`), lost = R.lostStation;
    const neu = [...Array(6).keys()].map(i => css(`--neu-${i}`)), cov = css('--gold');
    for (let k = 0; k < G.grid.i.length; k++) {
      const c = densClass(G.pop[k] / G.grid.km2[k]);
      const covered = L.coverage && fc[k] < S.n && fc[k] !== lost;
      if (covered) { cx.globalAlpha = 0.45 + 0.05 * c; cellRect(cx, k, cov); } else { cx.globalAlpha = 0.18 + 0.07 * Math.min(c, 5); cellRect(cx, k, neu[Math.min(c, 5)]); }
      cx.globalAlpha = 1;
    }
    // GEO alert footprint: the whole basin (dashed red when the payload is lost).
    if (S.geo && L.geo) stroke(cx, G.geo.basin, R.geoUp ? css('--alert') : css('--critical'), R.geoUp ? 2.6 : 2, R.geoUp ? [] : [6, 4]);
    else stroke(cx, G.geo.basin, css('--line-2'), 1.4);
    // Network: regional nodes linked to the hub.
    const nodes = S.nodes.map(n => D.db.candidates.find(c => c.name === n)).filter(Boolean), hub = nodes[0];
    if (hub) for (const nd of nodes.slice(1)) {
      const [a, b] = px(hub.lon, hub.lat), [c, d] = px(nd.lon, nd.lat);
      cx.beginPath(); cx.moveTo(a, b); cx.lineTo(c, d); cx.strokeStyle = css('--s5'); cx.globalAlpha = 0.6; cx.lineWidth = 1.3; cx.setLineDash([4, 4]); cx.stroke(); cx.setLineDash([]); cx.globalAlpha = 1;
    }
    // Footprints: station reach (relay 20 km solid, radio 25 km dashed) and repeater reach (10 km).
    if (L.reach) {
      cx.lineWidth = 1;
      const riv = css('--river'), per = css('--precip');
      for (const s of R.stations) {
        ring(cx, s.lon, s.lat, 20); cx.fillStyle = riv; cx.globalAlpha = 0.12; cx.fill(); cx.strokeStyle = riv; cx.globalAlpha = 0.8; cx.stroke();
        ring(cx, s.lon, s.lat, 25); cx.setLineDash([2, 3]); cx.globalAlpha = 0.5; cx.stroke(); cx.setLineDash([]); cx.globalAlpha = 1;
      }
      for (const r of R.repeaters) { ring(cx, r.lon, r.lat, 10); cx.fillStyle = per; cx.globalAlpha = 0.16; cx.fill(); cx.strokeStyle = per; cx.globalAlpha = 0.9; cx.stroke(); cx.globalAlpha = 1; }
    }
    // Sensors: sample locations, coloured by family, each with a dark outline so it reads on any background.
    // Hollow red = a priority sensor under canopy with no relay or raised antenna (misses S3-03).
    {
      const relayed = new Map(R.canopyPoints.map(p => [`${p.t}:${p.ll[0]},${p.ll[1]}`, p.covered]));
      const crit = css('--critical'), edge = css('--bg');
      for (const t of D.sn.types) {
        if (!L[familyOf(t.id)]) continue;
        const col = css(FAMILY[familyOf(t.id)].col), canopy = R.canopyShare(t.id), prio = R.priority.includes(t.id);
        const scale = (S.sensors[t.id] ?? t.baseline_count) / t.baseline_count, pts = t.sample_points.slice(0, Math.round(t.sample_points.length * Math.min(1, scale)));
        for (const [lat, lon] of pts) {
          const [x, y] = px(lon, lat);
          const misses = prio && canopy >= 0.5 && !relayed.get(`${t.id}:${lon},${lat}`);
          cx.beginPath(); cx.arc(x, y, misses ? 2.6 : 1.9, 0, 7);
          if (misses) { cx.strokeStyle = crit; cx.lineWidth = 1.3; cx.stroke(); }
          else { cx.globalAlpha = t.id === 'tag' ? 0.55 : 1; cx.fillStyle = col; cx.fill(); cx.strokeStyle = edge; cx.lineWidth = 0.7; cx.stroke(); cx.globalAlpha = 1; }
        }
      }
    }
    // Repeaters and stations.
    for (const [i, r] of R.repeaters.entries()) {
      const [x, y] = px(r.lon, r.lat);
      shape(cx, 'diamond', x, y, 4.2); cx.fillStyle = css('--precip'); cx.fill(); cx.strokeStyle = css('--bg'); cx.lineWidth = 1.2; cx.stroke();
      h.push({ x, y, r: 7, tip: () => [el('b', { text: `Canopy repeater #${i + 1}` }), kv('Reach', '10 km (assumption)'), el('div', { class: 'k', text: 'Relays canopy sensors to a satellite' })] });
    }
    R.allStations.forEach((s, i) => {
      const [x, y] = px(s.lon, s.lat), isLost = i === lost;
      shape(cx, s.type, x, y, 3.8); cx.fillStyle = isLost ? css('--critical') : css('--text'); cx.fill(); cx.strokeStyle = css('--bg'); cx.lineWidth = 1.4; cx.stroke();
      if (isLost) cross(x, y, 8);
      h.push({ x, y, r: 7, tip: () => [el('b', { text: `Ranger station #${i + 1} · ${s.type} access` }), kv('Adds', `${fmt(s.gain)} people`), kv('People covered so far', `${fmt(s.cum_pct, 1)}%`), kv('15-yr cost so far', `$${fmt(s.cum_cost_musd, 1)}M`), isLost ? el('div', { class: 'k crit', text: 'Taken out by flood (failure case)' }) : null] });
    });
    // Database candidates (click to add or remove) and the chosen nodes.
    for (const c of D.db.candidates.filter(c => !c.excluded)) {
      const on = S.nodes.includes(c.name), [x, y] = px(c.lon, c.lat), isHub = c.name === S.nodes[0], down = isHub && R.hubDown, acting = R.hubDown && c.name === S.nodes[1];
      const r = on ? (isHub ? 8 : 6.5) : 4.5;
      cx.beginPath(); cx.rect(x - r, y - r, 2 * r, 2 * r);
      if (on) { cx.fillStyle = down ? css('--neu-3') : css('--s5'); cx.fill(); cx.strokeStyle = css('--paper'); cx.lineWidth = 1.8; cx.stroke(); }
      else { cx.strokeStyle = css('--s5'); cx.lineWidth = 1.2; cx.globalAlpha = 0.7; cx.stroke(); cx.globalAlpha = 1; }
      if (down) cross(x, y, r + 3);
      if (acting) { cx.beginPath(); cx.arc(x, y, r + 6, 0, 7); cx.strokeStyle = css('--data'); cx.lineWidth = 2.2; cx.stroke(); }
      if (on) label(cx, `${down ? 'OFFLINE · ' : acting ? 'ACTING HUB · ' : isHub ? 'HUB · ' : ''}${c.name}`, x + r + 4, y + 4, down ? css('--critical') : acting ? css('--data') : css('--text'), 11.5, 700);
      h.push({ x, y, r: 10, node: c.name, tip: () => [el('b', { text: on ? `${isHub ? 'Main hub' : 'Regional database'} · ${c.name}` : `Candidate site · ${c.name}` }),
        el('div', { class: 'k', text: isHub ? 'The hub stays in Kinshasa' : on ? 'Click to remove this node' : S.nodes.length >= 4 ? 'Four nodes already: remove one first' : 'Click to add a database node here' })] });
    }
    buildFlows(R);
  }
  function cross(x, y, r) {
    cx.beginPath(); cx.moveTo(x - r, y - r); cx.lineTo(x + r, y + r); cx.moveTo(x + r, y - r); cx.lineTo(x - r, y + r);
    cx.strokeStyle = css('--critical'); cx.lineWidth = 2.2; cx.stroke();
  }

  // ---------- data flow: where everything transmits (animated; toggled from the legend) ----------
  // Sensor data up: sensor -> station or repeater in reach (else straight up to a satellite) -> via satellite to the
  // nearest database node -> hub. Alerts down: hub -> GEO -> a pulse over the whole basin. Two-way: stations <-> node <-> hub.
  let flows = null, anim = 0;
  const kmPx = (a, b) => Math.hypot(((a[0] - b[0]) * 111.32 * Math.cos((a[1] * Math.PI) / 180)), (a[1] - b[1]) * 110.57);
  function buildFlows(R) {
    const nodes = S.nodes.map(n => D.db.candidates.find(c => c.name === n)).filter(Boolean);
    const live = R.hubDown ? nodes.slice(1) : nodes, hub = live[0];
    const nearestNode = ll => live.reduce((b, nd) => (kmPx(ll, [nd.lon, nd.lat]) < kmPx(ll, [b.lon, b.lat]) ? nd : b), live[0]);
    const relays = [...R.stations.map(s => ({ ll: [s.lon, s.lat], km: 20, kind: 'station' })), ...R.repeaters.map(r => ({ ll: [r.lon, r.lat], km: 10, kind: 'repeater' }))];
    const up = [], direct = [];
    for (const t of D.sn.types) {
      const pts = t.sample_points, step = Math.max(1, Math.round(pts.length / 140)); // a readable sample of each type
      for (let i = 0; i < pts.length; i += step) {
        const ll = [pts[i][1], pts[i][0]];
        let best = null, bd = 1e9;
        for (const r of relays) { const d = kmPx(ll, r.ll); if (d <= r.km && d < bd) { bd = d; best = r; } }
        if (best) up.push([ll, best.ll]); else direct.push(ll);
      }
    }
    flows = { hub, nodes: live, up, direct, relays: relays.map(r => ({ ...r, node: hub ? nearestNode(r.ll) : null })), stations: R.stations, geoUp: R.geoUp };
    drawFlows(performance.now());
    syncAnim();
  }
  function drawFlows(ts) {
    cf.clearRect(0, 0, W, H);
    if (!flows || S.step !== 'what' || !flows.hub) return;
    const L = S.show, t = ts / 1000, P = ll => px(ll[0], ll[1]);
    const dash = (col, w, speed, pattern = [5, 7]) => { cf.strokeStyle = col; cf.lineWidth = w; cf.setLineDash(pattern); cf.lineDashOffset = -t * speed; };
    const line = (a, b) => { cf.beginPath(); cf.moveTo(...a); cf.lineTo(...b); cf.stroke(); };
    const arc = (a, b, lift) => { cf.beginPath(); cf.moveTo(...a); cf.quadraticCurveTo((a[0] + b[0]) / 2, Math.min(a[1], b[1]) - lift, ...b); cf.stroke(); };
    const hubP = P([flows.hub.lon, flows.hub.lat]);
    if (L.flowUp) {
      const col = css('--data');
      cf.globalAlpha = 0.9; dash(col, 1, 14, [3, 4]);
      for (const [s, r] of flows.up) line(P(s), P(r));
      cf.setLineDash([]); cf.lineWidth = 1;
      for (const ll of flows.direct) { const [x, y] = P(ll), k = (t * 0.8 + (x * 7 + y) % 1) % 1; cf.globalAlpha = 0.25 + 0.6 * (1 - k); line([x, y - 2], [x, y - 7 - 6 * k]); }
      cf.globalAlpha = 0.75; dash(col, 1.4, 22, [6, 6]);
      for (const r of flows.relays) if (r.node) arc(P(r.ll), P([r.node.lon, r.node.lat]), 18 + 0.12 * Math.hypot(...P(r.ll).map((v, i) => v - P([r.node.lon, r.node.lat])[i])));
      cf.globalAlpha = 1; dash(col, 2.4, 26, [8, 6]);
      for (const nd of flows.nodes.slice(1)) line(P([nd.lon, nd.lat]), hubP);
    }
    if (L.flowTwo) {
      const col = css('--s7');
      const pair = (a, b) => { // two lanes, opposite directions
        const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1, ox = (-dy / len) * 1.6, oy = (dx / len) * 1.6;
        cf.lineDashOffset = -t * 18; line([a[0] + ox, a[1] + oy], [b[0] + ox, b[1] + oy]);
        cf.lineDashOffset = t * 18; line([b[0] - ox, b[1] - oy], [a[0] - ox, a[1] - oy]);
      };
      cf.globalAlpha = 0.8; cf.strokeStyle = col; cf.lineWidth = 1.2; cf.setLineDash([4, 5]);
      for (const r of flows.relays) if (r.kind === 'station' && r.node) pair(P(r.ll), P([r.node.lon, r.node.lat]));
      cf.lineWidth = 2; for (const nd of flows.nodes.slice(1)) pair(P([nd.lon, nd.lat]), hubP);
      cf.globalAlpha = 1;
    }
    if (L.flowAlert && flows.geoUp) {
      const col = css('--alert'), geoP = [W * 0.6, S.show.hud ? 60 : 18];
      cf.globalAlpha = 1; dash(col, 2, 30, [6, 5]); line(hubP, geoP);
      cf.setLineDash([]);
      // the GEO satellite, top of the map
      cf.beginPath(); cf.rect(geoP[0] - 5, geoP[1] - 4, 10, 8); cf.fillStyle = col; cf.fill();
      cf.fillRect(geoP[0] - 16, geoP[1] - 2, 9, 4); cf.fillRect(geoP[0] + 7, geoP[1] - 2, 9, 4);
      label(cf, 'GEO', geoP[0] + 20, geoP[1] + 4, col, 11, 700);
      // broadcast: rings sweeping down over the basin
      cf.save(); geoPath(cf, G.geo.basin); cf.clip('evenodd');
      for (let k = 0; k < 3; k++) {
        const ph = (t / 3 + k / 3) % 1;
        cf.beginPath(); cf.arc(geoP[0], geoP[1], ph * H * 1.15, 0, 7); cf.strokeStyle = col; cf.globalAlpha = 0.65 * (1 - ph); cf.lineWidth = 3; cf.stroke();
      }
      cf.restore(); cf.globalAlpha = 1;
    }
    cf.setLineDash([]);
  }
  const animating = () => S && S.step === 'what' && (S.show.flowUp || S.show.flowAlert || S.show.flowTwo);
  function syncAnim() {
    cancelAnimationFrame(anim);
    if (!animating()) { cf.clearRect(0, 0, W, H); return; }
    const tick = ts => { drawFlows(ts); if (animating()) anim = requestAnimationFrame(tick); };
    anim = requestAnimationFrame(tick);
  }

  // ---------- hover and click ----------
  const nearest = (mx, my) => { let best = null, bd = 1e9; for (const h of hits[S.step]) { const d = Math.hypot(h.x - mx, h.y - my); if (d < h.r && d < bd) { bd = d; best = h; } } return best; };
  wrap.addEventListener('pointermove', ev => {
    if (!G) return;
    const r = wrap.getBoundingClientRect(), mx = ev.clientX - r.left, my = ev.clientY - r.top, hit = nearest(mx, my);
    wrap.style.cursor = hit?.node && hit.node !== S.nodes[0] ? 'pointer' : 'default';
    if (hit) return showTip(ev, hit.tip().filter(Boolean));
    const lon = BB.lon0 + (mx / W) * (BB.lon1 - BB.lon0), lat = BB.lat1 - (my / H) * (BB.lat1 - BB.lat0), g = G.grid;
    const i = Math.round((lat - g.lat0) / g.res_deg) * g.nx + Math.round((lon - g.lon0) / g.res_deg), k = G.cellIdx.get(i);
    if (k == null) return hideTip();
    const nodes = [el('b', { text: `${fmt(G.pop[k])} people` }), kv('Density', `${fmt(G.pop[k] / g.km2[k], 1)} /km²`), kv('Country', g.country[k])];
    if (S.step === 'today') nodes.push(kv('Existing network reach (modeled proxy)', G.todayReach.flags[k] ? 'yes' : 'no'));
    else if (S.step === 'alerts' || S.step === 'stations') {
      const C = G.cov.cells, o = G.cov.owner[k];
      if (C.t1[k]) nodes.push(kv('Village speakers', `${fmt(C.t1[k])} (heard by ${fmt(C.heard[k])} people)`));
      if (C.t2[k] >= 1) nodes.push(kv('Community receivers', fmt(C.t2[k])));
      if (G.cov.urbanCells.has(k)) nodes.push(kv('Urban centre', 'phones and radio first'));
      nodes.push(kv('Hazard score', `${fmt(C.hazard[k] * 100)} / 100`));
      if (S.step === 'stations' && C.t1[k]) nodes.push(kv('Looked after by', o === 65535 ? 'no station within 8 h' : `station #${o + 1}`));
      nodes.push(el('div', { class: 'k', text: C.grid3?.[k] ? 'GRID3 settlements (DRC)' : 'Modeled proxy (outside the DRC, until its settlement data)' }));
    }
    else if (S.step === 'why') {
      const fire = G.hz.fires.cells[i], con = G.hz.conflict.cells[i];
      if (fire) nodes.push(kv('Fire detections 2024', fmt(fire)));
      if (con) nodes.push(kv('Violent events 2015–24', `${fmt(con[0])} (${fmt(con[1])} deaths)`));
    } else {
      const f = G.first(G.st.runs[S.mode], `${S.mode}_${S.year}`)[k];
      nodes.push(kv('Within a station\'s reach', f < S.n ? `yes, station #${f + 1}` : 'no'));
    }
    showTip(ev, nodes);
  });
  wrap.addEventListener('pointerleave', hideTip);
  wrap.addEventListener('click', ev => {
    if (S?.step !== 'what') return;
    const r = wrap.getBoundingClientRect(), hit = nearest(ev.clientX - r.left, ev.clientY - r.top);
    if (hit?.node && opts.onNode) opts.onNode(hit.node);
  });

  return {
    wrap, // the view puts the numbers overlay in here
    // full redraw (data, year or size changed)
    draw(g, s, R) { G = g; S = s; size(); drawBase(); drawWhy(); drawToday(); drawAlerts(); drawStations(); drawWhat(R); this.describe(R); },
    drawAlerts(s) { S = s; drawAlerts(); },
    drawStations(s) { S = s; drawStations(); },
    play(step) { play(step); },
    drawToday(s) { S = s; drawToday(); },
    // step or flow toggles changed: start or stop the animation
    sync(s) { S = s; drawFlows(performance.now()); syncAnim(); },
    // design changed: only the what layer
    drawWhat(s, R) { S = s; drawWhat(R); this.describe(R); },
    drawWhy(s) { S = s; drawWhy(); },
    describe(R) {
      const cv = G.cov;
      wrap.setAttribute('aria-label', S.step === 'alerts'
        ? `Map of village speakers and receivers (GRID3 settlements in the DRC, a modeled proxy elsewhere): ${fmt(cv.by_year[cv.year].t1)} speakers where people cluster, placed first where hazards are highest, ${fmt(cv.by_year[cv.year].t2)} receivers for smaller villages, urban centres reached by phones first.`
        : S.step === 'kit'
        ? `Map of the ranger stations (default design): ${fmt(G.cov.hubs?.majors.length ?? 0)} major stations where crews live and ${fmt(G.cov.hubs?.minors.length ?? 0)} minor stations where they stay a few nights.`
        : S.step === 'stations'
        ? `Map of ${fmt(cv.stations.list.length)} ranger stations derived from the speakers, each looking after up to ${cv.stations.X} speakers within ${cv.stations.T_maint_h} hours, with lines from each speaker area to its station; the SRR's ${cv.stations.compare.srr_sweet_spot} stations for comparison.`
        : S.step === 'today'
        ? `Map of what the basin has today with no S-3: existing town networks (a modeled proxy) reach about ${fmt(G.todayNow.peoplePct)}% of people and ${fmt(G.todayNow.areaPct, 1)}% of the land.`
        : S.step === 'why'
        ? `Map of the Congo River Basin: population density, ${fmt(G.hz.conflict.events)} violent events 2015–2024, ${fmt(G.hz.fires.detections)} fire detections in 2024, ${G.hz.floods.events.length} flood alerts, protected areas and existing infrastructure.`
        : `Map of the S-3 design, ${S.year}: ${S.nodes.length} database node${S.nodes.length === 1 ? '' : 's'} (${S.nodes.join(', ')}), ${S.n} ranger stations reaching ${fmt(R.popPct, 1)}% of people, ${R.repeaters.length} canopy repeaters, ${fmt(R.terminals)} sensor terminals.`);
    },
  };
}
