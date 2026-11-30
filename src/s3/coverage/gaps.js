// Existing infrastructure and the gap table (Research tab, brief v3 §8): what already exists in the basin (power,
// roads, navigable rivers, masts and towers, schools, health sites, places of worship) and what each village speaker
// needs to be installed: mount on something powered (A), mount and add solar (B), a new mast near power (C), a new
// off-grid mast (D), or the major station's own compound (E).
// Data: analysis/scripts/build_infrastructure.py -> infrastructure_layers.json; classify_gap.py -> gaps.json.
import { el, fmt, tag, chartBlock, showTip, hideTip } from '../v2/ui.js';

const L = { classes: true, power: true, predicted: true, roads: true, rivers: true, towers: true, structures: false, pa: false };
const CL = { A: '--good', B: '--river', C: '--gold', D: '--rust-hi', E: '--text' };
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const u8 = b => { const s = atob(b), a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; };
let dec = null;

export function gapsStep({ I, Gp, geo, grid, pop, render }) {
  if (dec?.Gp !== Gp) dec = { Gp, dom: u8(Gp.cells.dominant_b64), reuse: u8(Gp.cells.reuse_b64), spk: u8(Gp.cells.speakers_b64) };
  const cv = el('canvas', { class: 'rd-map', role: 'img', 'aria-label': 'Map of existing infrastructure and each area\'s main speaker class' });
  function draw() {
    const dpr = devicePixelRatio || 1, W = cv.clientWidth || 600, H = cv.clientHeight || 460;
    if (cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
    const LL = k => { const g = grid.i[k]; return [grid.lon0 + (g % grid.nx) * grid.res_deg, grid.lat0 + Math.floor(g / grid.nx) * grid.res_deg]; };
    let lo0 = 1e9, lo1 = -1e9, la0 = 1e9, la1 = -1e9;
    for (let k = 0; k < grid.i.length; k++) { if (pop[k] <= 0) continue; const [lon, lat] = LL(k); lo0 = Math.min(lo0, lon); lo1 = Math.max(lo1, lon); la0 = Math.min(la0, lat); la1 = Math.max(la1, lat); }
    lo0 -= 0.3; lo1 += 0.3; la0 -= 0.3; la1 += 0.3;
    const kx = Math.cos(((la0 + la1) / 2) * Math.PI / 180), sc = Math.min(W / ((lo1 - lo0) * kx), H / (la1 - la0));
    const ox = (W - (lo1 - lo0) * kx * sc) / 2, oy = (H - (la1 - la0) * sc) / 2, px = (lon, lat) => [ox + (lon - lo0) * kx * sc, oy + (la1 - lat) * sc], cell = grid.res_deg * sc;
    c.fillStyle = css('--card-3'); c.fillRect(0, 0, W, H);
    if (L.classes) for (let k = 0; k < grid.i.length; k++) {
      const d = dec.dom[k]; if (!d) continue;
      const [lon, lat] = LL(k), [x, y] = px(lon - grid.res_deg / 2, lat + grid.res_deg / 2);
      c.fillStyle = css(CL['ABCDE'[d - 1]]); c.globalAlpha = 0.2 + 0.5 * Math.min(1, dec.spk[k] / 40); c.fillRect(x, y, cell + 0.4, cell + 0.4);
    }
    c.globalAlpha = 1;
    const poly = (coords, col, lw, dash = []) => { c.strokeStyle = col; c.lineWidth = lw; c.setLineDash(dash); c.beginPath(); coords.forEach(([lon, lat], i) => { const [x, y] = px(lon, lat); i ? c.lineTo(x, y) : c.moveTo(x, y); }); c.stroke(); };
    if (L.pa) { c.strokeStyle = css('--s6'); for (const a of geo.pa.areas) { const g = typeof a.geometry === 'string' ? (a._g ||= JSON.parse(a.geometry.replace(/'/g, '"'))) : a.geometry; for (const p of g.type === 'Polygon' ? [g.coordinates] : g.coordinates) for (const r of p) poly(r, css('--s6'), 0.9, [3, 2]); } }
    if (L.rivers) for (const r of I.rivers) poly(r, css('--river'), 1.3);
    if (L.roads) for (const [cls, r] of I.roads) poly(r, css('--muted'), cls === 0 ? 1.6 : cls === 1 ? 1.1 : 0.6);
    if (L.predicted) for (const r of I.power_predicted) poly(r, css('--s4'), 0.8, [4, 3]);
    if (L.power) for (const r of I.power_observed) poly(r, css('--s4'), 1.8);
    c.setLineDash([]);
    if (L.structures) { const sc_ = { school: '--s2', health: '--critical', worship: '--s5' }; for (const [k, pts] of Object.entries(I.structures)) { c.fillStyle = css(sc_[k]); for (const [lon, lat] of pts) { const [x, y] = px(lon, lat); c.fillRect(x - 1, y - 1, 2, 2); } } }
    if (L.towers) { c.fillStyle = css('--text'); for (const [lon, lat] of I.towers) { const [x, y] = px(lon, lat); c.beginPath(); c.moveTo(x, y - 3); c.lineTo(x + 2.6, y + 2); c.lineTo(x - 2.6, y + 2); c.closePath(); c.fill(); } }
    for (const f of geo.basin.features) { const g = f.geometry; for (const p of g.type === 'Polygon' ? [g.coordinates] : g.coordinates) for (const r of p) poly(r, css('--accent'), 1.3); }
    cv._px = px; cv._LL = LL; cv._cell = cell;
  }
  cv.addEventListener('pointermove', ev => {
    const b = cv.getBoundingClientRect(), mx = ev.clientX - b.left, my = ev.clientY - b.top, px = cv._px; if (!px) return;
    let best = -1, bd = 1e9;
    for (let k = 0; k < grid.i.length; k++) { if (!dec.spk[k]) continue; const [x, y] = px(...cv._LL(k)), d = Math.hypot(x - mx, y - my); if (d < bd) { bd = d; best = k; } }
    if (best < 0 || bd > cv._cell) { hideTip(); return; }
    const d = 'ABCDE'[dec.dom[best] - 1];
    showTip(ev, [el('b', { text: `Mostly ${d}: ${Gp.params.classes[d].label.toLowerCase()}` }), el('div', { text: `${dec.spk[best] >= 255 ? '255+' : dec.spk[best]} speakers in this 14 km cell` }), el('div', { class: 'k', text: `${fmt((dec.reuse[best] / 255) * 100)}% can reuse something that exists (A, B, E)` })]);
  });
  cv.addEventListener('pointerleave', hideTip);

  const st = I.stats, T = Gp.totals, C = Gp.params.classes;
  const toggle = (key, label, sw) => { const b = el('button', { class: 'co-lg', 'aria-pressed': String(L[key]), onclick: () => { L[key] = !L[key]; b.setAttribute('aria-pressed', String(L[key])); draw(); } }, el('i', { class: 'co-sw', style: sw }), label); return b; };
  const layers = el('div', { class: 'gp-layers' },
    el('div', {}, el('b', { text: 'Speakers' }), toggle('classes', 'Main gap class per area', 'background:linear-gradient(90deg,var(--good),var(--river),var(--gold),var(--rust-hi))')),
    el('div', {}, el('b', { text: 'Power' }), toggle('power', `Observed lines (OSM, ${fmt(st.power_observed_km)} km)`, 'background:var(--s4);height:3px'), toggle('predicted', `Predicted MV (gridfinder, ${fmt(st.power_predicted_km)} km)`, 'border-top:2px dashed var(--s4);height:0')),
    el('div', {}, el('b', { text: 'Transport' }), toggle('roads', `Main roads (${fmt(st.roads_main_km)} km)`, 'background:var(--muted);height:2px'), toggle('rivers', `Navigable rivers (${fmt(st.rivers_km)} km)`, 'background:var(--river);height:2px')),
    el('div', {}, el('b', { text: 'Telecom and structures' }), toggle('towers', `Masts and towers (${fmt(st.towers)})`, 'background:var(--text);clip-path:polygon(50% 0,100% 100%,0 100%)'),
      toggle('structures', `Schools, health, worship (${fmt(st.structures.school + st.structures.health + st.structures.worship)})`, 'background:var(--s2)')),
    el('div', {}, el('b', { text: 'Context' }), toggle('pa', 'Protected areas', 'border:1.5px dashed var(--s6)')));
  const rows = 'ABCDE'.split('').map(k => [k, C[k].label, T[k], C[k].usd]);
  const table = chartBlock('gp-table', 'What fills the gap: every village speaker', el('table', { class: 'vtable' },
    el('thead', {}, el('tr', {}, ['Class', '', 'Speakers', 'Each', 'Total'].map(h => el('th', { text: h })))),
    el('tbody', {}, rows.map(([k, l, n, u]) => el('tr', {}, el('th', { scope: 'row' }, el('i', { class: 'gp-dot', style: `background:var(${CL[k]})` }), k), el('td', { text: l }), el('td', { text: fmt(n) }), el('td', { text: u ? `$${fmt(u)}` : 'in hub' }), el('td', { text: `$${fmt((n * u) / 1e6, 1)}M` }))),
      el('tr', {}, el('th', { scope: 'row', text: 'All' }), el('td', { text: `${fmt(Gp.reuse * 100, 1)}% reuse something that exists` }), el('td', { text: fmt(Gp.speakers) }), el('td', {}), el('td', { text: `$${fmt(Gp.usd / 1e6)}M (flat $${fmt(Gp.flat_usd_each)}: $${fmt(Gp.usd_flat / 1e6)}M)` })))),
  [['Class', 'Meaning', 'Speakers', 'USD each', 'USD total'], ...rows.map(([k, l, n, u]) => [k, l, String(n), String(u), String(n * u)])]);
  const NAMES = { COD: 'DR Congo', COG: 'Rep. of Congo', CAF: 'Central African Rep.', CMR: 'Cameroon', AGO: 'Angola', ZMB: 'Zambia', TZA: 'Tanzania', BDI: 'Burundi', RWA: 'Rwanda' };
  const byC = Object.entries(Gp.by_country).filter(([c]) => c !== '?').sort((a, b) => b[1].speakers - a[1].speakers);
  const countries = chartBlock('gp-country', 'By country', el('table', { class: 'vtable' },
    el('thead', {}, el('tr', {}, ['Country', 'Speakers', 'A', 'B', 'C', 'D', 'E', 'Reuse'].map(h => el('th', { text: h })))),
    el('tbody', {}, byC.map(([c, v]) => el('tr', {}, el('th', { scope: 'row', text: NAMES[c] || c }), ...[v.speakers, v.A, v.B, v.C, v.D, v.E].map(x => el('td', { text: fmt(x) })), el('td', { text: `${fmt(v.reuse * 100)}%` }))))),
  [['Country', 'Speakers', 'A', 'B', 'C', 'D', 'E', 'Reuse'], ...byC.map(([c, v]) => [NAMES[c] || c, ...[v.speakers, v.A, v.B, v.C, v.D, v.E].map(String), String(v.reuse)])]);
  const node = el('div', { class: 'rd' },
    el('div', { class: 'rd-grid' },
      el('div', { class: 'rd-left' }, cv, layers, table),
      el('div', { class: 'rd-side' },
        el('div', { class: 'co-spec rd-kpi' },
          el('div', {}, el('b', { text: `${fmt(Gp.reuse * 100, 1)}%` }), el('span', { text: 'of speakers can reuse a structure or a station (A, B, E)' })),
          el('div', {}, el('b', { text: `${fmt(((T.C + T.D) / Gp.speakers) * 100, 0)}%` }), el('span', { text: 'need a new mast (C, D)' })),
          el('div', {}, el('b', { text: `$${fmt(Gp.usd / 1e6)}M` }), el('span', { text: `to install every speaker (flat $${fmt(Gp.flat_usd_each)} each: $${fmt(Gp.usd_flat / 1e6)}M)` })),
          el('div', {}, el('b', { text: fmt(st.towers) }), el('span', { text: 'masts and towers mapped in OSM (no OpenCelliD key yet)' }))),
        countries,
        el('p', { class: 'cv-key' }, 'Most village speakers need a new off-grid mast: the grid and mapped tall structures reach few villages. Where something exists, reusing it roughly halves the installed cost.'),
        el('p', { class: 'co-note' }, tag('Sourced', 'baseline'), ' OpenStreetMap via Geofabrik (power lines, masts and towers, schools, health sites, places of worship, roads), gridfinder predicted MV grid (Arderne et al. 2020, about 75% accurate), HydroRIVERS (navigable: mean flow over 100 m³/s).'),
        el('p', { class: 'co-note' }, tag('Assumption', 'assume'), ` Mount within ${fmt(Gp.params.mount_km.base * 1000)} m (the brief says 100 m; speaker places are settlement-block centres), powered if a line passes within ${fmt(Gp.params.mount_power_km.base * 1000)} m, near power within ${fmt(Gp.params.grid_km.base)} km. Class costs are estimates.`),
        el('p', { class: 'co-note' }, tag('Data gap', 'proxy'), ' OSM completeness varies a lot across the basin, so reuse is a lower bound. Cell towers from OpenCelliD need your free API key in .env; the GSMA report puts DRC mobile coverage at 2G 77%, 3G 68%, 4G 57% of people.'))));
  requestAnimationFrame(draw);
  return node;
}
