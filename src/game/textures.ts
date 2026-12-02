import * as THREE from 'three';
import { TimeOfDay } from '../types/game';

function configureColorTexture(
  canvas: HTMLCanvasElement,
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function configureLinearTexture(
  canvas: HTMLCanvasElement,
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function heightFieldToNormalTexture(
  size: number,
  heightFn: (x: number, y: number) => number,
  strength: number,
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.DataTexture {
  const heights = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      heights[y * size + x] = heightFn(x, y);
    }
  }
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (heights[y * size + xp] - heights[y * size + xm]) * strength;
      const dy = (heights[yp * size + x] - heights[ym * size + x]) * strength;
      const nx = -dx;
      const ny = -dy;
      const nz = 1.0;
      const len = Math.hypot(nx, ny, nz);
      const idx = (y * size + x) * 4;
      data[idx] = Math.round(((nx / len) * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round(((ny / len) * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round(((nz / len) * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function hash2D(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

/**
 * Realistic outdoor equirectangular coastal sky/horizon/ocean environment texture
 * so PBR car clearcoats, glass, and water reflect natural Taiwan Strait sky.
 */
export function createCoastalEnvTexture(tod: TimeOfDay): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  if (tod === 'sunset') {
    grad.addColorStop(0.0, '#1e3557');
    grad.addColorStop(0.28, '#4c6588');
    grad.addColorStop(0.45, '#d68362');
    grad.addColorStop(0.50, '#f3b47d');
    grad.addColorStop(0.54, '#3d5163');
    grad.addColorStop(0.75, '#25313d');
    grad.addColorStop(1.0, '#161b22');
  } else if (tod === 'noon') {
    grad.addColorStop(0.0, '#1d5fa3');
    grad.addColorStop(0.28, '#539ee0');
    grad.addColorStop(0.48, '#b9dff7');
    grad.addColorStop(0.51, '#d8eefc');
    grad.addColorStop(0.55, '#2b5e7c');
    grad.addColorStop(0.78, '#36443d');
    grad.addColorStop(1.0, '#22282b');
  } else {
    grad.addColorStop(0.0, '#040814');
    grad.addColorStop(0.32, '#0b1630');
    grad.addColorStop(0.48, '#1a2c4e');
    grad.addColorStop(0.52, '#13213c');
    grad.addColorStop(0.75, '#0c121e');
    grad.addColorStop(1.0, '#06080d');
  }

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  const sunX = tod === 'sunset' ? 90 : tod === 'noon' ? 340 : 140;
  const sunY = tod === 'sunset' ? 118 : tod === 'noon' ? 60 : 82;
  const sunRad = tod === 'sunset' ? 65 : tod === 'noon' ? 55 : 32;
  const sunGlow = ctx.createRadialGradient(sunX, sunY, 2, sunX, sunY, sunRad);
  if (tod === 'sunset') {
    sunGlow.addColorStop(0, 'rgba(255, 244, 214, 0.95)');
    sunGlow.addColorStop(0.25, 'rgba(255, 190, 115, 0.55)');
    sunGlow.addColorStop(1, 'rgba(255, 150, 90, 0)');
  } else if (tod === 'noon') {
    sunGlow.addColorStop(0, 'rgba(255, 255, 245, 0.9)');
    sunGlow.addColorStop(0.3, 'rgba(255, 248, 220, 0.38)');
    sunGlow.addColorStop(1, 'rgba(255, 248, 220, 0)');
  } else {
    sunGlow.addColorStop(0, 'rgba(210, 228, 255, 0.65)');
    sunGlow.addColorStop(0.4, 'rgba(120, 160, 225, 0.2)');
    sunGlow.addColorStop(1, 'rgba(60, 90, 160, 0)');
  }
  ctx.fillStyle = sunGlow;
  ctx.fillRect(0, 0, 512, 256);

  ctx.fillStyle =
    tod === 'night' ? 'rgba(60, 85, 130, 0.12)' : 'rgba(255, 246, 236, 0.14)';
  for (let i = 0; i < 18; i++) {
    const cx = ((i * 69) % 490) + 10;
    const cy = 60 + ((i * 22) % 48);
    const w = 30 + ((i * 15) % 55);
    const h = 5 + ((i * 6) % 7);
    ctx.beginPath();
    ctx.ellipse(cx, cy, w, h, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Tileable tangent-space normal map for Taiwan Strait ocean ripples.
 */
export function createWaterNormalTexture(maxAnisotropy: number): THREE.DataTexture {
  const size = 256;
  const data = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * 2;
      const v = (y / size) * Math.PI * 2;

      const dx =
        Math.cos(u * 3 + v * 2) * 0.22 +
        Math.cos(u * 7 - v * 5) * 0.12 +
        Math.cos(u * 13 + v * 9) * 0.06;
      const dy =
        Math.sin(v * 4 - u * 2) * 0.22 +
        Math.sin(v * 6 + u * 5) * 0.12 +
        Math.sin(v * 11 - u * 8) * 0.06;

      const nx = -dx;
      const ny = -dy;
      const nz = 1.0;
      const len = Math.hypot(nx, ny, nz);

      const idx = (y * size + x) * 4;
      data[idx] = Math.round(((nx / len) * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round(((ny / len) * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round(((nz / len) * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(36, 48);
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Tileable asphalt aggregate normal map so sunlight grazes roads naturally.
 */
export function createAsphaltNormalTexture(maxAnisotropy: number): THREE.DataTexture {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const idx = i * 4;
    const gx = (Math.random() - 0.5) * 0.34;
    const gy = (Math.random() - 0.5) * 0.34;
    const len = Math.hypot(gx, gy, 1);
    data[idx] = Math.round(((gx / len) * 0.5 + 0.5) * 255);
    data[idx + 1] = Math.round(((gy / len) * 0.5 + 0.5) * 255);
    data[idx + 2] = Math.round(((1 / len) * 0.5 + 0.5) * 255);
    data[idx + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 24);
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Linear asphalt roughness map (worn tire tracks slightly smoother than coarse shoulders)
 */
export function createAsphaltRoughnessTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#dcdcdc';
  ctx.fillRect(0, 0, 256, 256);

  // Smooth polished tire-wear lanes
  ctx.fillStyle = '#a8a8a8';
  [34, 78, 158, 202].forEach((tx) => {
    ctx.fillRect(tx, 0, 22, 256);
  });

  // Mineral aggregate roughness jitter
  for (let i = 0; i < 2400; i++) {
    const v = 165 + Math.floor(Math.random() * 65);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  return configureLinearTexture(canvas, maxAnisotropy, 1, 1);
}

/**
 * Tangent-space normal map for poured concrete seawalls, bridge piers & sidewalks
 */
export function createConcreteNormalTexture(
  maxAnisotropy: number,
  repeatX = 12,
  repeatY = 1
): THREE.DataTexture {
  return heightFieldToNormalTexture(
    256,
    (x, y) => {
      const seamX = x % 64 < 2 ? -0.35 : 0;
      const seamY = y % 128 < 2 ? -0.2 : 0;
      const grain = (hash2D(x, y) - 0.5) * 0.16;
      return seamX + seamY + grain;
    },
    1.9,
    maxAnisotropy,
    repeatX,
    repeatY
  );
}

/**
 * Tangent-space normal map for interlocking stone pavers & sidewalks
 */
export function createPaverNormalTexture(
  maxAnisotropy: number,
  repeatX = 10,
  repeatY = 10
): THREE.DataTexture {
  return heightFieldToNormalTexture(
    256,
    (x, y) => {
      const row = Math.floor(y / 16);
      const off = (row % 2) * 16;
      const lx = (x + off) % 32;
      const ly = y % 16;
      const groove = lx < 2 || ly < 2 ? -0.45 : 0.08;
      const micro = (hash2D(x, y) - 0.5) * 0.08;
      return groove + micro;
    },
    2.4,
    maxAnisotropy,
    repeatX,
    repeatY
  );
}

/**
 * Tangent-space normal map for Taiwanese 二丁掛 ceramic exterior wall tiles
 */
export function createTileWallNormalTexture(
  maxAnisotropy: number,
  repeatX = 3,
  repeatY = 2
): THREE.DataTexture {
  return heightFieldToNormalTexture(
    256,
    (x, y) => {
      const row = Math.floor(y / 16);
      const off = (row % 2) * 16;
      const lx = (x + off) % 32;
      const ly = y % 16;
      const mortar = lx < 2 || ly < 2 ? -0.48 : 0.06;
      const ceramic = (hash2D(x, y) - 0.5) * 0.05;
      return mortar + ceramic;
    },
    2.5,
    maxAnisotropy,
    repeatX,
    repeatY
  );
}

/**
 * Tangent-space normal map for Minnan glazed cylindrical terracotta roof tiles (琉璃瓦)
 */
export function createRoofTileNormalTexture(maxAnisotropy: number): THREE.DataTexture {
  return heightFieldToNormalTexture(
    256,
    (x, y) => {
      const rib = Math.sin(((x % 16) / 16) * Math.PI) * 0.45;
      const course = ((y % 24) / 24) * 0.18;
      return rib + course;
    },
    2.6,
    maxAnisotropy,
    5,
    3
  );
}

/**
 * Tangent-space normal map for coastal boardwalk planks & timber grain
 */
export function createWoodNormalTexture(
  maxAnisotropy: number,
  repeatX = 2,
  repeatY = 24
): THREE.DataTexture {
  return heightFieldToNormalTexture(
    256,
    (x, y) => {
      const gap = y % 16 < 2 ? -0.55 : 0.05;
      const grain = Math.sin(x * 0.28 + Math.sin(y * 0.4) * 2.0) * 0.07;
      return gap + grain;
    },
    2.2,
    maxAnisotropy,
    repeatX,
    repeatY
  );
}

/**
 * Tangent-space normal map for corrugated steel sheets (鐵皮浪板 / 鐵捲門)
 */
export function createCorrugatedNormalTexture(
  maxAnisotropy: number,
  repeatX = 6,
  repeatY = 4
): THREE.DataTexture {
  return heightFieldToNormalTexture(
    128,
    (x) => Math.sin((x / 16) * Math.PI * 2) * 0.42,
    2.5,
    maxAnisotropy,
    repeatX,
    repeatY
  );
}

export function createAsphaltTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#262b34';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle realistic tire-wear tracks in both lanes
  ctx.fillStyle = 'rgba(15, 18, 24, 0.44)';
  ctx.fillRect(68, 0, 40, 512);
  ctx.fillRect(156, 0, 40, 512);
  ctx.fillRect(316, 0, 40, 512);
  ctx.fillRect(404, 0, 40, 512);

  // Mineral aggregate speckle & tar repair seams
  for (let i = 0; i < 3800; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 30 + Math.floor(Math.random() * 28);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    ctx.fillRect(x, y, 2, 2);
  }
  ctx.strokeStyle = 'rgba(13, 15, 19, 0.58)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(45, 90);
  ctx.lineTo(185, 145);
  ctx.moveTo(280, 340);
  ctx.lineTo(445, 375);
  ctx.moveTo(95, 420);
  ctx.lineTo(220, 455);
  ctx.stroke();

  // Crisp white shoulder edge lines & subtle drainage curb shadow
  ctx.fillStyle = 'rgba(15, 23, 42, 0.32)';
  ctx.fillRect(0, 0, 14, 512);
  ctx.fillRect(498, 0, 14, 512);
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(18, 0, 10, 512);
  ctx.fillRect(484, 0, 10, 512);

  // Taiwanese double yellow center line
  ctx.fillStyle = '#facc15';
  ctx.fillRect(244, 0, 8, 512);
  ctx.fillRect(260, 0, 8, 512);

  return configureColorTexture(canvas, maxAnisotropy, 1, 1);
}

/**
 * Weathered Taiwanese concrete road curbstone with yellow/red no-parking accents
 */
export function createCurbTexture(maxAnisotropy: number, accentHex = '#94a3b8'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#8b949e';
  ctx.fillRect(0, 0, 256, 64);

  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, 256, 20);

  for (let i = 0; i < 650; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.12)';
    ctx.fillRect(Math.random() * 256, Math.random() * 64, 2, 2);
  }
  ctx.strokeStyle = 'rgba(15,23,42,0.4)';
  ctx.lineWidth = 3;
  for (let x = 0; x <= 256; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 64);
    ctx.stroke();
  }

  return configureColorTexture(canvas, maxAnisotropy, 12, 1);
}

/**
 * Taiwanese blue-white overhead street nameplate texture
 */
export function createStreetSignTexture(
  roadName: string,
  subText: string,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 112;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#1d4ed8';
  ctx.fillRect(0, 0, 384, 112);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 6;
  ctx.strokeRect(5, 5, 374, 102);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 42px "Noto Sans TC", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(roadName, 192, 44);

  ctx.fillStyle = '#dbeafe';
  ctx.font = 'bold 20px "Chakra Petch", sans-serif';
  ctx.fillText(subText, 192, 84);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Warm red & gold Minnan festival temple lantern texture
 */
export function createTempleLanternTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, '#7f1d1d');
  grad.addColorStop(0.2, '#dc2626');
  grad.addColorStop(0.5, '#ef4444');
  grad.addColorStop(0.8, '#dc2626');
  grad.addColorStop(1, '#7f1d1d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  ctx.strokeStyle = 'rgba(253, 224, 71, 0.65)';
  ctx.lineWidth = 2;
  for (let x = 16; x < 128; x += 24) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 128);
    ctx.stroke();
  }
  ctx.fillStyle = '#fde047';
  ctx.fillRect(0, 0, 128, 12);
  ctx.fillRect(0, 116, 128, 12);

  return configureColorTexture(canvas, maxAnisotropy, 1, 1);
}

/**
 * Multi-lane expressway asphalt texture for 台61線 西濱快速公路
 */
export function createHighwayAsphaltTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#222730';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle paved emergency shoulder band tint
  ctx.fillStyle = '#2a303b';
  ctx.fillRect(0, 0, 34, 512);
  ctx.fillRect(478, 0, 34, 512);

  // 4 tire wear tracks per side (2 main expressway lanes each direction)
  ctx.fillStyle = 'rgba(12, 15, 20, 0.44)';
  [54, 98, 146, 192, 320, 366, 414, 458].forEach((tx) => {
    ctx.fillRect(tx, 0, 22, 512);
  });

  for (let i = 0; i < 3400; i++) {
    const v = 28 + Math.floor(Math.random() * 26);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 4})`;
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }

  // Rumble strip notches along outer road shoulder
  ctx.fillStyle = 'rgba(10, 12, 16, 0.55)';
  for (let y = 0; y < 512; y += 16) {
    ctx.fillRect(18, y, 10, 5);
    ctx.fillRect(484, y, 10, 5);
  }

  // Crisp Taiwan expressway outer white solid shoulder lines (15cm equivalent)
  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(32, 0, 8, 512);
  ctx.fillRect(472, 0, 8, 512);

  // Dashed white lane dividers for 2 expressway lanes each side
  ctx.fillStyle = '#e2e8f0';
  for (let y = 12; y < 512; y += 64) {
    ctx.fillRect(132, y, 6, 30);
    ctx.fillRect(374, y, 6, 30);
  }

  // Concrete Jersey median strip + inner yellow expressway edge lines
  ctx.fillStyle = '#475569';
  ctx.fillRect(243, 0, 26, 512);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(233, 0, 7, 512);
  ctx.fillRect(272, 0, 7, 512);

  return configureColorTexture(canvas, maxAnisotropy, 1, 1);
}

/**
 * 4-lane Taiwanese divided arterial asphalt texture (2 lanes per direction + central median edge lines)
 */
export function createFourLaneAsphaltTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#252b34';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle tire-wear tracks across all 4 lanes
  ctx.fillStyle = 'rgba(11, 15, 20, 0.42)';
  [44, 88, 138, 182, 330, 374, 424, 468].forEach((tx) => {
    ctx.fillRect(tx, 0, 18, 512);
  });

  for (let i = 0; i < 3200; i++) {
    const v = 30 + Math.floor(Math.random() * 24);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 4})`;
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }

  // Outer solid white edge stripes
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(14, 0, 8, 512);
  ctx.fillRect(490, 0, 8, 512);

  // Dashed white lane dividers separating inner & outer lanes on each side
  ctx.fillStyle = '#e2e8f0';
  for (let y = 16; y < 512; y += 64) {
    ctx.fillRect(122, y, 6, 28);
    ctx.fillRect(384, y, 6, 28);
  }

  // Central median curb border apron + Taiwanese yellow inner edge lines
  ctx.fillStyle = '#334155';
  ctx.fillRect(230, 0, 52, 512);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(222, 0, 7, 512);
  ctx.fillRect(283, 0, 7, 512);

  return configureColorTexture(canvas, maxAnisotropy, 1, 1);
}

/**
 * Narrow single-lane ("一條線") highway interchange ramp asphalt texture
 */
export function createSingleLaneRampTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#242a33';
  ctx.fillRect(0, 0, 256, 512);

  // Center tire tracks for 1 lane
  ctx.fillStyle = 'rgba(10, 14, 20, 0.45)';
  ctx.fillRect(72, 0, 26, 512);
  ctx.fillRect(158, 0, 26, 512);

  for (let i = 0; i < 1800; i++) {
    const v = 30 + Math.floor(Math.random() * 24);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 4})`;
    ctx.fillRect(Math.random() * 256, Math.random() * 512, 2, 2);
  }

  // Left solid yellow/white edge line + right solid white edge line
  ctx.fillStyle = '#facc15';
  ctx.fillRect(14, 0, 8, 512);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(234, 0, 8, 512);

  return configureColorTexture(canvas, maxAnisotropy, 1, 1);
}

/**
 * Coastal grass, scrubland & earthen berm texture for rural plains & parks
 */
export function createCoastalTerrainTexture(
  maxAnisotropy: number,
  repeatX = 40,
  repeatY = 40,
  lush = false
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = lush ? '#436638' : '#3a4b35';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 420; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const r = 8 + Math.random() * 24;
    ctx.fillStyle =
      i % 3 === 0
        ? lush
          ? 'rgba(92, 134, 65, 0.22)'
          : 'rgba(84, 98, 62, 0.2)'
        : i % 3 === 1
          ? 'rgba(42, 58, 36, 0.24)'
          : 'rgba(116, 102, 74, 0.14)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  for (let i = 0; i < 2400; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(130,155,95,0.18)' : 'rgba(25,35,22,0.2)';
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 3);
  }

  return configureColorTexture(canvas, maxAnisotropy, repeatX, repeatY);
}

/**
 * Weathered coastal concrete seawall / pier texture with panel joints & lower tidal stain
 */
export function createConcreteSeawallTexture(
  maxAnisotropy: number,
  repeatX = 12,
  repeatY = 1
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#828b96');
  grad.addColorStop(0.62, '#697380');
  grad.addColorStop(1, '#394645'); // Tidal moss/wetline near base
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  for (let i = 0; i < 3600; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.09)';
    ctx.fillRect(Math.random() * 512, Math.random() * 256, 3, 2);
  }

  // Concrete formwork panel seams & tie holes
  ctx.strokeStyle = 'rgba(20, 28, 38, 0.38)';
  ctx.lineWidth = 3;
  for (let x = 0; x <= 512; x += 128) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 256);
    ctx.stroke();
    ctx.fillStyle = 'rgba(20, 28, 38, 0.45)';
    ctx.beginPath();
    ctx.arc(x + 24, 48, 4, 0, Math.PI * 2);
    ctx.arc(x + 104, 48, 4, 0, Math.PI * 2);
    ctx.arc(x + 24, 152, 4, 0, Math.PI * 2);
    ctx.arc(x + 104, 152, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  return configureColorTexture(canvas, maxAnisotropy, repeatX, repeatY);
}

/**
 * Interlocking stone paver texture for High-Heel plaza, temples, and harbor promenade
 */
export function createPlazaPaverTexture(
  maxAnisotropy: number,
  repeatX = 10,
  repeatY = 10
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#b6aea2';
  ctx.fillRect(0, 0, 256, 256);

  const bw = 32;
  const bh = 16;
  for (let row = 0; row < 16; row++) {
    const offset = (row % 2) * (bw / 2);
    for (let col = -1; col < 9; col++) {
      const shade = 168 + ((row * 7 + col * 13) % 24);
      const warm = ((row + col) % 4 === 0) ? 14 : 0;
      ctx.fillStyle = `rgb(${shade + warm}, ${shade}, ${shade - 8})`;
      ctx.fillRect(col * bw + offset + 1, row * bh + 1, bw - 2, bh - 2);
    }
  }

  return configureColorTexture(canvas, maxAnisotropy, repeatX, repeatY);
}

/**
 * Weathered coastal boardwalk timber planks for Haomeiliao & Zhounan walkways
 */
export function createBoardwalkWoodTexture(
  maxAnisotropy: number,
  repeatX = 2,
  repeatY = 24
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#5c3c22';
  ctx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y += 16) {
    const tone = (y / 16) % 3;
    ctx.fillStyle = tone === 0 ? '#8c5d38' : tone === 1 ? '#7c512f' : '#966742';
    ctx.fillRect(0, y + 1, 256, 13);
    // Plank wood grain streaks
    ctx.fillStyle = 'rgba(42, 24, 12, 0.2)';
    ctx.fillRect((y * 13) % 180, y + 5, 70, 2);
    ctx.fillRect((y * 29) % 160, y + 10, 90, 1.5);
  }

  return configureColorTexture(canvas, maxAnisotropy, repeatX, repeatY);
}

/**
 * Taiwanese exterior ceramic brick/mosaic tile wall texture (二丁掛 / 洗石子)
 */
export function createTaiwanWallTileTexture(
  wallHex: number,
  maxAnisotropy: number,
  repeatX = 3,
  repeatY = 2
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const base = new THREE.Color(wallHex);
  const r = Math.round(base.r * 255);
  const g = Math.round(base.g * 255);
  const b = Math.round(base.b * 255);

  ctx.fillStyle = `rgb(${Math.max(0, r - 24)}, ${Math.max(0, g - 24)}, ${Math.max(0, b - 24)})`;
  ctx.fillRect(0, 0, 256, 256);

  const tw = 32;
  const th = 16;
  for (let row = 0; row < 16; row++) {
    const off = (row % 2) * 16;
    for (let col = -1; col < 9; col++) {
      const jitter = ((row * 17 + col * 31) % 16) - 8;
      const cr = Math.max(0, Math.min(255, r + jitter));
      const cg = Math.max(0, Math.min(255, g + jitter));
      const cb = Math.max(0, Math.min(255, b + jitter));
      ctx.fillStyle = `rgb(${cr}, ${cg}, ${cb})`;
      ctx.fillRect(col * tw + off + 1, row * th + 1, tw - 2, th - 2);
    }
  }

  return configureColorTexture(canvas, maxAnisotropy, repeatX, repeatY);
}

/**
 * Minnan Temple glazed terracotta roof tiles (琉璃瓦)
 */
export function createTempleRoofTexture(
  roofHex: number,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const base = new THREE.Color(roofHex);
  const r = Math.round(base.r * 255);
  const g = Math.round(base.g * 255);
  const b = Math.round(base.b * 255);

  ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
  ctx.fillRect(0, 0, 256, 256);

  // Vertical cylindrical tile ribs + horizontal overlap courses
  for (let x = 0; x < 256; x += 16) {
    const gRib = ctx.createLinearGradient(x, 0, x + 16, 0);
    gRib.addColorStop(0, 'rgba(0,0,0,0.28)');
    gRib.addColorStop(0.5, 'rgba(255,235,190,0.24)');
    gRib.addColorStop(1, 'rgba(0,0,0,0.32)');
    ctx.fillStyle = gRib;
    ctx.fillRect(x, 0, 16, 256);
  }
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  for (let y = 0; y < 256; y += 24) {
    ctx.fillRect(0, y, 256, 3);
  }

  return configureColorTexture(canvas, maxAnisotropy, 5, 3);
}

/**
 * Corrugated steel/zinc roof sheets (鐵皮浪板) for fish market, garage, and harbor warehouses
 */
export function createCorrugatedMetalTexture(
  colorHex: number,
  maxAnisotropy: number,
  repeatX = 6,
  repeatY = 4
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const base = new THREE.Color(colorHex);
  ctx.fillStyle = `rgb(${Math.round(base.r * 255)}, ${Math.round(base.g * 255)}, ${Math.round(base.b * 255)})`;
  ctx.fillRect(0, 0, 256, 256);

  for (let x = 0; x < 256; x += 16) {
    const rib = ctx.createLinearGradient(x, 0, x + 16, 0);
    rib.addColorStop(0, 'rgba(0,0,0,0.26)');
    rib.addColorStop(0.45, 'rgba(255,255,255,0.16)');
    rib.addColorStop(1, 'rgba(0,0,0,0.24)');
    ctx.fillStyle = rib;
    ctx.fillRect(x, 0, 16, 256);
  }

  return configureColorTexture(canvas, maxAnisotropy, repeatX, repeatY);
}

/**
 * Photovoltaic solar array cell grid texture for 漁電共生 fishponds
 */
export function createSolarPanelTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0f2557';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = 'rgba(186, 230, 253, 0.55)';
  ctx.lineWidth = 2;
  for (let x = 0; x <= 256; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 256);
    ctx.stroke();
  }
  for (let y = 0; y <= 256; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(147, 197, 253, 0.25)';
  ctx.lineWidth = 1;
  for (let x = 16; x < 256; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 256);
    ctx.stroke();
  }

  return configureColorTexture(canvas, maxAnisotropy, 6, 2);
}

/**
 * Grooved tire tread texture for realistic vehicle wheels
 */
export function createTireTreadTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#181b20';
  ctx.fillRect(0, 0, 128, 128);

  ctx.fillStyle = '#0c0e12';
  for (let y = 0; y < 128; y += 16) {
    ctx.fillRect(14, y, 22, 7);
    ctx.fillRect(54, y + 6, 20, 7);
    ctx.fillRect(92, y, 22, 7);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 1);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Vehicle license plate / Police livery stripe texture
 */
export function createPlateTexture(text: string, bg: string, fg: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 96);
  ctx.strokeStyle = fg;
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, 248, 88);

  ctx.fillStyle = fg;
  ctx.font = 'bold 42px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 50);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createPaddyFieldTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#3f6234';
  ctx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y += 8) {
    ctx.fillStyle = y % 16 === 0 ? 'rgba(92, 134, 62, 0.42)' : 'rgba(34, 58, 28, 0.34)';
    ctx.fillRect(0, y, 256, 4);
  }
  ctx.strokeStyle = '#5c4d3c';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 250, 250);
  ctx.beginPath();
  ctx.moveTo(128, 0);
  ctx.lineTo(128, 256);
  ctx.stroke();

  return configureColorTexture(canvas, maxAnisotropy, 4, 4);
}

export function createSandbarTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#c2b28f';
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 14) {
    ctx.fillStyle = 'rgba(170, 152, 118, 0.25)';
    ctx.fillRect(0, y, 256, 5);
  }
  for (let i = 0; i < 2400; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(235, 224, 198, 0.25)' : 'rgba(130, 114, 86, 0.2)';
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 3, 2);
  }
  return configureColorTexture(canvas, maxAnisotropy, 12, 18);
}

export function createIntersectionTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#292e38';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 4500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 34 + Math.floor(Math.random() * 24);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    ctx.fillRect(x, y, 2, 2);
  }

  ctx.fillStyle = '#e2e8f0';
  for (let i = 0; i < 8; i++) {
    const offset = 68 + i * 48;
    ctx.fillRect(offset, 14, 24, 52);
    ctx.fillRect(offset, 446, 24, 52);
    ctx.fillRect(14, offset, 52, 24);
    ctx.fillRect(446, offset, 52, 24);
  }

  return configureColorTexture(canvas, maxAnisotropy, 1, 1);
}

export function createSidewalkTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#9ca3af';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 2000; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }

  ctx.strokeStyle = 'rgba(30, 35, 42, 0.24)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 256; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 256);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(256, i);
    ctx.stroke();
  }

  return configureColorTexture(canvas, maxAnisotropy, 16, 16);
}

export function createSaltPanTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 512, 512);
  grad.addColorStop(0, '#9fc4cf');
  grad.addColorStop(0.5, '#c3dde3');
  grad.addColorStop(1, '#8fb4c2');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 2800; i++) {
    ctx.fillStyle = Math.random() > 0.45 ? 'rgba(248,252,255,0.42)' : 'rgba(90,120,135,0.28)';
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }

  ctx.strokeStyle = '#786856';
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, 498, 498);

  return configureColorTexture(canvas, maxAnisotropy, 8, 6);
}

export function createSignboardTexture(
  title: string,
  subtitle: string,
  bgColor: string,
  textColor: string,
  accentColor: string,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, 512, 192);

  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, 492, 172);

  ctx.fillStyle = textColor;
  ctx.font = 'bold 54px "Noto Sans TC", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 256, 76);

  ctx.fillStyle = accentColor;
  ctx.font = 'bold 26px "Chakra Petch", "Noto Sans TC", sans-serif';
  ctx.fillText(subtitle, 256, 138);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

export function createBuildingFacadeTexture(
  baseHex: string,
  windowLitColor: string,
  hasLitWindows: boolean,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 512);

  // Subtle concrete weathering gradient & rain streaks under ledges
  const stainGrad = ctx.createLinearGradient(0, 0, 0, 512);
  stainGrad.addColorStop(0, 'rgba(15, 23, 42, 0.14)');
  stainGrad.addColorStop(0.25, 'rgba(15, 23, 42, 0.0)');
  stainGrad.addColorStop(0.85, 'rgba(15, 23, 42, 0.05)');
  stainGrad.addColorStop(1, 'rgba(15, 23, 42, 0.22)');
  ctx.fillStyle = stainGrad;
  ctx.fillRect(0, 0, 256, 512);

  // Taiwanese 二丁掛 ceramic tile lines on upper floor facade
  ctx.strokeStyle = 'rgba(0,0,0,0.11)';
  ctx.lineWidth = 2;
  for (let y = 0; y < 512; y += 16) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }
  for (let x = 0; x < 256; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 512);
    ctx.stroke();
  }

  const floors = 4;
  for (let f = 0; f < floors; f++) {
    const wy = 46 + f * 116;
    // Floor concrete band & rainwater streak shadow
    ctx.fillStyle = 'rgba(30, 41, 59, 0.16)';
    ctx.fillRect(0, wy - 20, 256, 6);

    for (let col = 0; col < 3; col++) {
      const wx = 26 + col * 74;
      // Aluminum window frame & concrete sill
      ctx.fillStyle = '#475569';
      ctx.fillRect(wx - 4, wy + 64, 58, 7);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(wx - 3, wy - 3, 56, 68);

      const lit = hasLitWindows && (f + col) % 2 === 0;
      ctx.fillStyle = lit ? windowLitColor : '#253243';
      ctx.fillRect(wx, wy, 50, 62);

      // Window reflection highlight
      ctx.fillStyle = lit ? 'rgba(255,255,255,0.22)' : 'rgba(148,163,184,0.18)';
      ctx.fillRect(wx + 4, wy + 4, 16, 50);

      // Taiwanese aluminum security window grilles (鐵窗)
      ctx.strokeStyle = 'rgba(180,190,205,0.48)';
      ctx.lineWidth = 2;
      for (let gx = wx + 12; gx < wx + 46; gx += 12) {
        ctx.beginPath();
        ctx.moveTo(gx, wy);
        ctx.lineTo(gx, wy + 62);
        ctx.stroke();
      }
    }
  }

  ctx.fillStyle = '#1f2937';
  ctx.fillRect(0, 448, 256, 64);

  return configureColorTexture(canvas, maxAnisotropy, 1, 1);
}

/**
 * Ground-floor Taiwanese shopfront rolling shutter (鐵捲門) & glass storefront texture
 */
export function createRollerShutterTexture(
  wallHex: number,
  shutterHex: number,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  const wallC = new THREE.Color(wallHex);
  ctx.fillStyle = `rgb(${Math.round(wallC.r * 255)}, ${Math.round(wallC.g * 255)}, ${Math.round(wallC.b * 255)})`;
  ctx.fillRect(0, 0, 256, 128);

  // Side concrete arcade pillars
  ctx.fillStyle = '#475569';
  ctx.fillRect(0, 0, 20, 128);
  ctx.fillRect(236, 0, 20, 128);

  // Rolling steel shutter (left half) + Shop glass doorway (right half)
  const shC = new THREE.Color(shutterHex);
  ctx.fillStyle = `rgb(${Math.round(shC.r * 255)}, ${Math.round(shC.g * 255)}, ${Math.round(shC.b * 255)})`;
  ctx.fillRect(24, 24, 108, 104);
  for (let y = 28; y < 128; y += 7) {
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(24, y, 108, 2);
  }

  // Warm illuminated glass storefront & transom
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(138, 24, 94, 104);
  const glassGrad = ctx.createLinearGradient(0, 28, 0, 124);
  glassGrad.addColorStop(0, '#fef08a');
  glassGrad.addColorStop(0.55, '#bae6fd');
  glassGrad.addColorStop(1, '#334155');
  ctx.fillStyle = glassGrad;
  ctx.fillRect(144, 30, 82, 92);
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(184, 30, 3, 92);

  // Top fascia trim band
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(20, 0, 216, 22);

  return configureColorTexture(canvas, maxAnisotropy, 1, 1);
}

export function createTrackTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Rich coastal school turf base with subtle mowing stripes
  ctx.fillStyle = '#2d5c28';
  ctx.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 32) {
    ctx.fillStyle = (y / 32) % 2 === 0 ? 'rgba(72, 130, 56, 0.25)' : 'rgba(22, 48, 20, 0.2)';
    ctx.fillRect(0, y, 512, 32);
  }

  // Tartan red synthetic running track oval with 5 lane stripes
  ctx.strokeStyle = '#b93c2e';
  ctx.lineWidth = 76;
  ctx.beginPath();
  ctx.ellipse(256, 256, 190, 146, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Granular rubber speckle on track
  for (let i = 0; i < 1800; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,210,195,0.08)' : 'rgba(60,12,8,0.14)';
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }

  ctx.strokeStyle = 'rgba(255,255,255,0.72)';
  ctx.lineWidth = 2;
  [158, 174, 190, 206, 222].forEach((rx, idx) => {
    const ry = 114 + idx * 16;
    ctx.beginPath();
    ctx.ellipse(256, 256, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();
  });

  // Inner turf pitch markings
  ctx.strokeStyle = 'rgba(255,255,255,0.58)';
  ctx.lineWidth = 3;
  ctx.strokeRect(136, 178, 240, 156);
  ctx.beginPath();
  ctx.moveTo(256, 178);
  ctx.lineTo(256, 334);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(256, 256, 28, 0, Math.PI * 2);
  ctx.stroke();

  return configureColorTexture(canvas, maxAnisotropy, 1, 1);
}

export function createBasketballCourtTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Outdoor green-blue acrylic court surround + terracotta court inner
  ctx.fillStyle = '#1f5e4b';
  ctx.fillRect(0, 0, 512, 512);
  ctx.fillStyle = '#2563eb';
  ctx.fillRect(42, 64, 428, 384);

  // Subtle court surface grain
  for (let i = 0; i < 2400; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(15,23,42,0.06)';
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }

  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 4;
  ctx.strokeRect(42, 64, 428, 384);

  // Center line & circle
  ctx.beginPath();
  ctx.moveTo(256, 64);
  ctx.lineTo(256, 448);
  ctx.stroke();
  ctx.fillStyle = '#f97316';
  ctx.beginPath();
  ctx.arc(256, 256, 42, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Left & Right paint keys and 3-point arcs
  ctx.fillStyle = '#ea580c';
  ctx.fillRect(42, 198, 92, 116);
  ctx.strokeRect(42, 198, 92, 116);
  ctx.fillRect(378, 198, 92, 116);
  ctx.strokeRect(378, 198, 92, 116);

  ctx.beginPath();
  ctx.arc(64, 256, 134, -Math.PI * 0.44, Math.PI * 0.44);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(448, 256, 134, Math.PI * 0.56, Math.PI * 1.44);
  ctx.stroke();

  return configureColorTexture(canvas, maxAnisotropy, 1, 1);
}

export function createSaltMoundTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#f8fafc');
  grad.addColorStop(0.55, '#e2e8f0');
  grad.addColorStop(1, '#cbd5e1');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 4200; i++) {
    ctx.fillStyle = Math.random() > 0.4 ? 'rgba(255,255,255,0.55)' : 'rgba(148,163,184,0.28)';
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  return configureColorTexture(canvas, maxAnisotropy, 3, 2);
}

export function createOysterShellTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 480; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const w = 6 + Math.random() * 10;
    const h = 4 + Math.random() * 6;
    ctx.fillStyle =
      i % 3 === 0 ? '#e2e8f0' : i % 3 === 1 ? '#94a3b8' : '#d6d3d1';
    ctx.beginPath();
    ctx.ellipse(x, y, w, h, Math.random() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(51,65,85,0.28)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  return configureColorTexture(canvas, maxAnisotropy, 4, 3);
}

export function createTreeBarkTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#5c432d';
  ctx.fillRect(0, 0, 128, 256);
  for (let x = 0; x < 128; x += 6) {
    ctx.fillStyle = x % 12 === 0 ? '#422e1d' : '#6e5239';
    ctx.fillRect(x, 0, 4, 256);
  }
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(28,18,10,0.25)' : 'rgba(145,118,90,0.18)';
    ctx.fillRect(Math.random() * 128, Math.random() * 256, 2, 10);
  }
  return configureColorTexture(canvas, maxAnisotropy, 2, 3);
}

export function createFoliageTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#2d6a31';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 950; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    ctx.fillStyle =
      i % 4 === 0
        ? 'rgba(74, 150, 72, 0.55)'
        : i % 4 === 1
          ? 'rgba(22, 72, 30, 0.5)'
          : 'rgba(110, 175, 86, 0.35)';
    ctx.beginPath();
    ctx.ellipse(x, y, 6, 3.5, Math.random() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  return configureColorTexture(canvas, maxAnisotropy, 2, 2);
}

export function createBridgeDeckTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#2d3440';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2500; i++) {
    const v = 36 + Math.floor(Math.random() * 24);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(10, 0, 7, 256);
  ctx.fillRect(239, 0, 7, 256);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(123, 0, 4, 256);
  ctx.fillRect(129, 0, 4, 256);
  ctx.fillStyle = 'rgba(15,23,42,0.45)';
  ctx.fillRect(0, 124, 256, 6);
  return configureColorTexture(canvas, maxAnisotropy, 1, 6);
}

export function createPaintedSteelTexture(
  colorHex: number,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const base = new THREE.Color(colorHex);
  ctx.fillStyle = `rgb(${Math.round(base.r * 255)}, ${Math.round(base.g * 255)}, ${Math.round(base.b * 255)})`;
  ctx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y += 32) {
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fillRect(0, y, 256, 2);
    ctx.fillStyle = 'rgba(15,23,42,0.14)';
    ctx.fillRect(0, y + 30, 256, 2);
  }
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.06)';
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  return configureColorTexture(canvas, maxAnisotropy, 2, 2);
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(64, 64, 12, 64, 64, 62);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.35)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createSmokeParticleTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
  grad.addColorStop(0.5, 'rgba(220, 225, 235, 0.45)');
  grad.addColorStop(1, 'rgba(220, 225, 235, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createTileFloorTexture(
  tileColorA: string,
  tileColorB: string,
  maxAnisotropy: number,
  repeat = 4
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const step = 64;
  for (let y = 0; y < 256; y += step) {
    for (let x = 0; x < 256; x += step) {
      const checker = ((x / step + y / step) % 2) === 0;
      ctx.fillStyle = checker ? tileColorA : tileColorB;
      ctx.fillRect(x, y, step, step);
    }
  }
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.18)';
  ctx.lineWidth = 3;
  for (let i = 0; i <= 256; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 256);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(256, i);
    ctx.stroke();
  }
  return configureColorTexture(canvas, maxAnisotropy, repeat, repeat);
}

export function createWoodFloorTexture(maxAnisotropy: number, repeat = 3): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#8b5e3c';
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) {
    ctx.fillStyle = (y / 32) % 2 === 0 ? '#9c6b45' : '#7f5333';
    ctx.fillRect(0, y, 256, 30);
    ctx.fillStyle = 'rgba(30, 16, 8, 0.25)';
    ctx.fillRect(0, y + 30, 256, 2);
  }
  return configureColorTexture(canvas, maxAnisotropy, repeat, repeat);
}

export function createHaomeiliMuralTexture(
  baseWall: string,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, baseWall);
  grad.addColorStop(0.5, '#38bdf8');
  grad.addColorStop(1, '#0369a1');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  ctx.fillStyle = 'rgba(224, 242, 254, 0.55)';
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.arc(45 + i * 85, 195, 42, Math.PI, 0);
    ctx.fill();
  }

  ctx.fillStyle = '#1e3a8a';
  ctx.beginPath();
  ctx.ellipse(256, 130, 96, 42, -0.12, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(335, 128);
  ctx.lineTo(392, 92);
  ctx.lineTo(378, 132);
  ctx.lineTo(395, 162);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#e0f2fe';
  ctx.beginPath();
  ctx.ellipse(246, 150, 74, 18, -0.1, 0, Math.PI);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(192, 122, 6, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#f97316';
  ctx.beginPath();
  ctx.ellipse(98, 118, 22, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fde047';
  ctx.beginPath();
  ctx.ellipse(425, 135, 18, 10, 0, 0, Math.PI * 2);
  ctx.fill();

  return configureColorTexture(canvas, maxAnisotropy, 1, 1);
}

export function createHumanFaceTexture(
  skinHex: string,
  options: { stubble?: boolean; lipstick?: boolean; eyebrows?: string } = {},
  maxAnisotropy = 4
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = skinHex;
  ctx.fillRect(0, 0, 256, 256);

  // Forehead highlight & soft jawline contour shading
  const foreheadGlow = ctx.createRadialGradient(128, 92, 6, 128, 92, 48);
  foreheadGlow.addColorStop(0, 'rgba(255, 244, 232, 0.24)');
  foreheadGlow.addColorStop(1, 'rgba(255, 244, 232, 0)');
  ctx.fillStyle = foreheadGlow;
  ctx.fillRect(72, 48, 112, 84);

  // Subtle subsurface warmth across cheeks & nose (u=0.5 -> x=128)
  const cheekGradL = ctx.createRadialGradient(98, 134, 4, 98, 134, 30);
  cheekGradL.addColorStop(0, 'rgba(222, 118, 98, 0.3)');
  cheekGradL.addColorStop(1, 'rgba(222, 118, 98, 0)');
  ctx.fillStyle = cheekGradL;
  ctx.fillRect(60, 100, 76, 68);

  const cheekGradR = ctx.createRadialGradient(158, 134, 4, 158, 134, 30);
  cheekGradR.addColorStop(0, 'rgba(222, 118, 98, 0.3)');
  cheekGradR.addColorStop(1, 'rgba(222, 118, 98, 0)');
  ctx.fillStyle = cheekGradR;
  ctx.fillRect(120, 100, 76, 68);

  // Brow & eyelid crease shading
  ctx.fillStyle = 'rgba(84, 48, 34, 0.16)';
  ctx.beginPath();
  ctx.ellipse(106, 115, 13, 7, 0, 0, Math.PI * 2);
  ctx.ellipse(150, 115, 13, 7, 0, 0, Math.PI * 2);
  ctx.fill();

  // Crisp realistic eyes: sclera, warm brown iris gradient, upper lash line, pupil & dual catchlights
  [106, 150].forEach((ex) => {
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.ellipse(ex, 116, 9.5, 5.2, 0, 0, Math.PI * 2);
    ctx.fill();

    const irisGrad = ctx.createRadialGradient(ex, 116, 1.2, ex, 116, 4.6);
    irisGrad.addColorStop(0, '#1c0f08');
    irisGrad.addColorStop(0.65, '#3b2213');
    irisGrad.addColorStop(1, '#1a0d07');
    ctx.fillStyle = irisGrad;
    ctx.beginPath();
    ctx.arc(ex, 116, 4.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#09090b';
    ctx.beginPath();
    ctx.arc(ex, 116, 2.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex + 1.5, 114.3, 1.2, 0, Math.PI * 2);
    ctx.arc(ex - 1.3, 117.4, 0.6, 0, Math.PI * 2);
    ctx.fill();

    // Upper eyelash arc
    ctx.strokeStyle = '#181412';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.ellipse(ex, 116, 9.6, 5.2, 0, Math.PI * 1.08, Math.PI * 1.92);
    ctx.stroke();
  });

  // Eyebrows
  ctx.strokeStyle = options.eyebrows ?? '#1a1412';
  ctx.lineWidth = 3.8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(94, 105);
  ctx.quadraticCurveTo(106, 100, 117, 104);
  ctx.moveTo(139, 104);
  ctx.quadraticCurveTo(150, 100, 162, 105);
  ctx.stroke();

  // Nose bridge highlight & nostril shadow
  ctx.fillStyle = 'rgba(255, 240, 224, 0.25)';
  ctx.beginPath();
  ctx.ellipse(128, 126, 3.0, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(90, 46, 32, 0.34)';
  ctx.beginPath();
  ctx.arc(124, 138, 2.2, 0, Math.PI * 2);
  ctx.arc(132, 138, 2.2, 0, Math.PI * 2);
  ctx.fill();

  // Natural contoured lips with subtle shine
  ctx.fillStyle = options.lipstick ? '#be4b5a' : '#ba6e62';
  ctx.beginPath();
  ctx.ellipse(128, 152, 11.2, 3.8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 232, 236, 0.28)';
  ctx.beginPath();
  ctx.ellipse(128, 153.2, 6.2, 1.3, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(84, 34, 28, 0.45)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(118, 152);
  ctx.quadraticCurveTo(128, 154, 138, 152);
  ctx.stroke();

  // Jaw stubble for rugged male look
  if (options.stubble) {
    ctx.fillStyle = 'rgba(28, 25, 23, 0.16)';
    for (let i = 0; i < 160; i++) {
      const sx = 96 + ((i * 37) % 64);
      const sy = 148 + ((i * 53) % 36);
      if (Math.hypot(sx - 128, sy - 152) < 9) continue;
      ctx.fillRect(sx, sy, 1.5, 1.5);
    }
  }

  return configureColorTexture(canvas, maxAnisotropy, 1, 1);
}

export type ClothingPatternKind =
  | 'hawaiian'
  | 'jacket'
  | 'police'
  | 'denim'
  | 'casual'
  | 'uniform_jhs'
  | 'uniform_elem'
  | 'pe_track';

export function createClothingTexture(
  baseHex: string,
  pattern: ClothingPatternKind,
  maxAnisotropy = 4
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  // Fine cloth weave texture
  for (let y = 0; y < 256; y += 3) {
    ctx.fillStyle = y % 6 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(0, y, 256, 1.5);
  }
  for (let x = 0; x < 256; x += 4) {
    ctx.fillStyle = 'rgba(0,0,0,0.035)';
    ctx.fillRect(x, 0, 1.5, 256);
  }

  if (pattern === 'hawaiian') {
    const leafColors = ['#fbbf24', '#38bdf8', '#f97316', '#ecfdf5'];
    for (let i = 0; i < 24; i++) {
      const px = (i * 59) % 240 + 8;
      const py = (i * 83) % 240 + 8;
      ctx.fillStyle = leafColors[i % leafColors.length];
      ctx.globalAlpha = 0.68;
      ctx.beginPath();
      ctx.ellipse(px, py, 12, 5, (i * 0.7) % Math.PI, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(px + 6, py + 4, 10, 4, (i * 0.7 + 0.9) % Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  } else if (pattern === 'jacket') {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 88, 256, 12);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(0, 104, 256, 6);
    ctx.fillStyle = 'rgba(15,23,42,0.45)';
    ctx.fillRect(124, 0, 8, 256);
  } else if (pattern === 'police') {
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(0, 118, 256, 8);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(160, 74, 28, 14);
  } else if (pattern === 'uniform_jhs') {
    // Classic Taiwanese Junior High school shirt with front placket, crest pocket & navy trim
    ctx.fillStyle = '#1e3a8a';
    ctx.fillRect(0, 210, 256, 14);
    ctx.fillRect(122, 0, 12, 256);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(154, 78, 32, 34);
    ctx.strokeStyle = '#1e3a8a';
    ctx.lineWidth = 3;
    ctx.strokeRect(154, 78, 32, 34);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(160, 86, 20, 6);
  } else if (pattern === 'uniform_elem') {
    // Taiwanese Elementary school bright collar shirt with emblem pocket & yellow/sky stripe
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(0, 206, 256, 16);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(0, 224, 256, 6);
    ctx.fillStyle = 'rgba(15,23,42,0.22)';
    ctx.fillRect(125, 0, 6, 256);
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(152, 82, 28, 28);
  } else if (pattern === 'pe_track') {
    // Taiwanese school PE tracksuit with sporty twin side/chest stripes
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 86, 256, 10);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(0, 100, 256, 6);
  } else if (pattern === 'denim') {
    for (let i = 0; i < 256; i += 6) {
      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i - 32, 256);
      ctx.stroke();
    }
  }

  return configureColorTexture(canvas, maxAnisotropy, 1, 1);
}

export function createFabricNormalTexture(maxAnisotropy = 4): THREE.DataTexture {
  return heightFieldToNormalTexture(
    128,
    (x, y) => Math.sin(x * 1.25) * 0.45 + Math.cos(y * 1.25) * 0.45,
    0.85,
    maxAnisotropy,
    4,
    4
  );
}

export function createMetallicFlakeNormalTexture(maxAnisotropy = 4): THREE.DataTexture {
  return heightFieldToNormalTexture(
    64,
    (x, y) => (hash2D(x, y) - 0.5) * 0.45,
    0.65,
    maxAnisotropy,
    6,
    6
  );
}

export function createNameplateTexture(name: string, accentHex = '#38bdf8'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 64);

  ctx.fillStyle = 'rgba(8, 12, 20, 0.86)';
  ctx.beginPath();
  ctx.roundRect(10, 10, 236, 44, 12);
  ctx.fill();

  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(10, 10, 236, 44, 12);
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 23px "Noto Sans TC", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name.slice(0, 14), 128, 33);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export interface WorldPbrTargets {
  roadMaterials: THREE.MeshStandardMaterial[];
  concreteMaterials: THREE.MeshStandardMaterial[];
  woodMaterials: THREE.MeshStandardMaterial[];
}

export function upgradeWorldMaterialsWithPolyHaven(
  targets: WorldPbrTargets,
  maxAnisotropy: number,
  disposables: Array<{ dispose: () => void }>
): void {
  const loader = new THREE.TextureLoader();
  loader.setCrossOrigin('anonymous');

  const loadTex = (
    url: string,
    isColor: boolean,
    repeatX: number,
    repeatY: number,
    onLoaded: (tex: THREE.Texture) => void
  ) => {
    loader.load(
      url,
      (tex) => {
        tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(repeatX, repeatY);
        tex.anisotropy = maxAnisotropy;
        tex.needsUpdate = true;
        disposables.push(tex);
        onLoaded(tex);
      },
      undefined,
      () => {
        // Silent graceful fallback to procedural PBR maps when offline
      }
    );
  };

  // Real CC0 1K PBR Maps from Poly Haven (polyhaven.com/textures)
  loadTex(
    'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/asphalt_02/asphalt_02_nor_gl_1k.jpg',
    false,
    2,
    2,
    (norTex) => {
      for (const m of targets.roadMaterials) {
        m.normalMap = norTex;
        m.normalScale.set(0.52, 0.52);
        m.needsUpdate = true;
      }
    }
  );
  loadTex(
    'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/asphalt_02/asphalt_02_rough_1k.jpg',
    false,
    2,
    2,
    (roughTex) => {
      for (const m of targets.roadMaterials) {
        m.roughnessMap = roughTex;
        m.roughness = 0.85;
        m.needsUpdate = true;
      }
    }
  );
  loadTex(
    'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/concrete_layers_02/concrete_layers_02_nor_gl_1k.jpg',
    false,
    18,
    1,
    (concNor) => {
      for (const m of targets.concreteMaterials) {
        m.normalMap = concNor;
        m.normalScale.set(0.5, 0.5);
        m.needsUpdate = true;
      }
    }
  );
  loadTex(
    'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/weathered_brown_planks/weathered_brown_planks_diff_1k.jpg',
    true,
    2,
    20,
    (woodDiff) => {
      for (const m of targets.woodMaterials) {
        m.map = woodDiff;
        m.needsUpdate = true;
      }
    }
  );
  loadTex(
    'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/weathered_brown_planks/weathered_brown_planks_nor_gl_1k.jpg',
    false,
    2,
    20,
    (woodNor) => {
      for (const m of targets.woodMaterials) {
        m.normalMap = woodNor;
        m.normalScale.set(0.45, 0.45);
        m.needsUpdate = true;
      }
    }
  );
}

/**
 * Taiwanese dark-green road name signboard mounted beside traffic lights and tall cantilever gantries
 */
export function createSignalRoadSignTexture(
  roadName: string,
  subText = '嘉義縣布袋鎮 · 道路標誌',
  maxAnisotropy = 4
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 144;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#065f46';
  ctx.fillRect(0, 0, 512, 144);

  // Subtle metallic reflective gradient
  const gloss = ctx.createLinearGradient(0, 0, 0, 144);
  gloss.addColorStop(0, 'rgba(255,255,255,0.09)');
  gloss.addColorStop(0.5, 'rgba(255,255,255,0)');
  gloss.addColorStop(1, 'rgba(0,0,0,0.16)');
  ctx.fillStyle = gloss;
  ctx.fillRect(0, 0, 512, 144);

  ctx.strokeStyle = '#ecfdf5';
  ctx.lineWidth = 6;
  ctx.strokeRect(7, 7, 498, 130);

  const label = roadName.trim() || '布袋鎮街道';
  const fontSize = label.length > 9 ? 40 : label.length > 7 ? 46 : 54;
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 ${fontSize}px "Noto Sans TC", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 256, 56, 468);

  ctx.fillStyle = '#d1fae5';
  ctx.font = 'bold 21px "Chakra Petch", "Noto Sans TC", sans-serif';
  ctx.fillText(subText, 256, 108, 460);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 8x4 LED countdown atlas for the yellow traffic light socket:
 * - Tile 0: Dark/OFF
 * - Tiles 1..20: Red countdown '01'..'20' (displayed inside yellow lens on RED; reset to 20)
 * - Tiles 21..26: Green Left-Arrow countdown '01'..'06' (displayed inside yellow lens on ARROW)
 */
export function createSignalCountdownAtlasTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const cols = 8;
  const rows = 4;
  const cell = 128;
  const canvas = document.createElement('canvas');
  canvas.width = cols * cell;
  canvas.height = rows * cell;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#070a10';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (let i = 0; i < cols * rows; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const cx = col * cell + cell / 2;
    const cy = row * cell + cell / 2;

    // Circular dark LED lens backdrop
    ctx.fillStyle = '#111622';
    ctx.beginPath();
    ctx.arc(cx, cy, cell * 0.44, 0, Math.PI * 2);
    ctx.fill();

    if (i >= 1 && i <= 20) {
      const text = String(i).padStart(2, '0');
      ctx.shadowColor = '#ef4444';
      ctx.shadowBlur = 12;
      ctx.fillStyle = '#ff3b3b';
      ctx.font = '900 58px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, cx, cy + 3);
      ctx.shadowBlur = 0;
    } else if (i >= 21 && i <= 26) {
      const sec = i - 20;
      const text = String(sec).padStart(2, '0');
      ctx.shadowColor = '#22c55e';
      ctx.shadowBlur = 12;
      ctx.fillStyle = '#4ade80';
      // Small left-turn arrow emblem above countdown
      ctx.beginPath();
      ctx.moveTo(cx - 22, cy - 26);
      ctx.lineTo(cx - 6, cy - 38);
      ctx.lineTo(cx - 6, cy - 30);
      ctx.lineTo(cx + 22, cy - 30);
      ctx.lineTo(cx + 22, cy - 22);
      ctx.lineTo(cx - 6, cy - 22);
      ctx.lineTo(cx - 6, cy - 14);
      ctx.closePath();
      ctx.fill();
      ctx.font = '900 46px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, cx, cy + 20);
      ctx.shadowBlur = 0;
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Lush countryside grassland field texture for sparse areas
 */
export function createLushGrassTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#3a6630';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 2400; i++) {
    const gx = (i * 73) % 256;
    const gy = (i * 139) % 256;
    const tone = i % 4;
    ctx.fillStyle =
      tone === 0
        ? 'rgba(101, 163, 13, 0.36)'
        : tone === 1
          ? 'rgba(34, 84, 34, 0.34)'
          : tone === 2
            ? 'rgba(132, 204, 22, 0.22)'
            : 'rgba(74, 124, 48, 0.28)';
    ctx.fillRect(gx, gy, 2 + (i % 3), 5 + (i % 4));
  }
  return configureColorTexture(canvas, maxAnisotropy, 10, 10);
}

/**
 * Taiwanese 4-5 story apartment building exterior (公寓外牆＋陽台欄杆＋鐵窗)
 */
export function createApartmentFacadeTexture(
  baseHex: string,
  windowLitColor: string,
  hasLitWindows: boolean,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 512);

  // Subtle exterior ceramic grid
  ctx.strokeStyle = 'rgba(0,0,0,0.09)';
  ctx.lineWidth = 1.5;
  for (let y = 0; y < 512; y += 16) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }
  for (let x = 0; x < 256; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 512);
    ctx.stroke();
  }

  const floors = 5;
  const floorH = 96;
  for (let f = 0; f < floors; f++) {
    const fy = 18 + f * floorH;
    // Balcony slab ledge
    ctx.fillStyle = 'rgba(51, 65, 85, 0.36)';
    ctx.fillRect(0, fy + 76, 256, 10);
    ctx.fillStyle = 'rgba(226, 232, 240, 0.22)';
    ctx.fillRect(10, fy + 58, 236, 18);

    for (let col = 0; col < 4; col++) {
      const wx = 14 + col * 60;
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(wx - 2, fy + 6, 46, 52);
      const lit = hasLitWindows && (f * 3 + col) % 3 !== 0;
      ctx.fillStyle = lit ? windowLitColor : '#243244';
      ctx.fillRect(wx, fy + 8, 42, 48);
      // AC outdoor unit box beside window
      if ((f + col) % 2 === 0) {
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(wx + 28, fy + 38, 16, 14);
        ctx.fillStyle = '#475569';
        ctx.beginPath();
        ctx.arc(wx + 35, fy + 45, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  return configureColorTexture(canvas, maxAnisotropy, 1, 1);
}

/**
 * Minnan Sanheyuan (三合院) red-brick lower wainscot + warm white lime plaster upper wall
 */
export function createSanheyuanWallTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  // Upper limewash white-cream plaster
  ctx.fillStyle = '#efe7d8';
  ctx.fillRect(0, 0, 256, 152);

  // Wooden lattice windows on upper half
  for (const wx of [34, 174]) {
    ctx.fillStyle = '#5b2d18';
    ctx.fillRect(wx, 44, 48, 62);
    ctx.fillStyle = '#29201a';
    ctx.fillRect(wx + 5, 49, 38, 52);
    ctx.strokeStyle = '#8b4513';
    ctx.lineWidth = 3;
    for (let gx = wx + 15; gx < wx + 43; gx += 11) {
      ctx.beginPath();
      ctx.moveTo(gx, 49);
      ctx.lineTo(gx, 101);
      ctx.stroke();
    }
  }

  // Lower Minnan red brick wainscot (紅磚牆裙)
  ctx.fillStyle = '#993322';
  ctx.fillRect(0, 152, 256, 104);
  for (let row = 0; row < 8; row++) {
    const y = 152 + row * 13;
    const off = (row % 2) * 16;
    for (let col = -1; col < 9; col++) {
      const shade = ((row * 7 + col * 11) % 20) - 10;
      ctx.fillStyle = `rgb(${156 + shade}, ${54 + Math.floor(shade * 0.4)}, ${38 + Math.floor(shade * 0.3)})`;
      ctx.fillRect(col * 32 + off + 1, y + 1, 30, 11);
    }
  }

  return configureColorTexture(canvas, maxAnisotropy, 2, 1);
}

/**
 * Spiderweb cracked automotive windshield texture for progressive glass damage before shattering
 */
export function createCrackedGlassTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  // Translucent cyan-tinted glass base
  ctx.fillStyle = 'rgba(186, 230, 253, 0.28)';
  ctx.fillRect(0, 0, 256, 256);

  const centers: Array<[number, number, number]> = [
    [92, 118, 86],
    [176, 84, 58],
  ];

  for (const [cx, cy, maxR] of centers) {
    // Impact point white fracture halo
    const grad = ctx.createRadialGradient(cx, cy, 1, cx, cy, 18);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
    grad.addColorStop(0.4, 'rgba(224, 242, 254, 0.55)');
    grad.addColorStop(1, 'rgba(224, 242, 254, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, 18, 0, Math.PI * 2);
    ctx.fill();

    // Radial fracture spokes
    const spokes = 16;
    for (let i = 0; i < spokes; i++) {
      const baseAngle = (i / spokes) * Math.PI * 2 + ((i * 37) % 10) * 0.03;
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(248, 250, 252, 0.88)' : 'rgba(203, 213, 225, 0.72)';
      ctx.lineWidth = i % 3 === 0 ? 1.8 : 1.1;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      let curR = 0;
      let curA = baseAngle;
      while (curR < maxR) {
        curR += 12 + ((i * 13 + Math.round(curR)) % 14);
        curA += (((i + Math.round(curR)) % 5) - 2) * 0.055;
        ctx.lineTo(cx + Math.cos(curA) * Math.min(curR, maxR), cy + Math.sin(curA) * Math.min(curR, maxR));
      }
      ctx.stroke();
    }

    // Concentric spiderweb rings
    for (const r of [14, 28, 46, 68]) {
      if (r > maxR) continue;
      ctx.strokeStyle = 'rgba(241, 245, 249, 0.65)';
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      for (let s = 0; s <= 18; s++) {
        const a = (s / 18) * Math.PI * 2;
        const rr = r + ((s * 7 + r) % 7) - 3;
        const px = cx + Math.cos(a) * rr;
        const py = cy + Math.sin(a) * rr;
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
  }

  return configureColorTexture(canvas, maxAnisotropy, 1, 1);
}



