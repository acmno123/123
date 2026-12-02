import type { LandmarkDef, SchoolCampusDef, VehicleKind } from '../types/game';

/**
 * Pure real-scale geography, road network, 4-lane median, Hwy 61 bidirectional ramps,
 * road-edge building placement, and multiplayer room state helpers for Budai Coast.
 * 1 world unit = 1 meter.
 */

export const ANCHOR_WORLD_X = -68;
export const ANCHOR_WORLD_Z = -7;
export const ANCHOR_LAT = 23.3775;
export const ANCHOR_LNG = 120.1558;
export const METERS_PER_DEG_LAT = 110750;
export const METERS_PER_DEG_LNG = 102150;

export const WORLD_BOUNDS = {
  minX: -2650,
  maxX: 4300,
  minZ: -4500,
  maxZ: 13500,
};

export function worldToLatLng(wx: number, wz: number): { lat: number; lng: number } {
  return {
    lat: ANCHOR_LAT - (wz - ANCHOR_WORLD_Z) / METERS_PER_DEG_LAT,
    lng: ANCHOR_LNG + (wx - ANCHOR_WORLD_X) / METERS_PER_DEG_LNG,
  };
}

export function latLngToWorld(lat: number, lng: number): { x: number; z: number } {
  const rawX = ANCHOR_WORLD_X + (lng - ANCHOR_LNG) * METERS_PER_DEG_LNG;
  const rawZ = ANCHOR_WORLD_Z - (lat - ANCHOR_LAT) * METERS_PER_DEG_LAT;
  return {
    x: Math.round(Math.max(WORLD_BOUNDS.minX + 40, Math.min(WORLD_BOUNDS.maxX - 40, rawX))),
    z: Math.round(Math.max(WORLD_BOUNDS.minZ + 40, Math.min(WORLD_BOUNDS.maxZ - 40, rawZ))),
  };
}

export const ROAD_WIDTH_2LANE = 12;
export const ROAD_WIDTH_4LANE = 22;
export const MEDIAN_WIDTH = 2.2;
export const HWY61_X = 1608;
export const HWY61_DECK_HALF_W = 15;
export const HWY61_RAMP_WIDTH = 6.6;
export const HWY61_RAMP_OFFSET = 18.3; // |xRamp - HWY61_X| -> inner edge flush at ±15.0m
export const HWY61_DECK_Y = 11.5;

export interface RoadSpan {
  axis: 'ns' | 'ew';
  coord: number; // x for NS, z for EW
  min: number; // zMin for NS, xMin for EW
  max: number; // zMax for NS, xMax for EW
  lanes: 2 | 4;
  width: number;
  hasMedian: boolean;
  name: string;
}

export const ROAD_AVENUES_X = [-1480, -790, -210, -68, 160, 340, 560, 820, 1056, 2180, 3780];
export const ROAD_STREETS_Z = [
  -4220, -4020, -3840, -1800, -720, -240, -105, 16, 156, 320, 480, 960, 2540, 3280, 4380, 4560,
  9920, 10200, 11920, 12160, 13040,
];

export const ROAD_SPANS: RoadSpan[] = [
  // N-S Roads
  { axis: 'ns', coord: -1480, min: 320, max: 520, lanes: 2, width: ROAD_WIDTH_2LANE, hasMedian: false, name: '布袋商港聯絡道' },
  { axis: 'ns', coord: -1480, min: 4320, max: 5260, lanes: 2, width: ROAD_WIDTH_2LANE, hasMedian: false, name: '好美里海岸道' },
  { axis: 'ns', coord: -1480, min: 9880, max: 13120, lanes: 2, width: ROAD_WIDTH_2LANE, hasMedian: false, name: '北門濱海路' },
  { axis: 'ns', coord: -790, min: -280, max: -90, lanes: 2, width: ROAD_WIDTH_2LANE, hasMedian: false, name: '高跟鞋海景路' },
  { axis: 'ns', coord: -210, min: -280, max: 490, lanes: 2, width: ROAD_WIDTH_2LANE, hasMedian: false, name: '布新跨港路' },
  { axis: 'ns', coord: -68, min: -260, max: -90, lanes: 2, width: ROAD_WIDTH_2LANE, hasMedian: false, name: '漁市北岸路' },
  { axis: 'ns', coord: -68, min: -16, max: 490, lanes: 2, width: ROAD_WIDTH_2LANE, hasMedian: false, name: '漁市港濱路' },
  { axis: 'ns', coord: 160, min: -260, max: -90, lanes: 2, width: ROAD_WIDTH_2LANE, hasMedian: false, name: '龍宮北路' },
  { axis: 'ns', coord: 160, min: -16, max: 4390, lanes: 2, width: ROAD_WIDTH_2LANE, hasMedian: false, name: '嘉29海岸公路' },
  { axis: 'ns', coord: 340, min: -245, max: -95, lanes: 2, width: ROAD_WIDTH_2LANE, hasMedian: false, name: '布袋新興北街' },
  { axis: 'ns', coord: 340, min: -16, max: 490, lanes: 2, width: ROAD_WIDTH_2LANE, hasMedian: false, name: '新興路' },
  { axis: 'ns', coord: 560, min: -740, max: -90, lanes: 2, width: ROAD_WIDTH_2LANE, hasMedian: false, name: '太平北路' },
  { axis: 'ns', coord: 560, min: -16, max: 490, lanes: 2, width: ROAD_WIDTH_2LANE, hasMedian: false, name: '太平南路' },
  { axis: 'ns', coord: 820, min: -740, max: -90, lanes: 2, width: ROAD_WIDTH_2LANE, hasMedian: false, name: '鹽場東路' },
  { axis: 'ns', coord: 820, min: -16, max: 980, lanes: 2, width: ROAD_WIDTH_2LANE, hasMedian: false, name: '永安路' },
  // 台17線 4-lane divided arterial (across Guogou, Downtown, Five-King Bridge & Beimen)
  { axis: 'ns', coord: 1056, min: -4300, max: -90, lanes: 4, width: ROAD_WIDTH_4LANE, hasMedian: true, name: '台17線濱海公路北段' },
  { axis: 'ns', coord: 1056, min: -16, max: 7400, lanes: 4, width: ROAD_WIDTH_4LANE, hasMedian: true, name: '台17線濱海公路南段' },
  { axis: 'ns', coord: 1056, min: 8300, max: 13100, lanes: 4, width: ROAD_WIDTH_4LANE, hasMedian: true, name: '台17線北門段' },
  // East country avenues (Daliao & Jingshan)
  { axis: 'ns', coord: 2180, min: -760, max: -90, lanes: 2, width: ROAD_WIDTH_2LANE, hasMedian: false, name: '貴林聯絡道' },
  { axis: 'ns', coord: 2180, min: -16, max: 520, lanes: 2, width: ROAD_WIDTH_2LANE, hasMedian: false, name: '大寮大道' },
  { axis: 'ns', coord: 3780, min: -760, max: -90, lanes: 2, width: ROAD_WIDTH_2LANE, hasMedian: false, name: '景山北路' },
  { axis: 'ns', coord: 3780, min: -16, max: 520, lanes: 2, width: ROAD_WIDTH_2LANE, hasMedian: false, name: '景山南路' },

  // E-W Roads
  { axis: 'ew', coord: -4220, min: 980, max: 1650, lanes: 2, width: ROAD_WIDTH_2LANE, hasMedian: false, name: '過溝北街' },
  { axis: 'ew', coord: -4020, min: 980, max: 1720, lanes: 4, width: ROAD_WIDTH_4LANE, hasMedian: true, name: '過溝交流道聯絡道' },
  { axis: 'ew', coord: -3840, min: 980, max: 1540, lanes: 2, width: ROAD_WIDTH_2LANE, hasMedian: false, name: '過溝南街' },
  { axis: 'ew', coord: -1800, min: 980, max: 1580, lanes: 2, width: ROAD_WIDTH_2LANE, hasMedian: false, name: '漁電共生聯絡道' },
  { axis: 'ew', coord: -720, min: 520, max: 3820, lanes: 2, width: ROAD_WIDTH_2LANE, hasMedian: false, name: '洲南鹽場 · 景山路' },
  { axis: 'ew', coord: -240, min: -840, max: 1080, lanes: 2, width: ROAD_WIDTH_2LANE, hasMedian: false, name: '高跟鞋海景大道' },
  { axis: 'ew', coord: -105, min: -840, max: 1080, lanes: 2, width: ROAD_WIDTH_2LANE, hasMedian: false, name: '龍宮北岸街' },
  // 中山路 / 縣道172線 (4-lane divided boulevard from Downtown across Hwy 61 east to Jingshan)
  { axis: 'ew', coord: 16, min: -220, max: 550, lanes: 2, width: ROAD_WIDTH_2LANE, hasMedian: false, name: '中山路魚市段' },
  { axis: 'ew', coord: 16, min: 550, max: 3840, lanes: 4, width: ROAD_WIDTH_4LANE, hasMedian: true, name: '中山路 / 縣道172線' },
  // 布袋商港大道 (4-lane divided avenue from Commercial Port into Downtown)
  { axis: 'ew', coord: 156, min: -220, max: 1068, lanes: 4, width: ROAD_WIDTH_4LANE, hasMedian: true, name: '布袋市區商港路' },
  { axis: 'ew', coord: 320, min: -1840, max: 1068, lanes: 4, width: ROAD_WIDTH_4LANE, hasMedian: true, name: '布袋商港大道' },
  { axis: 'ew', coord: 480, min: -1840, max: 2220, lanes: 2, width: ROAD_WIDTH_2LANE, hasMedian: false, name: '布袋南外環路' },
  { axis: 'ew', coord: 960, min: 140, max: 1080, lanes: 2, width: ROAD_WIDTH_2LANE, hasMedian: false, name: '永安新岑聯絡道' },
  { axis: 'ew', coord: 2540, min: -160, max: 1080, lanes: 2, width: ROAD_WIDTH_2LANE, hasMedian: false, name: '新岑漁村路' },
  { axis: 'ew', coord: 3280, min: 140, max: 1080, lanes: 2, width: ROAD_WIDTH_2LANE, hasMedian: false, name: '新塭大街' },
  { axis: 'ew', coord: 4380, min: -1680, max: 1720, lanes: 4, width: ROAD_WIDTH_4LANE, hasMedian: true, name: '好美里交流道聯外道' },
  { axis: 'ew', coord: 4560, min: -1620, max: 200, lanes: 2, width: ROAD_WIDTH_2LANE, hasMedian: false, name: '好美南街' },
  // Tainan Beimen E-W Roads
  { axis: 'ew', coord: 9920, min: -1540, max: 1720, lanes: 4, width: ROAD_WIDTH_4LANE, hasMedian: true, name: '台17南鯤鯓交流道線' },
  { axis: 'ew', coord: 10200, min: -1540, max: 1080, lanes: 2, width: ROAD_WIDTH_2LANE, hasMedian: false, name: '南鯤鯓廟前大道' },
  { axis: 'ew', coord: 11920, min: -1620, max: 1080, lanes: 2, width: ROAD_WIDTH_2LANE, hasMedian: false, name: '北門遊客中心路' },
  { axis: 'ew', coord: 12160, min: -1740, max: -1440, lanes: 2, width: ROAD_WIDTH_2LANE, hasMedian: false, name: '北門水晶教堂路' },
  { axis: 'ew', coord: 13040, min: -1780, max: 1080, lanes: 2, width: ROAD_WIDTH_2LANE, hasMedian: false, name: '井仔腳瓦盤鹽田大道' },
];

export interface Hwy61InterchangeDef {
  id: string;
  name: string;
  zCross: number; // ground cross-road z
}

export interface Hwy61RampDef {
  id: string;
  interchangeId: string;
  name: string;
  side: 'west' | 'east';
  direction: 'north' | 'south';
  x: number;
  width: number;
  zGround: number;
  zDeck: number;
  zMergeEnd: number;
}

export const HWY61_INTERCHANGES: Hwy61InterchangeDef[] = [
  { id: 'guogou', name: '過溝交流道', zCross: -4020 },
  { id: 'salt', name: '布袋一 / 鹽場交流道', zCross: -720 },
  { id: 'downtown', name: '布袋二 / 市區172交流道', zCross: 16 },
  { id: 'haomeili', name: '好美里交流道', zCross: 4380 },
  { id: 'beimen', name: '台南北門交流道', zCross: 9920 },
];

// Each interchange features 4 single-lane (6.6m) ramps:
// West-North, West-South, East-North, East-South
export const HWY61_RAMPS: Hwy61RampDef[] = HWY61_INTERCHANGES.flatMap((ic) => {
  const xW = HWY61_X - HWY61_RAMP_OFFSET;
  const xE = HWY61_X + HWY61_RAMP_OFFSET;
  return [
    {
      id: `${ic.id}_wn`,
      interchangeId: ic.id,
      name: `${ic.name} · 西側往北匝道`,
      side: 'west' as const,
      direction: 'north' as const,
      x: xW,
      width: HWY61_RAMP_WIDTH,
      zGround: ic.zCross - 14,
      zDeck: ic.zCross - 134,
      zMergeEnd: ic.zCross - 214,
    },
    {
      id: `${ic.id}_ws`,
      interchangeId: ic.id,
      name: `${ic.name} · 西側往南匝道`,
      side: 'west' as const,
      direction: 'south' as const,
      x: xW,
      width: HWY61_RAMP_WIDTH,
      zGround: ic.zCross + 14,
      zDeck: ic.zCross + 134,
      zMergeEnd: ic.zCross + 214,
    },
    {
      id: `${ic.id}_en`,
      interchangeId: ic.id,
      name: `${ic.name} · 東側往北匝道`,
      side: 'east' as const,
      direction: 'north' as const,
      x: xE,
      width: HWY61_RAMP_WIDTH,
      zGround: ic.zCross - 14,
      zDeck: ic.zCross - 134,
      zMergeEnd: ic.zCross - 214,
    },
    {
      id: `${ic.id}_es`,
      interchangeId: ic.id,
      name: `${ic.name} · 東側往南匝道`,
      side: 'east' as const,
      direction: 'south' as const,
      x: xE,
      width: HWY61_RAMP_WIDTH,
      zGround: ic.zCross + 14,
      zDeck: ic.zCross + 134,
      zMergeEnd: ic.zCross + 214,
    },
  ];
});

export interface Hwy61ConnectorDef {
  id: string;
  interchangeId: string;
  name: string;
  axis: 'ns' | 'ew';
  coord: number; // x if ns, z if ew
  min: number;
  max: number;
  width: number;
}

// Single-line (6.6m) ground connector roads tying Hwy 61 interchange ramp junctions to intersecting arterials
export const HWY61_CONNECTORS: Hwy61ConnectorDef[] = HWY61_INTERCHANGES.flatMap((ic) => {
  const xW = HWY61_X - HWY61_RAMP_OFFSET;
  const xE = HWY61_X + HWY61_RAMP_OFFSET;
  const list: Hwy61ConnectorDef[] = [
    {
      id: `${ic.id}_conn_w`,
      interchangeId: ic.id,
      name: `${ic.name}西側單線聯絡道`,
      axis: 'ns',
      coord: xW,
      min: ic.zCross - 22,
      max: ic.zCross + 22,
      width: HWY61_RAMP_WIDTH,
    },
    {
      id: `${ic.id}_conn_e`,
      interchangeId: ic.id,
      name: `${ic.name}東側單線聯絡道`,
      axis: 'ns',
      coord: xE,
      min: ic.zCross - 22,
      max: ic.zCross + 22,
      width: HWY61_RAMP_WIDTH,
    },
  ];
  // Extra single-line feeder road bridging interchange East junctions into nearby arterials
  if (ic.id === 'downtown') {
    list.push({
      id: 'downtown_conn_south_feeder',
      interchangeId: ic.id,
      name: '布袋二交流道南向單線聯絡道',
      axis: 'ns',
      coord: xE + 90,
      min: 16,
      max: 486,
      width: HWY61_RAMP_WIDTH,
    });
  } else if (ic.id === 'guogou') {
    list.push({
      id: 'guogou_conn_north_feeder',
      interchangeId: ic.id,
      name: '過溝交流道北街單線聯絡道',
      axis: 'ns',
      coord: xW - 55,
      min: -4226,
      max: -4014,
      width: HWY61_RAMP_WIDTH,
    });
  }
  return list;
});

export interface RoadIntersection {
  x: number;
  z: number;
  w: number;
  d: number;
  nsName: string;
  ewName: string;
  nsLanes: 2 | 4;
  ewLanes: 2 | 4;
  hasArrow: boolean;
  isInterchange?: boolean;
}

export function getRoadIntersections(): RoadIntersection[] {
  const nsRoads = ROAD_SPANS.filter((r) => r.axis === 'ns');
  const ewRoads = ROAD_SPANS.filter((r) => r.axis === 'ew');
  const seen = new Set<string>();
  const out: RoadIntersection[] = [];

  for (const ns of nsRoads) {
    for (const ew of ewRoads) {
      if (ew.coord >= ns.min - 2 && ew.coord <= ns.max + 2 && ns.coord >= ew.min - 2 && ns.coord <= ew.max + 2) {
        const key = `${ns.coord},${ew.coord}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({
          x: ns.coord,
          z: ew.coord,
          w: ns.width,
          d: ew.width,
          nsName: ns.name,
          ewName: ew.name,
          nsLanes: ns.lanes,
          ewLanes: ew.lanes,
          hasArrow: ns.lanes === 4 || ew.lanes === 4,
        });
      }
    }
  }
  return out;
}

export function getInterchangeSignalJunctions(): RoadIntersection[] {
  const ewRoads = ROAD_SPANS.filter((r) => r.axis === 'ew');
  const out: RoadIntersection[] = [];
  for (const ic of HWY61_INTERCHANGES) {
    const cross = ewRoads.find((r) => Math.abs(r.coord - ic.zCross) < 2);
    if (!cross) continue;
    for (const side of ['west', 'east'] as const) {
      const x = side === 'west' ? HWY61_X - HWY61_RAMP_OFFSET : HWY61_X + HWY61_RAMP_OFFSET;
      out.push({
        x,
        z: ic.zCross,
        w: HWY61_RAMP_WIDTH,
        d: cross.width,
        nsName: `${ic.name}${side === 'west' ? '西側' : '東側'}匝道`,
        ewName: cross.name,
        nsLanes: 2,
        ewLanes: cross.lanes,
        hasArrow: true,
        isInterchange: true,
      });
    }
  }
  return out;
}

export function getAllSignalIntersections(): RoadIntersection[] {
  return [...getRoadIntersections(), ...getInterchangeSignalJunctions()];
}

export interface MedianSegment {
  axis: 'ns' | 'ew';
  coord: number;
  start: number;
  end: number;
  width: number;
}

/**
 * Computes raised central median strips for all 4-lane roads, cleanly broken around intersections
 * and over bridges / water openings.
 */
export function getFourLaneMedianSegments(): MedianSegment[] {
  const intersections = getRoadIntersections();
  const segments: MedianSegment[] = [];

  for (const span of ROAD_SPANS) {
    if (span.lanes !== 4 || !span.hasMedian) continue;
    const cuts: Array<[number, number]> = [];
    for (const inter of intersections) {
      if (span.axis === 'ns' && Math.abs(inter.x - span.coord) < 0.5) {
        const halfClear = inter.d / 2 + 5.5;
        cuts.push([inter.z - halfClear, inter.z + halfClear]);
      } else if (span.axis === 'ew' && Math.abs(inter.z - span.coord) < 0.5) {
        const halfClear = inter.w / 2 + 5.5;
        cuts.push([inter.x - halfClear, inter.x + halfClear]);
      }
    }
    // Keep Hwy 61 cross-under ground road open at Hwy 61 centerline
    if (span.axis === 'ew' && span.min < HWY61_X && span.max > HWY61_X) {
      cuts.push([HWY61_X - 24, HWY61_X + 24]);
    }
    // Keep Longgong Creek bridge deck open
    if (span.axis === 'ns') {
      cuts.push([-86, -16]);
      cuts.push([7385, 8315]); // Wu-Wang Estuary Bridge
    }

    cuts.sort((a, b) => a[0] - b[0]);
    let cursor = span.min + 6;
    for (const [cLo, cHi] of [...cuts, [span.max - 6, span.max - 6]]) {
      const segEnd = Math.min(cLo, span.max - 6);
      if (segEnd - cursor >= 14) {
        segments.push({
          axis: span.axis,
          coord: span.coord,
          start: cursor,
          end: segEnd,
          width: MEDIAN_WIDTH,
        });
      }
      cursor = Math.max(cursor, cHi);
    }
  }
  return segments;
}

export function isOnFourLaneMedian(x: number, z: number, margin = 0): boolean {
  const halfW = MEDIAN_WIDTH / 2 + margin;
  for (const seg of getFourLaneMedianSegments()) {
    if (seg.axis === 'ns') {
      if (Math.abs(x - seg.coord) <= halfW && z >= seg.start && z <= seg.end) return true;
    } else {
      if (Math.abs(z - seg.coord) <= halfW && x >= seg.start && x <= seg.end) return true;
    }
  }
  return false;
}

export function computeHwy61DeckOrRampHeight(x: number, z: number, currentY = 0): number | null {
  if (x >= HWY61_X - HWY61_DECK_HALF_W && x <= HWY61_X + HWY61_DECK_HALF_W && z >= -4420 && z <= 13200) {
    if (currentY >= 4.2) return HWY61_DECK_Y;
  }
  const rampHalf = HWY61_RAMP_WIDTH / 2 + 0.6;
  for (const r of HWY61_RAMPS) {
    if (Math.abs(x - r.x) > rampHalf) continue;
    const zDeckLo = Math.min(r.zDeck, r.zMergeEnd);
    const zDeckHi = Math.max(r.zDeck, r.zMergeEnd);
    if (z >= zDeckLo && z <= zDeckHi && currentY >= 4.2) {
      return HWY61_DECK_Y;
    }
    const zSlopeLo = Math.min(r.zGround, r.zDeck);
    const zSlopeHi = Math.max(r.zGround, r.zDeck);
    if (z >= zSlopeLo && z <= zSlopeHi) {
      const t = Math.max(0, Math.min(1, (z - r.zGround) / (r.zDeck - r.zGround)));
      const rampY = t * HWY61_DECK_Y;
      if ((t <= 0.36 && currentY <= 4.0) || Math.abs(currentY - rampY) <= 4.2) {
        return rampY;
      }
    }
  }
  return null;
}

export const BUDAI_SCHOOL_CAMPUSES: SchoolCampusDef[] = [
  {
    id: 'budai_es',
    name: '嘉義縣布袋鎮布袋國民小學',
    shortName: '布袋國小',
    subtitle: 'BUDAI ELEMENTARY SCHOOL',
    kind: 'elementary',
    x: 650,
    z: 78,
    w: 62,
    d: 52,
    hasTrack: true,
    wallColor: 0xfef3c7,
    roofColor: 0xb91c1c,
    accentColor: '#eab308',
  },
  {
    id: 'budai_jhs',
    name: '嘉義縣立布袋國民中學',
    shortName: '布袋國中',
    subtitle: 'BUDAI JUNIOR HIGH SCHOOL',
    kind: 'junior_high',
    x: 670,
    z: 245,
    w: 66,
    d: 54,
    hasTrack: true,
    wallColor: 0xe2e8f0,
    roofColor: 0x1d4ed8,
    accentColor: '#60a5fa',
  },
  {
    id: 'buxin_es',
    name: '嘉義縣布袋鎮布新國民小學',
    shortName: '布新國小',
    subtitle: 'BUXIN ELEMENTARY SCHOOL',
    kind: 'elementary',
    x: 16,
    z: 220,
    w: 56,
    d: 48,
    hasTrack: false,
    wallColor: 0xdbeafe,
    roofColor: 0x0284c7,
    accentColor: '#38bdf8',
  },
  {
    id: 'guogou_es',
    name: '嘉義縣布袋鎮過溝國民小學',
    shortName: '過溝國小',
    subtitle: 'GUOGOU ELEMENTARY SCHOOL',
    kind: 'elementary',
    x: 1320,
    z: -4130,
    w: 58,
    d: 50,
    hasTrack: true,
    wallColor: 0xfde68a,
    roofColor: 0xc2410c,
    accentColor: '#fb923c',
  },
  {
    id: 'guogou_jhs',
    name: '嘉義縣立過溝國民中學',
    shortName: '過溝國中',
    subtitle: 'GUOGOU JUNIOR HIGH SCHOOL',
    kind: 'junior_high',
    x: 1180,
    z: -3910,
    w: 64,
    d: 52,
    hasTrack: true,
    wallColor: 0xf1f5f9,
    roofColor: 0xb91c1c,
    accentColor: '#f87171',
  },
  {
    id: 'xinwen_es',
    name: '嘉義縣布袋鎮新塭國民小學',
    shortName: '新塭國小',
    subtitle: 'XINWEN ELEMENTARY SCHOOL',
    kind: 'elementary',
    x: 310,
    z: 3340,
    w: 58,
    d: 50,
    hasTrack: true,
    wallColor: 0xd1fae5,
    roofColor: 0x0f766e,
    accentColor: '#2dd4bf',
  },
  {
    id: 'yongan_es',
    name: '嘉義縣布袋鎮永安國民小學',
    shortName: '永安國小',
    subtitle: 'YONGAN ELEMENTARY SCHOOL',
    kind: 'elementary',
    x: 745,
    z: 900,
    w: 56,
    d: 48,
    hasTrack: false,
    wallColor: 0xfef9c3,
    roofColor: 0xca8a04,
    accentColor: '#facc15',
  },
  {
    id: 'guilin_es',
    name: '嘉義縣布袋鎮貴林國民小學',
    shortName: '貴林國小',
    subtitle: 'GUILIN ELEMENTARY SCHOOL',
    kind: 'elementary',
    x: 2245,
    z: -525,
    w: 58,
    d: 50,
    hasTrack: true,
    wallColor: 0xecfccb,
    roofColor: 0x4d7c0f,
    accentColor: '#a3e635',
  },
  {
    id: 'jingshan_es',
    name: '嘉義縣布袋鎮景山國民小學',
    shortName: '景山國小',
    subtitle: 'JINGSHAN ELEMENTARY SCHOOL',
    kind: 'elementary',
    x: 3710,
    z: -660,
    w: 58,
    d: 50,
    hasTrack: false,
    wallColor: 0xe0f2fe,
    roofColor: 0x0369a1,
    accentColor: '#38bdf8',
  },
  {
    id: 'xincen_es',
    name: '嘉義縣布袋鎮新岑國民小學',
    shortName: '新岑國小',
    subtitle: 'XINCEN ELEMENTARY SCHOOL',
    kind: 'elementary',
    x: 40,
    z: 2480,
    w: 56,
    d: 48,
    hasTrack: false,
    wallColor: 0xfdf4ff,
    roofColor: 0x7e22ce,
    accentColor: '#c084fc',
  },
  {
    id: 'haomei_es',
    name: '嘉義縣布袋鎮好美國民小學',
    shortName: '好美國小',
    subtitle: 'HAOMEI ELEMENTARY SCHOOL',
    kind: 'elementary',
    x: -1520,
    z: 4445,
    w: 56,
    d: 48,
    hasTrack: false,
    wallColor: 0xfce7f3,
    roofColor: 0xdb2777,
    accentColor: '#f472b6',
  },
];

export const BUDAI_LANDMARKS: LandmarkDef[] = [
  { id: 'fish_market', name: '布袋觀光魚市 (可進入)', subtitle: 'Budai Fish Market Hall', x: -68, z: -7, color: '#06b6d4' },
  { id: 'buxin_bridge', name: '布新跨港大橋', subtitle: 'Buxin Harbor Bridge', x: -210, z: -50, color: '#ef4444' },
  { id: 'yacht_marina', name: '布袋第三漁港 · 遊艇碼頭', subtitle: 'Budai Yacht Marina Piers', x: -360, z: -135, color: '#38bdf8' },
  { id: 'high_heel', name: '高跟鞋教堂 · 海景公園', subtitle: 'High-Heel Church (可進入)', x: -790, z: -165, color: '#38bdf8' },
  { id: 'commercial_port', name: '布袋商港 · 澎湖客輪碼頭', subtitle: 'Commercial Port & Terminal', x: -1490, z: 420, color: '#0ea5e9' },
  { id: 'lighthouse', name: '布袋外港防波堤燈塔', subtitle: 'Outer Breakwater Lighthouse', x: -2420, z: 495, color: '#f43f5e' },
  { id: 'temple', name: '布袋嘉應廟 (可進入)', subtitle: 'Jiaying Mazu Temple', x: 525, z: -195, color: '#f97316' },
  { id: 'police', name: '布袋鎮公所 · 派出所 (可進入)', subtitle: 'Budai Police Station', x: 525, z: -14, color: '#3b82f6' },
  { id: 'school', name: '布袋國小 · 布袋國中 (可進入)', subtitle: 'Budai Schools & Tracks', x: 650, z: 78, color: '#eab308' },
  { id: 'spray', name: '海港塗裝修車廠 (可開入)', subtitle: "Pay 'n' Spray Garage", x: 525, z: 120, color: '#22c55e' },
  { id: 'cpc_gas', name: '中油布袋加油站 (滿氮氣)', subtitle: 'CPC Gas & Nitro Station', x: 1018, z: 54, color: '#ef4444' },
  { id: 'shop_711', name: '7-11 布袋港店 (可進入)', subtitle: 'Convenience Store', x: 126, z: 42, color: '#10b981' },
  { id: 'oyster_shop', name: '布袋蚵仔包老店 (可進入)', subtitle: 'Oyster Eatery Shophouse', x: 126, z: -10, color: '#f59e0b' },
  { id: 'zhounan_salt', name: '洲南鹽場 · 文化館 (可進入曬鹽)', subtitle: 'Zhounan Salt Field', x: 700, z: -610, color: '#f8fafc' },
  { id: 'guogou_temple', name: '過溝建德宮 · 過溝國中小', subtitle: 'Guogou Jiande Temple', x: 1260, z: -4055, color: '#fb923c' },
  { id: 'xinwen_village', name: '新塭水產聚落 · 新塭國小', subtitle: 'Xinwen Aquaculture Hub', x: 310, z: 3340, color: '#facc15' },
  { id: 'guogou_wind', name: '北布袋海岸 · 風力發電群', subtitle: 'Northern Dike Wind Farm', x: 900, z: -4320, color: '#a3e635' },
  { id: 'daliao_village', name: '大寮振寮 · 貴林/景山校區', subtitle: 'Daliao Countryside & Schools', x: 2215, z: -18, color: '#84cc16' },
  { id: 'coastal_dike_road', name: '嘉29海堤景觀公路 (新岑國小)', subtitle: 'Coastal Seawall Scenic Road', x: 160, z: 2480, color: '#22d3ee' },
  { id: 'longjiang_port', name: '龍江漁村 · 沿岸堤防', subtitle: 'Longjiang Coastal Village', x: 124, z: 1480, color: '#2dd4bf' },
  { id: 'haomeili', name: '好美里 3D 彩繪村 (好美國小)', subtitle: 'Haomeili Painted Village', x: -1620, z: 4415, color: '#ec4899' },
  { id: 'wetland', name: '好美寮自然保護區 · 蚵架棧道', subtitle: 'Haomeiliao Lagoon & Racks', x: -1480, z: 5120, color: '#14b8a6' },
  { id: 'hwy61', name: '台61線西濱快速公路 (5處雙側交流道)', subtitle: 'Expwy 61 Real-Scale Corridor', x: 1608, z: 16, color: '#34d399' },
  { id: 'beimen_nankunshen', name: '台南北門南鯤鯓代天府 (可進入)', subtitle: 'Nankunshen Daitian Temple', x: -1375, z: 10105, color: '#ea580c' },
  { id: 'beimen_visitor', name: '台南北門遊客中心 (可進入)', subtitle: 'Beimen Visitor Center', x: -1520, z: 11885, color: '#0ea5e9' },
  { id: 'beimen_crystal_church', name: '台南北門水晶教堂', subtitle: 'Beimen Crystal Church', x: -1680, z: 12120, color: '#38bdf8' },
  { id: 'beimen_jingzijiao_salt', name: '北門井仔腳瓦盤鹽田 (可曬鹽賺錢)', subtitle: 'Jingzijiao Tile-Paved Salt Field', x: -1720, z: 13000, color: '#f8fafc' },
];

// [cx, cz, w, d, hasSolar]
export const BUDAI_FISHPONDS: Array<[number, number, number, number, boolean]> = [
  // North Guogou -> Salt Field aquaculture basin
  [650, -3400, 320, 480, true],
  [650, -2600, 320, 520, true],
  [1340, -3200, 340, 520, true],
  [1340, -2400, 340, 460, false],
  [1340, -1350, 340, 520, true],
  [650, -1350, 300, 460, true],
  // Mid-East Daliao / Zhenliao solar fishponds (east of 台61)
  [1920, -480, 300, 320, true],
  [1920, 250, 300, 320, true],
  [2650, -420, 420, 340, true],
  [2650, 240, 420, 320, false],
  // South Coastal Longjiang -> Xincen -> Xinwen -> Haomeili fishponds
  [460, 1280, 320, 380, true],
  [460, 1980, 320, 460, true],
  [760, 1520, 320, 520, true],
  [760, 2240, 320, 460, false],
  [760, 3020, 320, 480, true],
  [760, 3820, 320, 480, true],
  [-420, 3680, 440, 420, true],
  [-980, 3680, 420, 420, true],
  [1340, 1800, 340, 540, true],
  [1340, 2700, 340, 540, true],
  [1340, 3600, 340, 520, false],
  // Tainan Beimen coastal aquaculture basins
  [480, 9200, 420, 420, true],
  [480, 10800, 420, 480, true],
  [-480, 10800, 420, 480, true],
  [-480, 11500, 420, 360, false],
  [-620, 12550, 480, 380, true],
];

// [cx, cz, w, d]
export const BUDAI_PADDY_FIELDS: Array<[number, number, number, number]> = [
  [3000, -420, 480, 380],
  [3000, 240, 480, 340],
  [3420, 240, 340, 340],
  [2080, 920, 460, 380],
];

export interface SmallStreamDef {
  id: string;
  name: string;
  axis: 'ew' | 'ns';
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export const BUDAI_SMALL_STREAMS: SmallStreamDef[] = [
  { id: 'daliao_creek', name: '大寮灌溉小河', axis: 'ew', minX: 1650, maxX: 3960, minZ: 196, maxZ: 214 },
  { id: 'guogou_stream', name: '過溝東排水小溪', axis: 'ew', minX: 1650, maxX: 2560, minZ: -3932, maxZ: -3914 },
  { id: 'xincen_creek', name: '新岑田野小河', axis: 'ew', minX: 190, maxX: 1020, minZ: 1780, maxZ: 1798 },
  { id: 'beimen_creek', name: '北門鹽鄉小河', axis: 'ns', minX: -1292, maxX: -1274, minZ: 10340, maxZ: 12960 },
];

export interface GrasslandDef {
  id: string;
  name: string;
  cx: number;
  cz: number;
  w: number;
  d: number;
}

export const BUDAI_GRASSLANDS: GrasslandDef[] = [
  { id: 'grass_guogou_east', name: '過溝東側草地', cx: 1920, cz: -4140, w: 380, d: 260 },
  { id: 'grass_salt_north', name: '洲南鹽場北草地', cx: 880, cz: -1020, w: 280, d: 220 },
  { id: 'grass_daliao_nw', name: '大寮青草坡', cx: 1920, cz: -160, w: 260, d: 240 },
  { id: 'grass_jingshan_south', name: '景山牧草田園', cx: 3420, cz: -180, w: 380, d: 280 },
  { id: 'grass_xincen_meadow', name: '新岑綠野草地', cx: 430, cz: 2180, w: 240, d: 240 },
  { id: 'grass_haomeili_east', name: '好美寮濕地草坡', cx: -860, cz: 4220, w: 460, d: 240 },
  { id: 'grass_beimen_east', name: '北門濱海牧草地', cx: 580, cz: 11750, w: 460, d: 480 },
  { id: 'grass_beimen_west', name: '北門田園綠地', cx: -920, cz: 10240, w: 320, d: 260 },
];

export type RoadEdgeHouseKind = 'shophouse' | 'gable' | 'shed' | 'townhouse' | 'sanheyuan' | 'apartment';
export type RoadEdgeDoorSide = 'north' | 'south' | 'east' | 'west';

export interface RoadEdgeBuildingSpec {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  kind: RoadEdgeHouseKind;
  doorSide: RoadEdgeDoorSide;
  roadName: string;
}

export interface OccupiedFootprint {
  x: number;
  z: number;
  w: number;
  d: number;
}

export interface BuildingZoneCluster {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  kindBias?: RoadEdgeHouseKind;
}

const SETTLEMENT_CLUSTERS: BuildingZoneCluster[] = [
  // 1. Budai Downtown & Harbor Market
  { minX: -120, maxX: 1120, minZ: -290, maxZ: 510, kindBias: 'shophouse' },
  // 2. Guogou Village
  { minX: 920, maxX: 1520, minZ: -4270, maxZ: -3790, kindBias: 'shophouse' },
  // 3. Longjiang / Xincen / Xinwen Hamlets
  { minX: -20, maxX: 440, minZ: 900, maxZ: 3400, kindBias: 'gable' },
  // 4. Haomeili Village
  { minX: -1680, maxX: -1200, minZ: 4260, maxZ: 4620, kindBias: 'gable' },
  // 5. Daliao / Guilin / Jingshan Village Strips
  { minX: 2050, maxX: 2340, minZ: -640, maxZ: 240, kindBias: 'gable' },
  { minX: 3620, maxX: 3920, minZ: -740, maxZ: 120, kindBias: 'shed' },
  // 6. Tainan Beimen Coastal Settlements (Townhouses + Sanheyuan)
  { minX: -1660, maxX: -1060, minZ: 9820, maxZ: 13120, kindBias: 'townhouse' },
  { minX: 840, maxX: 1180, minZ: 9820, maxZ: 10520, kindBias: 'townhouse' },
];

export function isWaterPure(x: number, z: number): boolean {
  // Bridges & Viaduct stay dry
  if (Math.abs(x - -210) <= 7.2 && z >= -82 && z <= 226) return false;
  for (const bx of [-68, 160, 340, 560, 820, 1056, 2180, 3780]) {
    if (Math.abs(x - bx) <= 12 && z >= -82 && z <= -18) return false;
  }
  if (Math.abs(x - 1056) <= 12 && z >= 7390 && z <= 8310) return false; // Wu-Wang Estuary Bridge
  if (x >= HWY61_X - HWY61_DECK_HALF_W && x <= HWY61_X + HWY61_DECK_HALF_W && z >= -4420 && z <= 13200) return false;

  // Port Apron & Breakwaters
  if (x >= -1900 && x <= -140 && z >= 220 && z <= 580) return false;
  if (x >= -2480 && x <= -1840 && z >= 220 && z <= 250) return false;
  if (x >= -2480 && x <= -1840 && z >= 490 && z <= 520) return false;
  // High-Heel Park Peninsula
  if (x >= -940 && x <= -140 && z >= -340 && z <= -80) return false;

  // Western Coastline
  if (x < -940 && z < 220) return true;
  if (x < -140 && z < -340) return true;
  if (x < -140 && z > -20 && z < 220) return true;
  if (x < -140 && z > 580 && z < 4200) return true;
  if (x < -1760 && z >= 4200 && z <= 5350) return true;
  if (x < -140 && z > 5350 && z < 9800) return true;
  if (x < -1840 && z >= 9800) return true;

  // Northern dike, Bazhang/Jishui Estuary, and Southern Beimen Sea
  if (z < -4380 || z > 13350) return true;
  if (z > 7400 && z < 8300) return true;

  // Longgong Creek Channel
  if (z >= -80 && z <= -20 && x < 2450) return true;

  // Haomeiliao Lagoon
  if (z >= 4640 && z <= 5360 && x >= -1760 && x <= -1180) return true;

  // Small Rural Streams (keep road bridges dry)
  for (const st of BUDAI_SMALL_STREAMS) {
    if (x >= st.minX && x <= st.maxX && z >= st.minZ && z <= st.maxZ) {
      let onBridge = false;
      for (const span of ROAD_SPANS) {
        const half = span.width / 2 + 1.5;
        if (span.axis === 'ns' && st.axis === 'ew' && Math.abs(x - span.coord) <= half && z >= span.min && z <= span.max) {
          onBridge = true;
          break;
        }
        if (span.axis === 'ew' && st.axis === 'ns' && Math.abs(z - span.coord) <= half && x >= span.min && x <= span.max) {
          onBridge = true;
          break;
        }
      }
      if (!onBridge) return true;
    }
  }

  return false;
}

/**
 * Deterministically aligns roadside shophouses and village houses flush against road/sidewalk edges,
 * facing the street cleanly without overlapping roads, intersections, water, campuses, or landmarks.
 */
export function resolveRoadEdgeBuildingPlacements(
  existingFootprints: OccupiedFootprint[] = [],
  maxHouses = 320
): RoadEdgeBuildingSpec[] {
  const occupied: OccupiedFootprint[] = existingFootprints.map((f) => ({ ...f }));
  const placed: RoadEdgeBuildingSpec[] = [];
  const SIDEWALK_SETBACK = 2.8;

  const isInsideSettlement = (cx: number, cz: number): RoadEdgeHouseKind | null => {
    for (const c of SETTLEMENT_CLUSTERS) {
      if (cx >= c.minX && cx <= c.maxX && cz >= c.minZ && cz <= c.maxZ) {
        return c.kindBias ?? 'gable';
      }
    }
    return null;
  };

  const canPlace = (hx: number, hz: number, hw: number, hd: number): boolean => {
    const x0 = hx - hw / 2 - 0.8;
    const x1 = hx + hw / 2 + 0.8;
    const z0 = hz - hd / 2 - 0.8;
    const z1 = hz + hd / 2 + 0.8;

    if (isWaterPure(hx, hz) || isWaterPure(x0, z0) || isWaterPure(x1, z1) || isWaterPure(x0, z1) || isWaterPure(x1, z0)) {
      return false;
    }
    if (z1 > -88 && z0 < -12 && x0 < 2480) return false;
    if (x1 > HWY61_X - 28 && x0 < HWY61_X + 28) return false;
    for (const conn of HWY61_CONNECTORS) {
      const ch = conn.width / 2 + 1.2;
      if (conn.axis === 'ns') {
        if (x1 > conn.coord - ch && x0 < conn.coord + ch && z1 > conn.min - 2 && z0 < conn.max + 2) return false;
      } else {
        if (z1 > conn.coord - ch && z0 < conn.coord + ch && x1 > conn.min - 2 && x0 < conn.max + 2) return false;
      }
    }

    for (const span of ROAD_SPANS) {
      const roadHalf = span.width / 2 + 0.6;
      if (span.axis === 'ns') {
        if (x1 > span.coord - roadHalf && x0 < span.coord + roadHalf && z1 > span.min - 4 && z0 < span.max + 4) {
          return false;
        }
      } else {
        if (z1 > span.coord - roadHalf && z0 < span.coord + roadHalf && x1 > span.min - 4 && x0 < span.max + 4) {
          return false;
        }
      }
    }
    for (const st of BUDAI_SMALL_STREAMS) {
      if (x1 > st.minX - 4 && x0 < st.maxX + 4 && z1 > st.minZ - 4 && z0 < st.maxZ + 4) return false;
    }

    for (const sc of BUDAI_SCHOOL_CAMPUSES) {
      if (x1 > sc.x - sc.w / 2 - 6 && x0 < sc.x + sc.w / 2 + 6 && z1 > sc.z - sc.d / 2 - 6 && z0 < sc.z + sc.d / 2 + 6) {
        return false;
      }
    }
    for (const lm of BUDAI_LANDMARKS) {
      if (Math.hypot(hx - lm.x, hz - lm.z) < 20) return false;
    }
    for (const [px, pz, pw, pd] of BUDAI_FISHPONDS) {
      if (x1 > px - pw / 2 - 4 && x0 < px + pw / 2 + 4 && z1 > pz - pd / 2 - 4 && z0 < pz + pd / 2 + 4) {
        return false;
      }
    }
    for (const [px, pz, pw, pd] of BUDAI_PADDY_FIELDS) {
      if (x1 > px - pw / 2 - 4 && x0 < px + pw / 2 + 4 && z1 > pz - pd / 2 - 4 && z0 < pz + pd / 2 + 4) {
        return false;
      }
    }
    for (const fp of occupied) {
      if (x1 > fp.x - fp.w / 2 - 1.2 && x0 < fp.x + fp.w / 2 + 1.2 && z1 > fp.z - fp.d / 2 - 1.2 && z0 < fp.z + fp.d / 2 + 1.2) {
        return false;
      }
    }
    return true;
  };

  let idx = 0;
  for (const span of ROAD_SPANS) {
    if (placed.length >= maxHouses) break;
    const step = 16;

    for (let pos = span.min + 12; pos <= span.max - 12; pos += step) {
      if (placed.length >= maxHouses) break;
      for (const sideSign of [-1, 1] as const) {
        if (placed.length >= maxHouses) break;
        const approxX = span.axis === 'ns' ? span.coord + sideSign * 14 : pos;
        const approxZ = span.axis === 'ns' ? pos : span.coord + sideSign * 14;
        const bias = isInsideSettlement(approxX, approxZ);
        if (!bias) continue;

        const isBeimen = approxZ > 8300;
        const isDenseUrban = bias === 'shophouse' && !isBeimen;

        let kind: RoadEdgeHouseKind;
        if (isBeimen) {
          kind = idx % 3 === 0 ? 'sanheyuan' : idx % 5 === 4 ? 'gable' : 'townhouse';
        } else if (isDenseUrban) {
          kind = idx % 9 === 0 ? 'shed' : idx % 4 === 1 ? 'apartment' : idx % 5 === 2 ? 'townhouse' : 'shophouse';
        } else {
          kind = idx % 7 === 0 ? 'shed' : idx % 4 === 0 ? 'shophouse' : 'gable';
        }

        const lotFront = kind === 'sanheyuan' ? 16.5 : kind === 'apartment' ? 15.0 : 13.5;
        const lotDepth = kind === 'sanheyuan' ? 13.2 : kind === 'apartment' ? 12.2 : 11.2;
        const offset = span.width / 2 + SIDEWALK_SETBACK + lotDepth / 2;

        const hx = span.axis === 'ns' ? span.coord + sideSign * offset : pos;
        const hz = span.axis === 'ns' ? pos : span.coord + sideSign * offset;
        const hw = span.axis === 'ns' ? lotDepth : lotFront;
        const hd = span.axis === 'ns' ? lotFront : lotDepth;

        if (!canPlace(hx, hz, hw, hd)) continue;

        const doorSide: RoadEdgeDoorSide =
          span.axis === 'ns'
            ? sideSign < 0
              ? 'east'
              : 'west'
            : sideSign < 0
              ? 'south'
              : 'north';

        const h =
          kind === 'apartment'
            ? 15.2 + (idx % 3) * 1.8
            : kind === 'townhouse'
              ? 10.6 + (idx % 2) * 2.0
              : kind === 'sanheyuan'
                ? 5.8
                : kind === 'shophouse'
                  ? idx % 2 === 0
                    ? 10.2
                    : 8.6
                  : kind === 'shed'
                    ? 6.0
                    : idx % 2 === 0
                      ? 7.4
                      : 6.2;

        placed.push({ x: hx, z: hz, w: hw, d: hd, h, kind, doorSide, roadName: span.name });
        occupied.push({ x: hx, z: hz, w: hw, d: hd });
        idx++;
      }
    }
  }

  return placed;
}

export interface DenseNeighborhoodBuildingSpec {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  kind: RoadEdgeHouseKind;
  rotY: number;
  styleIdx: number;
  tierRank: 0 | 1 | 2;
}

const EXPANDED_NEIGHBORHOOD_ZONES: BuildingZoneCluster[] = [
  ...SETTLEMENT_CLUSTERS,
  // Dense Budai Urban Core North + West + East surrounding blocks
  { minX: -120, maxX: 1260, minZ: -380, maxZ: 660, kindBias: 'shophouse' },
  // Zhounan Salt Field & Taiping North perimeter village
  { minX: 460, maxX: 1220, minZ: -920, maxZ: -300, kindBias: 'gable' },
  // Guogou full town grid
  { minX: 840, maxX: 1580, minZ: -4340, maxZ: -3700, kindBias: 'shophouse' },
  // Longjiang -> Yongan -> Xincen -> Xinwen coastal town chain
  { minX: -40, maxX: 1200, minZ: 520, maxZ: 3480, kindBias: 'gable' },
  // Haomeili full neighborhood
  { minX: -1720, maxX: -1120, minZ: 4220, maxZ: 4630, kindBias: 'gable' },
  // Daliao / Guilin / Jingshan surrounding farmhouses & shophouses
  { minX: 1680, maxX: 3960, minZ: -860, maxZ: 580, kindBias: 'gable' },
  // Beimen full town, townhouses & sanheyuan compounds
  { minX: -1800, maxX: -980, minZ: 9820, maxZ: 13220, kindBias: 'townhouse' },
  { minX: 760, maxX: 1280, minZ: 9780, maxZ: 10800, kindBias: 'townhouse' },
];

/**
 * Generates dense 1st, 2nd, and 3rd-row neighborhood houses around roads and town blocks
 * using spatial grid hashing so ~1500+ surrounding buildings (apartments, townhouses, sanheyuan,
 * shophouses) resolve cleanly with zero overlap against roads, water, Hwy 61, schools, or streams.
 */
export function resolveDenseNeighborhoodBuildings(
  existingFootprints: OccupiedFootprint[] = [],
  maxHouses = 1650
): DenseNeighborhoodBuildingSpec[] {
  const CELL = 32;
  const grid = new Map<string, OccupiedFootprint[]>();

  const insertGrid = (fp: OccupiedFootprint) => {
    const gx0 = Math.floor((fp.x - fp.w / 2 - 2) / CELL);
    const gx1 = Math.floor((fp.x + fp.w / 2 + 2) / CELL);
    const gz0 = Math.floor((fp.z - fp.d / 2 - 2) / CELL);
    const gz1 = Math.floor((fp.z + fp.d / 2 + 2) / CELL);
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const key = `${gx},${gz}`;
        let list = grid.get(key);
        if (!list) {
          list = [];
          grid.set(key, list);
        }
        list.push(fp);
      }
    }
  };

  for (const f of existingFootprints) insertGrid(f);

  const hasOverlapInGrid = (hx: number, hz: number, hw: number, hd: number): boolean => {
    const x0 = hx - hw / 2 - 1.3;
    const x1 = hx + hw / 2 + 1.3;
    const z0 = hz - hd / 2 - 1.3;
    const z1 = hz + hd / 2 + 1.3;
    const gx0 = Math.floor(x0 / CELL);
    const gx1 = Math.floor(x1 / CELL);
    const gz0 = Math.floor(z0 / CELL);
    const gz1 = Math.floor(z1 / CELL);
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const list = grid.get(`${gx},${gz}`);
        if (!list) continue;
        for (const fp of list) {
          if (x1 > fp.x - fp.w / 2 && x0 < fp.x + fp.w / 2 && z1 > fp.z - fp.d / 2 && z0 < fp.z + fp.d / 2) {
            return true;
          }
        }
      }
    }
    return false;
  };

  const canPlace = (hx: number, hz: number, hw: number, hd: number): boolean => {
    const x0 = hx - hw / 2 - 1.0;
    const x1 = hx + hw / 2 + 1.0;
    const z0 = hz - hd / 2 - 1.0;
    const z1 = hz + hd / 2 + 1.0;

    if (
      isWaterPure(hx, hz) ||
      isWaterPure(x0, z0) ||
      isWaterPure(x1, z1) ||
      isWaterPure(x0, z1) ||
      isWaterPure(x1, z0)
    ) {
      return false;
    }
    // Keep Longgong Creek & starter spawn zone completely open
    if (z1 > -88 && z0 < -12 && x0 < 2480) return false;
    if (Math.hypot(hx - -96, hz - 12) < 22) return false;
    // Keep Hwy 61 corridor & interchange ramps clear
    if (x1 > HWY61_X - 30 && x0 < HWY61_X + 30) return false;
    for (const conn of HWY61_CONNECTORS) {
      const ch = conn.width / 2 + 1.4;
      if (conn.axis === 'ns') {
        if (x1 > conn.coord - ch && x0 < conn.coord + ch && z1 > conn.min - 2 && z0 < conn.max + 2) return false;
      } else {
        if (z1 > conn.coord - ch && z0 < conn.coord + ch && x1 > conn.min - 2 && x0 < conn.max + 2) return false;
      }
    }
    // Keep salt fields open
    if (hx >= 555 && hx <= 845 && hz >= -705 && hz <= -505) return false;
    if (hx >= -1820 && hx <= -1620 && hz >= 12915 && hz <= 13085) return false;
    // Keep streams clear
    for (const st of BUDAI_SMALL_STREAMS) {
      if (x1 > st.minX - 4 && x0 < st.maxX + 4 && z1 > st.minZ - 4 && z0 < st.maxZ + 4) return false;
    }

    for (const span of ROAD_SPANS) {
      const roadHalf = span.width / 2 + 1.4;
      if (span.axis === 'ns') {
        if (x1 > span.coord - roadHalf && x0 < span.coord + roadHalf && z1 > span.min - 4 && z0 < span.max + 4) {
          return false;
        }
      } else {
        if (z1 > span.coord - roadHalf && z0 < span.coord + roadHalf && x1 > span.min - 4 && x0 < span.max + 4) {
          return false;
        }
      }
    }

    for (const sc of BUDAI_SCHOOL_CAMPUSES) {
      if (x1 > sc.x - sc.w / 2 - 6 && x0 < sc.x + sc.w / 2 + 6 && z1 > sc.z - sc.d / 2 - 6 && z0 < sc.z + sc.d / 2 + 6) {
        return false;
      }
    }
    for (const lm of BUDAI_LANDMARKS) {
      if (Math.hypot(hx - lm.x, hz - lm.z) < 21) return false;
    }
    for (const [px, pz, pw, pd] of BUDAI_FISHPONDS) {
      if (x1 > px - pw / 2 - 4 && x0 < px + pw / 2 + 4 && z1 > pz - pd / 2 - 4 && z0 < pz + pd / 2 + 4) {
        return false;
      }
    }
    for (const [px, pz, pw, pd] of BUDAI_PADDY_FIELDS) {
      if (x1 > px - pw / 2 - 4 && x0 < px + pw / 2 + 4 && z1 > pz - pd / 2 - 4 && z0 < pz + pd / 2 + 4) {
        return false;
      }
    }
    if (hasOverlapInGrid(hx, hz, hw, hd)) return false;
    return true;
  };

  const placed: DenseNeighborhoodBuildingSpec[] = [];
  let idx = 0;

  const pickKind = (hz: number, bias: RoadEdgeHouseKind): RoadEdgeHouseKind => {
    if (hz > 8300) {
      // Beimen district: predominantly 透天厝 (townhouse) & traditional 三合院 (sanheyuan)
      if (idx % 5 === 1 || idx % 5 === 3) return 'sanheyuan';
      if (idx % 7 === 0) return 'gable';
      return 'townhouse';
    }
    if (bias === 'apartment') return 'apartment';
    if (bias === 'shophouse') {
      if (idx % 4 === 1) return 'apartment';
      if (idx % 9 === 0) return 'shed';
      if (idx % 5 === 2) return 'townhouse';
      return idx % 6 === 3 ? 'gable' : 'shophouse';
    }
    if (idx % 8 === 0) return 'shed';
    if (idx % 6 === 2) return 'sanheyuan';
    if (idx % 4 === 1) return 'townhouse';
    return idx % 3 === 0 ? 'shophouse' : 'gable';
  };

  const tryAdd = (hx: number, hz: number, hwBase: number, hdBase: number, bias: RoadEdgeHouseKind, rotY: number) => {
    if (placed.length >= maxHouses) return;
    const kind = pickKind(hz, bias);
    const hw = kind === 'sanheyuan' ? 16.8 : kind === 'apartment' ? Math.max(hwBase, 13.6) : hwBase;
    const hd = kind === 'sanheyuan' ? 13.8 : kind === 'apartment' ? Math.max(hdBase, 12.2) : hdBase;

    if (!canPlace(hx, hz, hw, hd)) return;

    const storyRoll = idx % 5;
    const h =
      kind === 'apartment'
        ? 15.0 + (idx % 3) * 1.9
        : kind === 'townhouse'
          ? 10.6 + (idx % 3) * 1.4
          : kind === 'sanheyuan'
            ? 5.8
            : kind === 'shophouse'
              ? storyRoll === 0
                ? 13.2
                : storyRoll <= 2
                  ? 10.4
                  : 8.4
              : kind === 'shed'
                ? 5.6 + (idx % 2) * 1.4
                : 6.4 + (idx % 3) * 1.4;

    placed.push({
      x: hx,
      z: hz,
      w: hw,
      d: hd,
      h,
      kind,
      rotY,
      styleIdx: idx % 8,
      tierRank: idx < 560 ? 0 : idx < 1100 ? 1 : 2,
    });
    insertGrid({ x: hx, z: hz, w: hw, d: hd });
    idx++;
  };

  // Pass 1: Dense multi-row roadside ribbons (Row 1..4 behind roads)
  for (const span of ROAD_SPANS) {
    if (placed.length >= maxHouses) break;
    const step = 14.0;
    for (const row of [0, 1, 2, 3]) {
      const lotFront = 11.2 + (row % 2) * 1.6;
      const lotDepth = 9.8 + (row % 2) * 1.2;
      const offset = span.width / 2 + 2.8 + lotDepth / 2 + row * 15.0;

      for (let pos = span.min + 10; pos <= span.max - 10; pos += step) {
        if (placed.length >= maxHouses) break;
        for (const sideSign of [-1, 1] as const) {
          if (placed.length >= maxHouses) break;
          const hx = span.axis === 'ns' ? span.coord + sideSign * offset : pos;
          const hz = span.axis === 'ns' ? pos : span.coord + sideSign * offset;
          const hw = span.axis === 'ns' ? lotDepth : lotFront;
          const hd = span.axis === 'ns' ? lotFront : lotDepth;

          let bias: RoadEdgeHouseKind | null = null;
          for (const zc of EXPANDED_NEIGHBORHOOD_ZONES) {
            if (hx >= zc.minX && hx <= zc.maxX && hz >= zc.minZ && hz <= zc.maxZ) {
              bias = zc.kindBias ?? 'gable';
              break;
            }
          }
          if (!bias && row === 0 && (pos / step) % 2 < 1) {
            bias = hz > 8300 ? 'townhouse' : 'gable';
          }
          if (!bias) continue;

          const rotY =
            span.axis === 'ns'
              ? sideSign < 0
                ? Math.PI / 2
                : -Math.PI / 2
              : sideSign < 0
                ? 0
                : Math.PI;
          tryAdd(hx, hz, hw, hd, bias, rotY);
        }
      }
    }
  }

  // Pass 2: Inner-block neighborhood grid fill inside dense downtown, Guogou, Haomeili & Beimen blocks
  const blockFillZones: Array<{ minX: number; maxX: number; minZ: number; maxZ: number; stepX: number; stepZ: number; bias: RoadEdgeHouseKind }> = [
    { minX: -50, maxX: 1030, minZ: 34, maxZ: 465, stepX: 16.5, stepZ: 16.5, bias: 'shophouse' },
    { minX: 16, maxX: 1020, minZ: -220, maxZ: -115, stepX: 17, stepZ: 17, bias: 'apartment' },
    { minX: 380, maxX: 1030, minZ: 34, maxZ: 460, stepX: 18, stepZ: 18, bias: 'apartment' },
    { minX: 920, maxX: 1540, minZ: -4240, maxZ: -3800, stepX: 18, stepZ: 18, bias: 'shophouse' },
    { minX: 540, maxX: 1030, minZ: -700, maxZ: -310, stepX: 19, stepZ: 19, bias: 'gable' },
    { minX: 80, maxX: 440, minZ: 1020, maxZ: 3240, stepX: 22, stepZ: 22, bias: 'gable' },
    { minX: -1650, maxX: -1220, minZ: 4280, maxZ: 4540, stepX: 18, stepZ: 18, bias: 'gable' },
    { minX: 2040, maxX: 2340, minZ: -640, maxZ: 160, stepX: 21, stepZ: 21, bias: 'gable' },
    { minX: -1680, maxX: -1080, minZ: 9920, maxZ: 13100, stepX: 22, stepZ: 22, bias: 'townhouse' },
    { minX: 820, maxX: 1220, minZ: 9880, maxZ: 10680, stepX: 22, stepZ: 22, bias: 'townhouse' },
  ];
  for (const bz of blockFillZones) {
    if (placed.length >= maxHouses) break;
    for (let x = bz.minX; x <= bz.maxX; x += bz.stepX) {
      if (placed.length >= maxHouses) break;
      for (let z = bz.minZ; z <= bz.maxZ; z += bz.stepZ) {
        if (placed.length >= maxHouses) break;
        const w = 10.6 + (idx % 3) * 1.1;
        const d = 10.0 + ((idx + 1) % 3) * 1.1;
        const rotY = ((idx % 4) * Math.PI) / 2;
        tryAdd(x, z, w, d, bz.bias, rotY);
      }
    }
  }

  return placed;
}

export type TaiwanStreetCarBrand = 'toyota_altis' | 'toyota_camry' | 'nissan_sentra' | 'nissan_teana' | 'nissan_tiida';

export interface TaiwanStreetCarVariant {
  id: TaiwanStreetCarBrand;
  year: number;
  name: string;
  vehicleKind: VehicleKind;
  bodyStyle: 'sedan' | 'hatchback';
  defaultColors: number[];
}

export const TAIWAN_STREET_CAR_VARIANTS: TaiwanStreetCarVariant[] = [
  { id: 'toyota_altis', year: 2006, name: '2006 Toyota Altis 1.8', vehicleKind: 'sedan', bodyStyle: 'sedan', defaultColors: [0xe2e8f0, 0x94a3b8, 0xf8fafc, 0x1e293b] },
  { id: 'toyota_altis', year: 2014, name: '2014 Toyota Altis 尊爵', vehicleKind: 'sedan', bodyStyle: 'sedan', defaultColors: [0xf8fafc, 0xcbd5e1, 0x334155, 0xf59e0b] },
  { id: 'toyota_altis', year: 2021, name: '2021 Toyota Altis Hybrid', vehicleKind: 'sedan', bodyStyle: 'sedan', defaultColors: [0xf1f5f9, 0x0f172a, 0x991b1b, 0x64748b] },
  { id: 'toyota_camry', year: 2008, name: '2008 Toyota Camry 2.4', vehicleKind: 'sedan', bodyStyle: 'sedan', defaultColors: [0x111827, 0xe2e8f0, 0xd6d3d1] },
  { id: 'toyota_camry', year: 2015, name: '2015 Toyota Camry 2.5', vehicleKind: 'sedan', bodyStyle: 'sedan', defaultColors: [0xf8fafc, 0x0f172a, 0x475569] },
  { id: 'toyota_camry', year: 2020, name: '2020 Toyota Camry 旗艦版', vehicleKind: 'sports', bodyStyle: 'sedan', defaultColors: [0x090d16, 0xf1f5f9, 0x7f1d1d] },
  { id: 'nissan_sentra', year: 2007, name: '2007 Nissan Sentra M1', vehicleKind: 'sedan', bodyStyle: 'sedan', defaultColors: [0xcbd5e1, 0x334155, 0xfef3c7] },
  { id: 'nissan_sentra', year: 2015, name: '2015 Nissan Super Sentra', vehicleKind: 'sedan', bodyStyle: 'sedan', defaultColors: [0xf8fafc, 0x94a3b8, 0x78350f] },
  { id: 'nissan_sentra', year: 2021, name: '2021 Nissan All-New Sentra', vehicleKind: 'sports', bodyStyle: 'sedan', defaultColors: [0xf1f5f9, 0xea580c, 0x1e293b] },
  { id: 'nissan_teana', year: 2006, name: '2006 Nissan Teana 2.3', vehicleKind: 'sedan', bodyStyle: 'sedan', defaultColors: [0x1e293b, 0xd6d3d1, 0x451a03] },
  { id: 'nissan_teana', year: 2011, name: '2011 Nissan Teana 2.5 XV', vehicleKind: 'sedan', bodyStyle: 'sedan', defaultColors: [0x0f172a, 0xe2e8f0, 0x581c87] },
  { id: 'nissan_tiida', year: 2009, name: '2009 Nissan Tiida 5D', vehicleKind: 'sedan', bodyStyle: 'hatchback', defaultColors: [0x94a3b8, 0x0284c7, 0xf8fafc, 0xbe123c] },
  { id: 'nissan_tiida', year: 2016, name: '2016 Nissan Big Tiida 5D', vehicleKind: 'sedan', bodyStyle: 'hatchback', defaultColors: [0xe2e8f0, 0xdc2626, 0x38bdf8, 0x1e293b] },
];

export interface MultiplayerSessionState {
  mode: 'singleplayer' | 'multiplayer';
  connected: boolean;
  room: string;
}

export function createInitialMultiplayerState(): MultiplayerSessionState {
  return {
    mode: 'singleplayer',
    connected: false,
    room: '',
  };
}

export function sanitizeRoomCode(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20).toLowerCase();
  return cleaned || `budai-${Math.random().toString(36).slice(2, 6)}`;
}

export function transitionToRoomConnected(roomInput: string): MultiplayerSessionState {
  return {
    mode: 'multiplayer',
    connected: true,
    room: sanitizeRoomCode(roomInput),
  };
}

export function transitionBackToSingleplayer(): MultiplayerSessionState {
  return {
    mode: 'singleplayer',
    connected: false,
    room: '',
  };
}
