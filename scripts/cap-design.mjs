// The three designs the Design maps and Trades switch between, all on the bare minimum's space and ground segment:
//   Bare minimum   receivers only, 2 SRR stations (designs/bare-minimum.json, scripts/bare-minimum.mjs)
//   Practical      the most rural and peri-urban people reached by voice for at most TARGET ($350M, leaving margin
//                  under the $400M cap): a hazard-first share of the village speakers (cap_design.py) with major and
//                  minor ranger stations re-derived for them, practical station kits
//   Maximum        every speaker, full SRR-grade stations: the ceiling
// For every share and station option the Trades engine costs the design with the chain switched on.
//   node scripts/cap-design.mjs   -> designs/practical.json, designs/maximum.json
import fs from 'node:fs';
import { evaluateDesign } from '../src/sdr/engine.js';
import { chainCtx } from '../src/sdr/chain.js';
import { DEFAULT_KIT } from '../src/s3/coverage/stationkit.js';
import { HUB_OPTIONS, HEAVY_KIT } from '../src/s3/coverage/capoptions.js';

const TARGET = 350;
const read = f => JSON.parse(fs.readFileSync(new URL(`../src/s3/v2/data/${f}`, import.meta.url), 'utf8'));
const cov = read('coverage.json'), gaps = read('gaps.json'), cap = read('cap_chain.json');
const ctx0 = { D: read('core.json'), Y: { 2041: read('stations-2041.json') } };
const bare = JSON.parse(fs.readFileSync(new URL('../designs/bare-minimum.json', import.meta.url), 'utf8'));
const run = (share, kit) => {
  const ctx = { ...ctx0, chain: chainCtx(cov, gaps, { ...DEFAULT_KIT(), ...kit }, cap, share) };
  const d = { ...bare, mode: 'alerts', chain: { stations: 'hubs', alerts: 'speakers', share, kit } };
  return { r: evaluateDesign(ctx, d), d, ch: ctx.chain };
};

let best = null;
for (const o of HUB_OPTIONS) {
  const row = [];
  for (const s of cap.shares) {
    const { r, d, ch } = run(s.share, o.kit);
    row.push(`${Math.round(s.share * 100)}% $${r.lcc.toFixed(0)}M${r.compliant ? '' : '*'}`);
    if (r.compliant && r.lcc <= TARGET && (!best || s.heard_pct > best.s.heard_pct || (s.heard_pct === best.s.heard_pct && r.lcc < best.r.lcc))) best = { o, s, r, d, ch };
  }
  console.log(`${o.name.padEnd(34)} ${row.join('  ')}`);
}
console.log('(* = misses a requirement, usually the $400M cap)');
const date = new Date().toISOString().slice(0, 10);
{
  const { o, s, r, d, ch } = best;
  const out = { ...d, name: 'Practical (recommended)', summary: { lcc: +r.lcc.toFixed(1), speakers: s.speakers, heard_pct: s.heard_pct, major: ch.hubs.nMajor, minor: ch.hubs.nMinor },
    notes: `The most people reached by voice for at most $${TARGET}M (margin under the $400M cap), found by scripts/cap-design.mjs on ${date}: the bare minimum's space segment, the first ${Math.round(s.share * 100)}% of the village speakers in hazard-first order (${s.speakers.toLocaleString('en-US')} speakers reaching ${s.heard_pct}% of rural and peri-urban people), ${ch.hubs.nMajor} major + ${ch.hubs.nMinor} minor ranger stations re-derived for them ("${o.name}"), and a receiver in every other village so S3-05 holds everywhere. $${r.lcc.toFixed(1)}M over 15 years ($${r.total.low.toFixed(0)}-${r.total.high.toFixed(0)}M); tightest requirement ${r.tight.id} at ${(r.tight.margin * 100).toFixed(0)}% margin.` };
  fs.writeFileSync(new URL('../designs/practical.json', import.meta.url), JSON.stringify(out, null, 2) + '\n');
  console.log(`\nPractical: ${o.name}, ${Math.round(s.share * 100)}% of speakers (${s.speakers.toLocaleString('en-US')}), ${s.heard_pct}% by voice, ${ch.hubs.nMajor} major + ${ch.hubs.nMinor} minor stations; $${r.lcc.toFixed(1)}M (${r.total.low.toFixed(0)}-${r.total.high.toFixed(0)}); tightest ${r.tight.id} ${(r.tight.margin * 100).toFixed(0)}%`);
  console.log('  lines', r.lines.map(l => `${l.name}: ${l.base.toFixed(1)}`).join(' | '));
}
{
  const { r, d, ch } = run(1, HEAVY_KIT);
  const out = { ...d, name: 'Maximum (every speaker, full stations)', summary: { lcc: +r.lcc.toFixed(1), speakers: ch.speakers.n, heard_pct: cap.shares.at(-1).heard_pct, major: ch.hubs.nMajor, minor: ch.hubs.nMinor },
    notes: `The ceiling (scripts/cap-design.mjs, ${date}): the bare minimum's space segment with every village speaker (${ch.speakers.n.toLocaleString('en-US')}) and full SRR-grade ranger stations (prefab, 30 m lattice tower, 3.2 kW loudspeaker array; built minor stations with relay masts), ${ch.hubs.nMajor} major + ${ch.hubs.nMinor} minor. $${r.lcc.toFixed(1)}M over 15 years: every Level 0 requirement except the $400M cap.` };
  fs.writeFileSync(new URL('../designs/maximum.json', import.meta.url), JSON.stringify(out, null, 2) + '\n');
  console.log(`Maximum: $${r.lcc.toFixed(1)}M, ${ch.hubs.nMajor} major + ${ch.hubs.nMinor} minor stations`);
}
{ // the bare minimum's summary, for the Design maps' toggle
  const rb = evaluateDesign(ctx0, bare), u = new URL('../designs/bare-minimum.json', import.meta.url);
  fs.writeFileSync(u, JSON.stringify({ ...bare, summary: { lcc: +rb.lcc.toFixed(1), speakers: 0, heard_pct: 0, major: bare.n, minor: 0 } }, null, 2) + '\n');
}
for (const f of ['design-chain.json', 'within-the-cap.json']) { const u = new URL(`../designs/${f}`, import.meta.url); if (fs.existsSync(u)) { fs.unlinkSync(u); console.log(`replaced designs/${f}`); } }
