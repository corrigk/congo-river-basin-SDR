// Ranger reach (Design tab, brief v3 §10): REACH(T) = share of the target population within T of the nearest staffed
// ranger station (a major hub), for 30 min, 1 h, 4 h and 24 h; the isochrone map, the curves as stations are added,
// the stations each target needs, and the partner assumptions (A-3 River Lift, A-2 Ranger Wing drones).
// Data: analysis/scripts/reachability.py -> reach.json (SRR travel model, 14 km cells).
import { el, seg, fmt, tag, sv, svText, chartBlock, showTip, hideTip } from '../v2/ui.js';

const V = { show: 'alone', pop: 'target', design: 'hubs' };
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const BANDS = [['≤ 30 min', '--seq-6'], ['≤ 1 h', '--seq-5'], ['≤ 4 h', '--seq-4'], ['≤ 24 h', '--seq-2'], ['> 24 h', '--rust-hi']];
const T_COL = { 30: '--seq-6', 60: '--seq-5', 240: '--river', 1440: '--s4' };
const T_LBL = { 30: '30 min', 60: '1 h', 240: '4 h', 1440: '24 h' };
const DESIGNS = { hubs: 'Hub design (major hubs)', day: 'Every site a full station', srr: 'SRR coverage stations' };

export function reachStep({ R, geo, grid, pop, cov, render }) {
  const cv = el('canvas', { class: 'rd-map', role: 'img', 'aria-label': 'Map of travel time from the nearest major hub, by grid cell' });
  const bands = V.show === 'lift' ? R.bands.lift : R.bands.alone, drone = R.bands.drone;
  const cur = V.show === 'lift' && V.design === 'hubs' ? R.curves.hubs_lift : R.curves[V.design];
  const at = (c, t) => c[`${V.pop}_${t}`].at(-1);
  // people per band for the map's design (the hub design)
  const target = pop.map((p, k) => Math.max(0, p - (cov.cells.urban[k] || 0)));
  const P = V.pop === 'target' ? target : pop, tot = P.reduce((a, b) => a + b, 0);
  const inBand = [0, 0, 0, 0, 0]; let inDrone = 0;
  for (let k = 0; k < P.length; k++) { inBand[+bands[k]] += P[k]; if (drone[k] === '1') inDrone += P[k]; }

  function draw() {
    const dpr = devicePixelRatio || 1, W = cv.clientWidth || 600, H = cv.clientHeight || 460;
    if (cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
    // fit the populated cells (the basin), not the whole grid box
    let lo0 = 1e9, lo1 = -1e9, la0 = 1e9, la1 = -1e9;
    for (let k = 0; k < grid.i.length; k++) { if (P[k] <= 0) continue; const g = grid.i[k], lon = grid.lon0 + (g % grid.nx) * grid.res_deg, lat = grid.lat0 + Math.floor(g / grid.nx) * grid.res_deg; lo0 = Math.min(lo0, lon); lo1 = Math.max(lo1, lon); la0 = Math.min(la0, lat); la1 = Math.max(la1, lat); }
    lo0 -= 0.3; lo1 += 0.3; la0 -= 0.3; la1 += 0.3;
    const kx = Math.cos(((la0 + la1) / 2) * Math.PI / 180), sc = Math.min(W / ((lo1 - lo0) * kx), H / (la1 - la0));
    const ox = (W - (lo1 - lo0) * kx * sc) / 2, oy = (H - (la1 - la0) * sc) / 2;
    const px = (lon, lat) => [ox + (lon - lo0) * kx * sc, oy + (la1 - lat) * sc], cell = grid.res_deg * sc;
    c.fillStyle = css('--card-3'); c.fillRect(0, 0, W, H);
    const cols = BANDS.map(b => css(b[1]));
    for (let k = 0; k < grid.i.length; k++) {
      if (P[k] <= 0) continue;
      const g = grid.i[k], lon = grid.lon0 + (g % grid.nx) * grid.res_deg, lat = grid.lat0 + Math.floor(g / grid.nx) * grid.res_deg;
      const [x, y] = px(lon - grid.res_deg / 2, lat + grid.res_deg / 2);
      if (V.show === 'drone') { c.fillStyle = drone[k] === '1' ? css('--s3') : cols[4]; c.globalAlpha = drone[k] === '1' ? 0.75 : 0.35; }
      else { const b = +bands[k]; c.fillStyle = cols[b]; c.globalAlpha = b === 4 ? 0.45 : 0.85; }
      c.fillRect(x, y, cell + 0.4, cell + 0.4);
    }
    c.globalAlpha = 1;
    const lines = (fc, col, lw) => { c.strokeStyle = col; c.lineWidth = lw; c.beginPath(); for (const f of fc.features) { const g = f.geometry, L = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : g.type === 'Polygon' ? g.coordinates : g.type === 'MultiPolygon' ? g.coordinates.flat() : []; for (const l of L) l.forEach(([lon, lat], i) => { const [x, y] = px(lon, lat); i ? c.lineTo(x, y) : c.moveTo(x, y); }); } c.stroke(); };
    lines(geo.rivers, css('--river'), 0.8); lines(geo.basin, css('--accent'), 1.3);
    if (V.design === 'hubs' || V.show !== 'alone') for (const m of cov.hubs.majors) { const [x, y] = px(m[0], m[1]); c.fillStyle = css('--text'); c.fillRect(x - 1.6, y - 1.6, 3.2, 3.2); }
    cv._px = px; cv._cell = cell;
  }
  cv.addEventListener('pointermove', ev => {
    const b = cv.getBoundingClientRect(), mx = ev.clientX - b.left, my = ev.clientY - b.top, px = cv._px; if (!px) return;
    // nearest populated cell under the pointer
    let best = -1, bd = 1e9;
    for (let k = 0; k < grid.i.length; k++) { if (P[k] <= 0) continue; const g = grid.i[k], [x, y] = px(grid.lon0 + (g % grid.nx) * grid.res_deg, grid.lat0 + Math.floor(g / grid.nx) * grid.res_deg), d = Math.hypot(x - mx, y - my); if (d < bd) { bd = d; best = k; } }
    if (best < 0 || bd > cv._cell * 1.2) { hideTip(); return; }
    showTip(ev, [el('b', { text: V.show === 'drone' ? (drone[best] === '1' ? 'A drone overhead within 45 min' : 'Beyond the drones') : `Rangers ${BANDS[+bands[best]][0]}` }), el('div', { text: `${fmt(P[best])} ${V.pop === 'target' ? 'rural and peri-urban people' : 'people'} (2041)` }), el('div', { class: 'k', text: '14 km cell, SRR travel model' })]);
  });
  cv.addEventListener('pointerleave', hideTip);

  // ----- the curves -----
  function curveChart() {
    const W = 900, H = 280, m = { l: 40, r: 12, t: 12, b: 32 }, N = cur.n.at(-1);
    const X = n => m.l + (n / N) * (W - m.l - m.r), Y = v => H - m.b - v * (H - m.t - m.b);
    const s = sv('svg', { viewBox: `0 0 ${W} ${H}`, class: 'vsvg', role: 'img', 'aria-label': `Share of people within 30 min, 1 h, 4 h and 24 h of a station as stations are added (${DESIGNS[V.design]})` });
    for (const v of [0, 0.25, 0.5, 0.75, 1]) { sv('line', { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), class: 'sd-grid' }, s); svText(s, { x: m.l - 4, y: Y(v) + 4, 'text-anchor': 'end', class: 'sub' }, `${v * 100}%`); }
    for (const f of [0, 0.25, 0.5, 0.75, 1]) svText(s, { x: X(N * f), y: H - 14, 'text-anchor': 'middle', class: 'sub' }, fmt(N * f));
    svText(s, { x: (m.l + W) / 2, y: H - 1, 'text-anchor': 'middle', class: 'sub' }, `stations, in the order the ${V.design === 'hubs' ? 'hub derivation' : V.design === 'day' ? 'speaker derivation' : 'SRR optimiser'} opens them`);
    for (const { T_min, share } of R.targets) { sv('line', { x1: m.l, x2: W - m.r, y1: Y(share), y2: Y(share), class: 'sd-cap' }, s); svText(s, { x: W - m.r - 2, y: Y(share) - 4, 'text-anchor': 'end', class: 'lbl' }, `target ${share * 100}% within ${T_LBL[T_min]} (TBR)`); }
    for (const t of R.T_min) {
      const ys = cur[`${V.pop}_${t}`];
      sv('path', { d: `M${cur.n.map((n, i) => `${X(n).toFixed(1)},${Y(ys[i]).toFixed(1)}`).join('L')}`, fill: 'none', stroke: `var(${T_COL[t]})`, 'stroke-width': 2.2 }, s);
      svText(s, { x: X(N) - 4, y: Y(ys.at(-1)) + (t === 1440 ? 12 : -4), 'text-anchor': 'end', class: 'lbl' }, `${T_LBL[t]}: ${fmt(ys.at(-1) * 100, 0)}%`);
    }
    if (V.show === 'drone' && V.design === 'hubs') { const d = R.curves.hubs_drone, ys = d[V.pop]; sv('path', { d: `M${d.n.map((n, i) => `${X(n).toFixed(1)},${Y(ys[i]).toFixed(1)}`).join('L')}`, fill: 'none', stroke: 'var(--s3)', 'stroke-width': 2, 'stroke-dasharray': '6 4' }, s); }
    const rows = [['Stations', ...R.T_min.map(t => `≤ ${T_LBL[t]}`)], ...cur.n.filter((_, i) => i % Math.ceil(cur.n.length / 12) === 0 || i === cur.n.length - 1).map(n => { const i = cur.n.indexOf(n); return [String(n), ...R.T_min.map(t => `${fmt(cur[`${V.pop}_${t}`][i] * 100, 1)}%`)]; })];
    return chartBlock('rc-curve', 'Reach as stations are added', el('div', {}, s, el('div', { class: 'sd-legend' }, R.T_min.map(t => el('span', {}, el('i', { style: `background:var(${T_COL[t]})` }), `within ${T_LBL[t]}`)),
      V.show === 'drone' ? el('span', {}, el('i', { style: 'background:var(--s3)' }), `A-2 drone within ${R.drone_km} km`) : null)), rows);
  }

  const need = R.needed[V.show === 'lift' && V.design === 'hubs' ? 'hubs_lift' : V.design];
  const kpi = (b, t) => el('div', {}, el('b', { text: b }), el('span', { text: t }));
  const legend = el('div', { class: 'sd-legend' }, V.show === 'drone'
    ? [el('span', {}, el('i', { style: 'background:var(--s3)' }), `A-2 drone overhead within 45 min (${fmt((inDrone / tot) * 100, 0)}% of people)`), el('span', {}, el('i', { style: 'background:var(--rust-hi);opacity:.45' }), 'beyond')]
    : BANDS.map(([l, c], i) => el('span', {}, el('i', { style: `background:var(${c})` }), `${l} · ${fmt((inBand[i] / tot) * 100, 0)}%`)));
  const node = el('div', { class: 'rd' },
    el('div', { class: 'rd-ctl' },
      el('div', { class: 'rd-opt' }, el('span', { text: 'Who gets there' }), seg([['alone', 'Rangers'], ['lift', '+ A-3 River Lift'], ['drone', 'A-2 drones overhead']], V.show, v => { V.show = v; render(); }, 'Who gets there')),
      el('div', { class: 'rd-opt' }, el('span', { text: 'People' }), seg([['target', 'Rural and peri-urban'], ['all', 'Everyone']], V.pop, v => { V.pop = v; render(); }, 'Population')),
      el('div', { class: 'rd-opt' }, el('span', { text: 'Curve for' }), seg(Object.entries(DESIGNS).map(([k, l]) => [k, l.split(' (')[0]]), V.design, v => { V.design = v; render(); }, 'Design'))),
    el('div', { class: 'rd-grid' },
      el('div', { class: 'rd-left' }, cv, legend, curveChart()),
      el('div', { class: 'rd-side' },
        el('div', { class: 'co-spec rd-kpi' },
          ...R.T_min.map(t => kpi(`${fmt(at(cur, t) * 100, 0)}%`, `of ${V.pop === 'target' ? 'rural and peri-urban people' : 'people'} within ${T_LBL[t]} of a ${V.design === 'hubs' ? 'major hub' : 'station'}`)),
          kpi(fmt(cur.n.at(-1)), `${DESIGNS[V.design].toLowerCase()}`),
          ...Object.entries(need).map(([k, v]) => kpi(v == null ? 'not reached' : fmt(v), `stations for ${k} (TBR)`))),
        el('p', { class: 'cv-key' }, 'The 10-minute requirement is for the alert, which the speakers carry. Rangers arriving is a different clock: in this basin most people are a day, not an hour, from the nearest crew, because the last stretch is on foot.'),
        el('p', { class: 'co-note' }, `With the hub design's ${fmt(R.hubs_n)} major hubs, ${fmt(at(R.curves.hubs, 1440) * 100, 0)}% of rural and peri-urban people are within 24 h of a crew and ${fmt(at(R.curves.hubs, 240) * 100, 0)}% within 4 h; ${R.needed.hubs['95% within 24 h'] ?? '—'} hubs already give 95% within 24 h. No design gets 80% within 4 h: the forest is walked at 3 km/h.`),
        el('p', { class: 'co-note' }, tag('Partner assumption', 'assume'), ` A-3 River Lift: boats at ${R.lift_kmh} km/h instead of 25 (adds ${fmt((at(R.curves.hubs_lift, 240) - at(R.curves.hubs, 240)) * 100, 1)} points within 4 h). A-2 Ranger Wing: a drone overhead within 45 min anywhere within ${R.drone_km} km of a major hub (${fmt(R.curves.hubs_drone.target.at(-1) * 100, 0)}% of people): eyes on, not a ranger arriving. Both TBR with those teams.`),
        el('p', { class: 'co-note' }, tag('Modeled', 'proxy'), ` SRR travel model on 14 km cells: boat 25 km/h on rivers, 30 on roads, 3 on foot; travel inside a cell counts as zero, so "30 min" means about the same cell. People: WorldPop 2041; rural and peri-urban leaves out urban centres (phones and radio first). Seasons are not applied here.`))));
  requestAnimationFrame(draw);
  return node;
}
