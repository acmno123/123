import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMapView,
  MapMouseEvent,
  Pin,
  useAdvancedMarkerRef,
  useMap,
} from '@vis.gl/react-google-maps';
import {
  Compass,
  ExternalLink,
  Globe,
  GraduationCap,
  Layers,
  Loader2,
  MapPin,
  Navigation,
  Search,
  X,
} from 'lucide-react';
import {
  BUDAI_BUILDING_FOOTPRINTS,
  BUDAI_FISHPONDS,
  BUDAI_GRASSLANDS,
  BUDAI_LANDMARKS,
  BUDAI_PADDY_FIELDS,
  BUDAI_SCHOOL_CAMPUSES,
  BUDAI_SMALL_STREAMS,
  HWY61_CONNECTORS,
  HWY61_INTERCHANGES,
  HWY61_RAMPS,
  HWY61_X,
  ROAD_AVENUES_X,
  ROAD_SPANS,
  ROAD_STREETS_Z,
  WORLD_BOUNDS,
} from '../game/budaiWorld';
import { getFourLaneMedianSegments, HWY61_RAMP_OFFSET } from '../game/worldLayout';
import { LandmarkDef, MinimapBlip, MissionState, StoryState } from '../types/game';

interface BudaiFullMapModalProps {
  playerX: number;
  playerZ: number;
  playerYaw?: number;
  gpsTarget: { x: number; z: number; name: string } | null;
  blips?: MinimapBlip[];
  mission?: MissionState;
  story?: StoryState;
  onSetGps: (x: number, z: number, name: string) => void;
  onFastTravel: (x: number, z: number, name: string) => void;
  onClearGps: () => void;
  onClose: () => void;
  worldClock?: string;
  weatherLabel?: string;
}

const GOOGLE_MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) || '';

// Real-world anchor: Budai Fish Market (-68, -7) <-> (23.3775 N, 120.1558 E)
const ANCHOR_WORLD_X = -68;
const ANCHOR_WORLD_Z = -7;
const ANCHOR_LAT = 23.3775;
const ANCHOR_LNG = 120.1558;
const METERS_PER_DEG_LAT = 110750;
const METERS_PER_DEG_LNG = 102150;

function worldToLatLng(wx: number, wz: number): { lat: number; lng: number } {
  return {
    lat: ANCHOR_LAT - (wz - ANCHOR_WORLD_Z) / METERS_PER_DEG_LAT,
    lng: ANCHOR_LNG + (wx - ANCHOR_WORLD_X) / METERS_PER_DEG_LNG,
  };
}

function latLngToWorld(lat: number, lng: number): { x: number; z: number } {
  const rawX = ANCHOR_WORLD_X + (lng - ANCHOR_LNG) * METERS_PER_DEG_LNG;
  const rawZ = ANCHOR_WORLD_Z - (lat - ANCHOR_LAT) * METERS_PER_DEG_LAT;
  return {
    x: Math.round(Math.max(WORLD_BOUNDS.minX + 40, Math.min(WORLD_BOUNDS.maxX - 40, rawX))),
    z: Math.round(Math.max(WORLD_BOUNDS.minZ + 40, Math.min(WORLD_BOUNDS.maxZ - 40, rawZ))),
  };
}

interface NavPoint {
  x: number;
  z: number;
}

function nearestValue(val: number, list: number[]): number {
  let best = list[0];
  let bestD = Math.abs(val - best);
  for (const item of list) {
    const d = Math.abs(val - item);
    if (d < bestD) {
      best = item;
      bestD = d;
    }
  }
  return best;
}

function computeNavigationRoute(
  px: number,
  pz: number,
  tx: number,
  tz: number
): { waypoints: NavPoint[]; distanceMeters: number; instruction: string } {
  const pts: NavPoint[] = [{ x: px, z: pz }];
  const dz = tz - pz;
  const dx = tx - px;
  const straightDist = Math.hypot(dx, dz);

  if (straightDist < 120) {
    pts.push({ x: tx, z: tz });
    return {
      waypoints: pts,
      distanceMeters: Math.round(straightDist),
      instruction: `前方約 ${Math.round(straightDist)}m 抵達目的地`,
    };
  }

  // Long-distance north/south travel -> route via Hwy 61 / Tai-17 interchange connectors
  if (Math.abs(dz) > 750) {
    let entryInter = HWY61_INTERCHANGES[0];
    let exitInter = HWY61_INTERCHANGES[0];
    let bestEntryD = Infinity;
    let bestExitD = Infinity;
    const entryRampX = px < HWY61_X ? HWY61_X - HWY61_RAMP_OFFSET : HWY61_X + HWY61_RAMP_OFFSET;
    const exitRampX = tx < HWY61_X ? HWY61_X - HWY61_RAMP_OFFSET : HWY61_X + HWY61_RAMP_OFFSET;
    for (const ic of HWY61_INTERCHANGES) {
      const de = Math.hypot(px - entryRampX, pz - ic.zCross);
      if (de < bestEntryD) {
        bestEntryD = de;
        entryInter = ic;
      }
      const dxit = Math.hypot(tx - exitRampX, tz - ic.zCross);
      if (dxit < bestExitD) {
        bestExitD = dxit;
        exitInter = ic;
      }
    }

    const useHwy61 = entryInter.zCross !== exitInter.zCross && straightDist > 1100;
    const corridorX = useHwy61 ? HWY61_X : 1056;
    const corridorLabel = useHwy61 ? '台61線西濱快速道路' : '台17線四線道';

    if (useHwy61) {
      pts.push({ x: entryRampX, z: entryInter.zCross });
      pts.push({ x: corridorX, z: entryInter.zCross });
      pts.push({ x: corridorX, z: exitInter.zCross });
      pts.push({ x: exitRampX, z: exitInter.zCross });
    } else {
      const entryZ = nearestValue(pz, ROAD_STREETS_Z);
      const exitZ = nearestValue(tz, ROAD_STREETS_Z);
      pts.push({ x: px, z: entryZ });
      pts.push({ x: corridorX, z: entryZ });
      pts.push({ x: corridorX, z: exitZ });
    }
    pts.push({ x: tx, z: tz });

    let totalLen = 0;
    for (let i = 1; i < pts.length; i++) {
      totalLen += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    }
    const nsDir = dz > 0 ? '南下' : '北上';
    return {
      waypoints: pts,
      distanceMeters: Math.round(totalLen),
      instruction: `沿${corridorLabel}${nsDir}，預估路程 ${(totalLen / 1000).toFixed(2)} km`,
    };
  }

  // Urban / local road-aligned L-turn guidance
  const roadX = nearestValue(px, ROAD_AVENUES_X);
  const roadZ = nearestValue(tz, ROAD_STREETS_Z);
  if (Math.abs(px - roadX) < 350 && Math.abs(tz - roadZ) < 350) {
    pts.push({ x: roadX, z: pz });
    pts.push({ x: roadX, z: roadZ });
  } else {
    pts.push({ x: tx, z: pz });
  }
  pts.push({ x: tx, z: tz });

  let totalLen = 0;
  for (let i = 1; i < pts.length; i++) {
    totalLen += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
  }
  const dirLabel =
    Math.abs(dx) > Math.abs(dz)
      ? dx > 0
        ? '向東行駛'
        : '向西行駛'
      : dz > 0
        ? '向南行駛'
        : '向北行駛';
  return {
    waypoints: pts,
    distanceMeters: Math.round(totalLen),
    instruction: `依路口導引${dirLabel}約 ${Math.round(totalLen)}m`,
  };
}

interface GoogleRouteOverlayProps {
  waypoints: NavPoint[];
  color: string;
}

const GoogleRouteOverlay: React.FC<GoogleRouteOverlayProps> = ({ waypoints, color }) => {
  const map = useMap();

  useEffect(() => {
    if (!map || waypoints.length < 2 || typeof google === 'undefined' || !google.maps?.Polyline) {
      return;
    }
    const path = waypoints.map((wp) => worldToLatLng(wp.x, wp.z));
    const poly = new google.maps.Polyline({
      path,
      geodesic: true,
      strokeColor: color,
      strokeOpacity: 0.92,
      strokeWeight: 4,
      icons: [
        {
          icon: {
            path: google.maps.SymbolPath.FORWARD_CLOSED_ARROW,
            scale: 3,
            strokeColor: '#ffffff',
            fillColor: color,
            fillOpacity: 1,
          },
          offset: '35%',
          repeat: '110px',
        },
      ],
    });
    poly.setMap(map);
    return () => {
      poly.setMap(null);
    };
  }, [map, waypoints, color]);

  return null;
};

interface GoogleLandmarkMarkerProps {
  landmark: LandmarkDef;
  isSelected: boolean;
  onSelect: () => void;
  onCloseInfo: () => void;
  onSetGps: () => void;
  onFastTravel: () => void;
}

const GoogleLandmarkMarker: React.FC<GoogleLandmarkMarkerProps> = ({
  landmark,
  isSelected,
  onSelect,
  onCloseInfo,
  onSetGps,
  onFastTravel,
}) => {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const pos = worldToLatLng(landmark.x, landmark.z);

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={pos}
        title={landmark.name}
        onClick={onSelect}
      >
        <Pin background={landmark.color} borderColor="#080c14" glyphColor="#ffffff" scale={0.92} />
      </AdvancedMarker>
      {isSelected && marker && (
        <InfoWindow anchor={marker} onCloseClick={onCloseInfo} maxWidth={240}>
          <div className="p-1 text-slate-900">
            <div className="text-xs font-black text-slate-950">{landmark.name}</div>
            <div className="text-[11px] text-slate-600 mb-2">{landmark.subtitle}</div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onSetGps}
                className="px-2 py-1 rounded bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold cursor-pointer"
              >
                設為 GPS
              </button>
              <button
                type="button"
                onClick={onFastTravel}
                className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold cursor-pointer"
              >
                立即傳送
              </button>
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
};

interface GroundingPlace {
  title: string;
  uri: string;
  snippets: string[];
}

interface GroundingWebSource {
  title: string;
  uri: string;
}

const PRESET_MAPS_QUERIES = [
  '布袋觀光魚市美食與海鮮攤位',
  '高跟鞋教堂周邊景點與開放資訊',
  '台南北門南鯤鯓代天府與井仔腳瓦盤鹽田介紹',
  '布袋商港搭船前往澎湖資訊',
  '好美里 3D 彩繪村與洲南鹽場介紹',
];

const PRESET_SEARCH_QUERIES = [
  '嘉義縣布袋鎮 11 所國民中小學特色介紹',
  '嘉義布袋洲南鹽場歷史與文化活動',
  '嘉義縣過溝建德宮火燈夜巡傳統',
  '布袋好美寮自然保護區生態介紹',
];

export const BudaiFullMapModal: React.FC<BudaiFullMapModalProps> = ({
  playerX,
  playerZ,
  playerYaw = 0,
  gpsTarget,
  blips = [],
  mission,
  story,
  onSetGps,
  onFastTravel,
  onClearGps,
  onClose,
  worldClock,
  weatherLabel,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [mapMode, setMapMode] = useState<'google' | 'tactical'>(
    GOOGLE_MAPS_API_KEY ? 'google' : 'tactical'
  );
  const [googleMapType, setGoogleMapType] = useState<'hybrid' | 'roadmap'>('hybrid');
  const [selectedLandmarkId, setSelectedLandmarkId] = useState<string | null>(null);
  const [sideTab, setSideTab] = useState<'landmarks' | 'grounding'>('landmarks');
  const [landmarkFilter, setLandmarkFilter] = useState<'all' | 'schools'>('all');
  const [groundingEngine, setGroundingEngine] = useState<'maps' | 'search'>('maps');
  const [groundingQuery, setGroundingQuery] = useState('布袋觀光魚市美食');
  const [groundingLoading, setGroundingLoading] = useState(false);
  const [groundingError, setGroundingError] = useState<string | null>(null);
  const [groundingResult, setGroundingResult] = useState<{
    mode: 'maps' | 'search';
    text: string;
    places: GroundingPlace[];
    sources: GroundingWebSource[];
  } | null>(null);

  const playerLatLng = worldToLatLng(playerX, playerZ);

  // Active guidance target: custom GPS > active side mission > active main story chapter
  const activeGuidanceTarget = useMemo(() => {
    if (gpsTarget) {
      return { x: gpsTarget.x, z: gpsTarget.z, name: gpsTarget.name, color: '#38bdf8', kind: 'GPS 導航' };
    }
    if (mission?.active) {
      return {
        x: mission.targetX,
        z: mission.targetZ,
        name: mission.title,
        color: '#facc15',
        kind: '進行中支線',
      };
    }
    if (story && !story.completed) {
      return {
        x: story.targetX,
        z: story.targetZ,
        name: story.chapterTitle,
        color: '#f43f5e',
        kind: `主線第 ${story.chapter} 章`,
      };
    }
    return null;
  }, [gpsTarget, mission, story]);

  const navRoute = useMemo(() => {
    if (!activeGuidanceTarget) return null;
    return computeNavigationRoute(playerX, playerZ, activeGuidanceTarget.x, activeGuidanceTarget.z);
  }, [playerX, playerZ, activeGuidanceTarget]);

  const gpsLatLng = activeGuidanceTarget ? worldToLatLng(activeGuidanceTarget.x, activeGuidanceTarget.z) : null;

  const schoolAsLandmarks: LandmarkDef[] = BUDAI_SCHOOL_CAMPUSES.map((sc) => ({
    id: `school-${sc.id}`,
    name: sc.name,
    subtitle: `${sc.shortName} · ${sc.subtitle}`,
    x: sc.x,
    z: sc.z,
    color: sc.accentColor,
  }));

  const runGroundingSearch = async (queryText: string, modeOverride?: 'maps' | 'search') => {
    const q = queryText.trim();
    const activeEngine = modeOverride ?? groundingEngine;
    if (!q || groundingLoading) return;
    setGroundingQuery(q);
    setSideTab('grounding');
    setGroundingLoading(true);
    setGroundingError(null);
    try {
      const endpoint = activeEngine === 'search' ? '/api/search-grounding' : '/api/maps-grounding';
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: q,
          latitude: playerLatLng.lat,
          longitude: playerLatLng.lng,
        }),
      });
      const data = (await resp.json()) as {
        text?: string;
        places?: GroundingPlace[];
        sources?: GroundingWebSource[];
        error?: string;
      };
      if (!resp.ok) {
        throw new Error(data.error || `查詢失敗 (${resp.status})`);
      }
      setGroundingResult({
        mode: activeEngine,
        text: data.text || '',
        places: Array.isArray(data.places) ? data.places : [],
        sources: Array.isArray(data.sources) ? data.sources : [],
      });
    } catch (err: unknown) {
      setGroundingError(
        err instanceof Error
          ? err.message
          : activeEngine === 'search'
            ? '布袋網頁搜尋查詢失敗'
            : 'Google Maps 實景情報查詢失敗'
      );
    } finally {
      setGroundingLoading(false);
    }
  };

  useEffect(() => {
    if (mapMode !== 'tactical') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = 580;
    const H = 760;
    canvas.width = W;
    canvas.height = H;

    const worldW = WORLD_BOUNDS.maxX - WORLD_BOUNDS.minX;
    const worldH = WORLD_BOUNDS.maxZ - WORLD_BOUNDS.minZ;
    const toX = (wx: number) => ((wx - WORLD_BOUNDS.minX) / worldW) * W;
    const toY = (wz: number) => ((wz - WORLD_BOUNDS.minZ) / worldH) * H;

    // Taiwan Strait ocean
    ctx.fillStyle = '#0c3554';
    ctx.fillRect(0, 0, W, H);

    // Eastern rural plain (Budai + Beimen)
    ctx.fillStyle = '#1b2b24';
    ctx.fillRect(toX(2450), toY(-4380), toX(4300) - toX(2450), toY(7400) - toY(-4380));
    ctx.fillRect(toX(2450), toY(8300), toX(4300) - toX(2450), toY(13350) - toY(8300));

    // North Salt Field, Aquaculture & Guogou Plate (x: -140..2450, z: -4380..-80)
    ctx.fillStyle = '#243042';
    ctx.fillRect(toX(-140), toY(-4380), toX(2450) - toX(-140), toY(-80) - toY(-4380));

    // Downtown + South Coastal landmass (x: -140..2450, z: -20..4200)
    ctx.fillRect(toX(-140), toY(-20), toX(2450) - toX(-140), toY(4200) - toY(-20));

    // Haomeili Peninsula & South Corridor down to Bazhang Estuary
    ctx.fillRect(toX(-1760), toY(4200), toX(2450) - toX(-1760), toY(4640) - toY(4200));
    ctx.fillStyle = '#1f3028';
    ctx.fillRect(toX(-1180), toY(4640), toX(2450) - toX(-1180), toY(5360) - toY(4640));
    ctx.fillRect(toX(-140), toY(5360), toX(2450) - toX(-140), toY(7400) - toY(5360));

    // Tainan Beimen Coastal Landmass (z: 8300..13350)
    ctx.fillStyle = '#243042';
    ctx.fillRect(toX(-1840), toY(8300), toX(2450) - toX(-1840), toY(13350) - toY(8300));

    // Outer Sandbar (外傘頂洲南端沙洲)
    ctx.fillStyle = '#9c8c69';
    ctx.fillRect(toX(-2380), toY(-2700), toX(-2120) - toX(-2380), toY(-1500) - toY(-2700));

    // High-Heel Ocean View Park Peninsula
    ctx.fillStyle = '#2b4f3a';
    ctx.fillRect(toX(-940), toY(-340), toX(-140) - toX(-940), toY(-80) - toY(-340));

    // Budai Commercial Port Reclaimed Pier & Breakwaters
    ctx.fillStyle = '#334155';
    ctx.fillRect(toX(-1900), toY(220), toX(-140) - toX(-1900), toY(580) - toY(220));
    ctx.fillRect(toX(-2480), toY(220), toX(-1840) - toX(-2480), toY(250) - toY(220));
    ctx.fillRect(toX(-2480), toY(490), toX(-1840) - toX(-2480), toY(520) - toY(490));

    // Grasslands (草地)
    ctx.fillStyle = '#24472a';
    for (const gr of BUDAI_GRASSLANDS) {
      ctx.fillRect(
        toX(gr.cx - gr.w / 2),
        toY(gr.cz - gr.d / 2),
        Math.max(2, toX(gr.cx + gr.w / 2) - toX(gr.cx - gr.w / 2)),
        Math.max(2, toY(gr.cz + gr.d / 2) - toY(gr.cz - gr.d / 2))
      );
    }

    // Zhounan Salt Field + Jingzijiao Tile-Paved Salt Field + Crystal Church reflecting pool
    ctx.fillStyle = '#38647c';
    ctx.fillRect(toX(480), toY(-740), toX(920) - toX(480), toY(-400) - toY(-740));
    ctx.fillRect(toX(-1800), toY(12930), toX(-1640) - toX(-1800), toY(13070) - toY(12930));
    ctx.fillStyle = '#0ea5e9';
    ctx.fillRect(toX(-1706), toY(12099), toX(-1654) - toX(-1706), toY(12141) - toY(12099));

    // Paddy Fields
    ctx.fillStyle = '#33572a';
    for (const [px, pz, pw, pd] of BUDAI_PADDY_FIELDS) {
      ctx.fillRect(
        toX(px - pw / 2),
        toY(pz - pd / 2),
        toX(px + pw / 2) - toX(px - pw / 2),
        toY(pz + pd / 2) - toY(pz - pd / 2)
      );
    }

    // Aquaculture & Solar Fishponds
    for (const [px, pz, pw, pd, hasSolar] of BUDAI_FISHPONDS) {
      ctx.fillStyle = '#115e59';
      ctx.fillRect(
        toX(px - pw / 2),
        toY(pz - pd / 2),
        toX(px + pw / 2) - toX(px - pw / 2),
        toY(pz + pd / 2) - toY(pz - pd / 2)
      );
      if (hasSolar) {
        ctx.fillStyle = '#1d4ed8';
        ctx.fillRect(
          toX(px - pw * 0.36),
          toY(pz - pd * 0.4),
          toX(px + pw * 0.36) - toX(px - pw * 0.36),
          toY(pz - pd * 0.18) - toY(pz - pd * 0.4)
        );
      }
    }

    // Small Streams & Creeks (小河流)
    ctx.fillStyle = '#0ea5e9';
    for (const st of BUDAI_SMALL_STREAMS) {
      ctx.fillRect(
        toX(st.minX),
        toY(st.minZ),
        Math.max(1.8, toX(st.maxX) - toX(st.minX)),
        Math.max(1.8, toY(st.maxZ) - toY(st.minZ))
      );
    }

    // All 11 Real Budai School Campuses (Pads + Tracks/Courts)
    for (const sc of BUDAI_SCHOOL_CAMPUSES) {
      const sx0 = toX(sc.x - sc.w / 2);
      const sy0 = toY(sc.z - sc.d / 2);
      const sw = Math.max(5, toX(sc.x + sc.w / 2) - sx0);
      const sd = Math.max(5, toY(sc.z + sc.d / 2) - sy0);
      ctx.fillStyle = '#365314';
      ctx.fillRect(sx0, sy0, sw, sd);
      ctx.strokeStyle = sc.accentColor;
      ctx.lineWidth = 1;
      ctx.strokeRect(sx0, sy0, sw, sd);
      if (sc.hasTrack) {
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.ellipse(sx0 + sw / 2, sy0 + sd * 0.62, Math.max(2, sw * 0.25), Math.max(1.5, sd * 0.17), 0, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = '#2563eb';
        ctx.fillRect(sx0 + sw * 0.3, sy0 + sd * 0.54, sw * 0.4, sd * 0.24);
      }
    }

    // Longgong Creek & Haomeiliao Lagoon
    ctx.fillStyle = '#0c3554';
    ctx.fillRect(toX(-940), toY(-80), toX(2450) - toX(-940), toY(-20) - toY(-80));
    ctx.fillRect(toX(-1760), toY(4640), toX(-1180) - toX(-1760), toY(5360) - toY(4640));

    // Haomeiliao Wetland Boardwalk
    ctx.fillStyle = '#78563a';
    ctx.fillRect(toX(-1488), toY(4640), toX(-1472) - toX(-1488), toY(5260) - toY(4640));
    ctx.fillRect(toX(-1600), toY(5112), toX(-1360) - toX(-1600), toY(5128) - toY(5112));

    const line = (x1: number, z1: number, x2: number, z2: number) => {
      ctx.beginPath();
      ctx.moveTo(toX(x1), toY(z1));
      ctx.lineTo(toX(x2), toY(z2));
      ctx.stroke();
    };

    // Real-scale 2-lane & 4-lane Roads from worldLayout
    for (const span of ROAD_SPANS) {
      ctx.strokeStyle = span.lanes === 4 ? '#94a3b8' : '#64748b';
      ctx.lineWidth = span.lanes === 4 ? 3.2 : 1.9;
      if (span.axis === 'ns') {
        line(span.coord, span.min, span.coord, span.max);
      } else {
        line(span.min, span.coord, span.max, span.coord);
      }
    }

    // 4-lane central median strips
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 1.1;
    for (const seg of getFourLaneMedianSegments()) {
      if (seg.axis === 'ns') {
        line(seg.coord, seg.start, seg.coord, seg.end);
      } else {
        line(seg.start, seg.coord, seg.end, seg.coord);
      }
    }

    // Hwy 61 Viaduct (x = 1608) + 20 Single-Lane Ramps + Single-Line Interchange Connectors
    ctx.strokeStyle = '#10b981';
    ctx.lineWidth = 3.8;
    line(HWY61_X, -4420, HWY61_X, 13200);
    ctx.lineWidth = 1.6;
    for (const ramp of HWY61_RAMPS) {
      line(ramp.x, ramp.zGround, ramp.x, ramp.zMergeEnd);
    }
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 1.8;
    for (const conn of HWY61_CONNECTORS) {
      if (conn.axis === 'ns') {
        line(conn.coord, conn.min, conn.coord, conn.max);
      } else {
        line(conn.min, conn.coord, conn.max, conn.coord);
      }
    }

    // Canal Bridges + 五王跨海大橋 + Buxin Bridge
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2.6;
    [-68, 160, 340, 560, 820, 1056, 2180, 3780].forEach((bx) => line(bx, -82, bx, -18));
    ctx.lineWidth = 3.4;
    line(1056, 7390, 1056, 8310);
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 3.4;
    line(-210, -84, -210, -16);

    // Building Footprints
    for (const fp of BUDAI_BUILDING_FOOTPRINTS) {
      const fx = toX(fp.x - fp.w / 2);
      const fy = toY(fp.z - fp.d / 2);
      const fw = Math.max(1.8, toX(fp.x + fp.w / 2) - fx);
      const fd = Math.max(1.8, toY(fp.z + fp.d / 2) - fy);
      ctx.fillStyle = fp.color;
      ctx.fillRect(fx, fy, fw, fd);
    }

    // Live World Entities from blips (Boats, Sea Salvage, Speed Traps, Police, Armed Officers, Spray/Gas, Mission/Story, Teammates)
    for (const b of blips) {
      if (b.type === 'school' || b.type === 'gps') continue;
      const bx = toX(b.x);
      const by = toY(b.z);
      ctx.save();
      ctx.translate(bx, by);
      ctx.fillStyle = b.color;
      ctx.strokeStyle = '#080c14';
      ctx.lineWidth = 1.2;

      if (b.type === 'boat') {
        ctx.beginPath();
        ctx.moveTo(0, -4.5);
        ctx.lineTo(3.2, 2);
        ctx.lineTo(2, 4);
        ctx.lineTo(-2, 4);
        ctx.lineTo(-3.2, 2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (b.type === 'salvage') {
        ctx.beginPath();
        ctx.moveTo(0, -3.5);
        ctx.lineTo(3.5, 0);
        ctx.lineTo(0, 3.5);
        ctx.lineTo(-3.5, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (b.type === 'speedtrap') {
        ctx.fillRect(-3.5, -2, 7, 4);
        ctx.strokeRect(-3.5, -2, 7, 4);
      } else if (b.type === 'spray' || b.type === 'gas') {
        ctx.fillRect(-3.8, -3.8, 7.6, 7.6);
        ctx.strokeRect(-3.8, -3.8, 7.6, 7.6);
      } else if (b.type === 'police') {
        ctx.beginPath();
        ctx.arc(0, 0, 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();
      } else if (b.type === 'officer') {
        ctx.beginPath();
        ctx.moveTo(0, -4.4);
        ctx.lineTo(3.8, 3.4);
        ctx.lineTo(-3.8, 3.4);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();
      } else if (b.type === 'mission') {
        ctx.beginPath();
        ctx.moveTo(0, -5);
        ctx.lineTo(1.7, -1.7);
        ctx.lineTo(5, 0);
        ctx.lineTo(1.7, 1.7);
        ctx.lineTo(0, 5);
        ctx.lineTo(-1.7, 1.7);
        ctx.lineTo(-5, 0);
        ctx.lineTo(-1.7, -1.7);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (b.type === 'story') {
        ctx.beginPath();
        ctx.moveTo(0, -5.5);
        ctx.lineTo(4.8, 0);
        ctx.lineTo(0, 5.5);
        ctx.lineTo(-4.8, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (b.type === 'player') {
        ctx.beginPath();
        ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();
      }
      ctx.restore();
    }

    // District & Road Watermarks
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 11px "Noto Sans TC", sans-serif';
    ctx.fillStyle = 'rgba(186, 230, 253, 0.44)';
    ctx.fillText('臺灣海峽', toX(-1500), toY(-3200));
    ctx.fillText('外傘頂洲南端', toX(-2100), toY(-2100));
    ctx.fillText('臺灣海峽', toX(-1500), toY(2400));

    ctx.fillStyle = 'rgba(226, 232, 240, 0.52)';
    ctx.fillText('過溝聚落', toX(1240), toY(-3750));
    ctx.fillText('布袋市區', toX(320), toY(620));
    ctx.fillText('大寮 / 景山農漁區', toX(2950), toY(-280));
    ctx.fillText('龍江 / 新岑 / 新塭', toX(320), toY(2100));
    ctx.fillText('八掌溪 / 急水溪出海口', toX(100), toY(7850));
    ctx.fillText('臺南市北門區 · 南鯤鯓', toX(-260), toY(11200));

    ctx.font = 'bold 9px "Noto Sans TC", sans-serif';
    ctx.fillStyle = 'rgba(110, 231, 183, 0.86)';
    ctx.fillText('台61線雙側交流道', toX(2180), toY(-2400));
    ctx.fillStyle = 'rgba(248, 250, 252, 0.7)';
    ctx.fillText('台17線 (四線道)', toX(1056), toY(-2600));
    ctx.fillText('五王跨海大橋', toX(1320), toY(7850));
    ctx.fillText('縣道172 (四線道)', toX(2950), toY(240));

    // All 11 School Short Labels
    ctx.textAlign = 'center';
    ctx.font = 'bold 8px "Noto Sans TC", sans-serif';
    ctx.fillStyle = '#fbbf24';
    for (const sc of BUDAI_SCHOOL_CAMPUSES) {
      if (sc.id === 'budai_es' || sc.id === 'budai_jhs' || sc.id === 'buxin_es') continue;
      ctx.fillText(sc.shortName, toX(sc.x), toY(sc.z) - 6);
    }

    // Landmarks + clean staggered labels
    const LABEL_CONFIG: Record<string, { text: string; dx: number; dy: number; align: CanvasTextAlign }> = {
      fish_market: { text: '觀光魚市', dx: 6, dy: -8, align: 'left' },
      high_heel: { text: '高跟鞋教堂', dx: -6, dy: -8, align: 'right' },
      commercial_port: { text: '布袋商港', dx: 0, dy: 12, align: 'center' },
      lighthouse: { text: '防波堤燈塔', dx: 6, dy: 0, align: 'left' },
      zhounan_salt: { text: '洲南鹽場', dx: 7, dy: -6, align: 'left' },
      guogou_temple: { text: '過溝建德宮', dx: 6, dy: 4, align: 'left' },
      xinwen_village: { text: '新塭聚落', dx: 6, dy: 4, align: 'left' },
      guogou_wind: { text: '北岸風電', dx: -6, dy: -4, align: 'right' },
      daliao_village: { text: '大寮振寮', dx: 6, dy: -8, align: 'left' },
      haomeili: { text: '好美里彩繪村', dx: 6, dy: -6, align: 'left' },
      wetland: { text: '好美寮保護區', dx: 6, dy: 6, align: 'left' },
      hwy61: { text: '台61交流道', dx: 7, dy: -8, align: 'left' },
      beimen_nankunshen: { text: '南鯤鯓代天府', dx: 6, dy: 2, align: 'left' },
      beimen_crystal_church: { text: '北門水晶教堂', dx: 6, dy: 0, align: 'left' },
      beimen_jingzijiao_salt: { text: '井仔腳瓦盤鹽田', dx: 6, dy: 0, align: 'left' },
    };

    ctx.font = 'bold 9px "Noto Sans TC", sans-serif';
    for (const lm of BUDAI_LANDMARKS) {
      const lx = toX(lm.x);
      const ly = toY(lm.z);
      ctx.fillStyle = lm.color;
      ctx.beginPath();
      ctx.arc(lx, ly, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#080c14';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      const cfg = LABEL_CONFIG[lm.id];
      if (cfg) {
        ctx.textAlign = cfg.align;
        ctx.fillStyle = '#080c14';
        ctx.fillText(cfg.text, lx + cfg.dx + 1, ly + cfg.dy + 1);
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(cfg.text, lx + cfg.dx, ly + cfg.dy);
      }
    }

    // Navigation Guidance Route Polyline + Directional Chevrons
    if (activeGuidanceTarget && navRoute && navRoute.waypoints.length >= 2) {
      const routeColor = activeGuidanceTarget.color;
      ctx.save();
      ctx.strokeStyle = 'rgba(8, 12, 20, 0.85)';
      ctx.lineWidth = 5.2;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      navRoute.waypoints.forEach((wp, idx) => {
        if (idx === 0) ctx.moveTo(toX(wp.x), toY(wp.z));
        else ctx.lineTo(toX(wp.x), toY(wp.z));
      });
      ctx.stroke();

      ctx.strokeStyle = routeColor;
      ctx.lineWidth = 2.8;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      navRoute.waypoints.forEach((wp, idx) => {
        if (idx === 0) ctx.moveTo(toX(wp.x), toY(wp.z));
        else ctx.lineTo(toX(wp.x), toY(wp.z));
      });
      ctx.stroke();
      ctx.setLineDash([]);

      // Draw directional chevrons along each segment
      for (let i = 1; i < navRoute.waypoints.length; i++) {
        const a = navRoute.waypoints[i - 1];
        const b = navRoute.waypoints[i];
        const ax = toX(a.x);
        const ay = toY(a.z);
        const bx = toX(b.x);
        const by = toY(b.z);
        const segLen = Math.hypot(bx - ax, by - ay);
        if (segLen < 18) continue;
        const ang = Math.atan2(by - ay, bx - ax);
        const mx = (ax + bx) * 0.5;
        const my = (ay + by) * 0.5;
        ctx.save();
        ctx.translate(mx, my);
        ctx.rotate(ang);
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#080c14';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(4.5, 0);
        ctx.lineTo(-3.5, -3.2);
        ctx.lineTo(-1.5, 0);
        ctx.lineTo(-3.5, 3.2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // Target beacon crosshair
      const gx = toX(activeGuidanceTarget.x);
      const gy = toY(activeGuidanceTarget.z);
      ctx.strokeStyle = routeColor;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(gx, gy, 10, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(gx - 14, gy);
      ctx.lineTo(gx + 14, gy);
      ctx.moveTo(gx, gy - 14);
      ctx.lineTo(gx, gy + 14);
      ctx.stroke();
      ctx.restore();
    }

    // Player Directional Arrow Marker
    const px = toX(playerX);
    const py = toY(playerZ);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-playerYaw + Math.PI);
    ctx.fillStyle = '#fde047';
    ctx.strokeStyle = '#080c14';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(5.6, 6);
    ctx.lineTo(0, 2.8);
    ctx.lineTo(-5.6, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Real-World Scale Bar (1000m = 1km)
    const barW = (1000 / worldW) * W;
    ctx.fillStyle = 'rgba(8, 12, 20, 0.84)';
    ctx.fillRect(14, H - 38, Math.max(190, barW + 135), 26);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(22, H - 20, barW, 3);
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'left';
    ctx.fillText('1 km (真實 1:1 · 6.95km × 18.0km)', 22, H - 29);
  }, [mapMode, playerX, playerZ, playerYaw, blips, activeGuidanceTarget, navRoute]);

  const handleSelectLandmark = (lm: LandmarkDef) => {
    onSetGps(lm.x, lm.z, lm.name);
    onClose();
  };

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    const worldW = WORLD_BOUNDS.maxX - WORLD_BOUNDS.minX;
    const worldH = WORLD_BOUNDS.maxZ - WORLD_BOUNDS.minZ;
    const wx = Math.round(
      Math.max(WORLD_BOUNDS.minX + 40, Math.min(WORLD_BOUNDS.maxX - 40, WORLD_BOUNDS.minX + nx * worldW))
    );
    const wz = Math.round(
      Math.max(WORLD_BOUNDS.minZ + 40, Math.min(WORLD_BOUNDS.maxZ - 40, WORLD_BOUNDS.minZ + ny * worldH))
    );
    onSetGps(wx, wz, `自訂標記 (${wx}, ${wz})`);
    onClose();
  };

  const handleGoogleMapClick = (ev: MapMouseEvent) => {
    const latLng = ev.detail.latLng;
    if (!latLng) return;
    const { x, z } = latLngToWorld(latLng.lat, latLng.lng);
    onSetGps(x, z, `實景地圖座標 (${latLng.lat.toFixed(4)}, ${latLng.lng.toFixed(4)})`);
    setSelectedLandmarkId(null);
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#060911]/88 p-3 sm:p-4 pointer-events-auto">
      <div className="w-full max-w-5xl bg-[#0f172a] border border-white/15 rounded-2xl p-4 sm:p-5 shadow-2xl flex flex-col lg:flex-row gap-4 max-h-[94vh] overflow-y-auto">
        <div className="flex-1 flex flex-col items-center">
          <div className="w-full flex flex-wrap items-center justify-between gap-2 mb-2.5">
            <div>
              <div className="text-xs font-bold text-amber-400">
                嘉義縣布袋鎮 ↔ 台南市北門區全圖同步系統 (點擊地圖設 GPS · 真實 1:1 比例 6.95km × 18.0km)
              </div>
              {(worldClock || weatherLabel) && (
                <div className="mt-1 flex items-center gap-2 text-[11px] font-mono-num text-slate-300">
                  {worldClock && <span className="px-1.5 py-0.5 rounded bg-white/5 border border-white/10">{worldClock}</span>}
                  {weatherLabel && <span className="px-1.5 py-0.5 rounded bg-white/5 border border-white/10">{weatherLabel}</span>}
                </div>
              )}
              <h3 className="text-lg font-black text-white">布袋鎮 × 台南北門全實景路網與 GPS 路線導引</h3>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setMapMode('google')}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 border cursor-pointer transition-colors ${
                  mapMode === 'google'
                    ? 'bg-sky-600 border-sky-400 text-white'
                    : 'bg-[#080c14] border-white/15 text-slate-300 hover:text-white'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                <span>Google 實景地圖</span>
              </button>
              <button
                type="button"
                onClick={() => setMapMode('tactical')}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 border cursor-pointer transition-colors ${
                  mapMode === 'tactical'
                    ? 'bg-amber-600 border-amber-400 text-white'
                    : 'bg-[#080c14] border-white/15 text-slate-300 hover:text-white'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>3D 戰術全圖</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="h-8 w-8 rounded-lg bg-[#080c14] border border-white/15 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {activeGuidanceTarget && navRoute && (
            <div className="w-full mb-2 px-3 py-2 rounded-lg bg-[#080c14] border border-sky-400/35 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <Navigation className="w-4 h-4 shrink-0" style={{ color: activeGuidanceTarget.color }} />
                <span className="font-bold text-slate-300">{activeGuidanceTarget.kind}：</span>
                <span className="font-black text-white truncate">{activeGuidanceTarget.name}</span>
              </div>
              <div className="text-sky-300 font-bold font-mono-num">
                {navRoute.instruction}
              </div>
            </div>
          )}

          {mapMode === 'google' ? (
            <div className="w-full flex flex-col gap-2">
              <div className="flex items-center justify-between text-[11px] text-slate-300 px-1">
                <span className="flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-amber-400" />
                  目前位置：{playerLatLng.lat.toFixed(4)}°N, {playerLatLng.lng.toFixed(4)}°E（點擊地圖任意處設 GPS）
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setGoogleMapType('hybrid')}
                    className={`px-2 py-0.5 rounded border text-[11px] font-bold cursor-pointer ${
                      googleMapType === 'hybrid'
                        ? 'bg-emerald-700 border-emerald-400 text-white'
                        : 'bg-[#080c14] border-white/15 text-slate-400'
                    }`}
                  >
                    衛星+街道
                  </button>
                  <button
                    type="button"
                    onClick={() => setGoogleMapType('roadmap')}
                    className={`px-2 py-0.5 rounded border text-[11px] font-bold cursor-pointer ${
                      googleMapType === 'roadmap'
                        ? 'bg-emerald-700 border-emerald-400 text-white'
                        : 'bg-[#080c14] border-white/15 text-slate-400'
                    }`}
                  >
                    街道圖
                  </button>
                </div>
              </div>

              {GOOGLE_MAPS_API_KEY ? (
                <div className="w-full h-[460px] sm:h-[520px] rounded-xl overflow-hidden border border-white/15 bg-[#080c14]">
                  <APIProvider
                    apiKey={GOOGLE_MAPS_API_KEY}
                    language="zh-TW"
                    region="TW"
                    libraries={['marker']}
                  >
                    <GoogleMapView
                      mapId="DEMO_MAP_ID"
                      defaultCenter={playerLatLng}
                      defaultZoom={14}
                      mapTypeId={googleMapType}
                      gestureHandling="greedy"
                      onClick={handleGoogleMapClick}
                      internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                      style={{ width: '100%', height: '100%' }}
                    >
                      {activeGuidanceTarget && navRoute && (
                        <GoogleRouteOverlay waypoints={navRoute.waypoints} color={activeGuidanceTarget.color} />
                      )}

                      {/* Player Live Position Pin */}
                      <AdvancedMarker position={playerLatLng} title="目前玩家位置">
                        <div className="flex items-center justify-center w-6 h-6 rounded-full bg-amber-400 border-2 border-slate-950 shadow-lg">
                          <div className="w-2.5 h-2.5 rounded-full bg-slate-950" />
                        </div>
                      </AdvancedMarker>

                      {/* Active Navigation Destination Pin */}
                      {gpsLatLng && activeGuidanceTarget && (
                        <AdvancedMarker position={gpsLatLng} title={`${activeGuidanceTarget.kind}：${activeGuidanceTarget.name}`}>
                          <Pin background={activeGuidanceTarget.color} borderColor="#082f49" glyphColor="#ffffff" scale={1.1} />
                        </AdvancedMarker>
                      )}

                      {/* Live World Entities: Boats, Salvage, Speed Traps, Police/Officers, Spray, Gas */}
                      {blips
                        .filter((b) =>
                          b.type === 'boat' ||
                          b.type === 'salvage' ||
                          b.type === 'police' ||
                          b.type === 'officer' ||
                          b.type === 'speedtrap' ||
                          b.type === 'spray' ||
                          b.type === 'gas' ||
                          b.type === 'player'
                        )
                        .map((b, idx) => (
                          <AdvancedMarker
                            key={`${b.type}-${idx}`}
                            position={worldToLatLng(b.x, b.z)}
                            title={b.label || b.type}
                          >
                            <div
                              className="w-3 h-3 rounded-sm border border-slate-950 shadow"
                              style={{ backgroundColor: b.color }}
                            />
                          </AdvancedMarker>
                        ))}

                      {/* All Budai Township Landmarks */}
                      {BUDAI_LANDMARKS.map((lm) => (
                        <GoogleLandmarkMarker
                          key={lm.id}
                          landmark={lm}
                          isSelected={selectedLandmarkId === lm.id}
                          onSelect={() => setSelectedLandmarkId(lm.id)}
                          onCloseInfo={() => setSelectedLandmarkId(null)}
                          onSetGps={() => handleSelectLandmark(lm)}
                          onFastTravel={() => {
                            onFastTravel(lm.x, lm.z, lm.name);
                            onClose();
                          }}
                        />
                      ))}

                      {/* All 11 Real Budai School Campus Markers */}
                      {schoolAsLandmarks.map((scLm) => (
                        <GoogleLandmarkMarker
                          key={scLm.id}
                          landmark={scLm}
                          isSelected={selectedLandmarkId === scLm.id}
                          onSelect={() => setSelectedLandmarkId(scLm.id)}
                          onCloseInfo={() => setSelectedLandmarkId(null)}
                          onSetGps={() => handleSelectLandmark(scLm)}
                          onFastTravel={() => {
                            onFastTravel(scLm.x, scLm.z, scLm.name);
                            onClose();
                          }}
                        />
                      ))}
                    </GoogleMapView>
                  </APIProvider>
                </div>
              ) : (
                <div className="w-full h-[460px] rounded-xl border border-amber-400/30 bg-[#080c14] flex flex-col items-center justify-center p-6 text-center gap-2">
                  <Globe className="w-8 h-8 text-amber-400" />
                  <div className="text-sm font-bold text-white">尚未偵測到 Google Maps API 金鑰環境變數</div>
                  <div className="text-xs text-slate-400">
                    請確認環境變數 VITE_GOOGLE_MAPS_API_KEY 已設定，或先使用「3D 戰術全圖」檢視完整布袋鎮路網、草地河流、快艇與導航路線。
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="w-full max-w-[540px] flex flex-col gap-2">
              <div className="rounded-xl overflow-hidden border border-white/15 bg-[#080c14]">
                <canvas
                  ref={canvasRef}
                  onClick={handleCanvasClick}
                  title="點擊地圖任意位置設定 GPS 導航"
                  className="w-full h-auto block cursor-crosshair"
                />
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-slate-300 px-1">
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-[#fde047] inline-block" />玩家</span>
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-[#38bdf8] inline-block" />快艇/海上打撈</span>
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-[#ef4444] inline-block" />警車/警員</span>
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-[#f59e0b] inline-block" />測速門柱</span>
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-[#22c55e] inline-block" />修車廠</span>
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-[#f43f5e] inline-block" />主線</span>
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-[#facc15] inline-block" />支線</span>
              </div>
            </div>
          )}
        </div>

        <div className="w-full lg:w-88 flex flex-col gap-2.5">
          {/* Sidebar Tab Switcher: Landmarks Teleport vs Google Maps Grounding */}
          <div className="grid grid-cols-2 gap-1.5 bg-[#080c14] p-1 rounded-xl border border-white/10">
            <button
              type="button"
              onClick={() => setSideTab('landmarks')}
              className={`py-1.5 px-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                sideTab === 'landmarks'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Navigation className="w-3.5 h-3.5" />
              <span>地標導航傳送</span>
            </button>
            <button
              type="button"
              onClick={() => setSideTab('grounding')}
              className={`py-1.5 px-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                sideTab === 'grounding'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Search className="w-3.5 h-3.5" />
              <span>布袋實景情報</span>
            </button>
          </div>

          {sideTab === 'landmarks' ? (
            <>
              <div className="flex items-center justify-between gap-1.5">
                <button
                  type="button"
                  onClick={() => setLandmarkFilter('all')}
                  className={`flex-1 py-1 px-2 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                    landmarkFilter === 'all'
                      ? 'bg-sky-900/70 border-sky-400 text-sky-100'
                      : 'bg-[#080c14] border-white/10 text-slate-400 hover:text-white'
                  }`}
                >
                  重要地標 ({BUDAI_LANDMARKS.length})
                </button>
                <button
                  type="button"
                  onClick={() => setLandmarkFilter('schools')}
                  className={`flex-1 py-1 px-2 rounded-lg text-[11px] font-bold border flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                    landmarkFilter === 'schools'
                      ? 'bg-amber-600/80 border-amber-300 text-white'
                      : 'bg-[#080c14] border-white/10 text-slate-400 hover:text-white'
                  }`}
                >
                  <GraduationCap className="w-3.5 h-3.5" />
                  <span>全鎮 11 所學校</span>
                </button>
              </div>
              <div className="text-[11px] font-bold text-slate-400 flex items-center gap-1.5">
                <Navigation className="w-3.5 h-3.5 text-sky-400" />
                <span>點選設定 GPS 或直接「傳送」前往校園／地標</span>
              </div>
              <div className="grid grid-cols-1 gap-1.5 max-h-[470px] overflow-y-auto pr-1">
                {(landmarkFilter === 'schools' ? schoolAsLandmarks : BUDAI_LANDMARKS).map((lm) => (
                  <div
                    key={lm.id}
                    className="px-2.5 py-2 rounded-lg bg-[#080c14] border border-white/10 hover:border-sky-400/50 transition-colors flex items-center gap-2"
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectLandmark(lm)}
                      className="flex-1 min-w-0 text-left flex items-center gap-2 cursor-pointer"
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: lm.color }}
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white truncate">{lm.name}</div>
                        <div className="text-[10px] text-slate-400 truncate">{lm.subtitle}</div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onFastTravel(lm.x, lm.z, lm.name);
                        onClose();
                      }}
                      title="快速傳送至此處"
                      className="shrink-0 px-2 py-1 rounded bg-sky-950/70 hover:bg-sky-800/80 border border-sky-400/40 text-sky-200 text-[10px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <Compass className="w-3 h-3" />
                      <span>傳送</span>
                    </button>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="flex flex-col gap-2.5 max-h-[540px] overflow-y-auto pr-1">
              <div className="grid grid-cols-2 gap-1.5 bg-[#080c14] p-1 rounded-lg border border-white/10">
                <button
                  type="button"
                  onClick={() => setGroundingEngine('maps')}
                  className={`py-1 px-2 rounded text-[11px] font-bold cursor-pointer ${
                    groundingEngine === 'maps'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Google Maps 實景
                </button>
                <button
                  type="button"
                  onClick={() => setGroundingEngine('search')}
                  className={`py-1 px-2 rounded text-[11px] font-bold cursor-pointer ${
                    groundingEngine === 'search'
                      ? 'bg-sky-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  布袋深度網頁搜尋
                </button>
              </div>

              <div className="text-[11px] text-slate-300 leading-snug">
                {groundingEngine === 'maps'
                  ? '透過 Google Maps Grounding 即時查詢真實布袋鎮美食、景點與交通資訊：'
                  : '透過 Google Search Grounding 查詢布袋鎮各級學校、漁村文化與在地深度資料：'}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runGroundingSearch(groundingQuery);
                }}
                className="flex items-center gap-1.5"
              >
                <input
                  type="text"
                  value={groundingQuery}
                  onChange={(e) => setGroundingQuery(e.target.value)}
                  placeholder={
                    groundingEngine === 'maps' ? '輸入布袋地點問題...' : '搜尋布袋學校或在地文化...'
                  }
                  className="flex-1 min-w-0 h-9 px-3 rounded-lg bg-[#080c14] border border-white/15 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                />
                <button
                  type="submit"
                  disabled={groundingLoading}
                  className="h-9 px-3 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 text-xs font-black flex items-center gap-1 cursor-pointer shrink-0"
                >
                  {groundingLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Search className="w-3.5 h-3.5" />
                  )}
                  <span>查詢</span>
                </button>
              </form>

              <div className="flex flex-wrap gap-1.5">
                {(groundingEngine === 'maps' ? PRESET_MAPS_QUERIES : PRESET_SEARCH_QUERIES).map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={groundingLoading}
                    onClick={() => void runGroundingSearch(q, groundingEngine)}
                    className="px-2 py-1 rounded-md bg-[#080c14] hover:bg-slate-800 border border-white/12 text-[11px] text-amber-300 cursor-pointer text-left"
                  >
                    {q}
                  </button>
                ))}
              </div>

              {groundingError && (
                <div className="p-2.5 rounded-lg bg-rose-950/70 border border-rose-400/40 text-xs text-rose-200">
                  {groundingError}
                </div>
              )}

              {groundingResult && (
                <div className="flex flex-col gap-2 bg-[#080c14] border border-white/10 rounded-xl p-3">
                  {groundingResult.text && (
                    <p className="text-xs text-slate-200 whitespace-pre-line leading-relaxed">
                      {groundingResult.text}
                    </p>
                  )}

                  {groundingResult.places.length > 0 && (
                    <div className="border-t border-white/10 pt-2 flex flex-col gap-1.5">
                      <div className="text-[11px] font-bold text-amber-400">
                        Google Maps 真實地點來源
                      </div>
                      {groundingResult.places.map((pl, idx) => (
                        <div
                          key={`${pl.uri}-${idx}`}
                          className="p-2 rounded-lg bg-[#0f172a] border border-white/10 flex flex-col gap-1"
                        >
                          <a
                            href={pl.uri}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs font-bold text-sky-300 hover:text-sky-200 flex items-center gap-1"
                          >
                            <span className="truncate">{pl.title}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </a>
                          {pl.snippets.map((sn, si) => (
                            <p key={si} className="text-[11px] text-slate-400 leading-snug">
                              「{sn}」
                            </p>
                          ))}
                        </div>
                      ))}
                    </div>
                  )}

                  {groundingResult.sources.length > 0 && (
                    <div className="border-t border-white/10 pt-2 flex flex-col gap-1.5">
                      <div className="text-[11px] font-bold text-sky-400">
                        Google 搜尋參考網頁來源
                      </div>
                      {groundingResult.sources.map((src, idx) => (
                        <a
                          key={`${src.uri}-${idx}`}
                          href={src.uri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-2 rounded-lg bg-[#0f172a] border border-white/10 text-xs font-bold text-sky-300 hover:text-sky-200 flex items-center justify-between gap-2"
                        >
                          <span className="truncate">{src.title}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {gpsTarget && (
            <button
              type="button"
              onClick={onClearGps}
              className="mt-1 py-2 px-3 rounded-lg bg-rose-950/60 border border-rose-400/40 text-rose-200 text-xs font-bold cursor-pointer"
            >
              清除導航：{gpsTarget.name}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
