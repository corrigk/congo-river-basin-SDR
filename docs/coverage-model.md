# The alerting chain: how the coverage numbers are worked out

The Design tab's alerting-chain steps, from brief v3 (`brief-v3-speakers-coverage.md`, kept in the team's SDR folder),
built in stages (see `docs/sdr-plan.md`). Code in `src/s3/coverage/`; every number below is printed by `node scripts/coverage-report.mjs`.

## The chain on the map

Research and Design are one story on one map (`src/s3/steps.js`; → walks it, clickers work). Each step keeps the one
before it faintly on the map and animates the new layer in, so the links are visible:

| Step | Link | What feeds it | What it shows |
| --- | --- | --- | --- |
| Why | `#research` | | People, conflict, fire, floods, protected areas, infrastructure |
| Today | `#research/today` | | Who existing networks reach (modeled proxy) |
| Speakers & receivers | `#design` | People (where they cluster) and the Why map's hazards (rollout order) | Village speakers, receivers, urban centres; speakers fade in hazard-first |
| Ranger stations | `#design/stations` | The speakers: each station looks after up to X within an 8-hour trip | Stations, each speaker area wired to its station, the SRR's 78 for comparison; crew-hours calculator |
| What's at a station | `#design/kit` | The stations and the speakers they look after | Major and minor ranger hubs on the map; what is at each, road / river / remote differences, crews, stays, setups compared, 15-year cost |
| S-3 network | `#design/network` | The speaker-driven stations ("Speakers" mode of the station slider) | Satellites, GEO footprint, hubs, data flow (stations ↔ nodes ↔ hub, alerts down), checks and cost |
| Who must hear it · How far a voice carries | `#design/hear`, `#design/sound` | | Explainers, opened from the speakers step |

| Coverage stage | Status |
| --- | --- |
| 1: definitions, acoustics | done |
| Chain on the map (speakers → stations → network) | done |
| What's at a station (station design) | done |
| 3: settlements (GRID3, DRC) and speaker siting on real villages | done |
| 3: pilot terrain and canopy profiles (Copernicus DEM, ETH canopy) | done |
| 3: other countries' settlements (GRID3 COG, Open Buildings) | next |
| 2: existing infrastructure; 4: gap classes, travel grid, ranger reach | after 3 |
| 5: sensor risk map; 6: Trades integration, offline, run-through | after |

## Decisions (team, 2026-11-20)

- **S3-05 as written.** It counts receivers: "≤10 min for ≥95% of receivers". Every village speaker carries the same
  GEO receiver as the $25 community receiver, so **each village speaker counts as an S3-05 receiver**. How many
  *people* can hear an alert is reported as information, with 95% as a reference line, not as a requirement
  (draft TD-AUD-01 not adopted).
- **Design population: rural plus towns and peri-urban** (outside urban centres of 50k+). All residents are reported
  too; the ranger-served area comes with the stations (Stage 4).
- **Who maintains what:** rangers keep the station tower (T0) and village speakers (T1); communities and health workers
  keep the $25 receivers (T2).
- **Ranger reach** is reported as curves (30 min, 1 h, 4 h, 24 h), with no target yet.

## Three different "covered"

| Measure | What it is | Driven by |
| --- | --- | --- |
| **Audible** | Share of people where a speaker's voice is at least 10 dB above the background noise | Speaker sites, terrain, forest, noise |
| **Alert time** | Share of receivers sounding within 10 min of the authorized alert (S3-05) | GEO broadcast, processing, playback |
| **Ranger reach** | Share of people a ranger can physically reach within a given time | Stations, boats, roads, foot |

People who hear a warning in time ≈ audible × alert time. Audibility is the binding limit: no satellite speed helps
someone standing where no voice carries.

## Who counts

A simplified **Degree of Urbanisation** (UN Statistical Commission 2020) on WorldPop 2020 1 km inside the basin
(`analysis/scripts/build_urbanisation.py` → `analysis/data/urbanisation.json`):

- urban centre: contiguous 1 km cells of ≥1,500 people/km² adding up to ≥50,000 people;
- town or peri-urban cluster: contiguous cells of ≥300 people/km² adding up to ≥5,000, not in a centre;
- rural: the rest.

2020 shares: urban centres **19.6%** (33 centres), towns and peri-urban **21.7%**, rural **58.7%**. Held constant to
2041 (assumption; cities grow faster, so the urban share is understated): **222.7M** in all, **179.0M** rural plus
peri-urban (the design population), **43.7M** in urban centres. Labelled **Modeled proxy**.

## How far a voice carries

```
L(r) = L_src(100 ft) − D · log2(r / 30.48 m) − air · (r − 30.48 m) − forest · (r − clearing)    (last term beyond the clearing)
heard where L(r) ≥ ambient + 10 dB (+ building loss indoors)
```

Parameters and their sources are in `analysis/data/acoustic_params.json` (brief Appendix A); all can be changed on
the page.

| Parameter | Low | Base | High | Basis |
| --- | --- | --- | --- | --- |
| Village speaker (T1) at 100 ft | 110 | 116 | 120 dB | Assumption (MOD5020 class is 120) |
| Station tower array (T0) at 100 ft | 120 | 124 | 124 dB | Cost model, Federal Signal class |
| Loss per doubling, land | 6 | 8 | 10 dB | FEMA (soft ground) to vendor rule |
| Loss per doubling, over water | 3 | 4 | 6 dB | FEMA |
| Air absorption, 1 kHz, hot and humid | 3 | 5 | 7 dB/km | Assumption from ISO 9613-1 tables |
| Forest, voice band | 2 | 6.6 | 20 dB/100 m | Rainforest measurement (1.9), FEMA woods (6.6), older tropical work (20) |
| Background noise, village by day | 40 | 45 | 50 dBA | Assumption, to measure |
| Background noise, forest edge at night | 50 | 55 | 60 dBA | Assumption, to measure (design case) |
| Margin above background | 10 | 10 | 15 dB | FEMA |
| Building loss, windows open / closed | 12 | 12 / 22 | 25 dB | FEMA Table 3 |
| Village clearing radius | 150 | 300 | 600 m | Assumption (per settlement in Stage 3) |

Thresholds: outdoors by day **55 dB**, outdoors at night **65 dB** (the design case: floods and attacks come at
night, and insects make the forest edge loudest then), indoors with windows open **77 dB**.

**Check against the brief (§5.3):** with the tower array (124 dB), 10 dB per doubling, 5 dB/km of air and a 300 m
clearing, the model reproduces the brief's table exactly; at 70 dB: 0.94 km open, 2.93 km at 6 dB per doubling,
then 0.64 / 0.48 / 0.44 / 0.38 km for 2 / 6.6 / 10 / 20 dB of forest per 100 m. The page shows this table under
**Check**.

**A village speaker at night (base values):** **534 m** out of a 300 m clearing into forest (0.90 km²), 1.4 km over
open ground, 4.5 km along a river; **372–889 m** into forest across the range. Once the voice leaves the clearing the
forest takes it within a few hundred metres: **one speaker covers one village, not a region**, and riverside speakers
carry much farther along the water.

Speech intelligibility (STI) is a test-phase item; the level-based proxy stands in for SDR.

### Real terrain and canopy: the Mbandaka pilot (Stage 3, part 2)

`analysis/scripts/fetch_pilot.py` reads two windows (18.0–18.7°E, 0.0–0.6°N) with HTTP range requests, so only the
window's bytes are transferred: the Copernicus GLO-30 surface model (ESA / Airbus, tile N00 E018, AWS open data;
15.6 MB saved) and the ETH Global Canopy Height 2020 map (Lang et al. 2023, CC BY 4.0, 10 m; 7.3 MB saved). Both go to
`analysis/raw/pilot/` (not committed).

`analysis/scripts/pilot_profiles.py` sites the pilot's speakers exactly as basin-wide (GRID3 blocks, 2041, urban-centre
blocks left to phones and radio): **148 speakers reach 107k of the 124k people** outside Mbandaka's urban centre
(288k more inside it). It profiles 12 of them, spread at least 5 km apart and most-heard first, along 12 bearings every
20 m to 2 km:

- **ground** = surface model minus canopy height, smoothed with a 300 m running median (**modeled proxy**: the two
  datasets disagree by several metres cell to cell, which on flat land is noise); canopy top = ground + canopy height;
- the straight path from the speaker on its 12 m mast to a listener 1.5 m up; **forest loss** = 6.6 dB per 100 m of
  that path below the canopy top where the canopy is over 3 m; **barrier** 10 dB where the ground blocks the line
  (FEMA: up to 20), ignoring the listener's last 60 m;
- the level as in the flat model; **heard to** = the first point it drops below 65 dB (night).

Result (base values): heard to a **median of 360 m** (280–1,380 m over 144 bearings), against 534 m in the flat model.
Most pilot villages sit under or right against tall trees in the 10 m canopy map (village trees and palms count), so
the forest starts at the speaker rather than 300 m out; bearings over the river or open swamp carry to 1–1.4 km. The
page recomputes the levels from the sliders: with 1.9 dB per 100 m of forest (French Guiana) the median is 660 m
against 798 m flat. The geometry (ground, canopy, metres of path under the canopy, ground in the way) is fixed per
bearing in `analysis/data/profiles_pilot.json`.

What it means for the design: the basin-wide siting uses the flat 534 m radius, which these profiles say is
optimistic for villages under the canopy. That is why the pilot plan measures exactly this (12 bearings at 100, 300,
600 and 1,000 m, day and night) before the radius is fixed; until then the 372–889 m range stands, and a 360 m radius
sits near the range's low case (372 m with a 50-person cutoff: 355k speakers, 81.7% heard).

## The scale check

- Rural people in 2041 (the community-receiver model): **175.0M**, so about **350k villages** of about 500 people
  (one $25 receiver each today: 359,528).
- One village speaker in every village: **≈350k speakers**: **4,487 per station** with the SRR's 78 stations, or
  175k each with the bare minimum's 2.
- Installed at $1,500–6,000 each (assumption, before vendor quotes): **$0.5–2.1B**, against the $400M cap for the
  whole system.

So the answer is a **mix**: village speakers where people cluster (larger villages, towns, river ports, markets,
mining camps), $25 receivers for the long tail of hamlets, phones where towers already reach. Stage 3 counts it from
settlement data: the 1 km population grid has 2.1M settled cells outside the 33 urban centres and cannot tell a
village from scattered homes. GRID3 settlements cover the DRC and Republic of Congo, 79% of the basin's people.

## Team-derived drafts (TBR)

| ID | Draft | Status |
| --- | --- | --- |
| TD-AUD-02 | Every outdoor speaker is fed by the S-3 broadcast path, so it counts toward S3-05 | Adopted as the S3-05 framing |
| TD-AUD-03 | Every speaker reports "played" within the S3-09 window | Draft |
| TD-STA-01 | Every speaker is assigned to a station that can reach it within T_maint (8 h, TBR) | Draft (Stage 4) |
| TD-STA-02 | No station looks after more than X speakers (crew-hours calculator) | Draft (Stage 4) |
| TD-REACH-01 | Ranger reach reported as curves, no target yet | Curves only |
| TD-SEN-01 | Highest-risk zones have under-canopy detection with a relay path meeting S3-03 | Draft (Stage 5) |
| TD-AUD-01 | Voice alerts audible to ≥95% of people | Not adopted |

## Data fix in this stage: the basin outline had holes

The HydroSHEDS outline (dissolved from level-6 catchments) had three interior rings: gaps between catchments, not
real holes. One sat on **Mbandaka** (2,900 km², about 221k people in WorldPop 2020) and one between Kinshasa and the
Kwango (20,700 km², about 173k). The population grid, stations and towns all left those people out, and Mbandaka (the
proposed pilot area) was missing from the towns list. `build_geography.py` now fills interior gaps and the pipeline was
rerun: the basin gained 123 grid cells and **0.66M people** in 2041 (222.0M → 222.7M); the station sweet spot is
unchanged (78 stations, 40.6%, $36.6M), and Mbandaka (455k) is back in the towns list.

## Speakers and receivers (Stage 3: real settlements in the DRC)

**Settlements.** `analysis/scripts/build_settlements.py` reads GRID3 COD Settlement Extents v4.0 (CIESIN / GRID3,
July 2026, CC BY-SA 4.0; `raw/grid3/grid3_cod_settlement_extents_v4.gpkg`, 912 MB, downloaded 2026-11-20 from
Columbia Academic Commons, DOI 10.7916/bb5b-9b79, not committed): 1,152,927 settlement blocks with building counts,
1,084,318 inside the basin. GRID3 has no population, so people per block = buildings × people per building, calibrated
per grid cell: each DRC cell's WorldPop 2020 people are shared among its buildings, capped at 15 per building
(assumption), the rest counted as living outside the mapped settlements. Calibrating per 14 km cell matters: sharing
per 1 km pixel left half the DRC's people in pixels with no block, because WorldPop spreads people smoothly while GRID3
puts them at the buildings. Result: 82.0M of the DRC's 85.9M people (2020) in blocks, 5.5M outside, a median of 5.7
people per building (DRC households average about 5). Built-up blocks hold 34.6M, small settlement areas 36.6M, hamlets
10.8M.

**Speakers.** `analysis/scripts/site_speakers.py`. In the DRC a speaker covers every block whose centre is within its
voice radius (534 m at night out of a 300 m clearing; the pilot's real-terrain profiles below give a median of 360 m); built-up blocks larger than one
speaker's area get several; greedy maximum coverage places the speaker reaching the most people still uncovered, down to
150 people. Blocks left over get a receiver each (at least 10 people; one per 500 beyond), and people outside the mapped
settlements one per 500. Outside the DRC (24% of the basin's people) the WorldPop proxy stays until those countries'
settlement data is added (GRID3 Republic of Congo; Google Open Buildings elsewhere). Urban centres rely on phones and
radio first.

**Informed by the Why map:** speakers roll out in order of people heard per speaker × (1 + hazard score), the hazard
score per grid cell being the mean of conflict deaths 2015–2024, fire detections 2024 and GDACS flood alerts within
50 km, each log-scaled to 0–1 (equal weights). The first tenth of the rollout sits at a mean hazard of 0.32 against
0.21 for all speakers.

2041, base values: **147,077 village speakers** reaching **138.2M people (77.2% of the 179.0M rural and peri-urban)**;
**277,202 receivers** for 41.6M people in hamlets and outside the mapped settlements; 43.7M people in urban centres.
Range **79k–355k speakers** (voice 889 m with a 300-person cutoff: 72.8%; 372 m with a 50-person cutoff: 81.7%). By
year: 110k (2026), 122k, 135k, 147k (2041). S3-05 counts every speaker and receiver as a receiver: about 424k in 2041.

The proxy (people spread evenly in each 1 km pixel) had given 235k speakers reaching 54%: real villages are compact,
so one speaker reaches far more people.

## Ranger stations derived from the speakers

`analysis/scripts/stations_from_speakers.py` → `analysis/data/stations_speaker.json`, on the SRR's candidate sites and
travel model (`analysis/scripts/travel.py`, shared with `optimize_stations.py`). Rangers keep the village speakers
(team decision). Each station looks after at most **X = crews × hours a year ÷ (visits a year × hours a visit)** speakers
within an **8-hour trip** (`analysis/data/maintenance_params.json`, all assumptions TBR: 2 crews × 1,600 h ÷ (2 visits ×
6 h) = **266**). Greedy capacitated cover: open the site that can take the most unassigned speakers, give it the nearest
ones up to X, repeat; a site can hold more than one station.

Result (GRID3 speakers): **1,061 stations at 931 sites** for 123,664 speakers; **23,413 speakers have no candidate site
within 8 h**. Every one costed as a full SRR station, they reach 64.7% of people by radio or a 1-hour response and cost
**$527M over 15 years**. With fewer but more spread-out speakers, reach rather than crew capacity sets the count. The
trade table (stations needed):

| X | 4 h | 8 h | 24 h |
| --- | --- | --- | --- |
| 50 | 2,775 | 2,877 | 2,954 |
| 100 | 1,819 | 1,706 | 1,531 |
| 200 | 1,389 | 1,180 | 826 |
| 266 | 1,281 | 1,061 | 654 |
| 400 | 1,214 | 934 | 480 |
| 1,000 | 1,139 | 846 | 305 |
| 2,000 | 1,128 | 815 | 248 |

The S-3 network step uses these stations as the **Speakers** mode of its station slider: with the station design the 15-year
cost is about $575M (stations $212M of it); the slider (or the Mix mode) shows the cost-constrained versions side by side, as the team chose.
Fewer speakers per village (settlement outlines), more speakers per crew, or communities keeping the smaller speakers
are the levers; Stage 3 and 4 will move all of these numbers.

## What's at a station: major and minor ranger hubs (`#design/kit`)

Team design, 2026-11-20: crews live at **major hubs**; **minor hubs** are outstations where one or two rangers stay a
few nights and work the speakers around them. The speakers are fixed (147,077, GRID3); what varies is how the rangers
are set up. `analysis/scripts/hubs_from_speakers.py` places the hubs, `src/s3/coverage/stationkit.js` sizes the crews
and costs them, catalog `analysis/data/station_kit.json` (every figure labelled srr, published or estimate).

**What is at each hub (default):**

| | Major hub (crews live here) | Minor hub (rangers stay a few nights) |
| --- | --- | --- |
| People | the crews its speakers need (up to 2 crews of 3) | nobody lives here; 2 rangers stay 3 working days |
| Building | prefab with ops room and bunks for 6 ($55k; containers or shared as options) | built shelter, 2 bunks, locked store ($6k; container or a rented room as options) |
| Mast | 30 m lattice ($45k; 24 / 12 m options) | 9 m pole with the relay radio ($4k; 15 m or none) |
| Loudspeaker | 3.2 kW array ($30k; 600 W or none) | none: the village's own speaker |
| Radios | VHF repeater + 10 handhelds | the relay radio and the rangers' handhelds |
| Internet | Starlink (about 100 / 15 Mbps) | none (S-3 terminal only), Starlink Mini as an option |
| S-3 terminal, power, kit | terminal, solar sized to the loads, medical and spares kit | terminal, 400 W solar + 3 kWh, first aid and spares |
| Vehicles | a boat (river) or two motorbikes per crew | none: crews arrive on them |

A minor hub that would serve fewer than 10 speakers is not built: the rangers lodge in the village (a **village
stay**). An optional village **caretaker** at each minor hub ($30 a month) checks speakers after each monthly test and
is assumed to halve the crews' routine visits.

**Road, river or remote.** Logistics multipliers 1.15 / 1.3 / 1.6 (SRR). A river major hub adds a mooring, boat shed
and fuel store ($9k) and a floor raised above the flood level ($12k); a remote one six months of spares and two more
days of battery ($10k); a road one a fuel store and motorbike shed ($3k). River minor hubs add a mooring and raised
floor ($4k), remote ones a bigger spares cache and battery ($3k). Remote motor legs are taken as half (on foot).

**Where the hubs go** (travel model of the SRR: boat 25 km/h, road 30, foot 3, on 14 km cells):

1. Service hubs: every speaker cell within a 3 h day trip of a hub (greedy maximum coverage): 7,270 for 10,397 cells.
   On foot 3 h does not reach the next 14 km cell, so most forest cells are their own hub; the median is 6 speakers,
   hence the village stays.
2. Major hubs: capacitated greedy over the candidate sites (near a river, road or town), each taking the hubs within
   the longest trip allowed (8, 12 or 24 h), up to X speakers. A hub within 3 h of its major is worked on day trips;
   further out it is a minor hub. Hubs beyond every candidate get **remote major hubs** where a cluster of at least 50
   speakers justifies one; smaller leftovers are long stays from the nearest major within two days. Every speaker is
   reached (day trips alone leave 23,413 beyond 8 h).

**Crews (recalibrated with the crew-rounds simulation).** Team-days a year = crews × people × field days (200) ÷
rangers per team (2). The work is counted in whole trips per place: day trips share routine visits over a round and
repairs over half a round; every place crews stay at (minor hub or village stay) gets the routine stays its speakers
need, at least one a year (working days per stay × field-day hours ÷ (hours on site + 2 × local trip ÷ speakers per
round) speakers a stay), each costing 2 × trip ÷ field-day hours + working days; faults (0.3 a speaker a year) that no
stay picks up within the wait allowed (7, 21 or 45 days; default 21) get repair trips of their own, one trip taking the
faults that arrive in the wait (2 × trip ÷ field-day hours + 1 day). Caretakers halve the routine visits and the faults
that need a crew (simple repairs). X = team-days ÷ team-days needed per speaker (761 by default, against 1,392 when the
work was averaged over speakers). Most major hubs are set by reach, not capacity: each gets only the crews its
speakers need (1.2 crews on average by default). The places are binned by speakers × trip in `hubs.json` (stay_bins)
so the page can recount trips for any setting.

**Cost, 15 years:** parts, access extras and vehicles × the logistics multiplier; 6% of capex a year maintenance;
subscriptions and rent; battery swaps; vehicle replacement; fuel for the motorised legs (day rounds, travel to the
minor hubs, local rounds). People costs are shown, not counted: salaries ($3k a ranger a year), field allowances ($10 a
ranger a night away) and caretaker stipends; a switch counts the allowances and stipends.

**Seasons** (`analysis/data/seasons.json`, an estimate by latitude zone to verify with CHIRPS monthly rainfall and
gauge records; after Washington et al. 2013 and Alsdorf et al. 2016). North of 2°N one rainy season (about April to
October), south of 2°S one (about October/November to April), near the equator two rainier peaks; rivers run low when
their catchment's dry season has drained them (north about February to April, south about August to October). At
their height the rains halve unpaved-road speed and slow forest paths to three quarters; low water slows boats to 70%.
`hubs_from_speakers.py` measures the design's trip mix (stay trips are 74-84% on foot, by zone) and both the page and
the script turn it into factors on trip time: routine trips planned for each route's six easiest months take 8% longer
than in the dry season, repairs (which cannot wait for the season) 21% longer. The default capacity falls from 761 to
708 speakers per major hub. Switches on the station page: seasons on or off, planning on or off.

**Ranger setups compared (default kit, recalibrated, seasons on and planned):**

| Setup | Major | Minor + village stays | Rangers | Nights away / ranger / yr | 15 yr |
| --- | --- | --- | --- | --- | --- |
| Major hubs only, day trips | 844 | none | 2,532 | 0 | $432M, 23,413 speakers left out |
| Minor hubs, one day out (8 h, 2 working days) | 1,003 | 2,038 + 4,545 | 3,360 | 57 | $670M |
| **Minor hubs, a long day out (12 h, 3 days): default** | **802** | **2,243 + 4,683** | **2,916** | **82** | **$588M** |
| Few major hubs, two days out (24 h, 5 days) | 525 | 2,410 + 4,798 | 2,607 | 170 | $527M |
| Default + caretakers (checks and simple repairs) + rented rooms | 757 | 2,232 + 4,687 | 2,604 | 64 | $537M |

Without seasons the default is $577M (791 major hubs, 2,799 rangers).
Before the recalibration the default was $521M with 730 major hubs and 2,448 rangers, and two days out $320M: averaging
the work over speakers hid that every small place needs its own trip and that faults far out need repair trips.

What it says: minor hubs reach every speaker, but they save money only when the major hubs can be fewer, which needs
longer trips out; the price is rangers' time away (165 nights a year at two days out, most of their field days).
Caretakers who do simple repairs are the best lever on the default: fewer repair trips, $51M less, 18 fewer nights
away a ranger, for $30 a month each. The major-hub kit is the other lever (containers, a lighter mast, no hub
loudspeaker). The old "main station + waypoint post" design ($212M) assumed 24 h circuits with $16.5k posts and no
village stays; this one replaces it.

In the S-3 network step, the "Speakers" mode uses the major hubs (minor hubs are empty most of the time, so they do
not count for the 1-hour response; the default's major hubs reach 43% of people by radio or a 1-hour response) and
its station line becomes "Ranger hubs (N major + M minor)" at this cost. The map shows the default design.

## Crew rounds: a year of one major hub (`#design/rounds`)

Team request: see how rangers actually travel on a maintenance schedule over a week, a month and a year. Opened from
"What's at a station" ("Watch the crews' year"). `analysis/scripts/rounds_routes.py` (run by hubs_from_speakers.py)
exports three showcase major hubs of the default design, one river, one road and one remote, with every place their
crews go and the fastest route there on the SRR travel model (each step boat, road or foot), and up to 10 speaker cells
around each minor hub (`analysis/data/rounds.json`). `src/s3/coverage/rounds.js` simulates the year with the station
design's settings and animates it: the teams move along the routes (boat, motorbike, on foot), work from the minor hub
out to its speakers by day and rest at night; a calendar shows who is where over a week, a month or the year.

The schedule: teams = the hub's crews × people ÷ rangers per team; each team works a 30-day rotation (on for its share
of the 200 field days); every minor hub and village stay gets enough stays for its speakers' routine visit (at least
one a year); speaker faults arrive at random (0.3 a speaker a year) and wait up to 7, 21 or 45 days for a trip to that
place, else get a repair trip of their own (one working day there); jobs go in date order to the team that can start
soonest inside a duty block.

**What it showed, and the fix.** With the first cost model the crews needed more days than they had: 153% of their
duty days at a river hub, 120% at a road hub, 109% at a remote hub, with repairs waiting a median of 40 to 90 days.
The cost model averaged the work over speakers; at real places every small minor hub needs at least one full trip a
year and faults far out need trips of their own. The cost model now counts whole trips per place (see Crews above), so
the crew numbers rose (2,448 to 2,799 rangers by default) and the showcase hubs of the recalibrated design run at 72%
to 99% of their duty days with repairs waiting a median of 22 to 38 days. The page's settings (fault wait, caretakers,
extra crews, seasons) change both.

**Seasons in the rounds.** Each route's minutes by mode are slowed by the month the trip starts in (the major hub's
zone); planned, routine stays go in the route's six easiest months. The calendar shows the rains and low water above
the teams, and "Right now" the season and the speed of roads, paths and boats. With the default settings the seasons
add 15 to 24% to the showcase hubs' travel; planning helps less in the simulation than in the cost model, because
packing the routine stays into half the year pushes some of them into the harder months. The road showcase hub (716
speakers, 28 places) runs at 125% of its duty days: one hub can need more than the design's average crews.

## Ranger reach (Stage 4, `#design/reach`)

Brief v3 §10. REACH(T) = share of the target population within T of the nearest **staffed** ranger station, for
T = 30 min, 1 h, 4 h and 24 h. Rangers leave from the major hubs (minor hubs are empty most of the time).
`analysis/scripts/reachability.py` runs the SRR travel model (boat 25 km/h, road 30, foot 3; 14 km cells, travel inside
a cell taken as zero, so "30 min" is about the same cell) from each design's stations, in the order the design opens
them, and writes `analysis/data/reach.json`: the curves, the stations each target needs and every cell's band. Target
population: rural and peri-urban people, 2041 (urban centres excluded); everyone is reported too. Seasons are not
applied here.

| Design (2041, rural and peri-urban) | Stations | ≤ 30 min | ≤ 1 h | ≤ 4 h | ≤ 24 h | Stations for 95% ≤ 24 h | 80% ≤ 4 h |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Hub design, major hubs | 792 | 11% | 17% | 50% | 99% | 270 | not reached |
| + A-3 River Lift (boats 45 km/h) | 792 | 14% | 19% | 53% | 99% | 264 | not reached |
| Every site a full station | 1,061 | 17% | 24% | 57% | 97% | 496 | not reached |
| SRR coverage stations (mix) | 400 | 20% | 29% | 54% | 94% | not reached | not reached |

A-2 Ranger Wing (partner assumption, TBR): a drone overhead within 45 min anywhere within 60 km of a major hub covers
95% of people, but that is eyes on, not a ranger arriving. The 10-minute requirement is for the alert, which the
speakers carry; ranger arrival is a separate clock, reported as curves with draft targets (80% within 4 h, 95% within
24 h, TBR). No design reaches 80% within 4 h: the last stretch to most villages is on foot.

## Sensor risk (Stage 5, `#design/sensors`)

Brief v3 §11, on the basin grid. `analysis/scripts/sensor_priority.py`: risk_h = likelihood × people exposed × (1 + 1
inside a protected area); priority = the weighted mean of the normalized risks (equal weights; poaching later).

| Hazard | Likelihood | Exposure | Source |
| --- | --- | --- | --- |
| Fire | 656,910 active-fire detections in 2024 (confidence ≥ 50, vegetation fires) | rural and peri-urban people in the cell | NASA FIRMS MODIS country files, all nine countries (`raw/firms/`, 111 MB) |
| Flood | GDACS flood alerts within 50 km, ×0.4 away from rivers | everyone in the cell and its neighbours | GDACS (hazards.json); HAND not used yet |
| Mining | miners per cell, ×1.5 where armed presence was reported | rural and peri-urban people plus the miners | IPIS artisanal mining sites 2018 (World Bank Data Catalog mirror, `raw/ipis/`, 0.6 MB; the IPIS server was down) |

2,391 mining sites in 554 cells (349,559 workers), 549 of them within 20 km of a protected area. The page turns
priority zones into sensor counts (assumptions, adjustable): a 50-sensor fire mesh in each of the 60 highest fire-risk
cells (Silvanet-class: a small fire within 100 m in an hour, about 100 per gateway; satellites cover fire elsewhere),
a water-level gauge in each of the 150 riskiest river cells, an acoustic sensor and a camera trap pair (×2) at every
mining site near a protected area, a water-quality probe in the 40 riskiest mining cells on rivers. Default: 3,000 fire
sensors, 150 gauges, 1,098 acoustic, 1,098 cameras, 33 probes, about $11.0M over 15 years against $15.5M for the
network's current counts of those types. "Use these counts in the S-3 network" sets the network step's sensor sliders,
so S3-02 capacity, S3-03 latency and the cost follow. Data gaps: mining covers eastern DRC only; HAND is not in the
flood score yet.

## Existing infrastructure and the gap table (Stage 2, `#research/gaps`)

Brief v3 §8, on the Research tab (from Today: "What exists, and what fills the gap"). Raw data, 2.7 GB, kept outside
OneDrive in `C:/Users/kevin/sdr-raw` (`SDR_RAW`): OpenStreetMap country extracts from Geofabrik for the nine basin
countries (ODbL, 1.9 GB), the gridfinder predicted MV grid (Arderne et al. 2020, CC BY 4.0, Zenodo 3628142, 725 MB)
and HydroRIVERS Africa (108 MB).

`analysis/scripts/build_infrastructure.py` keeps what is in the basin's cells: **14,393 km of mapped power lines**
(OSM), **73,390 km of predicted MV grid** (gridfinder, about 75% accurate), 147,525 km of roads (77,195 km trunk to
secondary), 43,262 km of navigable rivers (mean flow over 100 m³/s), **1,048 masts and towers** and **35,160 schools,
health sites and places of worship**. It writes simplified layers for the page (`infrastructure_layers.json`, lines
at about 1 km) and full detail, lines filled in every 200 m, for the classification (`raw/infra/infra.npz`).

`analysis/scripts/classify_gap.py` gives every village speaker (`site_speakers.py` now also saves their places,
`raw/infra/speaker_points.npz`; speakers.json unchanged) a class, rules and costs in `analysis/data/gap_params.json`
(TBR):

| Class | Rule | Each | Speakers | Total |
| --- | --- | --- | --- | --- |
| A. Mount on a powered structure | a mast or tower, or a school / health site / place of worship with a power line within 500 m, within 250 m | $1,500 | 166 | $0.2M |
| B. Mount, add solar | a school, health site or place of worship within 250 m | $2,500 | 2,782 | $7.0M |
| C. New mast near power | an observed or predicted MV line within 1 km | $3,000 | 25,979 | $77.9M |
| D. New mast, off-grid | everything else | $3,600 | 117,411 | $422.7M |
| E. At a major hub | the speaker nearest each major hub | in the hub | 739 | 0 |
| **All** | | | **147,077** | **$508M** (flat $3,000: $441M) |

**2.5% of speakers can reuse something that exists; 80% need a new off-grid mast.** The grid and the mapped tall
structures reach few villages; the DRC is 3% reuse, the others 1-2%. Two reasons it is a lower bound: OSM is far from
complete in rural DRC, and a speaker's place is its settlement block's centre (hence 250 m instead of the brief's
100 m). Cell towers from OpenCelliD need the team's free API key (in `.env`); until then masts and towers come from
OSM. GSMA (2025) puts DRC mobile coverage at 2G 77%, 3G 68%, 4G 57% of people.

## Stage 6: the chain in the S-3 network and in Trades

The S-3 network step (Speakers mode) and the Trades engine now cost the whole Design chain:

- **Ranger hubs** (What's at a station, current settings): $588M by default, in place of the SRR station line; the
  network uses the major hubs (802) in the derivation's order, and their own internet is in the hub cost.
- **Village speakers** at their gap-class cost ($508M installed) plus a 15% battery and electronics refresh at year 8:
  $584M ($467–818M).
- **Community receivers** only in the hamlets the speakers miss: 277k (the SRR counted 360k).

Trades (`src/sdr/chain.js`, `design.chain`): a "Design chain" switch for ranger stations (SRR stations / ranger hubs)
and alert endpoints (receivers only / village speakers + receivers). The **Design chain** preset is the bare minimum's
space segment with both switched on: **$1,370M over 15 years, every Level 0 requirement met except the $400M cap**,
with 44.9% of people within a station's reach (the bare minimum's 2 stations: 9.7%). The **bare minimum** is unchanged
at $204.1M ($159–315M): rerun with `node scripts/bare-minimum.mjs` on 2026-11-21. The S-3 network step's own default
(24 satellites, owned GEO payload) comes to $1,537M with the chain.

What it says for the SDR: the space segment, the database and the $10–25 receivers fit the cap many times over; the
village speakers and the ranger hubs that keep them working are what cost, about four times the rest. S3-05 as
written is met by receivers alone; the speakers buy voice alerts in the villages and the hubs buy ranger reach, and
both are the team's choice to make against the cap (fewer speakers where receivers suffice, lean hubs, caretakers).

Verification (2026-11-21): production build; on a fresh origin over a throttled link (1.5 Mbit/s, 300 ms) the
service worker cached all 38 core files (7.6 MB) in about 5 s, and with the server stopped every page (Why, Today,
Infrastructure & gaps, the Design steps, Crew rounds, Ranger reach, Sensor risk, How far a voice carries, Trades)
rendered from the cache. At 1280×720 no page scrolls sideways; the Trades deck opens and steps with the arrow keys.

## Within the cap (`#design/cap`)

Team decision (brief v3): show the over-cap design and cost-constrained options side by side. `analysis/scripts/cap_design.py`
rolls the village speakers out hazard-first (by grid cell: people heard per speaker × (1 + hazard)) and, for each share
from 2% to 100%, re-derives the ranger hubs those speakers need (12 h to a minor hub), costs the speakers by gap class
and puts a receiver in every village without a speaker yet, so S3-05 holds everywhere (`analysis/data/cap_chain.json`).
The Trades engine costs each step (`design.chain.share`, with per-design hub settings `design.chain.kit`);
`node scripts/cap-design.mjs` searches the steps × three hub options with the bare minimum's space segment:

| Speakers built (hazard-first) | Speakers | People by voice | Default hubs | Lean hubs | Lean + caretakers, rented rooms |
| --- | --- | --- | --- | --- | --- |
| 5% | 7,380 | 16.3% | $305M | $281M | $279M |
| 10% | 14,715 | 25.6% | $372M | $336M | $332M |
| **15%** | **22,087** | **32.8%** | $434M | $388M | **$382M** |
| 20% | 29,443 | 38.9% | $492M | $438M | $430M |
| 50% | 73,649 | 62.0% | $836M | $737M | $717M |
| 100% | 147,077 | 77.2% | $1,370M | $1,199M | $1,157M |

**Within the cap: lean hubs with village caretakers and rented rooms, the first 15% of speakers (22,087, mean hazard
0.34), 32.8% of rural and peri-urban people reached by voice, $381.6M ($296–574M)**, 208 major + 454 minor hubs; every
Level 0 requirement met, the cap at 5% margin. Trades preset ★ Within the cap. The returns fall fast: the first 10% of
speakers reach a quarter of the people, the last half adds 15 points for about $450M.

## The pilot's contrast: Mbandaka and Kinshasa (on "How far a voice carries")

`analysis/scripts/pilot_contrast.py`, GRID3 blocks, 2041, no new downloads (`analysis/data/pilot_contrast.json`).
Mbandaka (0.7° × 0.6° around the town): 413k people, 70% in urban centres; 148 village speakers reach 86% of the other
124k, about 720 people each. Kinshasa (0.5° × 0.4°): 13.1M, 86% in urban centres; 592 speakers reach 99% of the other
1.9M, about 3,100 each; voice in the urban centres too would take 450 more, about 25,000 people each (675 m heard
indoors with windows open over 55 dBA town noise; Kinshasa's traffic is likely louder). Voice is cheapest per person
where phones and radio already reach, which is why the design leaves urban centres to them. Terrain profiles for
Kinshasa would need two more tile windows (Copernicus S05 E015, ETH canopy S06E015), not read.

## Practical design and the design bar (2026-11-30; supersedes the station and speaker costs above)

Team review: the costs were unrealistic, and the stations are **major and minor ranger stations** (crews live at the
major one; rangers stop at a minor one for a night), not "hubs" ("hub" stays the data hub). Changes:

- **Practical station kit** (now the default, `station_kit.json`, estimates): major station = a rented compound in a
  town (fit-out $6k, about $300 a month) with a 12 m mast, VHF repeater and handhelds, Starlink, solar sized to the
  loads, no station loudspeaker; minor station = a rented room in a village with a locked spares box ($500, about $25 a
  month), a 100 W solar charger and first aid; village caretakers on. The full SRR-grade kit (prefab, 30 m lattice
  tower, 3.2 kW array; built minor stations with relay masts) is kept for the Maximum design.
- **Speakers at hardware prices** (`gap_params.json`, estimates to replace with quotes): $900 (mount on a powered
  structure) to $1,700 (8 m pole, solar and battery) installed, instead of $1,500-3,600. All 147,077: $242M (was $508M).
- **Three designs** (`node scripts/cap-design.mjs`), all on the bare minimum's space segment:

| Design | Speakers | People by voice | Ranger stations | 15 yr (Trades) |
| --- | --- | --- | --- | --- |
| Bare minimum | none (receivers only) | 0% | 2 (SRR) | $204.1M |
| **Practical** (most within $350M) | 29,443 (first 20%, hazard-first) | 38.9% | 245 major + 575 minor | **$342.6M** |
| Maximum | 147,077 | 77.2% | 802 major + 2,243 minor (full kit) | $1,079M |

With practical stations the most that fits the $400M cap itself is 30% of speakers (48.7% by voice, $393M); every
speaker costs $750M. The **design bar** on the Design maps (Speakers, Ranger stations, What's at a station, S-3
network) switches between the three: the map shows that design's speakers and stations, the numbers and the network's
cost lines follow it, and the same three are presets in Trades. Station places for each rollout step come from
`cap_design.py` at the practical kit's capacity.
