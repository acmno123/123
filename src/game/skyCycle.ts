import * as THREE from 'three';
import type { TimeOfDay, WeatherState } from '../types/game';

// ---------------------------------------------------------------------------
// 1. 連續日夜循環：以「遊戲小時」(0–24) 對多組關鍵色盤做平滑插值
//    不在每幀重建 PMREM 環境貼圖，只插值顏色／強度（貼圖由 engine 節流更新）
// ---------------------------------------------------------------------------

export interface SkyFrame {
  sunPos: THREE.Vector3;
  sunColor: THREE.Color;
  sunIntensity: number;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiIntensity: number;
  fogColor: THREE.Color;
  fogDensity: number;
  domeTint: THREE.Color;
  waterBase: THREE.Color;
  waterSun: THREE.Color;
  waterDeep: THREE.Color;
  waterShallow: THREE.Color;
  lampEmissive: number;
  signEmissive: number;
  facadeEmissive: number;
  bloom: number;
}

interface PaletteDef {
  sunColor: number;
  sunIntensity: number;
  sunPos: [number, number, number];
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  fog: number;
  fogDensity: number;
  waterBase: number;
  waterSun: number;
  waterDeep: number;
  waterShallow: number;
  lamp: number;
  sign: number;
  facade: number;
  bloom: number;
}

// 關鍵時間點（小時）。最後一筆 24 必須等於第一筆 0，讓循環首尾相接。
const KEYS_DEF: Array<{ hour: number; p: PaletteDef }> = [
  {
    hour: 0,
    p: {
      sunColor: 0x7c9ad8, sunIntensity: 0.85, sunPos: [-80, 90, -50],
      hemiSky: 0x263b68, hemiGround: 0x0f172a, hemiIntensity: 0.65,
      fog: 0x0b1529, fogDensity: 0.00102,
      waterBase: 0x062438, waterSun: 0x88b4f0, waterDeep: 0x041626, waterShallow: 0x0a3b52,
      lamp: 2.2, sign: 1.15, facade: 0.42, bloom: 0.42,
    },
  },
  {
    hour: 5,
    p: {
      sunColor: 0x7c9ad8, sunIntensity: 0.85, sunPos: [-80, 90, -50],
      hemiSky: 0x263b68, hemiGround: 0x0f172a, hemiIntensity: 0.65,
      fog: 0x0b1529, fogDensity: 0.00102,
      waterBase: 0x062438, waterSun: 0x88b4f0, waterDeep: 0x041626, waterShallow: 0x0a3b52,
      lamp: 2.2, sign: 1.15, facade: 0.42, bloom: 0.42,
    },
  },
  {
    hour: 6.2, // 黎明：太陽從東方（海面）升起
    p: {
      sunColor: 0xffc38a, sunIntensity: 1.7, sunPos: [150, 35, -40],
      hemiSky: 0xa9c4df, hemiGround: 0x3a322c, hemiIntensity: 0.8,
      fog: 0xd6a58c, fogDensity: 0.0009,
      waterBase: 0x0c4a60, waterSun: 0xffd2a0, waterDeep: 0x072b42, waterShallow: 0x1a7f8c,
      lamp: 1.2, sign: 0.5, facade: 0.12, bloom: 0.3,
    },
  },
  {
    hour: 8.5, // 上午
    p: {
      sunColor: 0xfff1d6, sunIntensity: 2.1, sunPos: [110, 90, -30],
      hemiSky: 0x9bd2f8, hemiGround: 0x4a5248, hemiIntensity: 0.85,
      fog: 0x9fd3ef, fogDensity: 0.0006,
      waterBase: 0x0a5e8a, waterSun: 0xfff8e6, waterDeep: 0x083e63, waterShallow: 0x16a3a8,
      lamp: 0.4, sign: 0.25, facade: 0.05, bloom: 0.16,
    },
  },
  {
    hour: 12.5, // 正午（海風晴空）
    p: {
      sunColor: 0xfff6e5, sunIntensity: 2.15, sunPos: [70, 125, 60],
      hemiSky: 0x9bd2f8, hemiGround: 0x4a5248, hemiIntensity: 0.85,
      fog: 0x99cef0, fogDensity: 0.00056,
      waterBase: 0x0a5e8a, waterSun: 0xfff8e6, waterDeep: 0x083e63, waterShallow: 0x16a3a8,
      lamp: 0.15, sign: 0.18, facade: 0.02, bloom: 0.14,
    },
  },
  {
    hour: 16, // 午後
    p: {
      sunColor: 0xffe3b8, sunIntensity: 1.9, sunPos: [-40, 110, 70],
      hemiSky: 0x9ccbe9, hemiGround: 0x4a4a3e, hemiIntensity: 0.82,
      fog: 0x9ecbe6, fogDensity: 0.00062,
      waterBase: 0x0a5e8a, waterSun: 0xffe2b0, waterDeep: 0x083e63, waterShallow: 0x16a3a8,
      lamp: 0.3, sign: 0.22, facade: 0.04, bloom: 0.15,
    },
  },
  {
    hour: 18, // 黃金夕陽（原本的 sunset 預設）
    p: {
      sunColor: 0xffb56b, sunIntensity: 2.08, sunPos: [-140, 48, 80],
      hemiSky: 0x88b0d8, hemiGround: 0x3a322c, hemiIntensity: 0.78,
      fog: 0xc98468, fogDensity: 0.00082,
      waterBase: 0x0b435c, waterSun: 0xffcb8c, waterDeep: 0x072b42, waterShallow: 0x137d8c,
      lamp: 1.0, sign: 0.42, facade: 0.12, bloom: 0.24,
    },
  },
  {
    hour: 19.4, // 黃昏轉夜
    p: {
      sunColor: 0xd98a7a, sunIntensity: 1.1, sunPos: [-140, 30, 60],
      hemiSky: 0x6f86b0, hemiGround: 0x2f2a2a, hemiIntensity: 0.6,
      fog: 0x7d6478, fogDensity: 0.00095,
      waterBase: 0x0a3350, waterSun: 0xe89a8a, waterDeep: 0x061a2e, waterShallow: 0x135870,
      lamp: 1.8, sign: 0.9, facade: 0.3, bloom: 0.32,
    },
  },
  {
    hour: 20.6, // 港灣霓虹夜
    p: {
      sunColor: 0x7c9ad8, sunIntensity: 0.85, sunPos: [-80, 90, -50],
      hemiSky: 0x263b68, hemiGround: 0x0f172a, hemiIntensity: 0.65,
      fog: 0x0b1529, fogDensity: 0.00102,
      waterBase: 0x062438, waterSun: 0x88b4f0, waterDeep: 0x041626, waterShallow: 0x0a3b52,
      lamp: 2.2, sign: 1.15, facade: 0.42, bloom: 0.42,
    },
  },
  {
    hour: 24,
    p: {
      sunColor: 0x7c9ad8, sunIntensity: 0.85, sunPos: [-80, 90, -50],
      hemiSky: 0x263b68, hemiGround: 0x0f172a, hemiIntensity: 0.65,
      fog: 0x0b1529, fogDensity: 0.00102,
      waterBase: 0x062438, waterSun: 0x88b4f0, waterDeep: 0x041626, waterShallow: 0x0a3b52,
      lamp: 2.2, sign: 1.15, facade: 0.42, bloom: 0.42,
    },
  },
];

interface KeyColors {
  hour: number;
  sunPos: THREE.Vector3;
  sunColor: THREE.Color;
  sunIntensity: number;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiIntensity: number;
  fog: THREE.Color;
  fogDensity: number;
  waterBase: THREE.Color;
  waterSun: THREE.Color;
  waterDeep: THREE.Color;
  waterShallow: THREE.Color;
  lamp: number;
  sign: number;
  facade: number;
  bloom: number;
}

const KEYS: KeyColors[] = KEYS_DEF.map(({ hour, p }) => ({
  hour,
  sunPos: new THREE.Vector3(...p.sunPos),
  sunColor: new THREE.Color(p.sunColor),
  sunIntensity: p.sunIntensity,
  hemiSky: new THREE.Color(p.hemiSky),
  hemiGround: new THREE.Color(p.hemiGround),
  hemiIntensity: p.hemiIntensity,
  fog: new THREE.Color(p.fog),
  fogDensity: p.fogDensity,
  waterBase: new THREE.Color(p.waterBase),
  waterSun: new THREE.Color(p.waterSun),
  waterDeep: new THREE.Color(p.waterDeep),
  waterShallow: new THREE.Color(p.waterShallow),
  lamp: p.lamp,
  sign: p.sign,
  facade: p.facade,
  bloom: p.bloom,
}));

const GREY = new THREE.Color(0x6b737c);
const HAZE_FOG = new THREE.Color(0x9a9384);
const HAZE_SKY = new THREE.Color(0xaba393);
const WHITE = new THREE.Color(0xffffff);
const DARK_WATER = new THREE.Color(0x0a1a24);

export function createSkyFrame(): SkyFrame {
  return {
    sunPos: new THREE.Vector3(),
    sunColor: new THREE.Color(),
    sunIntensity: 1,
    hemiSky: new THREE.Color(),
    hemiGround: new THREE.Color(),
    hemiIntensity: 1,
    fogColor: new THREE.Color(),
    fogDensity: 0.0008,
    domeTint: new THREE.Color(1, 1, 1),
    waterBase: new THREE.Color(),
    waterSun: new THREE.Color(),
    waterDeep: new THREE.Color(),
    waterShallow: new THREE.Color(),
    lampEmissive: 1,
    signEmissive: 0.5,
    facadeEmissive: 0.1,
    bloom: 0.2,
  };
}

export interface WeatherLevels {
  cloud: number; // 0–1 雲量
  rain: number; // 0–1 降雨強度
  storm: number; // 0–1 雷陣雨（閃電與強風）
  haze: number; // 0–1 霧霾濃度
  wetness: number; // 0–1 路面濕滑反光強度
}

/** 依遊戲小時與天氣強度，把目前天空狀態寫入 out（不配置新物件）。 */
export function sampleSky(
  out: SkyFrame,
  hourRaw: number,
  w: WeatherLevels,
  flash: number
): void {
  const hour = ((hourRaw % 24) + 24) % 24;

  // 找到所在區段
  let i = 0;
  while (i < KEYS.length - 2 && hour >= KEYS[i + 1].hour) i++;
  const a = KEYS[i];
  const b = KEYS[i + 1];
  const span = Math.max(1e-6, b.hour - a.hour);
  const t = THREE.MathUtils.clamp((hour - a.hour) / span, 0, 1);
  const e = t * t * (3 - 2 * t); // smoothstep 讓過渡更自然

  out.sunPos.lerpVectors(a.sunPos, b.sunPos, e);
  out.sunColor.lerpColors(a.sunColor, b.sunColor, e);
  const baseSun = THREE.MathUtils.lerp(a.sunIntensity, b.sunIntensity, e);
  out.hemiSky.lerpColors(a.hemiSky, b.hemiSky, e);
  out.hemiGround.lerpColors(a.hemiGround, b.hemiGround, e);
  const baseHemi = THREE.MathUtils.lerp(a.hemiIntensity, b.hemiIntensity, e);
  out.fogColor.lerpColors(a.fog, b.fog, e);
  const baseFog = THREE.MathUtils.lerp(a.fogDensity, b.fogDensity, e);
  out.waterBase.lerpColors(a.waterBase, b.waterBase, e);
  out.waterSun.lerpColors(a.waterSun, b.waterSun, e);
  out.waterDeep.lerpColors(a.waterDeep, b.waterDeep, e);
  out.waterShallow.lerpColors(a.waterShallow, b.waterShallow, e);
  const baseBloom = THREE.MathUtils.lerp(a.bloom, b.bloom, e);
  out.lampEmissive = THREE.MathUtils.lerp(a.lamp, b.lamp, e);
  out.signEmissive = THREE.MathUtils.lerp(a.sign, b.sign, e);
  out.facadeEmissive = THREE.MathUtils.lerp(a.facade, b.facade, e);

  // ---- 動態天氣修正（晴朗 / 多雲時陰 / 雷陣雨 / 霧霾） ----
  const { cloud: c, rain: r, storm: s, haze: h } = w;
  const desat = Math.min(0.76, 0.28 * c + 0.36 * r + 0.44 * s + 0.35 * h);

  out.sunIntensity = Math.max(0.22, baseSun * (1 - 0.34 * c - 0.42 * r - 0.56 * s - 0.38 * h));
  out.hemiIntensity = Math.max(0.25, baseHemi * (1 - 0.04 * c - 0.16 * r - 0.26 * s - 0.1 * h)) + flash * 1.15;
  out.fogDensity = baseFog * (1 + 0.72 * c + 1.05 * r + 1.45 * s + 3.6 * h);
  out.bloom = baseBloom * (1 - 0.45 * Math.max(r, s) - 0.2 * h);

  out.sunColor.lerp(GREY, desat * 0.55);
  out.hemiSky.lerp(GREY, desat * 0.45);
  out.fogColor.lerp(GREY, Math.min(0.8, desat * 0.9));
  if (h > 0.01) {
    out.fogColor.lerp(HAZE_FOG, Math.min(0.72, h * 0.72));
    out.hemiSky.lerp(HAZE_SKY, Math.min(0.5, h * 0.5));
    out.sunColor.lerp(HAZE_SKY, Math.min(0.45, h * 0.45));
  }
  if (flash > 0) out.fogColor.lerp(WHITE, flash * 0.38);

  out.domeTint.setRGB(
    1 - desat * 0.32 - h * 0.08,
    1 - desat * 0.3 - h * 0.1,
    1 - desat * 0.22 - h * 0.18
  );

  out.waterBase.lerp(DARK_WATER, Math.min(0.55, 0.34 * s + 0.14 * r + 0.1 * h));
  out.waterSun.lerp(GREY, desat * 0.35);
}

/** 遊戲小時 → 環境貼圖所用的三種預設（黎明與黃昏共用 sunset 貼圖）。 */
export function presetForHour(hourRaw: number): TimeOfDay {
  const h = ((hourRaw % 24) + 24) % 24;
  if (h < 5.5 || h >= 20) return 'night';
  if (h >= 8 && h < 16.5) return 'noon';
  return 'sunset';
}

/** 預設名稱 → 代表性遊戲小時（給標題畫面與 T 鍵切換使用）。 */
export function hourForPreset(tod: TimeOfDay): number {
  if (tod === 'noon') return 12.5;
  if (tod === 'night') return 22;
  return 18;
}

// ---------------------------------------------------------------------------
// 2. 天氣狀態機：平滑過渡，隨機停留時間，雷陣雨時出現閃電與濕滑路面
// ---------------------------------------------------------------------------

export const WEATHER_LABEL: Record<WeatherState, string> = {
  clear: '晴朗',
  overcast: '多雲時陰',
  thunderstorm: '雷陣雨',
  haze: '霧霾',
};

const WEATHER_TARGET: Record<WeatherState, WeatherLevels> = {
  clear: { cloud: 0, rain: 0, storm: 0, haze: 0, wetness: 0 },
  overcast: { cloud: 0.85, rain: 0, storm: 0, haze: 0.15, wetness: 0.14 },
  thunderstorm: { cloud: 1, rain: 1, storm: 1, haze: 0.18, wetness: 1 },
  haze: { cloud: 0.35, rain: 0, storm: 0, haze: 1, wetness: 0.04 },
};

const WEATHER_NEXT: Record<WeatherState, Array<[WeatherState, number]>> = {
  clear: [['clear', 0.28], ['overcast', 0.38], ['haze', 0.22], ['thunderstorm', 0.12]],
  overcast: [['clear', 0.3], ['overcast', 0.22], ['thunderstorm', 0.32], ['haze', 0.16]],
  thunderstorm: [['overcast', 0.5], ['clear', 0.25], ['haze', 0.12], ['thunderstorm', 0.13]],
  haze: [['clear', 0.35], ['overcast', 0.38], ['haze', 0.17], ['thunderstorm', 0.1]],
};

const randRange = (lo: number, hi: number) => lo + Math.random() * (hi - lo);

export class WeatherDirector {
  state: WeatherState = 'clear';
  readonly levels: WeatherLevels = { cloud: 0, rain: 0, storm: 0, haze: 0, wetness: 0 };
  flash = 0;
  private target: WeatherLevels = { ...WEATHER_TARGET.clear };
  private stateTimer = randRange(120, 240); // 真實秒數
  private thunderTimer = 0;

  /** 手動切換天氣（測試與選單用）：立即推進大半過渡強度，其餘平滑補齊，讓視覺與抓地力即時有感。 */
  force(next: WeatherState): void {
    this.state = next;
    this.target = WEATHER_TARGET[next];
    this.stateTimer = randRange(140, 260);
    // Snap 80% immediately on manual toggle so rain, wet asphalt sheen, and haze appear right away
    this.levels.cloud += (this.target.cloud - this.levels.cloud) * 0.8;
    this.levels.rain += (this.target.rain - this.levels.rain) * 0.8;
    this.levels.storm += (this.target.storm - this.levels.storm) * 0.8;
    this.levels.haze += (this.target.haze - this.levels.haze) * 0.8;
    this.levels.wetness += (this.target.wetness - this.levels.wetness) * 0.8;
    if (next === 'thunderstorm') {
      this.flash = 0.85;
      this.thunderTimer = randRange(5, 11);
    }
  }

  /** 回傳天氣是否在這一幀切換（供 UI 提示）。 */
  update(dt: number): WeatherState | null {
    let changed: WeatherState | null = null;

    this.stateTimer -= dt;
    if (this.stateTimer <= 0) {
      this.stateTimer = randRange(120, 240);
      const next = this.pickNext();
      if (next !== this.state) {
        this.state = next;
        this.target = WEATHER_TARGET[next];
        changed = next;
      }
    }

    const k = 1 - Math.exp(-1.1 * dt);
    const wetRate = this.target.wetness > this.levels.wetness ? 0.9 : 0.4; // 雨停後路面較慢乾燥
    const kw = 1 - Math.exp(-wetRate * dt);

    this.levels.cloud += (this.target.cloud - this.levels.cloud) * k;
    this.levels.rain += (this.target.rain - this.levels.rain) * k;
    this.levels.storm += (this.target.storm - this.levels.storm) * k;
    this.levels.haze += (this.target.haze - this.levels.haze) * k;
    this.levels.wetness += (this.target.wetness - this.levels.wetness) * kw;

    if (this.state === 'thunderstorm' && this.levels.storm > 0.35) {
      this.thunderTimer -= dt;
      if (this.thunderTimer <= 0) {
        this.flash = 1;
        this.thunderTimer = randRange(5.5, 14);
      }
    }
    this.flash = Math.max(0, this.flash - dt * 3.5);

    return changed;
  }

  private pickNext(): WeatherState {
    const options = WEATHER_NEXT[this.state];
    const total = options.reduce((sum, [, w]) => sum + w, 0);
    let roll = Math.random() * total;
    for (const [s, w] of options) {
      roll -= w;
      if (roll <= 0) return s;
    }
    return options[0][0];
  }
}

// ---------------------------------------------------------------------------
// 3. 雨幕：單一 LineSegments + drawRange，每幀只更新一個 BufferAttribute
// ---------------------------------------------------------------------------

export class RainSystem {
  readonly object: THREE.LineSegments;
  private readonly count: number;
  private readonly radius: number;
  private readonly height: number;
  private readonly rel: Float32Array; // 相對攝影機的 x,y,z
  private readonly speed: Float32Array;
  private readonly positions: Float32Array;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.LineBasicMaterial;

  constructor(count: number, radius = 26, height = 24) {
    this.count = count;
    this.radius = radius;
    this.height = height;
    this.rel = new Float32Array(count * 3);
    this.speed = new Float32Array(count);
    this.positions = new Float32Array(count * 6);

    for (let i = 0; i < count; i++) {
      this.rel[i * 3] = randRange(-radius, radius);
      this.rel[i * 3 + 1] = Math.random() * height;
      this.rel[i * 3 + 2] = randRange(-radius, radius);
      this.speed[i] = randRange(26, 38);
    }

    this.geometry = new THREE.BufferGeometry();
    const attr = new THREE.BufferAttribute(this.positions, 3);
    attr.setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('position', attr);
    this.geometry.setDrawRange(0, 0);

    this.material = new THREE.LineBasicMaterial({
      color: 0xdbeafe,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });

    this.object = new THREE.LineSegments(this.geometry, this.material);
    this.object.frustumCulled = false;
    this.object.renderOrder = 10;
    this.object.visible = false;
  }

  /** amount: 0–1；indoor 時傳 0 即可隱藏。 */
  update(dt: number, center: THREE.Vector3, amount: number, windX: number): void {
    if (amount < 0.02) {
      this.object.visible = false;
      return;
    }
    this.object.visible = true;
    this.material.opacity = 0.32 + 0.45 * amount;

    const active = Math.min(this.count, Math.floor(this.count * amount));
    this.geometry.setDrawRange(0, active * 2);

    const streak = 1.3 + 0.9 * amount;
    const cx = center.x;
    const cy = center.y;
    const cz = center.z;
    const rel = this.rel;
    const pos = this.positions;
    const speed = this.speed;
    const R = this.radius;
    const H = this.height;

    for (let i = 0; i < active; i++) {
      const j = i * 3;
      rel[j + 1] -= speed[i] * dt;
      if (rel[j + 1] < -2) {
        rel[j] = randRange(-R, R);
        rel[j + 1] = H;
        rel[j + 2] = randRange(-R, R);
      }
      const x = cx + rel[j];
      const y = cy + rel[j + 1];
      const z = cz + rel[j + 2];
      const p = i * 6;
      pos[p] = x;
      pos[p + 1] = y;
      pos[p + 2] = z;
      pos[p + 3] = x + windX * 0.04;
      pos[p + 4] = y - streak;
      pos[p + 5] = z;
    }

    this.geometry.attributes.position.needsUpdate = true;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
