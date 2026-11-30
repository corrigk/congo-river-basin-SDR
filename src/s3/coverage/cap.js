// Within the cap (Design tab): what part of the Design chain fits the $400M cap. The bare minimum's space and ground
// segment, plus the first share of the village speakers in hazard-first order, the ranger stations re-derived for just
// those speakers (cap_design.py), and a receiver in every village without a speaker yet, so S3-05 holds everywhere.
// Each point is a full Trades engine run (src/sdr/engine.js with design.chain), for three station options.
import { el, fmt, tag, sv, svText, chartBlock, showTip, hideTip } from '../v2/ui.js';
import { evaluateDesign, CAP_MUSD } from '../../sdr/engine.js';
import { chainCtx } from '../../sdr/chain.js';
import { DEFAULT_KIT, SHARED } from './stationkit.js';
import { HUB_OPTIONS } from './capoptions.js';

const BARE = Object.values(import.meta.glob('../../../designs/bare-minimum.json', { eager: true, import: 'default' }))[0];
const COL = { practical: '--good', nocare: '--river', heavy: '--s4' };
const V = { opt: 'practical' };

function runAll({ D, Y, cov, gaps, cap }) {
  const base = SHARED.kit || DEFAULT_KIT();
  const ctx0 = { D, Y: { 2041: Y } };
  const bare = evaluateDesign(ctx0, { ...BARE });
  const curves = HUB_OPTIONS.map(o => ({ o, pts: cap.shares.map(s => {
    const ctx = { ...ctx0, chain: chainCtx(cov, gaps, { ...base, ...o.kit }, cap, s.share) };
    const r = evaluateDesign(ctx, { ...BARE, mode: 'alerts', chain: { stations: 'hubs', alerts: 'speakers', share: s.share, kit: o.kit } });
    const line = k => r.lines.find(l => l.k === k)?.base || 0;
    return { s, r, lcc: r.lcc, ok: r.compliant, hubs: ctx.chain.hubs, hubUsd: line('stations'), spkUsd: line('speakers'), rcvUsd: line('receivers') };
  }) }));
  return { bare, curves };
}

export function capStep(data) {
  const { bare, curves } = runAll(data);
  const best = curves.flatMap(c => c.pts.filter(p => p.ok).map(p => ({ c, p }))).sort((a, b) => b.p.s.heard_pct - a.p.s.heard_pct || a.p.lcc - b.p.lcc)[0];
  const W = 900, H = 340, m = { l: 52, r: 16, t: 14, b: 40 };
  const xMax = Math.ceil(Math.max(...curves.flatMap(c => c.pts.map(p => p.lcc))) / 200) * 200;
  const X = v => m.l + (v / xMax) * (W - m.l - m.r), Y = v => H - m.b - (v / 80) * (H - m.t - m.b);
  const s = sv('svg', { viewBox: `0 0 ${W} ${H}`, class: 'vsvg', role: 'img', 'aria-label': `People reached by village speakers against the 15-year cost, for three station options; the $${CAP_MUSD}M cap marked` });
  for (const v of [0, 20, 40, 60, 80]) { sv('line', { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), class: 'sd-grid' }, s); svText(s, { x: m.l - 6, y: Y(v) + 4, 'text-anchor': 'end', class: 'sub' }, `${v}%`); }
  for (let v = 0; v <= xMax; v += 200) svText(s, { x: X(v), y: H - 22, 'text-anchor': 'middle', class: 'sub' }, `$${fmt(v)}M`);
  svText(s, { x: (m.l + W) / 2, y: H - 4, 'text-anchor': 'middle', class: 'sub' }, '15-year cost (bare minimum space segment + stations + speakers + receivers)');
  svText(s, { x: 12, y: Y(40), class: 'sub', transform: `rotate(-90 12 ${Y(40)})`, 'text-anchor': 'middle' }, 'rural and peri-urban people reached by voice');
  sv('rect', { x: X(CAP_MUSD), y: m.t, width: W - m.r - X(CAP_MUSD), height: H - m.t - m.b, fill: 'var(--critical)', opacity: 0.06 }, s);
  sv('line', { x1: X(CAP_MUSD), x2: X(CAP_MUSD), y1: m.t, y2: H - m.b, class: 'sd-cap' }, s);
  svText(s, { x: X(CAP_MUSD) + 6, y: m.t + 12, class: 'lbl' }, `$${CAP_MUSD}M cap`);
  sv('circle', { cx: X(bare.lcc), cy: Y(0), r: 5, fill: 'var(--text)' }, s); svText(s, { x: X(bare.lcc) + 8, y: Y(0) - 6, class: 'lbl' }, `bare minimum $${fmt(bare.lcc)}M (receivers only)`);
  for (const c of curves) {
    const col = `var(${COL[c.o.id]})`;
    sv('path', { d: 'M' + c.pts.map(p => `${X(p.lcc).toFixed(1)},${Y(p.s.heard_pct).toFixed(1)}`).join('L'), fill: 'none', stroke: col, 'stroke-width': c.o.id === V.opt ? 3 : 1.8, opacity: c.o.id === V.opt ? 1 : 0.6 }, s);
    for (const p of c.pts) {
      const dot = sv('circle', { cx: X(p.lcc), cy: Y(p.s.heard_pct), r: c.o.id === V.opt ? 5 : 3.5, fill: p.ok ? col : 'var(--bg)', stroke: col, 'stroke-width': 1.8 }, s);
      dot.addEventListener('pointermove', ev => showTip(ev, [el('b', { text: `${c.o.name}: first ${Math.round(p.s.share * 100)}% of speakers` }), el('div', { text: `${fmt(p.s.speakers)} speakers reach ${p.s.heard_pct}% of rural and peri-urban people` }),
        el('div', { text: `$${fmt(p.lcc, 1)}M: stations $${fmt(p.hubUsd)}M, speakers $${fmt(p.spkUsd)}M, receivers $${fmt(p.rcvUsd)}M` }), el('div', { class: 'k', text: p.ok ? 'meets every requirement and the cap' : `misses ${p.r.checks.filter(x => !x.ok).map(x => x.id).join(', ')}` })]));
      dot.addEventListener('pointerleave', hideTip);
    }
  }
  if (best) { const p = best.p; sv('circle', { cx: X(p.lcc), cy: Y(p.s.heard_pct), r: 10, fill: 'none', stroke: 'var(--accent)', 'stroke-width': 2 }, s); svText(s, { x: X(p.lcc) - 12, y: Y(p.s.heard_pct) - 14, 'text-anchor': 'end', class: 'lbl' }, `most within the cap: ${p.s.heard_pct}%`); }
  const legend = el('div', { class: 'sd-legend' }, curves.map(c => el('button', { class: 'co-lg', 'aria-pressed': String(c.o.id === V.opt), onclick: () => { V.opt = c.o.id; data.render(); } }, el('i', { style: `background:var(${COL[c.o.id]})` }), c.o.name)),
    el('span', {}, el('i', { style: 'background:var(--bg);border:1.5px solid var(--muted);border-radius:50%' }), 'hollow = over the cap'));

  const cur = curves.find(c => c.o.id === V.opt) || curves[0];
  const head = ['Speakers built', 'Speakers', 'People by voice', 'Hazard', 'Stations (major + minor)', 'Stations $M', 'Speakers $M', 'Receivers', 'Total $M', ''];
  const table = chartBlock('cap-table', `${cur.o.name}: each step of the rollout`, el('table', { class: 'vtable' },
    el('thead', {}, el('tr', {}, head.map(h => el('th', { text: h })))),
    el('tbody', {}, cur.pts.map(p => el('tr', { class: p === best?.p ? 'is-best' : null }, el('th', { scope: 'row', text: `${Math.round(p.s.share * 100)}%` }), el('td', { text: fmt(p.s.speakers) }), el('td', { text: `${p.s.heard_pct}%` }), el('td', { text: fmt(p.s.hazard, 2) }),
      el('td', { text: `${fmt(p.hubs.nMajor)} + ${fmt(p.hubs.nMinor)}` }), el('td', { text: fmt(p.hubUsd) }), el('td', { text: fmt(p.spkUsd) }), el('td', { text: fmt(p.s.receivers) }), el('td', { text: fmt(p.lcc) }), el('td', { text: p.ok ? 'fits' : 'over' }))))),
  [head, ...cur.pts.map(p => [`${Math.round(p.s.share * 100)}%`, String(p.s.speakers), String(p.s.heard_pct), String(p.s.hazard), `${p.hubs.nMajor}+${p.hubs.nMinor}`, fmt(p.hubUsd, 1), fmt(p.spkUsd, 1), String(p.s.receivers), fmt(p.lcc, 1), p.ok ? 'fits' : 'over'])]);
  const full = curves[0].pts.at(-1);
  const kpi = (b, t) => el('div', {}, el('b', { text: b }), el('span', { text: t }));
  return el('div', { class: 'rd' },
    el('div', { class: 'rd-grid' },
      el('div', { class: 'rd-left' }, chartBlock('cap-curve', 'People reached by voice against the 15-year cost', el('div', {}, s, legend),
        [['Station option', 'Speakers built', 'People by voice %', 'Total $M', 'Fits'], ...curves.flatMap(c => c.pts.map(p => [c.o.name, `${Math.round(p.s.share * 100)}%`, String(p.s.heard_pct), fmt(p.lcc, 1), p.ok ? 'yes' : 'no']))]), table),
      el('div', { class: 'rd-side' },
        el('div', { class: 'co-spec rd-kpi' },
          best ? kpi(`${best.p.s.heard_pct}%`, `of rural and peri-urban people by voice within $${CAP_MUSD}M (${best.c.o.name.toLowerCase()})`) : kpi('none', 'no chain design fits the cap'),
          best ? kpi(fmt(best.p.s.speakers), `speakers: the first ${Math.round(best.p.s.share * 100)}%, hazard-first (mean hazard ${best.p.s.hazard})`) : null,
          best ? kpi(`$${fmt(best.p.lcc, 1)}M`, `15 years, with ${fmt(best.p.hubs.nMajor)} major + ${fmt(best.p.hubs.nMinor)} minor stations`) : null,
          kpi(`$${fmt(full.lcc)}M`, `for every speaker with practical stations (${full.s.heard_pct}% by voice)`)),
        el('p', { class: 'cv-key' }, `Every design here meets S3-05: villages without a speaker yet get a receiver. What the money buys is voice: ${best ? `the first ${Math.round(best.p.s.share * 100)}% of speakers, placed where hazard and people are highest, reach ${best.p.s.heard_pct}% of rural and peri-urban people` : 'none fits'}; the rest of the speakers cost more per person reached each step.`),
        el('p', { class: 'co-note' }, best ? `The Practical design (on the Design bar and in Trades) takes the most within $350M, to leave margin under the cap; in Trades, Speakers built under Design chain tries any step.` : ''),
        el('p', { class: 'co-note' }, tag('Modeled', 'proxy'), ' Speakers roll out by grid cell, hazard-first (people heard × (1 + hazard)); their stations are re-derived for each step with 12 h trips to minor stations; station costs follow the station design\'s settings with each option on top. Steps: 2, 5, 10, 15, 20, 25, 30, 35, 40, 50, 65, 80, 100%.'),
        el('p', { class: 'co-note' }, tag('Assumption', 'assume'), ' Practical stations: a rented compound in a town with a 12 m mast (major), a rented room with a spares box (minor). Full SRR stations: prefab, 30 m lattice tower, 3.2 kW array; built minor stations with relay masts. Caretakers: $30 a month each, half the routine visits and half the faults. Speakers: $900-1,700 installed by gap class, batteries and electronics refreshed at year 8.'))));
}
