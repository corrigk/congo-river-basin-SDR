// Page data for the Function flow and ConOps tabs (built by scripts/build-page-data.mjs from analysis/data).
// core.json ships with the sections; the map data loads the first time a map is drawn, one year at a time.
import core from './data/core.json';

export const D = core;
const loaders = import.meta.glob(['./data/geo.json', './data/grid.json', './data/pop-*.json', './data/stations-*.json', './data/hazards.json', './data/today.json', './data/coverage.json', './data/rounds.json', './data/reach.json', './data/sensor_priority.json', './data/infrastructure_layers.json', './data/gaps.json', './data/cap_chain.json'], { import: 'default' });
const cache = new Map();
const load = name => {
  if (!cache.has(name)) cache.set(name, loaders[`./data/${name}.json`]().catch(e => { cache.delete(name); throw e; }));
  return cache.get(name);
};
export const geo = () => load('geo');
export const grid = () => load('grid');
export const pop = year => load(`pop-${year}`);
export const stations = year => load(`stations-${year}`);
export const hazards = () => load('hazards'); // ConOps "why" layers
export const today = () => load('today'); // ConOps "today" layer: towns with a modeled reach radius
export const coverage = () => load('coverage'); // speakers, receivers and the stations derived from them
export const reach = () => load('reach'); // ranger reach: travel time from the nearest major hub (reachability.py)
export const rounds = () => load('rounds');
export const sensorPriority = () => load('sensor_priority');
export const infra = () => load('infrastructure_layers'); // existing infrastructure (build_infrastructure.py)
export const gaps = () => load('gaps');
export const capChain = () => load('cap_chain'); // hazard-first speaker rollouts with their hubs (cap_design.py) // gap class of every village speaker (classify_gap.py) // sensor risk per cell (sensor_priority.py) // showcase major hubs and their crews' routes (crew rounds)

// first_covered_b64: little-endian Uint16 per cell, the index of the first station that covers it (65535 = never).
const firstCache = new Map();
export function firstCovered(run, key) {
  if (!firstCache.has(key)) {
    const b = atob(run.first_covered_b64), u = new Uint8Array(b.length);
    for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
    firstCache.set(key, new Uint16Array(u.buffer));
  }
  return firstCache.get(key);
}

export const YEARS = [2026, 2031, 2036, 2041];
export const MODES = {
  radio: { name: 'Radio reach', short: 'Radio', color: '--s1' },
  response: { name: '1-hour response', short: '1-hour', color: '--s2' },
  speaker: { name: 'Loudspeaker', short: 'Speaker', color: '--s3' },
  mix: { name: 'Mix', short: 'Mix', color: '--s4' },
  alerts: { name: 'Speaker-driven (looks after the village speakers)', short: 'Speakers', color: '--gold' },
};
