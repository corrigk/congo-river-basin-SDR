// Sensor risk (Design tab, brief v3 §11): where fire, flood and mining risk to people is highest, and how many
// sensors the priority zones need. The counts can be sent to the S-3 network step's sensor sliders, so S3-02
// capacity, S3-03 latency and the cost update with no new machinery.
// Data: analysis/scripts/sensor_priority.py -> sensor_priority.json.
import { el, seg, fmt, tag, chartBlock, showTip, hideTip } from '../v2/ui.js';
import { D } from '../v2/data.js';
import { SHARED } from './stationkit.js';

const V = { hazard: 'combined', w: { fire: 1, flood: 1, mining: 1 }, nFire: 60, perMesh: 50, nFlood: 150, perSite: 2, nMineQ: 40 };
const HZ = { combined: 'Combined', fire: 'Fire', flood: 'Flood', mining: 'Mining' };
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const u8 = b => { const s = atob(b), a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; };
let cache = null;

function decode(R) {
  if (cache?.R === R) return cache;
  cache = { R, fire: u8(R.scores_b64.fire), flood: u8(R.scores_b64.flood), mining: u8(R.scores_b64.mining), flags: u8(R.flags_b64), sites: u8(R.sites_b64) };
  return cache;
}
const top = (score, n, ok = () => true) => [...score.keys()].filter(k => score[k] > 0 && ok(k)).sort((a, b) => score[b] - score[a]).slice(0, n);

// The proposal: priority zones per hazard, turned into sensor counts (assumptions, labelled on the page).
function propose(C) {
  const river = k => C.flags[k] & 1, nearPA = k => C.flags[k] & 4;
  const fireCells = top(C.fire, V.nFire);
  const floodCells = top(C.flood, V.nFlood, river);
  const mineCells = [...C.sites.keys()].filter(k => C.sites[k] > 0 && nearPA(k));
  const mineSites = mineCells.reduce((a, k) => a + C.sites[k], 0);
  const qualCells = top(C.mining, V.nMineQ, river);
  return {
    cells: { fire: fireCells, flood: floodCells, mining: mineCells, quality: qualCells },
    counts: { fire: fireCells.length * V.perMesh, gauge: floodCells.length, acoustic: mineSites * V.perSite, camera: mineSites * V.perSite, water_q: qualCells.length },
    mineSites,
  };
}

export function sensorsStep({ R, geo, grid, pop, render }) {
  const C = decode(R), prop = propose(C);
  const W = V.w, wSum = W.fire + W.flood + W.mining || 1;
  const score = k => (V.hazard === 'combined' ? (W.fire * C.fire[k] + W.flood * C.flood[k] + W.mining * C.mining[k]) / wSum : C[V.hazard][k]) / 255;
  const cv = el('canvas', { class: 'rd-map', role: 'img', 'aria-label': `Map of ${HZ[V.hazard].toLowerCase()} risk to people by grid cell, with the proposed sensor zones` });
  const sel = new Set(V.hazard === 'combined' ? [...prop.cells.fire, ...prop.cells.flood, ...prop.cells.mining] : V.hazard === 'mining' ? [...prop.cells.mining, ...prop.cells.quality] : prop.cells[V.hazard]);

  function draw() {
    const dpr = devicePixelRatio || 1, Wc = cv.clientWidth || 600, H = cv.clientHeight || 460;
    if (cv.width !== Math.round(Wc * dpr)) { cv.width = Math.round(Wc * dpr); cv.height = Math.round(H * dpr); }
    const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, Wc, H);
    let lo0 = 1e9, lo1 = -1e9, la0 = 1e9, la1 = -1e9;
    const LL = k => { const g = grid.i[k]; return [grid.lon0 + (g % grid.nx) * grid.res_deg, grid.lat0 + Math.floor(g / grid.nx) * grid.res_deg]; };
    for (let k = 0; k < grid.i.length; k++) { if (pop[k] <= 0) continue; const [lon, lat] = LL(k); lo0 = Math.min(lo0, lon); lo1 = Math.max(lo1, lon); la0 = Math.min(la0, lat); la1 = Math.max(la1, lat); }
    lo0 -= 0.3; lo1 += 0.3; la0 -= 0.3; la1 += 0.3;
    const kx = Math.cos(((la0 + la1) / 2) * Math.PI / 180), sc = Math.min(Wc / ((lo1 - lo0) * kx), H / (la1 - la0));
    const ox = (Wc - (lo1 - lo0) * kx * sc) / 2, oy = (H - (la1 - la0) * sc) / 2, px = (lon, lat) => [ox + (lon - lo0) * kx * sc, oy + (la1 - lat) * sc], cell = grid.res_deg * sc;
    c.fillStyle = css('--card-3'); c.fillRect(0, 0, Wc, H);
    const hot = css(V.hazard === 'flood' ? '--river' : V.hazard === 'mining' ? '--gold' : '--rust-hi');
    for (let k = 0; k < grid.i.length; k++) {
      const v = score(k); if (pop[k] <= 0 && v <= 0) continue;
      const [lon, lat] = LL(k), [x, y] = px(lon - grid.res_deg / 2, lat + grid.res_deg / 2);
      c.fillStyle = v > 0 ? hot : css('--line'); c.globalAlpha = v > 0 ? 0.12 + 0.85 * v : 0.35; c.fillRect(x, y, cell + 0.4, cell + 0.4);
    }
    c.globalAlpha = 1;
    // protected areas
    c.strokeStyle = css('--s6'); c.lineWidth = 0.9; c.setLineDash([3, 2]);
    for (const a of geo.pa.areas) {
      const g = typeof a.geometry === 'string' ? (a._g ||= JSON.parse(a.geometry.replace(/'/g, '"'))) : a.geometry;
      const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
      c.beginPath(); for (const p of polys) for (const r of p) r.forEach(([lon, lat], i) => { const [x, y] = px(lon, lat); i ? c.lineTo(x, y) : c.moveTo(x, y); }); c.stroke();
    }
    c.setLineDash([]);
    c.strokeStyle = css('--accent'); c.lineWidth = 1.2; c.beginPath(); for (const f of geo.basin.features) { const g = f.geometry, P = g.type === 'Polygon' ? [g.coordinates] : g.coordinates; for (const p of P) for (const r of p) r.forEach(([lon, lat], i) => { const [x, y] = px(lon, lat); i ? c.lineTo(x, y) : c.moveTo(x, y); }); } c.stroke();
    // the proposed sensor zones
    c.strokeStyle = css('--text'); c.lineWidth = 1.4;
    for (const k of sel) { const [lon, lat] = LL(k), [x, y] = px(lon, lat); c.beginPath(); c.arc(x, y, Math.max(2.5, cell * 0.6), 0, 7); c.stroke(); }
    if (V.hazard === 'mining') { c.fillStyle = css('--text'); for (let k = 0; k < C.sites.length; k++) if (C.sites[k]) { const [lon, lat] = LL(k), [x, y] = px(lon, lat); c.beginPath(); c.arc(x, y, 1 + Math.min(3, Math.sqrt(C.sites[k]) * 0.6), 0, 7); c.fill(); } }
    cv._px = px; cv._LL = LL; cv._cell = cell;
  }
  cv.addEventListener('pointermove', ev => {
    const b = cv.getBoundingClientRect(), mx = ev.clientX - b.left, my = ev.clientY - b.top, px = cv._px; if (!px) return;
    let best = -1, bd = 1e9;
    for (let k = 0; k < grid.i.length; k++) { if (pop[k] <= 0) continue; const [x, y] = px(...cv._LL(k)), d = Math.hypot(x - mx, y - my); if (d < bd) { bd = d; best = k; } }
    if (best < 0 || bd > cv._cell) { hideTip(); return; }
    const f = C.flags[best];
    showTip(ev, [el('b', { text: `${HZ[V.hazard]} risk ${fmt(score(best) * 100)} / 100` }),
      el('div', { text: `fire ${fmt(C.fire[best] / 2.55)} · flood ${fmt(C.flood[best] / 2.55)} · mining ${fmt(C.mining[best] / 2.55)}` }),
      el('div', { class: 'k', text: [`${fmt(pop[best])} people`, f & 1 ? 'on a river' : null, f & 2 ? 'protected area' : f & 4 ? 'near a protected area' : null, C.sites[best] ? `${C.sites[best]} mining sites` : null, sel.has(best) ? 'sensor zone' : null].filter(Boolean).join(' · ') })]);
  });
  cv.addEventListener('pointerleave', hideTip);

  const slider = (label, key, min, max, step, obj = V) => {
    const o = el('b', { text: fmt(obj[key], step < 1 ? 1 : 0) });
    return el('div', { class: 'co-calc' }, el('span', { text: label }), o,
      el('input', { type: 'range', min, max, step, value: obj[key], 'aria-label': label, oninput: e => { obj[key] = +e.target.value; o.textContent = fmt(obj[key], step < 1 ? 1 : 0); }, onchange: () => render() }));
  };
  const types = Object.fromEntries(D.sn.types.map(t => [t.id, t]));
  const rows = Object.entries(prop.counts).map(([id, n]) => { const t = types[id]; return { id, name: t.name.split(' (')[0], n, base: t.baseline_count, usd15: n * t.unit_usd * Math.ceil(15 / t.life_years) }; });
  const tot15 = rows.reduce((a, r) => a + r.usd15, 0), base15 = rows.reduce((a, r) => a + r.base * types[r.id].unit_usd * Math.ceil(15 / types[r.id].life_years), 0);
  const table = chartBlock('sn-prop', 'Sensors for the priority zones', el('table', { class: 'vtable' },
    el('thead', {}, el('tr', {}, ['Sensor', 'Proposed', 'Network now', '15 yr'].map(h => el('th', { text: h })))),
    el('tbody', {}, rows.map(r => el('tr', {}, el('th', { scope: 'row', text: r.name }), el('td', { text: fmt(r.n) }), el('td', { text: fmt(r.base) }), el('td', { text: `$${fmt(r.usd15 / 1e6, 1)}M` }))),
      el('tr', {}, el('th', { scope: 'row', text: 'Total' }), el('td', {}), el('td', {}), el('td', { text: `$${fmt(tot15 / 1e6, 1)}M (now $${fmt(base15 / 1e6, 1)}M)` })))),
  [['Sensor', 'Proposed', 'Network now', '15 yr USD'], ...rows.map(r => [r.name, String(r.n), String(r.base), String(Math.round(r.usd15))])]);
  const send = el('button', { class: 'sd-btn', onclick: () => { SHARED.sensorsNew = { ...prop.counts }; location.hash = '#design/network'; }, text: 'Use these counts in the S-3 network →' });
  const st = R.stats;
  const node = el('div', { class: 'rd' },
    el('div', { class: 'rd-ctl' }, el('div', { class: 'rd-opt' }, el('span', { text: 'Hazard' }), seg(Object.entries(HZ), V.hazard, v => { V.hazard = v; render(); }, 'Hazard'))),
    el('div', { class: 'rd-grid' },
      el('div', { class: 'rd-left' }, cv,
        el('div', { class: 'sd-legend' }, el('span', {}, el('i', { style: `background:var(${V.hazard === 'flood' ? '--river' : V.hazard === 'mining' ? '--gold' : '--rust-hi'})` }), `${HZ[V.hazard]} risk to people (deeper = higher)`),
          el('span', {}, el('i', { style: 'border:1.5px solid var(--text);border-radius:50%;background:none' }), 'Proposed sensor zone'), el('span', {}, el('i', { style: 'border:1.5px dashed var(--s6);background:none' }), 'Protected area'),
          V.hazard === 'mining' ? el('span', {}, el('i', { style: 'background:var(--text);border-radius:50%' }), 'Mining sites (IPIS)') : null),
        table),
      el('div', { class: 'rd-side' },
        el('h3', { class: 'co-h', text: 'Weights (combined)' }), slider('Fire', 'fire', 0, 2, 0.5, V.w), slider('Flood', 'flood', 0, 2, 0.5, V.w), slider('Mining', 'mining', 0, 2, 0.5, V.w),
        el('h3', { class: 'co-h', text: 'Priority zones' }),
        slider('Fire: cells with a sensor mesh', 'nFire', 0, 300, 10), slider('Fire sensors per mesh', 'perMesh', 10, 100, 10),
        slider('Flood: river cells with a water-level gauge', 'nFlood', 0, 600, 10),
        slider('Mining: acoustic + camera pairs per site near a protected area', 'perSite', 0, 6, 1), slider('Mining: river cells with a water-quality probe', 'nMineQ', 0, 150, 5),
        send,
        el('p', { class: 'co-note' }, `Risk = likelihood × people exposed × (1 + 1 inside a protected area). Fire: ${fmt(st.fire_detections)} NASA FIRMS detections in 2024. Flood: ${st.flood_alerts} GDACS alerts, near-river cells weighted up. Mining: ${fmt(st.mining_sites)} IPIS sites (${fmt(st.mining_workers)} workers), ${fmt(st.mining_sites_near_pa)} within 20 km of a protected area.`),
        el('p', { class: 'co-note' }, tag('Assumption', 'assume'), ` A fire mesh covers a village's forest edge (Silvanet-class sensors detect a small fire within 100 m in an hour; about 100 per gateway). Elsewhere satellites (FIRMS) do fire detection. Gauges go on the riskiest river cells; acoustic sensors and camera traps around mining sites near protected areas; water-quality probes downstream of mining.`),
        el('p', { class: 'co-note' }, tag('Data gap', 'proxy'), ' Mining risk covers eastern DRC only (IPIS 2018); HAND (height above drainage) is not in the flood score yet; poaching comes later with the animal tags.'))));
  requestAnimationFrame(draw);
  return node;
}
