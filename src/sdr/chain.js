// The Design tab's alerting chain, summarised for the Trades engine (design.chain):
//   stations: 'hubs'      the major and minor ranger hubs of "What's at a station" (stationkit.js), with their
//                         15-year cost split into build and running; the S-3 network uses the major hubs' order
//   alerts:   'speakers'  the village speakers at their gap-class cost (classify_gap.py) plus a community receiver
//                         in every hamlet the speakers do not reach (site_speakers.py), instead of the SRR's receivers
// Plain numbers, so the page, the optimizer worker and the scripts pass the same object around.
import { evaluateKit, DEFAULT_KIT } from '../s3/coverage/stationkit.js';

export function chainCtx(cov, gaps, kit = DEFAULT_KIT()) {
  const P = evaluateKit({ ...kit, hubs: true }, cov);
  const TY = ['road', 'river', 'remote'];
  const capex = TY.reduce((a, t) => a + P.types[t] * P.byType[t].capex + P.mtypes[t] * P.minorByType[t].capex, 0);
  return {
    hubs: { nMajor: P.nMajor, nMinor: P.nMinor, nVillage: P.nVillage, rangers: P.rangers, capex, opexYr: (P.total - capex) / 15, total15: P.total,
      label: `Ranger hubs (${P.nMajor.toLocaleString('en-US')} major + ${P.nMinor.toLocaleString('en-US')} minor)` },
    speakers: { n: gaps.speakers, usd: gaps.usd, byClass: gaps.totals, reuse: gaps.reuse, receivers: Object.fromEntries(Object.entries(cov.by_year).map(([y, v]) => [y, v.t2])) },
  };
}
