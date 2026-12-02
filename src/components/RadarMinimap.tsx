import React, { useEffect, useRef } from 'react';
import {
  BUDAI_BUILDING_FOOTPRINTS,
  BUDAI_FISHPONDS,
  BUDAI_GRASSLANDS,
  BUDAI_LANDMARKS,
  BUDAI_PADDY_FIELDS,
  BUDAI_SCHOOL_CAMPUSES,
  BUDAI_SMALL_STREAMS,
  HWY61_CONNECTORS,
  HWY61_RAMPS,
  HWY61_X,
  ROAD_SPANS,
} from '../game/budaiWorld';
import { getFourLaneMedianSegments } from '../game/worldLayout';
import { MinimapBlip } from '../types/game';

interface RadarMinimapProps {
  playerX: number;
  playerZ: number;
  playerYaw: number;
  camYaw?: number;
  blips: MinimapBlip[];
  size: number;
  health: number;
  armor: number;
  navTarget?: { x: number; z: number; color?: string; label?: string } | null;
  onOpenMap?: () => void;
}

const MEDIAN_SEGMENTS = getFourLaneMedianSegments();

export const RadarMinimap: React.FC<RadarMinimapProps> = ({
  playerX,
  playerZ,
  playerYaw,
  camYaw,
  blips,
  size,
  health,
  armor,
  navTarget,
  onOpenMap,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const r = size / 2;
    const scale = size / 780; // ~780m visible radar diameter at real 1:1 coastal scale

    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.beginPath();
    ctx.arc(r, r, r - 2, 0, Math.PI * 2);
    ctx.clip();

    // Sea base
    ctx.fillStyle = '#0c3554';
    ctx.fillRect(0, 0, size, size);

    const sx = (wx: number) => r + (wx - playerX) * scale;
    const sy = (wz: number) => r + (wz - playerZ) * scale;

    // Eastern rural plain (Budai + Beimen)
    ctx.fillStyle = '#1b2b24';
    ctx.fillRect(sx(2450), sy(-4380), 2200 * scale, 11780 * scale);
    ctx.fillRect(sx(2450), sy(8300), 2200 * scale, 5050 * scale);

    // North Guogou / Salt Plate (x: -140..2450, z: -4380..-80)
    ctx.fillStyle = '#202b3c';
    ctx.fillRect(sx(-140), sy(-4380), 2590 * scale, 4300 * scale);

    // Downtown + South Coastal landmass (x: -140..2450, z: -20..4200)
    ctx.fillRect(sx(-140), sy(-20), 2590 * scale, 4220 * scale);

    // Haomeili Peninsula & Corridor down to Bazhang Estuary
    ctx.fillRect(sx(-1760), sy(4200), 4210 * scale, 440 * scale);
    ctx.fillStyle = '#1f3028';
    ctx.fillRect(sx(-1180), sy(4640), 3630 * scale, 720 * scale);
    ctx.fillRect(sx(-140), sy(5360), 2590 * scale, 2040 * scale);

    // Tainan Beimen Landmass (x: -1840..2450, z: 8300..13350)
    ctx.fillStyle = '#202b3c';
    ctx.fillRect(sx(-1840), sy(8300), 4290 * scale, 5050 * scale);

    // Outer Sandbar (外傘頂洲)
    ctx.fillStyle = '#9c8c69';
    ctx.fillRect(sx(-2380), sy(-2700), 260 * scale, 1200 * scale);

    // High-Heel Ocean View Park Peninsula (x: -940..-140, z: -340..-80)
    ctx.fillStyle = '#264232';
    ctx.fillRect(sx(-940), sy(-340), 800 * scale, 260 * scale);

    // Budai Commercial Port Pier & Breakwaters
    ctx.fillStyle = '#283548';
    ctx.fillRect(sx(-1900), sy(220), 1760 * scale, 360 * scale);
    ctx.fillRect(sx(-2480), sy(220), 640 * scale, 30 * scale);
    ctx.fillRect(sx(-2480), sy(490), 640 * scale, 30 * scale);

    // Coastal Grasslands
    ctx.fillStyle = '#23422a';
    for (const gr of BUDAI_GRASSLANDS) {
      ctx.fillRect(sx(gr.cx - gr.w / 2), sy(gr.cz - gr.d / 2), gr.w * scale, gr.d * scale);
    }

    // Zhounan Salt Field & Jingzijiao Salt Field
    ctx.fillStyle = '#33576b';
    ctx.fillRect(sx(480), sy(-740), 440 * scale, 340 * scale);
    ctx.fillRect(sx(-1800), sy(12930), 160 * scale, 140 * scale);
    // Beimen Crystal Church reflecting pool
    ctx.fillStyle = '#0ea5e9';
    ctx.fillRect(sx(-1706), sy(12099), 52 * scale, 42 * scale);

    // Paddy Fields
    ctx.fillStyle = '#2d4a26';
    for (const [px, pz, pw, pd] of BUDAI_PADDY_FIELDS) {
      ctx.fillRect(sx(px - pw / 2), sy(pz - pd / 2), pw * scale, pd * scale);
    }

    // Aquaculture & Solar Fishponds
    for (const [px, pz, pw, pd, hasSolar] of BUDAI_FISHPONDS) {
      ctx.fillStyle = '#134e4a';
      ctx.fillRect(sx(px - pw / 2), sy(pz - pd / 2), pw * scale, pd * scale);
      if (hasSolar) {
        ctx.fillStyle = '#1e3a8a';
        ctx.fillRect(sx(px - pw * 0.36), sy(pz - pd * 0.4), pw * 0.72 * scale, pd * 0.22 * scale);
      }
    }

    // Small Drainage Streams & Creeks
    ctx.fillStyle = '#0d4a6e';
    for (const st of BUDAI_SMALL_STREAMS) {
      ctx.fillRect(
        sx(st.minX),
        sy(st.minZ),
        Math.max(1.5, (st.maxX - st.minX) * scale),
        Math.max(1.5, (st.maxZ - st.minZ) * scale)
      );
    }

    // All 11 School Campuses + Tracks / Courts
    for (const sc of BUDAI_SCHOOL_CAMPUSES) {
      ctx.fillStyle = '#36532e';
      ctx.fillRect(
        sx(sc.x - sc.w / 2),
        sy(sc.z - sc.d / 2),
        Math.max(4, sc.w * scale),
        Math.max(4, sc.d * scale)
      );
      if (sc.hasTrack) {
        ctx.strokeStyle = '#dc2626';
        ctx.lineWidth = Math.max(1.1, 3.0 * scale);
        ctx.beginPath();
        ctx.ellipse(
          sx(sc.x),
          sy(sc.z + sc.d * 0.14),
          Math.max(2.5, sc.w * 0.24 * scale),
          Math.max(1.5, sc.d * 0.16 * scale),
          0,
          0,
          Math.PI * 2
        );
        ctx.stroke();
      } else {
        ctx.fillStyle = '#1d4ed8';
        ctx.fillRect(
          sx(sc.x - sc.w * 0.2),
          sy(sc.z + sc.d * 0.04),
          Math.max(3, sc.w * 0.4 * scale),
          Math.max(2, sc.d * 0.22 * scale)
        );
      }
    }

    // Longgong Creek & Haomeiliao Lagoon
    ctx.fillStyle = '#0c3554';
    ctx.fillRect(sx(-940), sy(-80), 3390 * scale, 60 * scale);
    ctx.fillRect(sx(-1760), sy(4640), 580 * scale, 720 * scale);

    // Haomeiliao Wetland Wooden Boardwalk
    ctx.fillStyle = '#6b4f35';
    ctx.fillRect(sx(-1488), sy(4640), 16 * scale, 620 * scale);
    ctx.fillRect(sx(-1600), sy(5112), 240 * scale, 16 * scale);

    const drawLine = (x1: number, z1: number, x2: number, z2: number) => {
      ctx.beginPath();
      ctx.moveTo(sx(x1), sy(z1));
      ctx.lineTo(sx(x2), sy(z2));
      ctx.stroke();
    };

    // Real-scale 2-lane & 4-lane Roads from worldLayout
    for (const span of ROAD_SPANS) {
      ctx.strokeStyle = span.lanes === 4 ? '#64748b' : '#475569';
      ctx.lineWidth = Math.max(span.lanes === 4 ? 3.8 : 2.2, span.width * scale);
      if (span.axis === 'ns') {
        drawLine(span.coord, span.min, span.coord, span.max);
      } else {
        drawLine(span.min, span.coord, span.max, span.coord);
      }
    }

    // Raised 4-lane central medians
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = Math.max(1.0, 2.2 * scale);
    for (const seg of MEDIAN_SEGMENTS) {
      if (seg.axis === 'ns') {
        drawLine(seg.coord, seg.start, seg.coord, seg.end);
      } else {
        drawLine(seg.start, seg.coord, seg.end, seg.coord);
      }
    }

    // Crisp 2-lane center dashed lines
    ctx.save();
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.24)';
    ctx.lineWidth = 0.7;
    ctx.setLineDash([3, 3]);
    for (const span of ROAD_SPANS) {
      if (span.lanes === 4) continue;
      if (span.axis === 'ns') {
        drawLine(span.coord, span.min, span.coord, span.max);
      } else {
        drawLine(span.min, span.coord, span.max, span.coord);
      }
    }
    ctx.restore();

    // 台61線 Elevated Expressway (x = 1608) + 20 Single-Lane Ramps + Single-Line Interchange Connectors
    ctx.strokeStyle = '#10b981';
    ctx.lineWidth = Math.max(2.6, 26 * scale);
    drawLine(HWY61_X, -4420, HWY61_X, 13200);
    ctx.lineWidth = Math.max(1.4, 6.6 * scale);
    for (const ramp of HWY61_RAMPS) {
      drawLine(ramp.x, ramp.zGround, ramp.x, ramp.zMergeEnd);
    }
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = Math.max(1.4, 6.6 * scale);
    for (const conn of HWY61_CONNECTORS) {
      if (conn.axis === 'ns') {
        drawLine(conn.coord, conn.min, conn.coord, conn.max);
      } else {
        drawLine(conn.min, conn.coord, conn.max, conn.coord);
      }
    }

    // Canal Bridges + 五王跨海大橋 + 布新橋 highlight
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = Math.max(1.8, 12 * scale);
    [-68, 160, 340, 560, 820, 1056, 2180, 3780].forEach((bx) => drawLine(bx, -82, bx, -18));
    drawLine(1056, 7390, 1056, 8310);
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = Math.max(2.2, 12 * scale);
    drawLine(-210, -84, -210, -16);

    // Building Footprints (clip cheaply to nearby view)
    const viewR = 460;
    for (const fp of BUDAI_BUILDING_FOOTPRINTS) {
      if (Math.abs(fp.x - playerX) > viewR || Math.abs(fp.z - playerZ) > viewR) continue;
      ctx.fillStyle = fp.color;
      ctx.fillRect(
        sx(fp.x - fp.w / 2),
        sy(fp.z - fp.d / 2),
        Math.max(2, fp.w * scale),
        Math.max(2, fp.d * scale)
      );
    }

    // Landmarks
    for (const lm of BUDAI_LANDMARKS) {
      ctx.fillStyle = lm.color;
      ctx.fillRect(sx(lm.x) - 1.8, sy(lm.z) - 1.8, 3.6, 3.6);
    }

    // Active GPS / Mission / Story Navigation Guidance Line
    if (navTarget) {
      const tx = sx(navTarget.x);
      const ty = sy(navTarget.z);
      const navColor = navTarget.color || '#38bdf8';
      ctx.save();
      ctx.strokeStyle = navColor;
      ctx.lineWidth = 2.2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(r, r);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      ctx.setLineDash([]);

      // Edge direction chevron when destination is outside radar radius
      const dx = tx - r;
      const dy = ty - r;
      const dist = Math.hypot(dx, dy);
      if (dist > 14) {
        const edgeD = Math.min(dist, r - 11);
        const ang = Math.atan2(dy, dx);
        const cx = r + Math.cos(ang) * edgeD;
        const cy = r + Math.sin(ang) * edgeD;
        ctx.translate(cx, cy);
        ctx.rotate(ang);
        ctx.fillStyle = navColor;
        ctx.strokeStyle = '#080c14';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(5, 0);
        ctx.lineTo(-4, -3.6);
        ctx.lineTo(-2, 0);
        ctx.lineTo(-4, 3.6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // Camera FOV Cone
    const viewYaw = camYaw !== undefined ? camYaw : playerYaw;
    ctx.save();
    ctx.translate(r, r);
    ctx.rotate(-viewYaw + Math.PI);
    ctx.fillStyle = 'rgba(248, 250, 252, 0.14)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, r * 0.62, -Math.PI / 2 - 0.38, -Math.PI / 2 + 0.38);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Dynamic Blips with Distinct Shapes per Category
    for (const b of blips) {
      const dx = (b.x - playerX) * scale;
      const dy = (b.z - playerZ) * scale;
      const dist = Math.hypot(dx, dy);
      const maxDist = r - 9;
      const clampedDist = Math.min(dist, maxDist);
      const angle = Math.atan2(dy, dx);
      const bx = r + Math.cos(angle) * clampedDist;
      const by = r + Math.sin(angle) * clampedDist;

      ctx.save();
      ctx.translate(bx, by);
      const emph = b.emphasis ? 1.6 : 1;
      ctx.scale(emph, emph);
      ctx.fillStyle = b.color;
      ctx.strokeStyle = '#080c14';
      ctx.lineWidth = 1.4;
      if (dist > maxDist && (b.emphasis || b.type === 'gps' || b.type === 'story')) {
        ctx.save();
        ctx.strokeStyle = b.color;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(0, 0, 7, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      if (b.type === 'story') {
        ctx.beginPath();
        ctx.moveTo(0, -5);
        ctx.lineTo(4.6, 0);
        ctx.lineTo(0, 5);
        ctx.lineTo(-4.6, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (b.type === 'mission') {
        ctx.beginPath();
        ctx.moveTo(0, -5.2);
        ctx.lineTo(1.7, -1.7);
        ctx.lineTo(5.2, 0);
        ctx.lineTo(1.7, 1.7);
        ctx.lineTo(0, 5.2);
        ctx.lineTo(-1.7, 1.7);
        ctx.lineTo(-5.2, 0);
        ctx.lineTo(-1.7, -1.7);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (b.type === 'school') {
        ctx.fillRect(-3.2, -3.2, 6.4, 6.4);
        ctx.strokeRect(-3.2, -3.2, 6.4, 6.4);
      } else if (b.type === 'salt') {
        ctx.beginPath();
        for (let k = 0; k < 6; k++) {
          const ang = (k * Math.PI) / 3;
          const vx = Math.cos(ang) * 4.2;
          const vy = Math.sin(ang) * 4.2;
          if (k === 0) ctx.moveTo(vx, vy);
          else ctx.lineTo(vx, vy);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (b.type === 'spray' || b.type === 'gas' || b.type === 'speedtrap') {
        ctx.fillRect(-3.2, -3.2, 6.4, 6.4);
        ctx.strokeRect(-3.2, -3.2, 6.4, 6.4);
      } else if (b.type === 'boat') {
        ctx.beginPath();
        ctx.moveTo(0, -4.6);
        ctx.lineTo(3.4, 2.2);
        ctx.lineTo(2.4, 4.2);
        ctx.lineTo(-2.4, 4.2);
        ctx.lineTo(-3.4, 2.2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (b.type === 'salvage') {
        ctx.beginPath();
        ctx.moveTo(0, -3.6);
        ctx.lineTo(3.6, 0);
        ctx.lineTo(0, 3.6);
        ctx.lineTo(-3.6, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (b.type === 'officer') {
        ctx.beginPath();
        ctx.moveTo(0, -4.2);
        ctx.lineTo(3.6, 3.4);
        ctx.lineTo(-3.6, 3.4);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.1;
        ctx.stroke();
      } else if (b.type === 'gps') {
        ctx.strokeStyle = b.color;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(0, 0, 5.2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, 2.1, 0, Math.PI * 2);
        ctx.fill();
      } else if (b.type === 'player') {
        ctx.fillStyle = b.color || '#22d3ee';
        ctx.beginPath();
        ctx.moveTo(0, -5.2);
        ctx.lineTo(4.4, 4.2);
        ctx.lineTo(0, 1.8);
        ctx.lineTo(-4.4, 4.2);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      } else if (b.type === 'police') {
        ctx.beginPath();
        ctx.arc(0, 0, 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // Player Arrow
    ctx.save();
    ctx.translate(r, r);
    ctx.rotate(-playerYaw + Math.PI);
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#080c14';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, -6.8);
    ctx.lineTo(5, 5.5);
    ctx.lineTo(0, 2.5);
    ctx.lineTo(-5, 5.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }, [playerX, playerZ, playerYaw, camYaw, blips, size, navTarget]);

  return (
    <div className="relative flex flex-col items-center gap-1.5" style={{ width: size }}>
      <button
        type="button"
        onClick={onOpenMap}
        title="點擊開啟布袋鎮全區地圖"
        className="pointer-events-auto relative rounded-full border-2 border-slate-300/60 hover:border-amber-400 bg-[#0b111c] shadow-lg overflow-hidden cursor-pointer transition-colors"
        style={{ width: size, height: size }}
      >
        <canvas ref={canvasRef} style={{ width: size, height: size }} />
        <div className="absolute top-1 left-1/2 -translate-x-1/2 text-[10px] font-bold tracking-wider text-slate-300 bg-[#080c14]/85 px-1.5 rounded">
          N
        </div>
      </button>

      <div className="w-full grid grid-cols-2 gap-1.5 px-1">
        <div className="h-2 bg-[#0b111c] border border-white/15 rounded-sm overflow-hidden">
          <div
            className="h-full bg-emerald-500 transition-[width] duration-150"
            style={{ width: `${Math.max(0, Math.min(100, health))}%` }}
          />
        </div>
        <div className="h-2 bg-[#0b111c] border border-white/15 rounded-sm overflow-hidden">
          <div
            className="h-full bg-sky-400 transition-[width] duration-150"
            style={{ width: `${Math.max(0, Math.min(100, armor))}%` }}
          />
        </div>
      </div>
    </div>
  );
};
