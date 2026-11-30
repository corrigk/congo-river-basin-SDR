// Station options compared on the "Within the cap" page and by scripts/cap-design.mjs: station-design settings over
// the defaults of "What's at a station" (stationkit.js DEFAULT_KIT, the practical kit). All estimates (station_kit.json).
export const HEAVY_KIT = { building: 'prefab', tower: 'lattice30', speaker: 'array', minorBuilding: 'shelter', minorMast: 'mast15', minorBackhaul: 'mini', caretaker: false };
export const HUB_OPTIONS = [
  { id: 'practical', name: 'Practical stations', kit: {},
    note: 'Major: a rented compound in a town, 12 m mast, no station loudspeaker. Minor: a rented room with a spares box. Village caretakers' },
  { id: 'nocare', name: 'Practical stations, no caretakers', kit: { caretaker: false }, note: 'As practical, but rangers do every routine visit' },
  { id: 'heavy', name: 'Full SRR stations', kit: HEAVY_KIT, note: 'Major: prefab, 30 m lattice tower, 3.2 kW loudspeaker array. Minor: built shelter, 15 m relay mast, Starlink Mini' },
];
