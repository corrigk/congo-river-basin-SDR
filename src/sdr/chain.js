// The Design tab's alerting chain, summarised for the Trades engine (design.chain):
//   stations: 'hubs'      the major and minor ranger stations of "What's at a station" (stationkit.js), with their
//                         15-year cost split into build and running; the S-3 network uses the major stations' order
//   alerts:   'speakers'  the village speakers at their gap-class cost (classify_gap.py) plus a community receiver
//                         in every hamlet the speakers do not reach (site_speakers.py), instead of the SRR's receivers
//   share:    0.02 .. 1   build only the first share of the speakers, hazard-first (cap_design.py): the hubs are
//                         re-derived for just those speakers, and every village without a speaker yet gets a receiver
//   kit:      {..}        station-design settings for this design, over the Design tab's current ones
// Plain numbers, so the page, the optimizer worker and the scripts pass the same object around.
import { evaluateKit, DEFAULT_KIT } from '../s3/coverage/stationkit.js';

export const SHARES = [0.02, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.5, 0.65, 0.8, 1.0];
// The rollout step at or just below a share (cap_chain.json lists the derived ones).
export const shareRow = (cap, share) => cap?.shares.filter(s => s.share <= share + 1e-9).at(-1) || cap?.shares.at(-1);

export function chainCtx(cov, gaps, kit = DEFAULT_KIT(), cap = null, share = 1) {
  const row = share < 1 && cap ? shareRow(cap, share) : null;
  const P = evaluateKit({ ...kit, hubs: true }, row ? { ...cov, hubs: row.hubs } : cov);
  const TY = ['road', 'river', 'remote'];
  const capex = TY.reduce((a, t) => a + P.types[t] * P.byType[t].capex + P.mtypes[t] * P.minorByType[t].capex, 0);
  const receivers = row ? Object.fromEntries(Object.keys(cov.by_year).map(y => [y, row.receivers])) : Object.fromEntries(Object.entries(cov.by_year).map(([y, v]) => [y, v.t2]));
  return {
    share: row ? row.share : 1,
    hubs: { nMajor: P.nMajor, nMinor: P.nMinor, nVillage: P.nVillage, rangers: P.rangers, capex, opexYr: (P.total - capex) / 15, total15: P.total,
      label: `Ranger stations (${P.nMajor.toLocaleString('en-US')} major + ${P.nMinor.toLocaleString('en-US')} minor)` },
    speakers: { n: row ? row.speakers : gaps.speakers, usd: row ? row.usd : gaps.usd, heardPct: row ? row.heard_pct : cap?.shares.at(-1)?.heard_pct,
      byClass: gaps.totals, reuse: gaps.reuse, receivers },
  };
}
