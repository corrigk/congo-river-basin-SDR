// Hub options compared on the "Within the cap" page and by scripts/cap-design.mjs: station-design settings over the
// defaults of "What's at a station" (stationkit.js DEFAULT_KIT). All estimates, as in station_kit.json.
export const HUB_OPTIONS = [
  { id: 'default', name: 'Default hubs (a long day out)', kit: {} },
  { id: 'lean', name: 'Lean hubs', kit: { building: 'container', tower: 'guyed24', speaker: 'none' },
    note: 'Two containers, a 24 m guyed mast, no hub loudspeaker (the village speakers carry the alerts)' },
  { id: 'care', name: 'Lean hubs + caretakers, rented rooms', kit: { building: 'container', tower: 'guyed24', speaker: 'none', caretaker: true, minorBuilding: 'rented' },
    note: 'Village caretakers check speakers and do simple repairs; minor hubs in rented rooms' },
];
