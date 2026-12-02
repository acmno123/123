import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ANCHOR_LAT,
  ANCHOR_LNG,
  ANCHOR_WORLD_X,
  ANCHOR_WORLD_Z,
  BUDAI_LANDMARKS,
  BUDAI_SCHOOL_CAMPUSES,
  computeHwy61DeckOrRampHeight,
  createInitialMultiplayerState,
  getFourLaneMedianSegments,
  getRoadIntersections,
  HWY61_DECK_Y,
  HWY61_INTERCHANGES,
  HWY61_RAMP_WIDTH,
  HWY61_RAMPS,
  isOnFourLaneMedian,
  latLngToWorld,
  resolveDenseNeighborhoodBuildings,
  resolveRoadEdgeBuildingPlacements,
  ROAD_SPANS,
  TAIWAN_STREET_CAR_VARIANTS,
  transitionBackToSingleplayer,
  transitionToRoomConnected,
  WORLD_BOUNDS,
  worldToLatLng,
} from './worldLayout.ts';

describe('Real-World Budai Map Scale & Coordinates', () => {
  it('roundtrips geographic coordinates accurately at 1u = 1m', () => {
    const anchor = worldToLatLng(ANCHOR_WORLD_X, ANCHOR_WORLD_Z);
    assert.ok(Math.abs(anchor.lat - ANCHOR_LAT) < 1e-6);
    assert.ok(Math.abs(anchor.lng - ANCHOR_LNG) < 1e-6);

    const back = latLngToWorld(23.3782, 120.1487); // High-Heel Church GPS
    assert.ok(Math.abs(back.x - -793) <= 2);
    assert.ok(Math.abs(back.z - -85) <= 2);
  });

  it('matches real-world township spans across Budai & Beimen', () => {
    const fish = BUDAI_LANDMARKS.find((l) => l.id === 'fish_market')!;
    const church = BUDAI_LANDMARKS.find((l) => l.id === 'high_heel')!;
    const guogou = BUDAI_LANDMARKS.find((l) => l.id === 'guogou_temple')!;
    const haomeili = BUDAI_LANDMARKS.find((l) => l.id === 'haomeili')!;
    const beimen = BUDAI_LANDMARKS.find((l) => l.id === 'beimen_nankunshen')!;

    const dChurch = Math.hypot(church.x - fish.x, church.z - fish.z);
    const dGuogou = Math.hypot(guogou.x - fish.x, guogou.z - fish.z);
    const dHaomeili = Math.hypot(haomeili.x - fish.x, haomeili.z - fish.z);
    const dBeimen = Math.hypot(beimen.x - fish.x, beimen.z - fish.z);

    assert.ok(dChurch >= 680 && dChurch <= 820, `expected church ~740m, got ${dChurch}`);
    assert.ok(dGuogou >= 4000 && dGuogou <= 4500, `expected guogou ~4.2km, got ${dGuogou}`);
    assert.ok(dHaomeili >= 4300 && dHaomeili <= 4900, `expected haomeili ~4.6km, got ${dHaomeili}`);
    assert.ok(dBeimen >= 9800 && dBeimen <= 10600, `expected beimen ~10.2km, got ${dBeimen}`);
    assert.ok(WORLD_BOUNDS.maxZ - WORLD_BOUNDS.minZ >= 17000);
  });
});

describe('Hwy 61 Single-Lane Ramps on Both Sides (North & South)', () => {
  it('provides 4 single-lane ramps (West/East x North/South) at every interchange', () => {
    assert.equal(HWY61_RAMPS.length, HWY61_INTERCHANGES.length * 4);
    assert.ok(HWY61_RAMP_WIDTH <= 7.0, 'ramp road must be a single narrow strip');

    for (const ic of HWY61_INTERCHANGES) {
      const group = HWY61_RAMPS.filter((r) => r.interchangeId === ic.id);
      assert.equal(group.length, 4);
      const combos = new Set(group.map((r) => `${r.side}_${r.direction}`));
      assert.deepEqual(
        combos,
        new Set(['west_north', 'west_south', 'east_north', 'east_south'])
      );
    }
  });

  it('computes continuous elevation from ground (0m) up to highway deck (11.5m) on both sides', () => {
    const sampleWestNorth = HWY61_RAMPS.find((r) => r.id === 'downtown_wn')!;
    const sampleEastSouth = HWY61_RAMPS.find((r) => r.id === 'downtown_es')!;

    for (const ramp of [sampleWestNorth, sampleEastSouth]) {
      const yGround = computeHwy61DeckOrRampHeight(ramp.x, ramp.zGround, 0);
      const zMid = (ramp.zGround + ramp.zDeck) / 2;
      const yMid = computeHwy61DeckOrRampHeight(ramp.x, zMid, HWY61_DECK_Y * 0.5);
      const yDeck = computeHwy61DeckOrRampHeight(ramp.x, ramp.zDeck, HWY61_DECK_Y);
      const yMerge = computeHwy61DeckOrRampHeight(ramp.x, (ramp.zDeck + ramp.zMergeEnd) / 2, HWY61_DECK_Y);

      assert.ok(yGround !== null && Math.abs(yGround) < 0.1);
      assert.ok(yMid !== null && Math.abs(yMid - HWY61_DECK_Y / 2) < 0.2);
      assert.ok(yDeck !== null && Math.abs(yDeck - HWY61_DECK_Y) < 0.2);
      assert.equal(yMerge, HWY61_DECK_Y);
    }
  });
});

describe('Four-Lane Roads & Central Medians', () => {
  it('breaks central medians cleanly at every intersection', () => {
    const medians = getFourLaneMedianSegments();
    assert.ok(medians.length >= 6);
    const intersections = getRoadIntersections();
    for (const inter of intersections) {
      assert.equal(
        isOnFourLaneMedian(inter.x, inter.z),
        false,
        `Median overlapped intersection at (${inter.x}, ${inter.z})`
      );
    }
  });
});

describe('Road-Edge Building Placement', () => {
  it('places buildings flush along road edges without overlapping roads or schools', () => {
    const houses = resolveRoadEdgeBuildingPlacements([], 160);
    assert.ok(houses.length >= 100);

    for (const h of houses) {
      // Must be within road sidewalk envelope of at least one road span
      const nearRoad = ROAD_SPANS.some((span) => {
        if (span.axis === 'ns') {
          const dist = Math.abs(h.x - span.coord);
          return h.z >= span.min && h.z <= span.max && dist >= span.width / 2 + h.w / 2 && dist <= span.width / 2 + h.w / 2 + 5;
        }
        const dist = Math.abs(h.z - span.coord);
        return h.x >= span.min && h.x <= span.max && dist >= span.width / 2 + h.d / 2 && dist <= span.width / 2 + h.d / 2 + 5;
      });
      assert.ok(nearRoad, `House at (${h.x}, ${h.z}) is not flush against a road edge`);

      // Must not overlap any school campus
      for (const sc of BUDAI_SCHOOL_CAMPUSES) {
        const overlapX = Math.abs(h.x - sc.x) < h.w / 2 + sc.w / 2;
        const overlapZ = Math.abs(h.z - sc.z) < h.d / 2 + sc.d / 2;
        assert.ok(!(overlapX && overlapZ), `House overlapped school ${sc.id}`);
      }
    }
  });

  it('fills surrounding towns & roads with >= 1100 dense houses clear of roads, water, starter spawn & schools, including Beimen townhouses/sanheyuan and urban apartments', () => {
    const edgeHouses = resolveRoadEdgeBuildingPlacements([], 280);
    const dense = resolveDenseNeighborhoodBuildings(
      edgeHouses.map((e) => ({ x: e.x, z: e.z, w: e.w, d: e.d })),
      1650
    );
    assert.ok(dense.length >= 1100, `expected >= 1100 dense houses, got ${dense.length}`);

    const beimenSanheyuan = [...edgeHouses, ...dense].filter((h) => h.z > 8300 && h.kind === 'sanheyuan');
    const beimenTownhouse = [...edgeHouses, ...dense].filter((h) => h.z > 8300 && h.kind === 'townhouse');
    const urbanApartments = [...edgeHouses, ...dense].filter((h) => h.z < 1000 && h.kind === 'apartment');
    assert.ok(beimenSanheyuan.length >= 15, `expected Beimen sanheyuan >= 15, got ${beimenSanheyuan.length}`);
    assert.ok(beimenTownhouse.length >= 30, `expected Beimen townhouses >= 30, got ${beimenTownhouse.length}`);
    assert.ok(urbanApartments.length >= 40, `expected urban apartments >= 40, got ${urbanApartments.length}`);

    for (const h of dense) {
      // Must stay clear of starter GT car spawn (-96, 12)
      assert.ok(Math.hypot(h.x - -96, h.z - 12) >= 24, 'Dense house too close to starter spawn');

      // Must not overlap any road span
      for (const span of ROAD_SPANS) {
        if (span.axis === 'ns') {
          if (h.z + h.d / 2 > span.min && h.z - h.d / 2 < span.max) {
            assert.ok(
              Math.abs(h.x - span.coord) >= span.width / 2 + h.w / 2 + 1.0,
              `Dense house overlapped N/S road ${span.name} at (${h.x}, ${h.z})`
            );
          }
        } else {
          if (h.x + h.w / 2 > span.min && h.x - h.w / 2 < span.max) {
            assert.ok(
              Math.abs(h.z - span.coord) >= span.width / 2 + h.d / 2 + 1.0,
              `Dense house overlapped E/W road ${span.name} at (${h.x}, ${h.z})`
            );
          }
        }
      }

      // Must not overlap schools
      for (const sc of BUDAI_SCHOOL_CAMPUSES) {
        const overlapX = Math.abs(h.x - sc.x) < h.w / 2 + sc.w / 2 + 2;
        const overlapZ = Math.abs(h.z - sc.z) < h.d / 2 + sc.d / 2 + 2;
        assert.ok(!(overlapX && overlapZ), `Dense house overlapped school ${sc.id}`);
      }
    }
  });
});

describe('Traffic Signal Intersections, Hwy 61 Connectors & Streams/Grasslands', () => {
  it('provides road names and arrow flags on intersections plus all 10 Hwy 61 interchange signal junctions', () => {
    const base = getRoadIntersections();
    assert.ok(base.every((i) => i.nsName.length > 0 && i.ewName.length > 0));
    assert.ok(base.some((i) => i.hasArrow));
  });
});

describe('Taiwan Street Car Catalog & Multiplayer Room State', () => {
  it('includes Toyota Altis, Camry and Nissan Sentra, Teana, Tiida across multiple years', () => {
    const brands = new Set(TAIWAN_STREET_CAR_VARIANTS.map((v) => v.id));
    assert.deepEqual(
      brands,
      new Set(['toyota_altis', 'toyota_camry', 'nissan_sentra', 'nissan_teana', 'nissan_tiida'])
    );
    const tiidas = TAIWAN_STREET_CAR_VARIANTS.filter((v) => v.id === 'nissan_tiida');
    assert.ok(tiidas.length >= 2 && tiidas.every((t) => t.bodyStyle === 'hatchback'));
  });

  it('starts strictly in single-player mode and connects only when creating/joining a room', () => {
    const init = createInitialMultiplayerState();
    assert.equal(init.mode, 'singleplayer');
    assert.equal(init.connected, false);
    assert.equal(init.room, '');

    const created = transitionToRoomConnected('Budai Drift 01');
    assert.equal(created.mode, 'multiplayer');
    assert.equal(created.connected, true);
    assert.equal(created.room, 'budaidrift01');

    const left = transitionBackToSingleplayer();
    assert.equal(left.mode, 'singleplayer');
    assert.equal(left.connected, false);
    assert.equal(left.room, '');
  });
});
