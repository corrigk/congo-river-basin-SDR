// Within the cap: how much of the Design chain fits $400M? For the bare minimum's space and ground segment, every
// hazard-first share of the village speakers (cap_design.py) with each hub option, costed by the Trades engine with
// the chain switched on. Picks the option that reaches the most people while meeting every Level 0 requirement and
// the cap, and writes it as designs/within-the-cap.json.   node scripts/cap-design.mjs
import fs from 'node:fs';
import { evaluateDesign } from '../src/sdr/engine.js';
import { chainCtx } from '../src/sdr/chain.js';
import { DEFAULT_KIT } from '../src/s3/coverage/stationkit.js';
import { HUB_OPTIONS } from '../src/s3/coverage/capoptions.js';

const read = f => JSON.parse(fs.readFileSync(new URL(`../src/s3/v2/data/${f}`, import.meta.url), 'utf8'));
const cov = read('coverage.json'), gaps = read('gaps.json'), cap = read('cap_chain.json');
const ctx0 = { D: read('core.json'), Y: { 2041: read('stations-2041.json') } };
const bare = JSON.parse(fs.readFileSync(new URL('../designs/bare-minimum.json', import.meta.url), 'utf8'));

let best = null;
for (const o of HUB_OPTIONS) {
  const row = [];
  for (const s of cap.shares) {
    const kit = { ...DEFAULT_KIT(), ...o.kit };
    const ctx = { ...ctx0, chain: chainCtx(cov, gaps, kit, cap, s.share) };
    const d = { ...bare, mode: 'alerts', chain: { stations: 'hubs', alerts: 'speakers', share: s.share, kit: o.kit } };
    const r = evaluateDesign(ctx, d);
    row.push(`${Math.round(s.share * 100)}% $${r.lcc.toFixed(0)}M${r.compliant ? '' : '*'}`);
    if (r.compliant && (!best || s.heard_pct > best.s.heard_pct || (s.heard_pct === best.s.heard_pct && r.lcc < best.r.lcc))) best = { o, s, r, d };
  }
  console.log(`${o.name.padEnd(34)} ${row.join('  ')}`);
}
console.log('(* = misses a requirement, usually the $400M cap)');
const { o, s, r, d } = best;
const out = {
  ...d, name: 'Within the cap (hazard-first speakers + hubs)',
  notes: `The most of the Design chain that fits the $400M cap with the bare minimum's space segment (scripts/cap-design.mjs, ${new Date().toISOString().slice(0, 10)}): the first ${Math.round(s.share * 100)}% of the village speakers in hazard-first order (${s.speakers.toLocaleString('en-US')} speakers reaching ${s.heard_pct}% of rural and peri-urban people, mean hazard ${s.hazard}), ranger hubs re-derived for them with "${o.name}", and a receiver in every other village so S3-05 holds everywhere. $${r.lcc.toFixed(1)}M over 15 years ($${r.total.low.toFixed(0)}-${r.total.high.toFixed(0)}M); tightest requirement ${r.tight.id} at ${(r.tight.margin * 100).toFixed(0)}% margin.`,
};
fs.writeFileSync(new URL('../designs/within-the-cap.json', import.meta.url), JSON.stringify(out, null, 2) + '\n');
console.log(`\nBest within the cap: ${o.name}, ${Math.round(s.share * 100)}% of speakers (${s.speakers.toLocaleString('en-US')}), ${s.heard_pct}% of people by voice; $${r.lcc.toFixed(1)}M (${r.total.low.toFixed(0)}-${r.total.high.toFixed(0)}); tightest ${r.tight.id} ${(r.tight.margin * 100).toFixed(0)}%`);
console.log('  lines', r.lines.map(l => `${l.name}: ${l.base.toFixed(1)}`).join(' | '));
