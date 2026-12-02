import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import {
  BudaiSavePayload,
  CameraMode,
  CloudUserSummary,
  GamePhase,
  HudSnapshot,
  IntroState,
  LockpickState,
  MinimapBlip,
  MissionState,
  MobileInputState,
  MpChatMessage,
  PlatformMode,
  PlayerToolId,
  ProtagonistId,
  RadioStationId,
  RemotePlayerHud,
  SavedVehicleState,
  SaveSlotId,
  SaveSlotSummary,
  StoryDialogue,
  StoryState,
  TimeOfDay,
  WeatherState,
  VehicleKind,
  VehicleWorkshopState,
  WastedReason,
  WheelRimStyle,
} from '../types/game';
import {
  deleteCloudSlot,
  deleteLocalSlot,
  getLatestLocalSlot,
  loadAllLocalSlots,
  loadCloudSlots,
  mergeSaveSlots,
  sanitizeSavePayload,
  saveCloudSlot,
  saveLocalSlot,
} from './saveSystem';
import { BgmZone, GameAudio, RADIO_STATION_LABELS } from './audio';
import {
  buildBudaiWorld,
  BUDAI_SCHOOL_CAMPUSES,
  WORLD_BOUNDS,
  WorldRefs,
} from './budaiWorld';
import {
  createInitialMultiplayerState,
  HWY61_X,
  isOnFourLaneMedian,
  ROAD_SPANS,
  sanitizeRoomCode,
  TAIWAN_STREET_CAR_VARIANTS,
  TaiwanStreetCarVariant,
} from './worldLayout';
import {
  applyHumanPose,
  applyVehicleWorkshopAppearance,
  attachHandgun,
  createPlayerNameplate,
  createProtagonistMesh,
  createRealisticHumanMesh,
  createVehicleMesh,
  HumanVisual,
  populateVehicleWithNpcCrew,
  VehicleVisual,
} from './models';
import {
  createCoastalEnvTexture,
  createContactShadowTexture,
  createCrackedGlassTexture,
  createSmokeParticleTexture,
} from './textures';
import {
  RainSystem,
  SkyFrame,
  WEATHER_LABEL,
  WeatherDirector,
  createSkyFrame,
  hourForPreset,
  presetForHour,
  sampleSky,
} from './skyCycle';
import {
  computeUpgradedSpecs,
  getBaseSpecsForKind,
  getUpgradeCost,
  interpolateRoadSurface,
  interpolateWeatherDrivingPhysics,
  PAINT_OPTIONS,
  RIM_COLOR_OPTIONS,
  RIM_STYLE_OPTIONS,
  WORKSHOP_MAX_UPGRADE_LEVEL,
} from './workshopAndWeather';

const BudaiCoastalShader = {
  uniforms: {
    tDiffuse: { value: null },
    uContrast: { value: 1.07 },
    uSaturation: { value: 1.12 },
    uWarmth: { value: 0.05 },
    uVignette: { value: 0.42 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uContrast;
    uniform float uSaturation;
    uniform float uWarmth;
    uniform float uVignette;
    varying vec2 vUv;

    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      vec3 col = tex.rgb;
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, uSaturation);
      col = (col - 0.5) * uContrast + 0.5;
      // Subtle GTA 6 Vice/Coastal warm golden highlights + cool shadow split
      vec3 warmHighlight = vec3(1.0 + uWarmth, 1.0 + uWarmth * 0.35, 1.0 - uWarmth * 0.65);
      vec3 coolShadow = vec3(0.96, 0.99, 1.04);
      col *= mix(coolShadow, warmHighlight, smoothstep(0.18, 0.82, luma));
      vec2 uv = (vUv - 0.5) * 2.0;
      float dist = dot(uv, uv);
      col *= 1.0 - dist * uVignette * 0.42;
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), tex.a);
    }
  `,
};

interface VehicleEntity {
  id: number;
  kind: VehicleKind;
  name: string;
  colorHex: number;
  rimStyle: WheelRimStyle;
  rimColorHex: number;
  accelLevel: number;
  topSpeedLevel: number;
  driftAngle: number;
  streetVariant?: TaiwanStreetCarVariant;
  visual: VehicleVisual;
  x: number;
  y: number;
  z: number;
  vy: number;
  yaw: number;
  speed: number;
  steerAngle: number;
  maxSpeed: number;
  accel: number;
  turnSpeed: number;
  radius: number;
  isPolice: boolean;
  aiAxis: 'x' | 'z';
  aiDir: 1 | -1;
  aiLaneCoord: number;
  aiBaseRoute: number;
  aiRouteMin: number;
  aiRouteMax: number;
  occupiedByPlayer: boolean;
  driverRemoved: boolean;
  isParkedLocked?: boolean;
  tierRank: 0 | 1 | 2;
  flashTimer: number;
  glassHp: number;
}

interface RemoteMpStatePacket {
  id: string;
  name: string;
  protagonist: ProtagonistId;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  inVehicle: boolean;
  vehicleKind: VehicleKind | null;
  vehicleColor: number;
  vehicleName: string;
  animState: 'idle' | 'walk' | 'run' | 'drive_car' | 'drive_scooter';
  district: string;
  flashlightOn?: boolean;
}

interface RemoteMpVisual {
  state: RemoteMpStatePacket;
  root: THREE.Group;
  humanVisual: HumanVisual;
  vehicleVisual: VehicleVisual | null;
  vehicleKind: VehicleKind | null;
  vehicleColor: number;
  nameplate: THREE.Sprite;
  renderX: number;
  renderY: number;
  renderZ: number;
  renderYaw: number;
  animTime: number;
}

interface NpcPedestrian {
  visual: HumanVisual;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  t: number;
  dir: 1 | -1;
  speed: number;
  animTime: number;
  tierRank: 0 | 1 | 2;
  isStudent?: boolean;
  isRunning?: boolean;
}

interface StoryChapterDef {
  chapter: number;
  title: string;
  objective: string;
  targetX: number;
  targetZ: number;
  triggerRadius: number;
  reward: number;
  wantedGain: number;
  clearWantedOnComplete?: boolean;
  dialogue: StoryDialogue;
}

const BUDAI_STORY_CHAPTERS: StoryChapterDef[] = [
  {
    chapter: 1,
    title: '第 1 章：港灣暗流',
    objective: '駕車跨越布新橋，前往「高跟鞋教堂海景公園」北側與線人會合',
    targetX: -790,
    targetZ: -240,
    triggerRadius: 16,
    reward: 1800,
    wantedGain: 0,
    dialogue: {
      speaker: '小嵐 Xiao-Lan',
      role: '搭檔通訊',
      accentColor: '#fb7185',
      line: '阿海，漁會加密帳冊被扣在高跟鞋教堂北側。馬上發動車子過布新橋，別讓港口巡邏隊搶先！',
      weatherLines: {
        clear: '阿海，今天海面平靜，漁會帳冊還在高跟鞋教堂北側。過布新橋時看好港口巡邏船，別讓他們搶先！',
        overcast: '阿海，天色轉陰海風變冷了，漁會帳冊還在高跟鞋教堂北側。趁能見度不錯快點過布新橋！',
        thunderstorm: '阿海！雷陣雨傾盆而下，布新橋面全是積水反光、輪胎會打滑，過橋收點油門別讓巡邏隊抓到空檔！',
        haze: '阿海，今天海岸起霧霾、視線有點白茫茫，過布新橋開好車燈再找線人！',
      },
    },
  },
  {
    chapter: 2,
    title: '第 2 章：蚵市香火',
    objective: '返回布袋市區「嘉應廟牌樓廣場」找廟前線人取得第二份密鑰',
    targetX: 525,
    targetZ: -195,
    triggerRadius: 14,
    reward: 2000,
    wantedGain: 0,
    dialogue: {
      speaker: '阿海 Ah-Hai',
      role: '行動主導',
      accentColor: '#38bdf8',
      line: '線人把一半金鑰寄放在嘉應廟旁攤位。沿中山路切進市區拿鑰匙，順便避開港警視線。',
      weatherLines: {
        clear: '線人把金鑰寄在嘉應廟旁的攤位，今天攤子擺得滿滿的，人多正好混進去。沿中山路走，別太顯眼。',
        overcast: '多雲時陰的天氣剛好幫我們遮掩行蹤，沿中山路切進嘉應廟攤位，拿到鑰匙馬上閃。',
        thunderstorm: '雷陣雨把嘉應廟前的攤子都吹收了，路面反光又滑，貼著屋簷煞車走，別被甩進港口！',
        haze: '霧霾壓在布袋市區上空，嘉應廟牌樓霧霧的，照著雷達導航慢慢切進巷口拿鑰匙。',
      },
    },
  },
  {
    chapter: 3,
    title: '第 3 章：鐘聲暗號',
    objective: '前往「布袋國小」大門前校道，回收教師聯絡人留下的學區地圖',
    targetX: 650,
    targetZ: 48,
    triggerRadius: 14,
    reward: 2200,
    wantedGain: 0,
    dialogue: {
      speaker: '小嵐 Xiao-Lan',
      role: '搭檔通訊',
      accentColor: '#fb7185',
      line: '聯絡人把布袋海岸密道的備份放到布袋國小門前了，放學鐘聲剛響，過去拿了趕緊往北走！',
    },
  },
  {
    chapter: 4,
    title: '第 4 章：洲南白金',
    objective: '衝往「洲南鹽場結晶池」奪回藏在鹽堆中的交易硬碟',
    targetX: 700,
    targetZ: -610,
    triggerRadius: 16,
    reward: 2800,
    wantedGain: 1,
    dialogue: {
      speaker: '阿海 Ah-Hai',
      role: '行動主導',
      accentColor: '#38bdf8',
      line: '硬碟就在洲南鹽場鹽山之間！警方已經察覺異動，拿完立刻準備撤回市區！',
    },
  },
  {
    chapter: 5,
    title: '第 5 章：塗裝洗牌',
    objective: '全速駛入「布袋塗裝修車廠」更換車色，洗掉警方追蹤',
    targetX: 525,
    targetZ: 120,
    triggerRadius: 10,
    reward: 2500,
    wantedGain: 0,
    clearWantedOnComplete: true,
    dialogue: {
      speaker: '小嵐 Xiao-Lan',
      role: '搭檔通訊',
      accentColor: '#fb7185',
      line: '警車緊咬著不放！直接開進太平路旁的塗裝修車廠重新噴漆，馬上就能消除追蹤訊號！',
      weatherLines: {
        clear: '警車還緊咬著不放！直接開進太平路旁的塗裝修車廠重新噴漆，馬上就能消除追蹤訊號！',
        thunderstorm: '雷陣雨讓路面抓地力掉很多，小心別失控！直接滑進太平路旁的塗裝修車廠重新噴漆消除通緝！',
      },
    },
  },
  {
    chapter: 6,
    title: '第 6 章：西濱狂飆',
    objective: '從 172 交流道駛上「台61線西濱高架橋」北段追蹤載貨車隊',
    targetX: HWY61_X,
    targetZ: -1200,
    triggerRadius: 22,
    reward: 3200,
    wantedGain: 0,
    dialogue: {
      speaker: '阿海 Ah-Hai',
      role: '行動主導',
      accentColor: '#38bdf8',
      line: '車身煥然一新！上 172 交流道單線匝道直衝台61線高架橋，這條 17.6 公里真實西濱直線正是我們的賽道！',
    },
  },
  {
    chapter: 7,
    title: '第 7 章：過溝建德',
    objective: '下過溝交流道前往「過溝建德宮」前廣場攔截北岸走私接頭人',
    targetX: 1260,
    targetZ: -4055,
    triggerRadius: 16,
    reward: 3500,
    wantedGain: 1,
    dialogue: {
      speaker: '小嵐 Xiao-Lan',
      role: '搭檔通訊',
      accentColor: '#fb7185',
      line: '對方車隊從過溝建德宮方向切出去了，趕在廟埕集結前攔下他們的副手！',
    },
  },
  {
    chapter: 8,
    title: '第 8 章：風車海岸',
    objective: '沿北岸防汛道路衝往「北布袋風力發電群」截取衛星訊號',
    targetX: 900,
    targetZ: -4320,
    triggerRadius: 18,
    reward: 3800,
    wantedGain: 0,
    dialogue: {
      speaker: '阿海 Ah-Hai',
      role: '行動主導',
      accentColor: '#38bdf8',
      line: '過溝國小、過溝國中西側就是大風車海堤，海風強到快吹翻車頂——把轉發器架設起來！',
      weatherLines: {
        clear: '晴天的海堤風很大，但視野很好。過溝國中小西側就是大風車海堤，把轉發器架起來！',
        overcast: '多雲時陰的海風壓低了海面水氣，風車葉片呼呼作響。把轉發器架起來就準備撤離！',
        thunderstorm: '雷陣雨中的風車海堤超滑又打雷！轉發器架好就撤，入彎前早點煞車！',
        haze: '霧霾讓整排風車只剩半截輪廓，照著路標進堤防把轉發器架好！',
      },
    },
  },
  {
    chapter: 9,
    title: '第 9 章：新塭魚韻',
    objective: '趕往「新塭水產聚落」與新塭國小東側清查偽造貨櫃單',
    targetX: 310,
    targetZ: 3340,
    triggerRadius: 16,
    reward: 4000,
    wantedGain: 1,
    dialogue: {
      speaker: '小嵐 Xiao-Lan',
      role: '搭檔通訊',
      accentColor: '#fb7185',
      line: '貨單源頭指向新塭養殖集貨中心，沿嘉29或台17線一路南下就能直達，趕快過去截圖存證！',
    },
  },
  {
    chapter: 10,
    title: '第 10 章：東港大寮',
    objective: '沿台17線與 172 縣道切入「大寮振寮聚落」避開路檢並會合',
    targetX: 2215,
    targetZ: -18,
    triggerRadius: 18,
    reward: 4200,
    wantedGain: 0,
    dialogue: {
      speaker: '阿海 Ah-Hai',
      role: '行動主導',
      accentColor: '#38bdf8',
      line: '省道設了臨檢，沿四線道 172 縣道東行切往大寮農漁聚落與貴林國小之間的稻田小路，警察追不上來！',
    },
  },
  {
    chapter: 11,
    title: '第 11 章：景山田野',
    objective: '前往布袋最東端「景山國小」前農路領取關鍵航運密碼',
    targetX: 3710,
    targetZ: -660,
    triggerRadius: 18,
    reward: 4500,
    wantedGain: 0,
    dialogue: {
      speaker: '小嵐 Xiao-Lan',
      role: '搭檔通訊',
      accentColor: '#fb7185',
      line: '老船長退休後住在景山國小附近，他手里有所有外港暗哨的無線電頻率！',
    },
  },
  {
    chapter: 12,
    title: '第 12 章：龍江海堤',
    objective: '折返西岸衝上「龍江海堤景觀公路」攔截南下接駁車隊',
    targetX: 124,
    targetZ: 1480,
    triggerRadius: 18,
    reward: 4800,
    wantedGain: 1,
    dialogue: {
      speaker: '阿海 Ah-Hai',
      role: '行動主導',
      accentColor: '#38bdf8',
      line: '船隊已經南下龍江漁村外海！沿著嘉29海堤消波塊旁一路南飆，別讓海巡和敵方先碰頭！',
    },
  },
  {
    chapter: 13,
    title: '第 13 章：新岑守護',
    objective: '高速通過「新岑國小」南堤入口，切斷對方的陸路接應線',
    targetX: 40,
    targetZ: 2480,
    triggerRadius: 16,
    reward: 5000,
    wantedGain: 1,
    dialogue: {
      speaker: '小嵐 Xiao-Lan',
      role: '搭檔通訊',
      accentColor: '#fb7185',
      line: '新岑國小門口發現接駁休旅車蹤跡，壓過去逼停他們的車隊！',
    },
  },
  {
    chapter: 14,
    title: '第 14 章：好美里密碼',
    objective: '衝抵「好美里 3D 彩繪村廣場」解密最終碼頭與潮汐座標',
    targetX: -1620,
    targetZ: 4415,
    triggerRadius: 16,
    reward: 6000,
    wantedGain: 1,
    dialogue: {
      speaker: '阿海 Ah-Hai',
      role: '行動主導',
      accentColor: '#38bdf8',
      line: '就差最後一步！在好美里彩繪村與好美國小旁解密，馬上就能鎖定商港主船的位置！',
    },
  },
  {
    chapter: 15,
    title: '第 15 章：長堤終局決戰',
    objective: '全速衝入「布袋商港外防波堤燈塔」攔截接應渡輪！',
    targetX: -2420,
    targetZ: 495,
    triggerRadius: 18,
    reward: 12000,
    wantedGain: 2,
    clearWantedOnComplete: true,
    dialogue: {
      speaker: '小嵐 Xiao-Lan',
      role: '布袋終章',
      accentColor: '#fb7185',
      line: '商港長堤的客貨渡輪正在鳴笛準備離岸！踩死油門加氮氣衝向防波堤燈塔，拿下線索後立刻南下追擊台南北門！',
    },
  },
  {
    chapter: 16,
    title: '第 16 章：跨海赴北門',
    objective: '沿台61線南下北門交流道或跨越台17線五王大橋，前往台南「南鯤鯓代天府」廟埕',
    targetX: -1375,
    targetZ: 10105,
    triggerRadius: 18,
    reward: 6500,
    wantedGain: 0,
    dialogue: {
      speaker: '阿海 Ah-Hai',
      role: '跨縣追擊',
      accentColor: '#38bdf8',
      line: '幕後金主連夜沿西濱撤進台南北門！開上台61線一路往南切出八掌溪出海口，在南鯤鯓代天府前攔下接頭人！',
    },
  },
  {
    chapter: 17,
    title: '第 17 章：水晶映夕照',
    objective: '穿越北門遊客中心前往「北門水晶教堂」湖畔廣場，奪取加密海防發報器',
    targetX: -1680,
    targetZ: 12120,
    triggerRadius: 16,
    reward: 7500,
    wantedGain: 1,
    dialogue: {
      speaker: '小嵐 Xiao-Lan',
      role: '搭檔通訊',
      accentColor: '#fb7185',
      line: '對方把最後一台海上加密中繼站藏在北門水晶教堂水岸！拿到就沿濱海路往南衝進井仔腳！',
    },
  },
  {
    chapter: 18,
    title: '第 18 章：井仔腳黃金海鹽',
    objective: '衝抵台南北門最南端「井仔腳瓦盤鹽田」，收網最後的走私貨倉！',
    targetX: -1720,
    targetZ: 13000,
    triggerRadius: 18,
    reward: 15000,
    wantedGain: 0,
    clearWantedOnComplete: true,
    dialogue: {
      speaker: '阿海 & 小嵐',
      role: '南瀛終極收網',
      accentColor: '#34d399',
      line: '日落灑在井仔腳瓦盤鹽田的七彩鹽堆上——只要奪下這座鹽倉，整個嘉南西濱從布袋到北門徹底洗牌！',
    },
  },
];

interface Particle {
  mesh: THREE.Sprite;
  vx: number;
  vy: number;
  vz: number;
  gravity?: number;
  life: number;
  maxLife: number;
  scaleStart: number;
  scaleEnd: number;
}

interface PoliceOfficer {
  id: number;
  visual: HumanVisual;
  x: number;
  y: number;
  z: number;
  yaw: number;
  hp: number;
  shootCooldown: number;
  animTime: number;
  alive: boolean;
  deadTimer: number;
}

interface BulletProjectile {
  mesh: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  damage: number;
}

// 真實 1 分鐘 = 遊戲 1 小時（約 24 分鐘一天）
const DAY_HOURS_PER_SEC = 1 / 60;
// 自適應解析度下限：畫質幾乎無感，但能保住 60FPS
const MIN_RENDER_SCALE = 0.7;
// 目標畫面間隔：固定 60FPS 節奏（高刷新螢幕會略過多餘的幀）
const FRAME_INTERVAL_MS = 1000 / 60;
// 切換時段時，時間以每秒 3 小時的速度平滑推進（不會瞬間跳變）
const HOUR_TWEEN_RATE = 3;
// 環境反射淡出／淡入各需要的秒數
const ENV_FADE_SEC = 1.2;
const WEATHER_ORDER: WeatherState[] = ['clear', 'overcast', 'thunderstorm', 'haze'];
const _vec3B = new THREE.Vector3();
const _vec3C = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class BudaiEngine {
  private container: HTMLElement;
  private onHudUpdate: (snapshot: HudSnapshot) => void;

  private isSoftwareGl: boolean;
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private pmremGenerator!: THREE.PMREMGenerator;
  private currentEnvMap: THREE.Texture | null = null;
  private skyDome!: THREE.Mesh;
  private skyDomeMat!: THREE.MeshBasicMaterial;
  private currentSkyTex: THREE.Texture | null = null;

  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private vignettePass: ShaderPass | null = null;

  private sunLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private interiorLight!: THREE.PointLight;
  private flashlight!: THREE.SpotLight;
  private flashlightTarget!: THREE.Object3D;
  private streetLightPool: THREE.PointLight[] = [];
  private streetLightAccum = 0;
  private vehicleHeadlight!: THREE.SpotLight;
  private vehicleHeadlightTarget!: THREE.Object3D;
  private world!: WorldRefs;
  private audio = new GameAudio();

  private playerVisuals!: Record<ProtagonistId, HumanVisual>;
  private activeProtagonist: ProtagonistId = 'ahhai';
  private protagonistSavedPos: Record<ProtagonistId, { x: number; y: number; z: number; yaw: number }> = {
    ahhai: { x: -92, y: 0, z: 16, yaw: Math.PI },
    xiaolan: { x: -790, y: 0, z: -220, yaw: 0.4 },
  };
  private vehicles: VehicleEntity[] = [];
  private pedestrians: NpcPedestrian[] = [];
  private policeOfficers: PoliceOfficer[] = [];
  private bullets: BulletProjectile[] = [];
  private particles: Particle[] = [];
  private contactShadowTex!: THREE.CanvasTexture;
  private smokeTex!: THREE.CanvasTexture;
  private crackedGlassTex!: THREE.CanvasTexture;
  private missionWaypointMesh!: THREE.Mesh;
  private gpsWaypointMesh!: THREE.Mesh;
  private storyWaypointMesh!: THREE.Mesh;

  // Game State
  private phase: GamePhase = 'title';
  private wastedReason: WastedReason = 'wasted';
  private wastedSlowMoTimer = 0;
  private policeBustTimer = 0;
  private platform: PlatformMode;
  private bloomEnabled = false;
  private timeOfDay: TimeOfDay = 'sunset';
  private worldHour = 18;
  private skyFrame: SkyFrame = createSkyFrame();
  private weather = new WeatherDirector();
  private rain!: RainSystem;
  private envBucket: TimeOfDay | null = null;
  private envCooldown = 0;
  // 環境反射淡入淡出：時段切換時先淡出舊反射，換貼圖後再淡入，避免瞬間跳變
  private envFade = 1;
  private envFadeDir: -1 | 0 | 1 = 0;
  private pendingBucket: TimeOfDay | null = null;
  private currentEnvRT: THREE.WebGLRenderTarget | null = null;
  private renderScale = 1;
  private lowFpsWindows = 0;
  private lastFrameStampMs = 0;
  private wading = false;
  private hourTarget: number | null = null;
  private signalTime = 0;
  private highFpsWindows = 0;
  private cameraMode: CameraMode = 'chase';
  private activeTool: PlayerToolId = 'unarmed';
  private flashlightOn = false;
  private cameraFlashTimer = 0;

  // Sky-Zoom Protagonist Switch Transition
  private skyZoomTimer = 0;
  private readonly skyZoomDuration = 1.35;
  private skyZoomFrom = new THREE.Vector3();
  private skyZoomTo = new THREE.Vector3();

  private cash = 1200;
  private health = 100;
  private armor = 50;
  private wantedLevel = 0;
  private wantedCooldown = 0;
  private nitro = 100;
  private packagesFound = 0;
  private salvageFound = 0;
  private speedTrapsCleared = 0;
  private speedTrapToastCooldown = 0;
  private saltBags = 0;
  private saltDryingActive = false;
  private saltDryingElapsed = 0;
  private readonly saltDryingDuration = 10;

  // Player On-Foot State (Start right outside 布袋觀光魚市 & 布新橋!)
  private playerX = -92;
  private playerY = 0;
  private playerZ = 16;
  private playerVy = 0;
  private playerYaw = Math.PI;
  private walkAnimTime = 0;
  private lastAnimState: 'idle' | 'walk' | 'run' | 'drive_car' | 'drive_scooter' = 'idle';
  private currentVehicle: VehicleEntity | null = null;
  private lastDrivenVehicleId: number | null = 1;
  private uiBlockingInput = false;
  private airborneTime = 0;
  private interiorActionCooldown = 0;

  // Save & Cloud Sync State
  private autoSaveAccum = 0;
  private readonly autoSaveIntervalSec = 12;
  private lastSavedAt: number | null = null;
  private saveSlots: SaveSlotSummary[] = [];
  private cloudUser: CloudUserSummary | null = null;
  private cloudSyncing = false;
  private cloudWriteInFlight = false;
  private onSaveErrorCb: ((err: unknown) => void) | null = null;

  // Real Multiplayer (/mp WebSocket) State — strictly offline single-player until user enters room in MultiplayerModal
  private mpWs: WebSocket | null = null;
  private mpConnected = false;
  private mpConnecting = false;
  private mpManualDisconnect = true;
  private mpPendingAction: 'create' | 'join' = 'join';
  private mpClientId = '';
  private mpRoom = createInitialMultiplayerState().room;
  private mpPlayerName = `海岸車手${Math.floor(100 + Math.random() * 899)}`;
  private mpSendAccum = 0;
  private mpReconnectTimer: number | null = null;
  private mpChat: MpChatMessage[] = [];
  private remotePlayers = new Map<string, RemoteMpVisual>();

  // Story & Intro Cutscene State
  private introElapsed = 0;
  private readonly introDuration = 12.0;
  private introShotIndex = 0;
  private introCaptionTitle = '嘉義縣布袋鎮 · BUDAI COAST';
  private introCaptionSubtitle = '台灣海峽黃金夕陽下，港口與鹽田背後的暗流正在翻湧';
  private storyChapterIndex = 0;
  private storyCompleted = false;
  private activeDialogue: StoryDialogue | null = null;
  private dialogueTimer = 0;

  // Mission & GPS State
  private gpsTarget: { x: number; z: number; name: string } | null = null;
  private mission: MissionState = {
    active: false,
    id: null,
    title: '',
    objective: '',
    timeLeft: 0,
    targetX: 0,
    targetZ: 0,
    progress: 0,
    total: 0,
  };
  private saltTargets: Array<[number, number]> = [
    [675, -625],
    [735, -590],
    [645, -685],
    [770, -675],
  ];
  private campusTargets: Array<[number, number, string]> = [
    [650, 78, '布袋國小'],
    [670, 245, '布袋國中'],
    [1180, -3910, '過溝國中'],
    [-1520, 4445, '好美國小'],
  ];

  // 布袋戲偶急送：從海港戲偶社出發，依序送到嘉應廟、鎮民廣場與布袋國小
  private puppetTargets: Array<[number, number, string]> = [
    [525, -195, '布袋嘉應廟牌樓廣場'],
    [390, 200, '布袋鎮民廣場'],
    [650, 48, '布袋國小校門'],
  ];

  // 海岸快艇巡航：依序通過高跟鞋海灣、外航道、布袋商港外防波堤口後返回遊艇碼頭
  private seaPatrolTargets: Array<[number, number, string]> = [
    [-460, -180, '高跟鞋海灣浮標'],
    [-1120, 40, '布袋外航道浮標'],
    [-1620, 120, '布袋商港防波堤口'],
    [-348, -125, '布袋遊艇碼頭'],
  ];

  // Camera & Feel
  private camPos = new THREE.Vector3(-110, 14, 34);
  private camLook = new THREE.Vector3(-92, 1.5, 16);
  private freeCamYaw = Math.PI;
  private camYawOffset = 0;
  private camPitchOffset = 0.14;
  private lastCamFov = 60;
  private isDraggingCam = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private shakeIntensity = 0;
  private hitstopTimer = 0;
  private toastMessage: string | null = null;
  private toastTimer = 0;
  private titlePanTime = 0;
  private policeSpawnTimer = 0;
  private officerSpawnTimer = 0;
  private officerIdSeq = 1;
  private hitFlashTimer = 0;
  private sprayCooldown = 0;
  private fuelCooldown = 0;
  private lockpickHoldDir: -1 | 0 | 1 = 0;
  private lockpick: LockpickState = {
    active: false,
    vehicleId: null,
    vehicleName: '',
    difficulty: 3,
    currentPin: 0,
    pinsUnlocked: [false, false, false],
    cursorPos: 0.5,
    targetCenter: 0.5,
    targetWidth: 0.18,
    tension: 100,
    lastFeedback: 'none',
  };

  private get playerVisual(): HumanVisual {
    return this.playerVisuals[this.activeProtagonist];
  }

  // Input State
  private heldKeys = new Set<string>();
  private justPressed = new Set<string>();
  private mobileInput: MobileInputState = {
    steerX: 0,
    moveY: 0,
    throttle: false,
    brake: false,
    handbrake: false,
    nitro: false,
    jump: false,
  };

  // Loop & Timing + 60FPS Governor
  private clock = new THREE.Clock();
  private frameId = 0;
  private hudSyncAccum = 0;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private currentFps = 60;
  private visRangeScale = 1.0;
  private disposed = false;

  constructor(
    container: HTMLElement,
    initialPlatform: PlatformMode,
    onHudUpdate: (snapshot: HudSnapshot) => void
  ) {
    this.container = container;
    this.platform = initialPlatform;
    this.onHudUpdate = onHudUpdate;
    this.isSoftwareGl = detectSoftwareGl();
    this.bloomEnabled = initialPlatform === 'desktop' && !this.isSoftwareGl;

    this.initScene();
    this.bindEvents();
    this.applyTimeOfDay(this.timeOfDay);
    this.applyPlatformProfile(this.platform);
    this.saveSlots = loadAllLocalSlots();
    this.lastSavedAt = this.saveSlots[0]?.savedAtMs ?? null;
    this.pushHudSnapshot();
    this.startLoop();
  }

  private initScene(): void {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.setSize(width, height);
    const pxRatio =
      this.platform === 'desktop' ? 1.5 : this.platform === 'tablet' ? 1.25 : 1.05;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, pxRatio)
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0xc98468, 0.00082);
    this.rain = new RainSystem(this.platform === 'desktop' ? 1400 : 700);
    this.scene.add(this.rain.object);
    this.camera = new THREE.PerspectiveCamera(60, width / height, 0.65, 2800);

    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.pmremGenerator.compileEquirectangularShader();

    // Atmospheric Coastal Sky Dome (realistic horizon gradient + sun glow across real-scale coast)
    this.skyDomeMat = new THREE.MeshBasicMaterial({
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
      transparent: true,
    });
    this.skyDome = new THREE.Mesh(new THREE.SphereGeometry(2450, 28, 14), this.skyDomeMat);
    this.scene.add(this.skyDome);

    // Outdoor Sunlight + Sky/Ground Hemisphere + Pooled Warm Interior Light + Flashlight
    this.hemiLight = new THREE.HemisphereLight(0x9ac8eb, 0x3b352c, 0.78);
    this.scene.add(this.hemiLight);

    this.interiorLight = new THREE.PointLight(0xffdca8, 0, 28, 1.3);
    this.scene.add(this.interiorLight);

    this.flashlight = new THREE.SpotLight(0xfff7e2, 0, 48, Math.PI / 5.2, 0.45, 1.3);
    this.flashlightTarget = new THREE.Object3D();
    this.scene.add(this.flashlight);
    this.scene.add(this.flashlightTarget);
    this.flashlight.target = this.flashlightTarget;

    // 8 個動態距離池化路燈光源：僅啟用距離鏡頭/玩家最近的 8 盞夜燈，確保 60FPS 高光影表現
    for (let i = 0; i < 8; i++) {
      const sl = new THREE.PointLight(0xffd18a, 0, 36, 1.55);
      this.scene.add(sl);
      this.streetLightPool.push(sl);
    }

    // 夜間車頭遠光聚光燈
    this.vehicleHeadlight = new THREE.SpotLight(0xfff5dc, 0, 82, Math.PI / 4.2, 0.42, 1.25);
    this.vehicleHeadlightTarget = new THREE.Object3D();
    this.scene.add(this.vehicleHeadlight);
    this.scene.add(this.vehicleHeadlightTarget);
    this.vehicleHeadlight.target = this.vehicleHeadlightTarget;

    this.sunLight = new THREE.DirectionalLight(0xffb56b, 2.0);
    this.sunLight.position.set(-140, 48, 80);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.width =
      this.platform === 'desktop' ? 2048 : this.platform === 'tablet' ? 1024 : 512;
    this.sunLight.shadow.mapSize.height =
      this.platform === 'desktop' ? 2048 : this.platform === 'tablet' ? 1024 : 512;
    const d = this.platform === 'desktop' ? 72 : this.platform === 'tablet' ? 54 : 32;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 360;
    this.sunLight.shadow.radius = 2.0;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.022;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.contactShadowTex = createContactShadowTexture();
    this.smokeTex = createSmokeParticleTexture();
    this.crackedGlassTex = createCrackedGlassTexture(maxAniso);

    this.world = buildBudaiWorld(
      this.scene,
      maxAniso,
      this.isSoftwareGl,
      this.platform === 'mobile'
    );

    this.playerVisuals = {
      ahhai: createProtagonistMesh('ahhai', this.contactShadowTex),
      xiaolan: createProtagonistMesh('xiaolan', this.contactShadowTex),
    };
    this.playerVisuals.ahhai.root.position.set(this.playerX, 0, this.playerZ);
    this.playerVisuals.xiaolan.root.position.set(
      this.protagonistSavedPos.xiaolan.x,
      0,
      this.protagonistSavedPos.xiaolan.z
    );
    this.playerVisuals.xiaolan.root.visible = true;
    this.scene.add(this.playerVisuals.ahhai.root);
    this.scene.add(this.playerVisuals.xiaolan.root);

    this.missionWaypointMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(2.6, 2.6, 28, 20, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0.34,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.missionWaypointMesh.visible = false;
    this.scene.add(this.missionWaypointMesh);

    this.gpsWaypointMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(2.2, 2.2, 32, 20, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.34,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.gpsWaypointMesh.visible = false;
    this.scene.add(this.gpsWaypointMesh);

    this.storyWaypointMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(3.1, 3.1, 38, 22, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xf43f5e,
        transparent: true,
        opacity: 0.38,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.storyWaypointMesh.visible = false;
    this.scene.add(this.storyWaypointMesh);

    this.spawnInitialVehicles();
    this.spawnSidewalkPedestrians();
  }

  private setupPostProcessing(width: number, height: number): void {
    this.composer?.dispose();
    if (this.isSoftwareGl || this.platform !== 'desktop' || !this.bloomEnabled) {
      this.composer = null;
      this.bloomPass = null;
      this.vignettePass = null;
      return;
    }

    const renderTarget = new THREE.WebGLRenderTarget(width, height, {
      samples: 2,
      type: THREE.HalfFloatType,
    });
    const composer = new EffectComposer(this.renderer, renderTarget);
    composer.addPass(new RenderPass(this.scene, this.camera));

    // Threshold 0.85 lets lamps, car headlights, and neon signage glow cleanly in desktop mode
    const bloom = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      0.32,
      0.4,
      0.85
    );
    composer.addPass(bloom);

    const coastalPass = new ShaderPass(BudaiCoastalShader);
    composer.addPass(coastalPass);

    composer.addPass(new OutputPass());

    this.composer = composer;
    this.bloomPass = bloom;
    this.vignettePass = coastalPass;
  }

  private spawnInitialVehicles(): void {
    const pickVariant = (idx: number): TaiwanStreetCarVariant =>
      TAIWAN_STREET_CAR_VARIANTS[idx % TAIWAN_STREET_CAR_VARIANTS.length];

    const starterList: Array<{
      kind: VehicleKind;
      name: string;
      color: number;
      x: number;
      z: number;
      yaw: number;
      variant?: TaiwanStreetCarVariant;
    }> = [
      { kind: 'sports', name: '布袋黑金 GT 跑車', color: 0x111827, x: -96, z: 12, yaw: Math.PI },
      { kind: 'pickup', name: '鮮蚵海港貨卡', color: 0x0284c7, x: -84, z: 22, yaw: 0 },
      {
        kind: 'sedan',
        name: pickVariant(2).name,
        color: pickVariant(2).defaultColors[0],
        x: -74,
        z: 24,
        yaw: Math.PI / 2,
        variant: pickVariant(2),
      },
      { kind: 'scooter', name: '台式白牌 125 機車', color: 0xdc2626, x: -80, z: 12, yaw: Math.PI / 2 },
      {
        kind: 'sedan',
        name: pickVariant(5).name,
        color: pickVariant(5).defaultColors[0],
        x: -790,
        z: -220,
        yaw: Math.PI / 2,
        variant: pickVariant(5),
      },
      { kind: 'sports', name: '台61線西濱超跑', color: 0xea580c, x: HWY61_X - 7, z: 24, yaw: Math.PI },
      { kind: 'pickup', name: '商港貨櫃運輸車', color: 0x0369a1, x: -1490, z: 420, yaw: Math.PI / 2 },
      {
        kind: 'sedan',
        name: pickVariant(8).name,
        color: pickVariant(8).defaultColors[1],
        x: 700,
        z: -720,
        yaw: Math.PI / 2,
        variant: pickVariant(8),
      },
      {
        kind: 'sedan',
        name: pickVariant(11).name,
        color: pickVariant(11).defaultColors[1],
        x: 1260,
        z: -4020,
        yaw: Math.PI / 2,
        variant: pickVariant(11),
      },
      { kind: 'suv', name: '大寮農漁越野 SUV', color: 0x4d7c0f, x: 2180, z: 16, yaw: -Math.PI / 2 },
      { kind: 'scooter', name: '龍江海堤機車', color: 0x0d9488, x: 160, z: 1480, yaw: 0 },
      { kind: 'suv', name: '好美里彩繪村休旅 SUV', color: 0x0284c7, x: -1480, z: 4380, yaw: Math.PI / 2 },
      {
        kind: 'sedan',
        name: pickVariant(9).name,
        color: pickVariant(9).defaultColors[0],
        x: 160,
        z: 2540,
        yaw: 0,
        variant: pickVariant(9),
      },
      { kind: 'scooter', name: '北堤風電巡檢機車', color: 0xf59e0b, x: 960, z: -4220, yaw: Math.PI / 2 },
      { kind: 'sports', name: '五王大橋海岸跑車', color: 0x0ea5e9, x: 1063, z: 9920, yaw: 0 },
      {
        kind: 'sedan',
        name: pickVariant(4).name,
        color: pickVariant(4).defaultColors[1],
        x: -1375,
        z: 10200,
        yaw: -Math.PI / 2,
        variant: pickVariant(4),
      },
      { kind: 'pickup', name: '井仔腳鹽田海鹽貨卡', color: 0xf8fafc, x: -1480, z: 13040, yaw: Math.PI / 2 },
      // 停泊於布袋漁港、遊艇碼頭、商港、高跟鞋海灣、好美寮潟湖與北門外海的可駕駛快艇
      { kind: 'boat', name: '布袋觀光快艇', color: 0x0284c7, x: -152, z: 62, yaw: Math.PI },
      { kind: 'boat', name: '遊艇碼頭競速艇', color: 0xf8fafc, x: -355, z: -152, yaw: -Math.PI / 2 },
      { kind: 'boat', name: '商港海巡快艇', color: 0xea580c, x: -1490, z: 200, yaw: Math.PI },
      { kind: 'boat', name: '高跟鞋海灣遊艇', color: 0x0ea5e9, x: -955, z: -200, yaw: Math.PI / 2 },
      { kind: 'boat', name: '好美寮潟湖汽艇', color: 0x10b981, x: -1455, z: 4880, yaw: Math.PI },
      { kind: 'boat', name: '北門鹽海巡航艇', color: 0xf59e0b, x: -1855, z: 11880, yaw: Math.PI },
    ];

    let idCounter = 1;
    starterList.forEach((s) => {
      const visual = createVehicleMesh(
        s.kind,
        s.color,
        this.contactShadowTex,
        this.isSoftwareGl,
        s.variant
      );
      const yHint = Math.abs(s.x - HWY61_X) <= 24 ? 11.5 : 0;
      const y = s.kind === 'boat' || this.world.isWaterAt(s.x, s.z)
        ? -0.35
        : this.world.groundHeightAt(s.x, s.z, yHint);
      visual.root.position.set(s.x, y, s.z);
      visual.root.rotation.y = s.yaw;
      this.scene.add(visual.root);

      const specs = this.getSpecsForKind(s.kind);
      this.vehicles.push({
        id: idCounter++,
        kind: s.kind,
        name: s.name,
        colorHex: s.color,
        rimStyle: visual.rimStyle,
        rimColorHex: visual.rimColorHex,
        accelLevel: 0,
        topSpeedLevel: 0,
        driftAngle: 0,
        streetVariant: s.variant,
        visual,
        x: s.x,
        y,
        z: s.z,
        vy: 0,
        yaw: s.yaw,
        speed: 0,
        steerAngle: 0,
        ...specs,
        isPolice: false,
        aiAxis: 'z',
        aiDir: 1,
        aiLaneCoord: s.x,
        aiBaseRoute: s.x,
        aiRouteMin: s.z - 200,
        aiRouteMax: s.z + 200,
        occupiedByPlayer: false,
        driverRemoved: true,
        tierRank: 0,
        flashTimer: 0,
        glassHp: 2,
      });
    });

    // Real-scale Multi-Year Taiwan Street Cars (Toyota Altis / Camry, Nissan Sentra / Teana / Tiida) + Trucks/SUVs/Scooters
    // 44 active NPC vehicles dynamically recycled around the player along real-scale ROAD_SPANS & Hwy 61 for stable 60FPS!
    const streetPalette = [0xf8fafc, 0xdbe2ea, 0x94a3b8, 0x334155, 0x0f172a, 0xb91c1c, 0x0369a1, 0x15803d, 0xd97706];
    const extraKinds: VehicleKind[] = ['suv', 'pickup', 'scooter'];
    const trafficSpans = ROAD_SPANS.filter((sp) => sp.max - sp.min >= 180);

    for (let i = 0; i < 44; i++) {
      const isHwy61Npc = i % 7 === 0;
      const useTaiwanCar = i % 4 !== 3; // 75% Taiwan street sedans/hatchbacks (Altis, Camry, Sentra, Teana, Tiida)
      const variant = useTaiwanCar
        ? TAIWAN_STREET_CAR_VARIANTS[(i * 3 + Math.floor(i / 4)) % TAIWAN_STREET_CAR_VARIANTS.length]
        : undefined;
      const kind: VehicleKind = variant ? variant.vehicleKind : extraKinds[i % extraKinds.length];
      const colorHex = variant
        ? variant.defaultColors[i % variant.defaultColors.length]
        : streetPalette[i % streetPalette.length];

      let axis: 'x' | 'z' = 'z';
      let baseRoute = HWY61_X;
      let rMin = -4350;
      let rMax = 13150;
      let dir: 1 | -1 = i % 2 === 0 ? 1 : -1;
      let laneOffset = dir > 0 ? 7.0 : -7.0;

      if (!isHwy61Npc) {
        const span = trafficSpans[(i * 5) % trafficSpans.length];
        axis = span.axis === 'ns' ? 'z' : 'x';
        baseRoute = span.coord;
        rMin = span.min + 12;
        rMax = span.max - 12;
        dir = Math.floor(i / 2) % 2 === 0 ? 1 : -1;
        // 4-lane roads use outer or inner lane well clear of the 2.2m central median; 2-lane roads use +/-3.2m
        if (span.lanes === 4) {
          laneOffset = dir > 0 ? (i % 2 === 0 ? 7.2 : 3.6) : (i % 2 === 0 ? -7.2 : -3.6);
        } else {
          laneOffset = dir > 0 ? 3.2 : -3.2;
        }
      }

      const laneCoord = axis === 'z' ? baseRoute + laneOffset : baseRoute - laneOffset;
      const frac = ((i * 0.273) % 0.85) + 0.08;
      const posAlong = rMin + (rMax - rMin) * frac;
      const x = axis === 'z' ? laneCoord : posAlong;
      const z = axis === 'z' ? posAlong : laneCoord;
      const yaw = axis === 'z' ? (dir > 0 ? 0 : Math.PI) : dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      const y = this.world.groundHeightAt(x, z, isHwy61Npc ? 11.5 : 0);

      const visual = createVehicleMesh(
        kind,
        colorHex,
        this.contactShadowTex,
        this.isSoftwareGl,
        variant
      );
      populateVehicleWithNpcCrew(visual, kind, false, i + 7);
      visual.root.position.set(x, y, z);
      visual.root.rotation.y = yaw;
      this.scene.add(visual.root);

      const tierRank: 0 | 1 | 2 = i < 24 ? 0 : i < 34 ? 1 : 2;
      const specs = this.getSpecsForKind(kind);
      const displayName = variant
        ? variant.name
        : kind === 'scooter'
          ? '布袋街頭機車'
          : kind === 'pickup'
            ? '海港漁業貨卡'
            : '海濱休旅 SUV';

      this.vehicles.push({
        id: idCounter++,
        kind,
        name: displayName,
        colorHex,
        rimStyle: visual.rimStyle,
        rimColorHex: visual.rimColorHex,
        accelLevel: 0,
        topSpeedLevel: 0,
        driftAngle: 0,
        streetVariant: variant,
        visual,
        x,
        y,
        z,
        vy: 0,
        yaw,
        speed: isHwy61Npc ? 26 : 12 + (i % 5) * 2.2,
        steerAngle: 0,
        ...specs,
        isPolice: false,
        aiAxis: axis,
        aiDir: dir,
        aiLaneCoord: laneCoord,
        aiBaseRoute: baseRoute,
        aiRouteMin: rMin,
        aiRouteMax: rMax,
        occupiedByPlayer: false,
        driverRemoved: false,
        tierRank,
        flashTimer: 0,
        glassHp: 2,
      });
    }

    // 22 Roadside Parked Locked Cars aligned neatly along real-scale roads (Toyota Altis/Camry + Nissan Sentra/Teana/Tiida + Trucks/SUVs)
    const baySpots: Array<[number, number, number, VehicleKind, string, number, TaiwanStreetCarVariant?]> = [
      [-54, 10.6, Math.PI / 2, 'sedan', '2021 Toyota Altis Hybrid (魚市中山路)', 0xf1f5f9, TAIWAN_STREET_CAR_VARIANTS[2]],
      [-36, 10.6, Math.PI / 2, 'sedan', '2016 Nissan Big Tiida 5D (中山路)', 0x0284c7, TAIWAN_STREET_CAR_VARIANTS[12]],
      [10, 10.6, Math.PI / 2, 'sports', '2020 Toyota Camry 旗艦版 (中山路)', 0x090d16, TAIWAN_STREET_CAR_VARIANTS[5]],
      [95, 10.6, Math.PI / 2, 'pickup', '路邊上鎖貨卡 (市區西段)', 0x0369a1],
      [220, 10.6, Math.PI / 2, 'sedan', '2015 Nissan Super Sentra (市區中段)', 0x94a3b8, TAIWAN_STREET_CAR_VARIANTS[7]],
      [480, 10.6, Math.PI / 2, 'sedan', '2011 Nissan Teana 2.5 XV (公所旁)', 0x0f172a, TAIWAN_STREET_CAR_VARIANTS[10]],
      [710, 8.2, Math.PI / 2, 'sedan', '2014 Toyota Altis 尊爵 (布袋國小旁)', 0xf8fafc, TAIWAN_STREET_CAR_VARIANTS[1]],
      [512, 146, Math.PI / 2, 'sports', '2021 Nissan All-New Sentra (修車廠旁)', 0xea580c, TAIWAN_STREET_CAR_VARIANTS[8]],
      [-770, -234.6, Math.PI / 2, 'suv', '路邊上鎖休旅 (高跟鞋公園)', 0x15803d],
      [-730, -234.6, Math.PI / 2, 'sedan', '2009 Nissan Tiida 5D (海景園區)', 0xbe123c, TAIWAN_STREET_CAR_VARIANTS[11]],
      [-1450, 310.6, Math.PI / 2, 'pickup', '路邊上鎖商港貨卡 (布袋商港)', 0x0284c7],
      [-1520, 310.6, Math.PI / 2, 'sedan', '2015 Toyota Camry 2.5 (旅運中心)', 0x475569, TAIWAN_STREET_CAR_VARIANTS[4]],
      [-62.6, 48, 0, 'scooter', '路邊上鎖重型白牌機車 (漁港路)', 0xdc2626],
      [334.6, 86, 0, 'sedan', '2006 Toyota Altis 1.8 (新興路)', 0xe2e8f0, TAIWAN_STREET_CAR_VARIANTS[0]],
      [1046, 105, 0, 'suv', '路邊上鎖休旅車 (台17線市區段)', 0x4d7c0f],
      [1046, 220, 0, 'pickup', '路邊上鎖養殖貨卡 (台17線南段)', 0x0369a1],
      [1220, -4008, Math.PI / 2, 'sedan', '2006 Nissan Teana 2.3 (過溝建德宮)', 0x1e293b, TAIWAN_STREET_CAR_VARIANTS[9]],
      [1360, -4008, Math.PI / 2, 'sedan', '2008 Toyota Camry 2.4 (過溝聚落)', 0x111827, TAIWAN_STREET_CAR_VARIANTS[3]],
      [-1560, 4391, Math.PI / 2, 'suv', '路邊上鎖休旅 (好美里彩繪村)', 0x0d9488],
      [-1410, 10194, Math.PI / 2, 'sedan', '2007 Nissan Sentra M1 (南鯤鯓)', 0xcbd5e1, TAIWAN_STREET_CAR_VARIANTS[6]],
      [-1474, 12154, Math.PI / 2, 'sports', '路邊上鎖水晶跑車 (北門教堂)', 0x0284c7],
      [-1474, 13034, Math.PI / 2, 'pickup', '路邊上鎖鹽田貨卡 (井仔腳)', 0xd97706],
    ];

    baySpots.forEach(([bx, bz, byaw, bKind, bName, bColor, variant], idx) => {
      const visual = createVehicleMesh(bKind, bColor, this.contactShadowTex, this.isSoftwareGl, variant);
      const y = this.world.groundHeightAt(bx, bz, 0);
      visual.root.position.set(bx, y, bz);
      visual.root.rotation.y = byaw;
      this.scene.add(visual.root);

      const specs = this.getSpecsForKind(bKind);
      this.vehicles.push({
        id: idCounter++,
        kind: bKind,
        name: bName,
        colorHex: bColor,
        rimStyle: visual.rimStyle,
        rimColorHex: visual.rimColorHex,
        accelLevel: 0,
        topSpeedLevel: 0,
        driftAngle: 0,
        streetVariant: variant,
        visual,
        x: bx,
        y,
        z: bz,
        vy: 0,
        yaw: byaw,
        speed: 0,
        steerAngle: 0,
        ...specs,
        isPolice: false,
        aiAxis: 'z',
        aiDir: 1,
        aiLaneCoord: bx,
        aiBaseRoute: bx,
        aiRouteMin: bz - 50,
        aiRouteMax: bz + 50,
        occupiedByPlayer: false,
        driverRemoved: true,
        isParkedLocked: true,
        tierRank: idx < 12 ? 0 : idx < 18 ? 1 : 2,
        flashTimer: 0,
        glassHp: 2,
      });
    });

    // Police Cruisers (布袋派出所、商港巡邏車、台17線巡邏)
    this.spawnPoliceCruiser(525, 16, Math.PI, true);
    this.spawnPoliceCruiser(-1480, 320, Math.PI / 2, true);
    this.spawnPoliceCruiser(1062, -720, 0, false);
  }

  private spawnSidewalkPedestrians(): void {
    const routes: Array<[number, number, number, number]> = [
      [-86, 4, -86, 32],
      [-58, 9, 24, 9],
      [-104, -18, -72, -18],
      [-820, -232, -750, -232],
      [-800, -168, -760, -168],
      [152, 42, 152, 92],
      [332, 48, 332, 112],
      [480, 7, 560, 7],
      [680, -695, 740, -695],
      [-1640, 4392, -1520, 4392],
      [152, 1450, 152, 1520],
      [-1520, 311, -1440, 311],
      [1200, -4032, 1300, -4032],
      [1044, 40, 1044, 140],
      [-1460, 10192, -1360, 10192],
      [-74, -12, -48, -12],
      [552, -18, 552, 60],
      [-780, -195, -730, -195],
      [690, -630, 740, -630],
      [38, 146, 110, 146],
      [-1500, 11912, -1440, 11912],
      [2172, -28, 2172, 68],
    ];
    const shirts = ['#0369a1', '#be123c', '#0f766e', '#b45309', '#475569', '#15803d', '#ca8a04'];
    const skins = ['#e5b699', '#d89f7c', '#ecc6ae', '#d49d79'];

    routes.forEach(([x1, z1, x2, z2], idx) => {
      const visual = createRealisticHumanMesh(
        {
          skinHex: skins[idx % skins.length],
          shirtHex: shirts[idx % shirts.length],
          shirtPattern: idx % 3 === 0 ? 'hawaiian' : idx % 3 === 1 ? 'jacket' : 'casual',
          pantsHex: idx % 2 === 0 ? '#1e293b' : '#334155',
          headgear: idx % 3 === 1 ? 'ponytail' : 'swept',
          lipstick: idx % 3 === 1,
          shades: idx % 4 === 0,
          scale: idx % 3 === 1 ? 0.94 : 1.0,
        },
        this.contactShadowTex
      );
      const t0 = (idx * 0.23) % 1;
      const px = THREE.MathUtils.lerp(x1, x2, t0);
      const pz = THREE.MathUtils.lerp(z1, z2, t0);
      const py = this.world.groundHeightAt(px, pz, 0);
      visual.root.position.set(px, py, pz);
      this.scene.add(visual.root);

      const tierRank: 0 | 1 | 2 = idx < 8 ? 0 : idx < 14 ? 1 : 2;
      this.pedestrians.push({
        visual,
        x1,
        z1,
        x2,
        z2,
        t: t0,
        dir: idx % 2 === 0 ? 1 : -1,
        speed: 1.5 + (idx % 4) * 0.28,
        animTime: idx * 1.1,
        tierRank,
      });
    });

    // Spawn 55 Animated Uniformed Students Inside All 11 Real Budai School Campuses
    const bagPalette = ['#1e293b', '#be123c', '#0369a1', '#0f766e', '#b45309'];
    const tiePalette = ['#dc2626', '#1e40af', '#f59e0b'];
    const peColors = ['#0284c7', '#16a34a', '#dc2626', '#f59e0b'];
    this.world.studentSpawnSpecs.forEach((sp, sIdx) => {
      const isGirl = sIdx % 2 === 1;
      const isPe = sp.isRunning || sIdx % 5 === 2;
      const visual = createRealisticHumanMesh(
        {
          skinHex: skins[sIdx % skins.length],
          shirtHex: isPe
            ? peColors[sIdx % peColors.length]
            : sp.kind === 'junior_high'
              ? '#f8fafc'
              : '#fef9c3',
          shirtPattern: isPe
            ? 'pe_track'
            : sp.kind === 'junior_high'
              ? 'uniform_jhs'
              : 'uniform_elem',
          pantsHex: sp.kind === 'junior_high' ? '#1e293b' : '#1d4ed8',
          headgear: isGirl ? 'ponytail' : 'swept',
          backpack: !sp.isRunning,
          backpackHex: bagPalette[sIdx % bagPalette.length],
          tieColorHex: isPe ? undefined : tiePalette[sIdx % tiePalette.length],
          scale: sp.kind === 'elementary' ? 0.78 : 0.9,
          withShadow: false,
        },
        this.contactShadowTex
      );
      const t0 = ((sIdx * 0.37) % 0.9) + 0.05;
      const sx = THREE.MathUtils.lerp(sp.x1, sp.x2, t0);
      const sz = THREE.MathUtils.lerp(sp.z1, sp.z2, t0);
      visual.root.position.set(sx, this.world.groundHeightAt(sx, sz, 0), sz);
      this.scene.add(visual.root);

      this.pedestrians.push({
        visual,
        x1: sp.x1,
        z1: sp.z1,
        x2: sp.x2,
        z2: sp.z2,
        t: t0,
        dir: sIdx % 2 === 0 ? 1 : -1,
        speed: sp.isRunning ? 3.2 + (sIdx % 3) * 0.45 : 1.35 + (sIdx % 3) * 0.25,
        animTime: sIdx * 0.85,
        tierRank: 0,
        isStudent: true,
        isRunning: sp.isRunning,
      });
    });
  }

  private spawnPoliceCruiser(x: number, z: number, yaw: number, parked = false): VehicleEntity {
    const visual = createVehicleMesh('police', 0x0f172a, this.contactShadowTex, this.isSoftwareGl);
    populateVehicleWithNpcCrew(visual, 'police', true, Math.floor(Math.abs(x + z)) + 1);
    const y = this.world.groundHeightAt(x, z, 0);
    visual.root.position.set(x, y, z);
    visual.root.rotation.y = yaw;
    this.scene.add(visual.root);

    const specs = this.getSpecsForKind('police');
    const ent: VehicleEntity = {
      id: Date.now() + Math.floor(Math.random() * 10000),
      kind: 'police',
      name: '嘉義縣警局巡邏車',
      colorHex: 0x0f172a,
      rimStyle: visual.rimStyle,
      rimColorHex: visual.rimColorHex,
      accelLevel: 0,
      topSpeedLevel: 0,
      driftAngle: 0,
      visual,
      x,
      y,
      z,
      vy: 0,
      yaw,
      speed: parked ? 0 : 20,
      steerAngle: 0,
      ...specs,
      isPolice: true,
      aiAxis: 'z',
      aiDir: 1,
      aiLaneCoord: x,
      aiBaseRoute: x,
      aiRouteMin: z - 400,
      aiRouteMax: z + 400,
      occupiedByPlayer: false,
      driverRemoved: false,
      tierRank: 0,
      flashTimer: 0,
      glassHp: 2,
    };
    this.vehicles.push(ent);
    return ent;
  }

  private getSpecsForKind(kind: VehicleKind) {
    return getBaseSpecsForKind(kind);
  }

  // --- PUBLIC API ---

  public setSaveErrorHandler(cb: ((err: unknown) => void) | null): void {
    this.onSaveErrorCb = cb;
  }

  public async refreshSaveSlots(cloudUser: CloudUserSummary | null): Promise<void> {
    this.cloudUser = cloudUser;
    const localSlots = loadAllLocalSlots();
    if (!cloudUser || !cloudUser.emailVerified) {
      this.saveSlots = localSlots;
      this.lastSavedAt = this.saveSlots[0]?.savedAtMs ?? this.lastSavedAt;
      this.pushHudSnapshot();
      return;
    }

    this.cloudSyncing = true;
    this.pushHudSnapshot();
    try {
      const cloudSlots = await loadCloudSlots();
      this.saveSlots = mergeSaveSlots(localSlots, cloudSlots);
      this.lastSavedAt = this.saveSlots[0]?.savedAtMs ?? this.lastSavedAt;
    } catch (err) {
      this.saveSlots = localSlots;
      this.onSaveErrorCb?.(err);
    } finally {
      this.cloudSyncing = false;
      this.pushHudSnapshot();
    }
  }

  public exportSavePayload(): BudaiSavePayload {
    const px = this.currentVehicle ? this.currentVehicle.x : this.playerX;
    const py = this.currentVehicle ? this.currentVehicle.y : this.playerY;
    const pz = this.currentVehicle ? this.currentVehicle.z : this.playerZ;
    const yaw = this.currentVehicle ? this.currentVehicle.yaw : this.playerYaw;

    const ahhaiPos =
      this.activeProtagonist === 'ahhai'
        ? { x: px, y: py, z: pz, yaw }
        : { ...this.protagonistSavedPos.ahhai };
    const xiaolanPos =
      this.activeProtagonist === 'xiaolan'
        ? { x: px, y: py, z: pz, yaw }
        : { ...this.protagonistSavedPos.xiaolan };

    const collectedPackages: number[] = [];
    this.world.collectibles.forEach((c, idx) => {
      if (c.collected) collectedPackages.push(idx);
    });

    const collectedSalvages: number[] = [];
    this.world.seaSalvageItems.forEach((s, idx) => {
      if (s.collected) collectedSalvages.push(idx);
    });

    const clearedSpeedTraps: number[] = [];
    this.world.speedTrapGates.forEach((tr, idx) => {
      if (tr.cleared) clearedSpeedTraps.push(idx);
    });

    // Save current vehicle, last driven vehicle, customized/upgraded vehicles, and starter GT (capped <= 12)
    const savedVehIds = new Set<number>();
    const vehiclesToSave: SavedVehicleState[] = [];
    const pushVehicle = (v: VehicleEntity | undefined) => {
      if (!v || savedVehIds.has(v.id) || v.isPolice || vehiclesToSave.length >= 12) return;
      savedVehIds.add(v.id);
      vehiclesToSave.push({
        id: v.id,
        colorHex: v.colorHex,
        rimStyle: v.rimStyle,
        rimColorHex: v.rimColorHex,
        accelLevel: v.accelLevel,
        topSpeedLevel: v.topSpeedLevel,
        x: v.x,
        y: v.y,
        z: v.z,
        yaw: v.yaw,
        glassHp: v.glassHp,
        unlocked: !v.isParkedLocked,
      });
    };

    if (this.currentVehicle && !this.currentVehicle.isPolice) {
      pushVehicle(this.currentVehicle);
    }
    if (this.lastDrivenVehicleId !== null) {
      pushVehicle(this.vehicles.find((v) => v.id === this.lastDrivenVehicleId));
    }
    for (const v of this.vehicles) {
      if (vehiclesToSave.length >= 12) break;
      if (v.accelLevel > 0 || v.topSpeedLevel > 0 || v.id <= 4 || (v.kind === 'boat' && v.id <= 23)) {
        pushVehicle(v);
      }
    }

    return sanitizeSavePayload({
      version: 1,
      platform: this.platform,
      bloomEnabled: this.bloomEnabled,
      timeOfDay: this.timeOfDay,
      worldHour: this.worldHour,
      weather: this.weather.state,
      activeProtagonist: this.activeProtagonist,
      ahhaiPos,
      xiaolanPos,
      playerX: px,
      playerY: py,
      playerZ: pz,
      playerYaw: yaw,
      cash: this.cash,
      health: this.health,
      armor: this.armor,
      nitro: this.nitro,
      saltBags: this.saltBags,
      storyChapterIndex: this.storyChapterIndex,
      storyCompleted: this.storyCompleted,
      activeTool: this.activeTool,
      flashlightOn: this.flashlightOn,
      radioStation: this.audio.getRadioStation(),
      lastDrivenVehicleId: this.lastDrivenVehicleId,
      inVehicle: Boolean(this.currentVehicle),
      gpsTarget: this.gpsTarget ? { ...this.gpsTarget } : null,
      collectedPackages,
      collectedSalvages,
      clearedSpeedTraps,
      vehicles: vehiclesToSave,
    });
  }

  public async saveProgress(
    slotId: SaveSlotId = 'autosave',
    showFeedback = true
  ): Promise<SaveSlotSummary | null> {
    if (this.phase !== 'playing' && this.phase !== 'paused') {
      return null;
    }
    const px = this.currentVehicle ? this.currentVehicle.x : this.playerX;
    const py = this.currentVehicle ? this.currentVehicle.y : this.playerY;
    const pz = this.currentVehicle ? this.currentVehicle.z : this.playerZ;
    const district = this.world.getDistrictAt(px, pz, py);
    const storyChapter = this.storyCompleted
      ? BUDAI_STORY_CHAPTERS.length
      : Math.min(BUDAI_STORY_CHAPTERS.length, this.storyChapterIndex + 1);
    const payload = this.exportSavePayload();

    const localSummary = saveLocalSlot({
      slotId,
      district,
      storyChapter,
      payload,
    });
    this.lastSavedAt = localSummary.savedAtMs;
    this.saveSlots = mergeSaveSlots(
      loadAllLocalSlots(),
      this.saveSlots.filter((s) => s.source !== 'local')
    );

    if (showFeedback) {
      this.audio.playPickup();
      this.showToast(
        this.cloudUser?.emailVerified
          ? `已保存「${localSummary.slotLabel}」，正同步雲端...`
          : `已保存進度至「${localSummary.slotLabel}」`
      );
    }
    this.pushHudSnapshot();

    if (this.cloudUser?.emailVerified) {
      if (slotId === 'autosave' && this.cloudWriteInFlight) {
        return localSummary;
      }
      this.cloudWriteInFlight = true;
      this.cloudSyncing = true;
      this.pushHudSnapshot();
      try {
        const synced = await saveCloudSlot({
          slotId,
          district,
          storyChapter,
          payload,
        });
        if (synced) {
          this.saveSlots = mergeSaveSlots(loadAllLocalSlots(), [
            ...this.saveSlots.filter((s) => s.slotId !== slotId && s.source !== 'local'),
            synced,
          ]);
          this.lastSavedAt = synced.savedAtMs;
          if (showFeedback) {
            this.showToast(`「${synced.slotLabel}」已成功保存並同步至 Google 雲端存檔！`);
          }
          this.pushHudSnapshot();
          return synced;
        }
      } catch (err) {
        this.onSaveErrorCb?.(err);
        if (showFeedback) {
          this.showToast(`「${localSummary.slotLabel}」已本機保存（雲端同步失敗）`);
        }
      } finally {
        this.cloudWriteInFlight = false;
        this.cloudSyncing = false;
        this.pushHudSnapshot();
      }
    }

    return localSummary;
  }

  public saveToLocalSync(): void {
    if (this.phase !== 'playing' && this.phase !== 'paused') return;
    const px = this.currentVehicle ? this.currentVehicle.x : this.playerX;
    const py = this.currentVehicle ? this.currentVehicle.y : this.playerY;
    const pz = this.currentVehicle ? this.currentVehicle.z : this.playerZ;
    const district = this.world.getDistrictAt(px, pz, py);
    const storyChapter = this.storyCompleted
      ? BUDAI_STORY_CHAPTERS.length
      : Math.min(BUDAI_STORY_CHAPTERS.length, this.storyChapterIndex + 1);
    const summary = saveLocalSlot({
      slotId: 'autosave',
      district,
      storyChapter,
      payload: this.exportSavePayload(),
    });
    this.lastSavedAt = summary.savedAtMs;
    this.saveSlots = mergeSaveSlots(
      loadAllLocalSlots(),
      this.saveSlots.filter((s) => s.source !== 'local')
    );
  }

  public applySavePayload(rawPayload: BudaiSavePayload, toastMsg?: string): void {
    const data = sanitizeSavePayload(rawPayload);
    this.audio.unlock();
    this.clearPoliceCombat();
    this.wantedLevel = 0;
    this.wantedCooldown = 0;
    this.policeBustTimer = 0;
    this.wastedSlowMoTimer = 0;
    this.hitFlashTimer = 0;
    this.mission.active = false;
    this.mission.id = null;
    this.missionWaypointMesh.visible = false;
    this.saltDryingActive = false;
    this.saltDryingElapsed = 0;

    if (this.currentVehicle) {
      this.exitVehicle();
    }

    if (this.platform !== data.platform) {
      this.platform = data.platform;
      this.applyPlatformProfile(data.platform);
    }
    if (this.bloomEnabled !== data.bloomEnabled) {
      this.bloomEnabled = data.bloomEnabled;
      const w = this.container.clientWidth || window.innerWidth;
      const h = this.container.clientHeight || window.innerHeight;
      this.setupPostProcessing(w, h);
    }

    this.weather.force(data.weather);
    this.hourTarget = null;
    this.worldHour = data.worldHour;
    this.timeOfDay = data.timeOfDay;
    this.syncDayPhase(true);

    this.cash = data.cash;
    this.health = Math.max(35, data.health);
    this.armor = data.armor;
    this.nitro = data.nitro;
    this.saltBags = data.saltBags;
    this.activeTool = data.activeTool;
    this.flashlightOn = data.flashlightOn && data.activeTool === 'flashlight';
    if (!this.flashlightOn) this.flashlight.intensity = 0;
    this.audio.setRadioStation(data.radioStation);

    // Collectibles
    const pkgSet = new Set(data.collectedPackages);
    this.packagesFound = 0;
    this.world.collectibles.forEach((c, idx) => {
      const got = pkgSet.has(idx);
      c.collected = got;
      c.mesh.visible = !got;
      if (got) this.packagesFound++;
    });

    const salSet = new Set(data.collectedSalvages);
    this.salvageFound = 0;
    this.world.seaSalvageItems.forEach((s, idx) => {
      const got = salSet.has(idx);
      s.collected = got;
      s.mesh.visible = !got;
      if (got) this.salvageFound++;
    });

    const trapSet = new Set(data.clearedSpeedTraps);
    this.speedTrapsCleared = 0;
    this.world.speedTrapGates.forEach((tr, idx) => {
      const cleared = trapSet.has(idx);
      tr.cleared = cleared;
      if (cleared) this.speedTrapsCleared++;
    });

    // Vehicles
    for (const sv of data.vehicles) {
      const veh = this.vehicles.find((v) => v.id === sv.id);
      if (!veh) continue;
      veh.colorHex = sv.colorHex;
      veh.rimStyle = sv.rimStyle;
      veh.rimColorHex = sv.rimColorHex;
      veh.accelLevel = sv.accelLevel;
      veh.topSpeedLevel = sv.topSpeedLevel;
      const specs = computeUpgradedSpecs(veh.kind, veh.accelLevel, veh.topSpeedLevel);
      veh.accel = specs.accel;
      veh.maxSpeed = specs.maxSpeed;
      veh.turnSpeed = specs.turnSpeed;
      applyVehicleWorkshopAppearance(veh.visual, veh.colorHex, veh.rimStyle, veh.rimColorHex);
      if (sv.unlocked) veh.isParkedLocked = false;
      veh.x = sv.x;
      veh.y = sv.y;
      veh.z = sv.z;
      veh.yaw = sv.yaw;
      veh.speed = 0;
      veh.visual.root.position.set(sv.x, sv.y, sv.z);
      veh.visual.root.rotation.y = sv.yaw;
      if (sv.glassHp >= 2) {
        this.restoreVehicleGlass(veh);
      } else {
        veh.glassHp = 2;
        this.damageVehicleGlass(veh, 2 - sv.glassHp, sv.x, sv.y + 1.2, sv.z);
      }
    }

    // Protagonists & position
    this.protagonistSavedPos.ahhai = { ...data.ahhaiPos };
    this.protagonistSavedPos.xiaolan = { ...data.xiaolanPos };
    this.activeProtagonist = data.activeProtagonist;
    const other: ProtagonistId = data.activeProtagonist === 'ahhai' ? 'xiaolan' : 'ahhai';
    const otherPos = this.protagonistSavedPos[other];
    this.playerVisuals[other].root.position.set(otherPos.x, otherPos.y, otherPos.z);
    this.playerVisuals[other].root.rotation.y = otherPos.yaw;
    this.playerVisuals[other].root.visible = true;
    applyHumanPose(this.playerVisuals[other], 'idle', 0);

    this.playerX = data.playerX;
    this.playerY = data.playerY;
    this.playerZ = data.playerZ;
    this.playerYaw = data.playerYaw;
    this.freeCamYaw = data.playerYaw;
    this.playerVy = 0;

    this.lastDrivenVehicleId = data.lastDrivenVehicleId;
    if (data.inVehicle && data.lastDrivenVehicleId !== null) {
      const targetVeh =
        this.vehicles.find((v) => v.id === data.lastDrivenVehicleId) ?? this.vehicles[0];
      if (targetVeh) {
        targetVeh.x = data.playerX;
        targetVeh.y = data.playerY;
        targetVeh.z = data.playerZ;
        targetVeh.yaw = data.playerYaw;
        targetVeh.speed = 0;
        targetVeh.visual.root.position.set(targetVeh.x, targetVeh.y, targetVeh.z);
        targetVeh.visual.root.rotation.y = targetVeh.yaw;
        this.enterVehicle(targetVeh, true);
      }
    } else {
      this.playerVisual.root.position.set(this.playerX, this.playerY, this.playerZ);
      this.playerVisual.root.rotation.y = this.playerYaw;
      this.playerVisual.root.visible = true;
      if (this.playerVisual.contactShadow) this.playerVisual.contactShadow.visible = true;
      applyHumanPose(this.playerVisual, 'idle', 0);
    }

    // Story & GPS
    this.storyCompleted = data.storyCompleted || data.storyChapterIndex >= BUDAI_STORY_CHAPTERS.length;
    this.storyChapterIndex = Math.min(data.storyChapterIndex, BUDAI_STORY_CHAPTERS.length - 1);
    if (this.storyCompleted) {
      this.storyWaypointMesh.visible = false;
    } else {
      const ch = BUDAI_STORY_CHAPTERS[this.storyChapterIndex];
      const deckHint = Math.abs(ch.targetX - HWY61_X) <= 24 ? 11.5 : 0;
      this.storyWaypointMesh.position.set(
        ch.targetX,
        this.world.groundHeightAt(ch.targetX, ch.targetZ, deckHint) + 19,
        ch.targetZ
      );
      this.storyWaypointMesh.visible = true;
    }

    if (data.gpsTarget) {
      this.gpsTarget = { ...data.gpsTarget };
      this.gpsWaypointMesh.position.set(data.gpsTarget.x, 16, data.gpsTarget.z);
      this.gpsWaypointMesh.visible = true;
    } else {
      this.gpsTarget = null;
      this.gpsWaypointMesh.visible = false;
    }

    // Snap camera immediately to loaded position
    const camDist = this.currentVehicle ? 10 : 5.6;
    const camH = this.currentVehicle ? 4.2 : 2.8;
    this.camPos.set(
      this.playerX - Math.sin(this.playerYaw) * camDist,
      this.playerY + camH,
      this.playerZ - Math.cos(this.playerYaw) * camDist
    );
    this.camLook.set(this.playerX, this.playerY + 1.4, this.playerZ);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);

    this.autoSaveAccum = 0;
    this.phase = 'playing';
    this.showToast(toastMsg ?? '已載入保存進度，歡迎回到布袋鎮！');
    this.pushHudSnapshot();
  }

  public loadSlotProgress(slotId: SaveSlotId): boolean {
    const found =
      this.saveSlots.find((s) => s.slotId === slotId) ??
      loadAllLocalSlots().find((s) => s.slotId === slotId);
    if (!found) {
      this.showToast('找不到該存檔槽資料');
      return false;
    }
    this.applySavePayload(found.payload, `已載入「${found.slotLabel}」（第 ${found.storyChapter} 章）`);
    return true;
  }

  public async deleteSlotProgress(slotId: SaveSlotId): Promise<void> {
    deleteLocalSlot(slotId);
    if (this.cloudUser?.emailVerified) {
      try {
        await deleteCloudSlot(slotId);
      } catch (err) {
        this.onSaveErrorCb?.(err);
      }
    }
    await this.refreshSaveSlots(this.cloudUser);
    this.showToast('已清除該存檔槽紀錄');
  }

  public continueSavedGame(): boolean {
    const latest = this.saveSlots[0] ?? getLatestLocalSlot();
    if (!latest) return false;
    this.applySavePayload(latest.payload, `歡迎回來！已讀取「${latest.slotLabel}」`);
    return true;
  }

  public startNewGame(): void {
    this.clearPoliceCombat();
    this.wantedLevel = 0;
    this.wantedCooldown = 0;
    this.cash = 1200;
    this.health = 100;
    this.armor = 50;
    this.nitro = 100;
    this.saltBags = 0;
    this.packagesFound = 0;
    this.salvageFound = 0;
    this.speedTrapsCleared = 0;
    this.world.collectibles.forEach((c) => {
      c.collected = false;
      c.mesh.visible = true;
    });
    this.world.seaSalvageItems.forEach((s) => {
      s.collected = false;
      s.mesh.visible = true;
    });
    this.world.speedTrapGates.forEach((tr) => {
      tr.cleared = false;
    });
    this.gpsTarget = null;
    this.gpsWaypointMesh.visible = false;
    this.mission.active = false;
    this.mission.id = null;
    this.missionWaypointMesh.visible = false;
    this.phase = 'title';
    this.startGame(false);
  }

  public startGame(skipCutscene = false): void {
    this.audio.unlock();
    if (this.phase === 'title') {
      if (skipCutscene) {
        this.finishIntroCutscene();
      } else {
        this.beginIntroCutscene();
      }
      return;
    }
    if (this.phase === 'wasted') {
      this.health = 100;
      this.armor = 50;
      this.wantedLevel = 0;
      this.wastedSlowMoTimer = 0;
      this.policeBustTimer = 0;
      this.hitFlashTimer = 0;
      this.clearPoliceCombat();
      this.exitVehicle();
      this.playerX = -92;
      this.playerZ = 16;
      this.playerY = 0;
      this.phase = 'playing';
      if (!this.currentVehicle && this.vehicles.length > 0) {
        this.enterVehicle(this.vehicles[0]);
      }
      void this.saveProgress('autosave', false);
      this.showToast(
        this.wastedReason === 'busted'
          ? '已從布袋派出所交保釋放，繼續你的海岸行動！'
          : '已於布袋海港醫護站重生，繼續你的海岸行動！'
      );
      this.pushHudSnapshot();
    } else if (this.phase === 'paused') {
      this.phase = 'playing';
      this.pushHudSnapshot();
    }
  }

  private beginIntroCutscene(): void {
    this.exitVehicle();
    this.phase = 'intro';
    this.introElapsed = 0;
    this.introShotIndex = 0;
    this.introCaptionTitle = '嘉義縣布袋鎮 · BUDAI COAST';
    this.introCaptionSubtitle = '海風吹過高跟鞋教堂與觀光漁市——大布袋的暗流正式揭開序幕';
    this.storyChapterIndex = 0;
    this.storyCompleted = false;
    this.activeDialogue = null;
    this.dialogueTimer = 0;

    // Position both GTA 6 style protagonists side by side at Budai Fish Market boardwalk
    this.playerVisuals.ahhai.root.visible = true;
    this.playerVisuals.xiaolan.root.visible = true;
    this.playerVisuals.ahhai.root.position.set(-90.4, 0, 23);
    this.playerVisuals.xiaolan.root.position.set(-88.7, 0, 23.4);
    this.playerVisuals.ahhai.root.rotation.y = Math.PI;
    this.playerVisuals.xiaolan.root.rotation.y = Math.PI;
    if (this.playerVisuals.ahhai.contactShadow) this.playerVisuals.ahhai.contactShadow.visible = true;
    if (this.playerVisuals.xiaolan.contactShadow) this.playerVisuals.xiaolan.contactShadow.visible = true;

    this.audio.playIntroStinger();
    this.pushHudSnapshot();
  }

  public skipIntro(): void {
    if (this.phase !== 'intro') return;
    this.finishIntroCutscene();
  }

  private finishIntroCutscene(): void {
    this.phase = 'playing';
    this.protagonistSavedPos.ahhai = { x: -96, y: 0, z: 12, yaw: Math.PI };
    this.protagonistSavedPos.xiaolan = { x: -790, y: 0, z: -220, yaw: 0.4 };

    // Keep Xiaolan waiting realistically at High-Heel Ocean Park when 阿海 starts
    this.playerVisuals.xiaolan.root.position.set(
      this.protagonistSavedPos.xiaolan.x,
      this.world.groundHeightAt(this.protagonistSavedPos.xiaolan.x, this.protagonistSavedPos.xiaolan.z, 0),
      this.protagonistSavedPos.xiaolan.z
    );
    this.playerVisuals.xiaolan.root.rotation.y = this.protagonistSavedPos.xiaolan.yaw;
    this.playerVisuals.xiaolan.root.visible = true;
    applyHumanPose(this.playerVisuals.xiaolan, 'idle', 0);

    this.playerX = -96;
    this.playerZ = 12;
    this.playerY = this.world.groundHeightAt(-96, 12, 0);
    this.playerYaw = Math.PI;

    if (this.vehicles.length > 0) {
      this.vehicles[0].x = -96;
      this.vehicles[0].z = 12;
      this.vehicles[0].y = this.world.groundHeightAt(-96, 12, 0);
      this.vehicles[0].yaw = Math.PI;
      this.vehicles[0].speed = 0;
      this.enterVehicle(this.vehicles[0]);
    }

    this.camPos.set(-96, 4.1, 22);
    this.camLook.set(-96, 1.3, 6);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
    this.activateStoryChapter(0);
    this.saveToLocalSync();
    this.showToast('單人探索模式啟動！系統會自動保存進度（按 F5 可隨時快速存檔）');
    this.pushHudSnapshot();
  }

  private activateStoryChapter(index: number): void {
    if (index >= BUDAI_STORY_CHAPTERS.length) {
      this.storyCompleted = true;
      this.storyWaypointMesh.visible = false;
      this.audio.playMissionComplete();
      this.triggerDialogue({
        speaker: '阿海 & 小嵐',
        role: '主線全 18 章破關',
        accentColor: '#34d399',
        line: '從嘉義布袋漁港一路南征至台南北門井仔腳瓦盤鹽田，整條嘉南西濱海岸已經完全由我們掌控！自由模式、曬鹽賺錢與特技挑戰持續開放！',
      });
      return;
    }
    this.storyChapterIndex = index;
    const ch = BUDAI_STORY_CHAPTERS[index];
    const deckHint = Math.abs(ch.targetX - HWY61_X) <= 24 ? 11.5 : 0;
    this.storyWaypointMesh.position.set(
      ch.targetX,
      this.world.groundHeightAt(ch.targetX, ch.targetZ, deckHint) + 19,
      ch.targetZ
    );
    this.storyWaypointMesh.visible = true;
    this.triggerDialogue(ch.dialogue);
  }

  private triggerDialogue(dlg: StoryDialogue): void {
    this.activeDialogue = dlg;
    this.dialogueTimer = 7.2;
    this.audio.playRadioChirp();
  }

  public switchProtagonist(): void {
    if (this.phase !== 'playing' || this.skyZoomTimer > 0) return;

    const fromX = this.currentVehicle ? this.currentVehicle.x : this.playerX;
    const fromY = this.currentVehicle ? this.currentVehicle.y : this.playerY;
    const fromZ = this.currentVehicle ? this.currentVehicle.z : this.playerZ;
    const fromYaw = this.currentVehicle ? this.currentVehicle.yaw : this.playerYaw;

    // Save departing protagonist spot on map cleanly
    if (this.currentVehicle) {
      this.exitVehicle();
    }
    this.protagonistSavedPos[this.activeProtagonist] = {
      x: fromX,
      y: fromY,
      z: fromZ,
      yaw: fromYaw,
    };
    const prevVisual = this.playerVisual;
    prevVisual.root.position.set(fromX, fromY, fromZ);
    prevVisual.root.rotation.y = fromYaw;
    prevVisual.root.visible = true;
    applyHumanPose(prevVisual, 'idle', 0);

    const next: ProtagonistId = this.activeProtagonist === 'ahhai' ? 'xiaolan' : 'ahhai';
    this.activeProtagonist = next;
    const target = this.protagonistSavedPos[next];
    this.playerX = target.x;
    this.playerY = this.world.groundHeightAt(target.x, target.z, target.y);
    this.playerZ = target.z;
    this.playerYaw = target.yaw;
    this.playerVy = 0;
    this.freeCamYaw = target.yaw;

    const nextVisual = this.playerVisual;
    nextVisual.root.position.set(this.playerX, this.playerY, this.playerZ);
    nextVisual.root.rotation.y = this.playerYaw;
    nextVisual.root.visible = true;
    if (nextVisual.contactShadow) nextVisual.contactShadow.visible = true;
    applyHumanPose(nextVisual, 'idle', 0);

    // Trigger GTA 6 signature 3-stage Aerial Sky-Zoom Swoop!
    this.skyZoomFrom.set(fromX, fromY, fromZ);
    this.skyZoomTo.set(this.playerX, this.playerY, this.playerZ);
    this.skyZoomTimer = this.skyZoomDuration;
    this.audio.playSkyZoomWhoosh();
    this.showToast(`高空衛星切換：${next === 'ahhai' ? '阿海 Ah-Hai' : '小嵐 Xiao-Lan'}`);
    this.pushHudSnapshot();
  }

  public setPhase(next: GamePhase): void {
    this.phase = next;
    this.heldKeys.clear();
    this.pushHudSnapshot();
  }

  public togglePause(): void {
    if (this.phase === 'playing') {
      this.phase = 'paused';
      this.heldKeys.clear();
      void this.saveProgress('autosave', false);
    } else if (this.phase === 'paused') {
      this.phase = 'playing';
    }
    this.pushHudSnapshot();
  }

  public setGpsTarget(x: number, z: number, name: string): void {
    this.gpsTarget = { x, z, name };
    this.gpsWaypointMesh.position.set(x, 16, z);
    this.gpsWaypointMesh.visible = true;
    this.showToast(`GPS 導航已設定：${name}`);
    this.pushHudSnapshot();
  }

  public clearGpsTarget(): void {
    this.gpsTarget = null;
    this.gpsWaypointMesh.visible = false;
    this.pushHudSnapshot();
  }

  public teleportTo(targetX: number, targetZ: number, label: string): void {
    const rSearch = [0, 12, 20, 28, 36];
    const preferElev = Math.abs(targetX - HWY61_X) <= 24 ? 11.5 : 0;
    let safeX = THREE.MathUtils.clamp(targetX, WORLD_BOUNDS.minX + 60, WORLD_BOUNDS.maxX - 60);
    let safeZ = THREE.MathUtils.clamp(targetZ, WORLD_BOUNDS.minZ + 60, WORLD_BOUNDS.maxZ - 60);
    let safeY = this.world.groundHeightAt(safeX, safeZ, preferElev);

    outer: for (const rad of rSearch) {
      const steps = rad === 0 ? 1 : 8;
      for (let i = 0; i < steps; i++) {
        const ang = (i / steps) * Math.PI * 2;
        const cx = THREE.MathUtils.clamp(targetX + Math.cos(ang) * rad, WORLD_BOUNDS.minX + 60, WORLD_BOUNDS.maxX - 60);
        const cz = THREE.MathUtils.clamp(targetZ + Math.sin(ang) * rad, WORLD_BOUNDS.minZ + 60, WORLD_BOUNDS.maxZ - 60);
        const cy = this.world.groundHeightAt(cx, cz, preferElev);
        if (!this.world.isWaterAt(cx, cz) && !this.collidesWithBuildings(cx, cz, 2.2, cy)) {
          safeX = cx;
          safeZ = cz;
          safeY = cy;
          break outer;
        }
      }
    }

    if (this.currentVehicle) {
      this.currentVehicle.x = safeX;
      this.currentVehicle.z = safeZ;
      this.currentVehicle.y = safeY;
      this.currentVehicle.vy = 0;
      this.currentVehicle.speed = 0;
      this.currentVehicle.visual.root.position.set(safeX, safeY, safeZ);
    } else {
      this.playerVisual.root.position.set(safeX, safeY, safeZ);
    }
    this.playerX = safeX;
    this.playerY = safeY;
    this.playerZ = safeZ;
    this.playerVy = 0;
    if (!this.currentVehicle) {
      this.freeCamYaw = this.playerYaw;
    }
    this.camPos.set(safeX - Math.sin(this.playerYaw) * 14, safeY + 8, safeZ - Math.cos(this.playerYaw) * 14);
    this.camLook.set(safeX, safeY + 1.5, safeZ);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
    this.showToast(`已快速傳送至：${label}`);
    this.pushHudSnapshot();
  }

  public setPlatformMode(mode: PlatformMode): void {
    if (this.platform === mode) return;
    this.platform = mode;
    this.applyPlatformProfile(mode);
    const labelMap: Record<PlatformMode, string> = {
      desktop: '已切換：電腦 100% 60FPS 高畫質引擎',
      tablet: '已切換：平板均衡高畫質 (觸控介面)',
      mobile: '已切換：手機流暢觸控版 (極速 60fps 優化)',
    };
    this.showToast(labelMap[mode]);
    this.pushHudSnapshot();
  }

  public toggleBloom(): void {
    this.bloomEnabled = !this.bloomEnabled;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.setupPostProcessing(width, height);
    this.showToast(
      this.bloomEnabled
        ? '已開啟電影光暈 Bloom 後製（可隨時關閉保 60FPS）'
        : '已關閉 Bloom 後製：鎖定電腦版 100% 60FPS 極速直連渲染'
    );
    this.pushHudSnapshot();
  }

  private applyPlatformProfile(mode: PlatformMode): void {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;

    if (!this.isSoftwareGl) {
      this.renderScale = 1;
      this.applyPixelRatio();
      const shadowRes = mode === 'desktop' ? 2048 : mode === 'tablet' ? 1024 : 512;
      this.sunLight.shadow.mapSize.width = shadowRes;
      this.sunLight.shadow.mapSize.height = shadowRes;
      if (this.sunLight.shadow.map) {
        this.sunLight.shadow.map.dispose();
        this.sunLight.shadow.map = null;
      }
    }

    const d = mode === 'desktop' ? 72 : mode === 'tablet' ? 54 : 32;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.updateProjectionMatrix();

    this.renderer.toneMappingExposure = mode === 'desktop' ? 1.04 : 1.08;
    this.world.waterMaterial.clearcoat = this.isSoftwareGl
      ? 0.2
      : mode === 'desktop'
        ? 0.65
        : mode === 'tablet'
          ? 0.35
          : 0;

    const maxTier = mode === 'desktop' ? 2 : mode === 'tablet' ? 1 : 0;
    for (const v of this.vehicles) {
      if (!v.occupiedByPlayer && !v.isPolice) {
        v.visual.root.visible = v.tierRank <= maxTier;
      }
    }
    for (const p of this.pedestrians) {
      p.visual.root.visible = p.tierRank <= maxTier;
    }

    if (mode === 'desktop' && this.bloomEnabled) {
      this.setupPostProcessing(width, height);
    } else {
      this.composer?.dispose();
      this.composer = null;
      this.bloomPass = null;
      this.vignettePass = null;
    }
  }

  public cycleTimeOfDay(): TimeOfDay {
    const order: TimeOfDay[] = ['sunset', 'noon', 'night'];
    // 若正在過渡中，以目標時段為基準，連按也會依序前進
    const current = this.hourTarget !== null ? presetForHour(this.hourTarget) : this.timeOfDay;
    const next = order[(order.indexOf(current) + 1) % order.length];
    this.applyTimeOfDay(next);
    const names: Record<TimeOfDay, string> = {
      sunset: '布袋黃金夕陽 (Golden Hour)',
      noon: '嘉義海風正午 (Coastal Noon)',
      night: '港灣霓虹夜色 (Neon Night)',
    };
    this.showToast(`時段切換：${names[next]}`);
    this.pushHudSnapshot();
    return next;
  }

  public applyTimeOfDay(tod: TimeOfDay): void {
    if (this.phase === 'title') {
      // 標題畫面：直接設定，方便預覽
      this.hourTarget = null;
      this.worldHour = hourForPreset(tod);
      this.syncDayPhase(true);
    } else {
      // 遊戲中：平滑過渡到目標時段
      this.hourTarget = hourForPreset(tod);
    }
  }

  /** 切換動態天氣（晴朗 → 多雲時陰 → 雷陣雨 → 霧霾 → 晴朗） */
  public cycleWeather(): WeatherState {
    const i = WEATHER_ORDER.indexOf(this.weather.state);
    const next = WEATHER_ORDER[(i + 1) % WEATHER_ORDER.length];
    this.weather.force(next);
    this.syncDayPhase(false, 0);
    this.showToast(`天氣切換：${WEATHER_LABEL[next]}`);
    this.pushHudSnapshot();
    return next;
  }

  // --- 連續日夜與天氣：每幀插值；環境貼圖只在時段切換時節流重建 ---
  private syncDayPhase(force: boolean, dt = 0): void {
    const bucket = presetForHour(this.worldHour);
    this.timeOfDay = bucket;

    if (force) {
      this.rebuildEnvironment(bucket);
      this.envFade = 1;
      this.envFadeDir = 0;
      this.pendingBucket = null;
    } else if (bucket !== this.envBucket) {
      this.pendingBucket = bucket;
      this.envFadeDir = -1;
    } else if (this.pendingBucket !== null) {
      // 時間又回到目前的時段：取消切換，淡回來
      this.pendingBucket = null;
      this.envFadeDir = 1;
    }

    if (this.envFadeDir !== 0) {
      this.envFade = THREE.MathUtils.clamp(this.envFade + (this.envFadeDir * dt) / ENV_FADE_SEC, 0, 1);
      if (this.envFadeDir < 0 && this.envFade <= 0) {
        this.rebuildEnvironment(this.pendingBucket ?? bucket);
        this.pendingBucket = null;
        this.envFadeDir = 1;
      } else if (this.envFadeDir > 0 && this.envFade >= 1) {
        this.envFadeDir = 0;
      }
    }

    this.scene.environmentIntensity = this.envFade;
    this.skyDomeMat.opacity = this.envFade;

    sampleSky(this.skyFrame, this.worldHour, this.weather.levels, this.weather.flash);
    this.applySkyFrame();
  }

  private rebuildEnvironment(tod: TimeOfDay): void {
    const skyTex = createCoastalEnvTexture(tod);
    const envRT = this.pmremGenerator.fromEquirectangular(skyTex);
    this.currentEnvRT?.dispose();
    this.currentEnvRT = envRT;
    this.currentEnvMap = envRT.texture;
    this.scene.environment = this.currentEnvMap;
    this.currentSkyTex?.dispose();
    this.currentSkyTex = skyTex;
    this.skyDomeMat.map = skyTex;
    this.skyDomeMat.needsUpdate = true;
    this.envBucket = tod;
    this.envCooldown = 2.5;
  }

  private applySkyFrame(): void {
    const f = this.skyFrame;
    this.sunLight.color.copy(f.sunColor);
    this.sunLight.intensity = f.sunIntensity;
    this.hemiLight.color.copy(f.hemiSky);
    this.hemiLight.groundColor.copy(f.hemiGround);
    this.hemiLight.intensity = f.hemiIntensity;

    if (!(this.scene.background instanceof THREE.Color)) {
      this.scene.background = new THREE.Color();
    }
    (this.scene.background as THREE.Color).copy(f.fogColor);
    const fog = this.scene.fog as THREE.FogExp2;
    fog.color.copy(f.fogColor);
    fog.density = f.fogDensity;
    this.skyDomeMat.color.copy(f.domeTint);

    this.world.waterMaterial.color.copy(f.waterBase);
    this.world.waterUniforms.uSunDir.value.copy(f.sunPos).normalize();
    this.world.waterUniforms.uSunColor.value.copy(f.waterSun);
    this.world.waterUniforms.uDeepColor.value.copy(f.waterDeep);
    this.world.waterUniforms.uShallowColor.value.copy(f.waterShallow);

    for (const m of this.world.streetLampGlowMats) m.emissiveIntensity = f.lampEmissive;
    this.world.lampGroundGlowMat.opacity = Math.min(0.42, Math.max(0, (f.lampEmissive - 0.15) * 0.24));
    for (const m of this.world.signEmissiveMats) m.emissiveIntensity = f.signEmissive;
    for (const m of this.world.facadeMaterials) m.emissiveIntensity = f.facadeEmissive;
    if (this.bloomPass) this.bloomPass.strength = f.bloom;

    // 動態更新路面反光參數：晴天乾燥消光 ↔ 雷陣雨濕滑積水強反光
    const roadSurface = interpolateRoadSurface(this.weather.levels.wetness, this.isSoftwareGl);
    for (const rm of this.world.roadMaterials) {
      rm.roughness = roadSurface.roughness;
      rm.metalness = roadSurface.metalness;
      rm.envMapIntensity = roadSurface.envMapIntensity;
      rm.clearcoat = roadSurface.clearcoat;
      rm.clearcoatRoughness = roadSurface.clearcoatRoughness;
    }
  }

  // --- 自適應效能：先降像素比（畫質幾乎無感），仍不足才縮短遠景 ---
  private setRenderScale(scale: number): void {
    this.renderScale = scale;
    this.applyPixelRatio();
  }

  private applyPixelRatio(): void {
    if (this.isSoftwareGl) return;
    const cap = this.platform === 'desktop' ? 1.5 : this.platform === 'tablet' ? 1.25 : 1.05;
    const pr = Math.min(window.devicePixelRatio, cap) * this.renderScale;
    this.renderer.setPixelRatio(pr);
    this.composer?.setPixelRatio(pr);
  }

  private runPerformanceGovernor(fps: number): void {
    if (fps < 50) {
      this.lowFpsWindows++;
      this.highFpsWindows = 0;
    } else if (fps >= 58) {
      this.highFpsWindows++;
      this.lowFpsWindows = 0;
    } else {
      this.lowFpsWindows = 0;
      this.highFpsWindows = 0;
    }

    if (this.lowFpsWindows >= 2) {
      this.lowFpsWindows = 0;
      if (this.renderScale > MIN_RENDER_SCALE + 1e-3) {
        this.setRenderScale(Math.max(MIN_RENDER_SCALE, this.renderScale - 0.1));
      } else {
        this.visRangeScale = Math.max(0.55, this.visRangeScale - 0.08);
      }
    } else if (this.highFpsWindows >= 6) {
      this.highFpsWindows = 0;
      if (this.renderScale < 1) {
        this.setRenderScale(Math.min(1, this.renderScale + 0.05));
      } else if (this.visRangeScale < 1) {
        this.visRangeScale = Math.min(1, this.visRangeScale + 0.05);
      }
    }
  }

  public cycleCameraMode(): void {
    const order: CameraMode[] = ['chase', 'hood', 'cinematic'];
    this.cameraMode = order[(order.indexOf(this.cameraMode) + 1) % order.length];
    const labels: Record<CameraMode, string> = {
      chase: '第三人稱追焦視角',
      hood: '車頭極速視角',
      cinematic: '電影遠景視角',
    };
    this.showToast(`攝影機：${labels[this.cameraMode]}`);
    this.pushHudSnapshot();
  }

  public toggleMute(): void {
    this.audio.unlock();
    const m = this.audio.toggleMute();
    this.showToast(m ? '音效與音樂已靜音' : '音效與音樂已開啟');
    this.pushHudSnapshot();
  }

  public toggleBgm(): void {
    this.audio.unlock();
    const enabled = this.audio.toggleBgm();
    this.showToast(enabled ? `背景音樂開啟：${this.audio.getBgmLabel()}` : '背景音樂已暫停');
    this.pushHudSnapshot();
  }

  public cycleRadioStation(): void {
    this.audio.unlock();
    const st = this.audio.cycleRadioStation();
    this.audio.playRadioChirp();
    this.showToast(`GTA6 車載電台：${RADIO_STATION_LABELS[st]}`);
    this.pushHudSnapshot();
  }

  public setRadioStation(station: RadioStationId): void {
    this.audio.unlock();
    this.audio.setRadioStation(station);
    this.audio.playRadioChirp();
    this.showToast(`電台切換至：${RADIO_STATION_LABELS[station]}`);
    this.pushHudSnapshot();
  }

  public selectTool(tool: PlayerToolId): void {
    this.audio.unlock();
    if (tool === 'oyster_meal') {
      if (this.health >= 100) {
        this.showToast('體力已經 100% 滿格！');
      } else if (this.cash < 80) {
        this.showToast('現金不足 $80，無法購買鮮蚵能量便當！');
      } else {
        this.cash -= 80;
        this.health = Math.min(100, this.health + 45);
        this.audio.playPickup();
        this.showToast('享用隨身鮮蚵能量便當 (-$80)，生命值回復 +45！');
      }
      this.pushHudSnapshot();
      return;
    }
    this.activeTool = tool;
    this.flashlightOn = tool === 'flashlight';
    if (!this.flashlightOn) {
      this.flashlight.intensity = 0;
    }
    const labels: Record<PlayerToolId, string> = {
      unarmed: '裝備：徒手自由行動',
      flashlight: '開啟：戰術強光手電筒（夜間與室內照明）',
      camera: '裝備：Leonida 海岸相機（按 E 或拍照鍵打卡領 $350）',
      lockpick_kit: '裝備：萬能撬鎖組（撬鎖成功區間加大、耐力倍增）',
      oyster_meal: '鮮蚵能量便當',
    };
    this.showToast(labels[tool]);
    this.pushHudSnapshot();
  }

  public useCameraPhotoCheckin(): void {
    this.audio.unlock();
    if (this.cameraFlashTimer > 0) return;
    this.cameraFlashTimer = 1.2;
    this.audio.playCameraShutter();
    const px = this.currentVehicle ? this.currentVehicle.x : this.playerX;
    const pz = this.currentVehicle ? this.currentVehicle.z : this.playerZ;
    const district = this.world.getDistrictAt(px, pz, this.playerY);
    this.cash += 350;
    this.spawnParticles(px, this.playerY + 1.4, pz, 8, 0xfef08a, 4);
    this.showToast(`海岸打卡攝影「${district}」！社群按讚賞金 +$350`);
    this.pushHudSnapshot();
  }

  public setMobileInput(patch: Partial<MobileInputState>): void {
    Object.assign(this.mobileInput, patch);
  }

  public triggerVehicleToggle(): void {
    this.audio.unlock();
    this.handleEnterExitVehicle();
  }

  public triggerAction(): void {
    this.audio.unlock();
    if (this.activeTool === 'camera') {
      this.useCameraPhotoCheckin();
      return;
    }
    this.tryAcceptNearbyMission();
  }

  public triggerHorn(): void {
    this.audio.unlock();
    this.audio.playHorn();
  }

  public setUiBlockingInput(blocked: boolean): void {
    this.uiBlockingInput = blocked;
    if (blocked) {
      this.heldKeys.clear();
      this.justPressed.clear();
      this.mobileInput = {
        steerX: 0,
        moveY: 0,
        throttle: false,
        brake: false,
        handbrake: false,
        nitro: false,
        jump: false,
      };
    }
  }

  public getWorkshopTargetVehicle(): VehicleEntity | null {
    if (this.currentVehicle) return this.currentVehicle;
    if (this.lastDrivenVehicleId !== null) {
      const last = this.vehicles.find((v) => v.id === this.lastDrivenVehicleId);
      if (last) return last;
    }
    const px = this.playerX;
    const pz = this.playerZ;
    let nearest: VehicleEntity | null = null;
    let bestDist = 14;
    for (const v of this.vehicles) {
      if (v.isParkedLocked) continue;
      const d = Math.hypot(v.x - px, v.z - pz);
      if (d < bestDist) {
        bestDist = d;
        nearest = v;
      }
    }
    return nearest ?? this.vehicles[0] ?? null;
  }

  public purchaseVehiclePaint(colorHex: number): { ok: boolean; message: string } {
    const v = this.getWorkshopTargetVehicle();
    if (!v) return { ok: false, message: '找不到可改裝車輛' };
    if (v.colorHex === colorHex) return { ok: false, message: '目前已經是這個車色塗裝' };

    const opt = PAINT_OPTIONS.find((p) => p.hex === colorHex);
    const cost = opt?.cost ?? 250;
    if (this.cash < cost) {
      this.showToast(`遊戲幣不足！需要 $${cost.toLocaleString()}`);
      return { ok: false, message: `遊戲幣不足 $${cost}` };
    }

    this.cash -= cost;
    v.colorHex = colorHex;
    applyVehicleWorkshopAppearance(v.visual, v.colorHex, v.rimStyle, v.rimColorHex);
    this.audio.playPickup();
    this.spawnParticles(v.x, v.y + 1.0, v.z, 12, colorHex, 4.5);
    const label = opt?.name ?? '客製烤漆';
    this.showToast(`改裝完成：${v.name} 更換為「${label}」(-$${cost})`);
    void this.saveProgress('autosave', false);
    this.pushHudSnapshot();
    return { ok: true, message: `已噴塗 ${label}` };
  }

  public purchaseVehicleRim(
    rimStyle: WheelRimStyle,
    rimColorHex: number
  ): { ok: boolean; message: string } {
    const v = this.getWorkshopTargetVehicle();
    if (!v) return { ok: false, message: '找不到可改裝車輛' };

    const styleChanged = v.rimStyle !== rimStyle;
    const colorChanged = v.rimColorHex !== rimColorHex;
    if (!styleChanged && !colorChanged) {
      return { ok: false, message: '目前已經裝備此輪框設定' };
    }

    const styleCost = styleChanged
      ? RIM_STYLE_OPTIONS.find((r) => r.id === rimStyle)?.cost ?? 400
      : 0;
    const colorCost = colorChanged
      ? RIM_COLOR_OPTIONS.find((c) => c.hex === rimColorHex)?.cost ?? 200
      : 0;
    const totalCost = styleCost + colorCost;

    if (this.cash < totalCost) {
      this.showToast(`遊戲幣不足！輪框改裝需要 $${totalCost.toLocaleString()}`);
      return { ok: false, message: `遊戲幣不足 $${totalCost}` };
    }

    this.cash -= totalCost;
    v.rimStyle = rimStyle;
    v.rimColorHex = rimColorHex;
    applyVehicleWorkshopAppearance(v.visual, v.colorHex, v.rimStyle, v.rimColorHex);
    this.audio.playLockUnlock();
    this.spawnParticles(v.x, v.y + 0.55, v.z, 10, rimColorHex, 3.8);
    const styleName = RIM_STYLE_OPTIONS.find((r) => r.id === rimStyle)?.name ?? rimStyle;
    this.showToast(`輪框換裝完成：${styleName} (-$${totalCost})`);
    void this.saveProgress('autosave', false);
    this.pushHudSnapshot();
    return { ok: true, message: `已換裝 ${styleName}` };
  }

  public upgradeVehiclePerformance(stat: 'accel' | 'topSpeed'): { ok: boolean; message: string } {
    const v = this.getWorkshopTargetVehicle();
    if (!v) return { ok: false, message: '找不到可升級車輛' };

    const curLvl = stat === 'accel' ? v.accelLevel : v.topSpeedLevel;
    const cost = getUpgradeCost(stat, curLvl);
    if (cost === null) {
      return { ok: false, message: '此性能項目已達 Lv.5 頂級調校' };
    }
    if (this.cash < cost) {
      this.showToast(`遊戲幣不足！升級需要 $${cost.toLocaleString()}`);
      return { ok: false, message: `遊戲幣不足 $${cost}` };
    }

    this.cash -= cost;
    if (stat === 'accel') {
      v.accelLevel++;
    } else {
      v.topSpeedLevel++;
    }
    const nextSpecs = computeUpgradedSpecs(v.kind, v.accelLevel, v.topSpeedLevel);
    v.accel = nextSpecs.accel;
    v.maxSpeed = nextSpecs.maxSpeed;
    v.turnSpeed = nextSpecs.turnSpeed;

    this.audio.playMissionComplete();
    this.spawnParticles(v.x, v.y + 0.9, v.z, 14, 0xfbbf24, 5.2);
    const newLvl = stat === 'accel' ? v.accelLevel : v.topSpeedLevel;
    const statLabel = stat === 'accel' ? '渦輪加速性能' : '極速變速箱調校';
    this.showToast(`${statLabel} 升至 Lv.${newLvl} (-$${cost})`);
    void this.saveProgress('autosave', false);
    this.pushHudSnapshot();
    return { ok: true, message: `${statLabel} Lv.${newLvl}` };
  }

  // --- REAL MULTIPLAYER CLIENT (/mp WebSocket — strictly on-demand from Multiplayer UI) ---
  public createMultiplayerRoom(roomName?: string, playerName?: string): void {
    if (playerName?.trim()) {
      this.mpPlayerName = playerName.trim().slice(0, 16);
    }
    const cleanRoom = sanitizeRoomCode(roomName || '');
    this.mpManualDisconnect = false;
    this.mpPendingAction = 'create';
    this.clearAllRemotePlayers();
    this.connectMultiplayer(cleanRoom, 'create');
  }

  public joinMultiplayerRoom(roomName: string, playerName?: string): void {
    if (playerName?.trim()) {
      this.mpPlayerName = playerName.trim().slice(0, 16);
    }
    const cleanRoom = sanitizeRoomCode(roomName);
    this.mpManualDisconnect = false;
    this.mpPendingAction = 'join';
    this.clearAllRemotePlayers();
    this.connectMultiplayer(cleanRoom, 'join');
  }

  public leaveMultiplayerRoom(): void {
    this.mpManualDisconnect = true;
    if (this.mpReconnectTimer !== null) {
      clearTimeout(this.mpReconnectTimer);
      this.mpReconnectTimer = null;
    }
    if (this.mpWs) {
      try {
        if (this.mpWs.readyState === WebSocket.OPEN) {
          this.mpWs.send(JSON.stringify({ type: 'mp:leave' }));
        }
        this.mpWs.close();
      } catch {
        // ignore close error
      }
      this.mpWs = null;
    }
    this.mpConnected = false;
    this.mpConnecting = false;
    this.mpClientId = '';
    this.mpRoom = '';
    this.mpChat = [];
    this.clearAllRemotePlayers();
    this.showToast('已離開多人房間，切回單人探索模式');
    this.pushHudSnapshot();
  }

  public connectMultiplayer(customRoom?: string, action: 'create' | 'join' = this.mpPendingAction): void {
    if (customRoom !== undefined) {
      this.mpRoom = sanitizeRoomCode(customRoom);
    } else if (!this.mpRoom) {
      this.mpRoom = sanitizeRoomCode('');
    }
    this.mpManualDisconnect = false;
    this.mpPendingAction = action;
    const packetType = action === 'create' ? 'mp:create' : 'mp:join';

    if (this.mpWs && (this.mpWs.readyState === WebSocket.OPEN || this.mpWs.readyState === WebSocket.CONNECTING)) {
      if (this.mpWs.readyState === WebSocket.OPEN) {
        this.mpWs.send(
          JSON.stringify({ type: packetType, room: this.mpRoom, name: this.mpPlayerName })
        );
      }
      return;
    }

    this.mpConnecting = true;
    this.pushHudSnapshot();

    try {
      const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
      const ws = new WebSocket(`${proto}://${window.location.host}/mp`);
      this.mpWs = ws;

      ws.onopen = () => {
        if (this.disposed || this.mpManualDisconnect) {
          ws.close();
          return;
        }
        this.mpConnecting = false;
        this.mpConnected = true;
        ws.send(
          JSON.stringify({ type: packetType, room: this.mpRoom, name: this.mpPlayerName })
        );
        this.pushHudSnapshot();
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as {
            type?: string;
            clientId?: string;
            room?: string;
            playerName?: string;
            players?: RemoteMpStatePacket[];
            player?: RemoteMpStatePacket;
            id?: string;
            chat?: MpChatMessage[];
            entry?: MpChatMessage;
            error?: string;
          };

          if (msg.type === 'mp:welcome') {
            this.mpClientId = msg.clientId || '';
            this.mpRoom = msg.room || this.mpRoom;
            this.mpConnected = true;
            this.mpConnecting = false;
            if (msg.playerName) this.mpPlayerName = msg.playerName;
            this.mpChat = Array.isArray(msg.chat) ? msg.chat : [];
            this.syncRemotePlayerRoster(msg.players || []);
            this.showToast(`已進入多人房間：${this.mpRoom}`);
            this.pushHudSnapshot();
          } else if (msg.type === 'mp:left') {
            this.mpConnected = false;
            this.mpRoom = '';
            this.clearAllRemotePlayers();
            this.pushHudSnapshot();
          } else if (msg.type === 'mp:player_joined' && msg.player) {
            this.upsertRemotePlayer(msg.player);
            this.pushHudSnapshot();
          } else if (msg.type === 'mp:player_left' && msg.id) {
            this.removeRemotePlayer(msg.id);
            this.pushHudSnapshot();
          } else if (msg.type === 'mp:state_batch' && Array.isArray(msg.players)) {
            for (const p of msg.players) {
              this.upsertRemotePlayer(p);
            }
          } else if (msg.type === 'mp:chat' && msg.entry) {
            this.mpChat = [...this.mpChat.slice(-29), msg.entry];
            if (msg.entry.senderId !== this.mpClientId) {
              this.showToast(`【連線頻道】${msg.entry.senderName}: ${msg.entry.text}`);
            }
            this.pushHudSnapshot();
          } else if (msg.type === 'mp:error' && msg.error) {
            this.showToast(msg.error);
          }
        } catch {
          // ignore invalid packets
        }
      };

      ws.onclose = () => {
        this.mpConnected = false;
        this.mpConnecting = false;
        this.mpWs = null;
        this.clearAllRemotePlayers();
        this.pushHudSnapshot();
        if (!this.disposed && !this.mpManualDisconnect && this.mpRoom && this.mpReconnectTimer === null) {
          this.mpReconnectTimer = window.setTimeout(() => {
            this.mpReconnectTimer = null;
            if (!this.disposed && !this.mpManualDisconnect && this.mpRoom) {
              this.connectMultiplayer(this.mpRoom, 'join');
            }
          }, 4500);
        }
      };

      ws.onerror = () => {
        // handled cleanly by onclose
      };
    } catch {
      this.mpConnected = false;
      this.mpConnecting = false;
    }
  }

  public setMultiplayerName(name: string): void {
    const cleaned = name.replace(/[\r\n\t<>]/g, '').trim().slice(0, 16);
    if (!cleaned) return;
    this.mpPlayerName = cleaned;
    if (this.mpWs?.readyState === WebSocket.OPEN) {
      this.mpWs.send(JSON.stringify({ type: 'mp:rename', name: cleaned }));
    }
    this.showToast(`連線暱稱已更新為：${cleaned}`);
    this.pushHudSnapshot();
  }

  public setMultiplayerRoom(room: string): void {
    this.joinMultiplayerRoom(room);
  }

  public sendMultiplayerChat(text: string): void {
    const trimmed = text.trim().slice(0, 120);
    if (!trimmed || !this.mpWs || this.mpWs.readyState !== WebSocket.OPEN) return;
    this.mpWs.send(JSON.stringify({ type: 'mp:chat', text: trimmed }));
  }

  public teleportToRemotePlayer(id: string): void {
    const target = this.remotePlayers.get(id);
    if (!target) return;
    this.teleportTo(target.state.x + 3.5, target.state.z + 3.5, `隊友 ${target.state.name}`);
  }

  private syncRemotePlayerRoster(list: RemoteMpStatePacket[]): void {
    const keepIds = new Set(list.map((p) => p.id));
    for (const id of Array.from(this.remotePlayers.keys())) {
      if (!keepIds.has(id)) this.removeRemotePlayer(id);
    }
    for (const p of list) {
      this.upsertRemotePlayer(p);
    }
  }

  private upsertRemotePlayer(packet: RemoteMpStatePacket): void {
    if (!packet.id || packet.id === this.mpClientId) return;
    let entry = this.remotePlayers.get(packet.id);
    if (!entry) {
      const root = new THREE.Group();
      const humanVisual = createProtagonistMesh(packet.protagonist, this.contactShadowTex);
      const nameplate = createPlayerNameplate(packet.name, '#38bdf8');
      nameplate.position.set(0, 2.55, 0);
      root.add(humanVisual.root, nameplate);
      root.position.set(packet.x, packet.y, packet.z);
      this.scene.add(root);

      entry = {
        state: packet,
        root,
        humanVisual,
        vehicleVisual: null,
        vehicleKind: null,
        vehicleColor: 0x111827,
        nameplate,
        renderX: packet.x,
        renderY: packet.y,
        renderZ: packet.z,
        renderYaw: packet.yaw,
        animTime: 0,
      };
      this.remotePlayers.set(packet.id, entry);
    } else {
      if (entry.state.name !== packet.name) {
        entry.root.remove(entry.nameplate);
        entry.nameplate.material.map?.dispose();
        entry.nameplate.material.dispose();
        entry.nameplate = createPlayerNameplate(packet.name, '#38bdf8');
        entry.nameplate.position.set(0, packet.inVehicle ? 2.85 : 2.55, 0);
        entry.root.add(entry.nameplate);
      }
      entry.state = packet;
    }

    // Sync remote vehicle mesh if player entered/switched car
    if (packet.inVehicle && packet.vehicleKind) {
      if (
        !entry.vehicleVisual ||
        entry.vehicleKind !== packet.vehicleKind ||
        entry.vehicleColor !== packet.vehicleColor
      ) {
        if (entry.vehicleVisual) {
          entry.vehicleVisual.driverAnchor.remove(entry.humanVisual.root);
          entry.root.remove(entry.vehicleVisual.root);
        }
        const vVis = createVehicleMesh(
          packet.vehicleKind,
          packet.vehicleColor || 0x0284c7,
          this.contactShadowTex,
          this.isSoftwareGl
        );
        entry.vehicleVisual = vVis;
        entry.vehicleKind = packet.vehicleKind;
        entry.vehicleColor = packet.vehicleColor;
        entry.root.add(vVis.root);
        vVis.driverAnchor.add(entry.humanVisual.root);
        entry.humanVisual.root.position.set(0, 0, 0);
        entry.humanVisual.root.rotation.set(0, 0, 0);
        if (entry.humanVisual.contactShadow) entry.humanVisual.contactShadow.visible = false;
        entry.nameplate.position.set(0, 2.85, 0);
      }
    } else if (entry.vehicleVisual) {
      entry.vehicleVisual.driverAnchor.remove(entry.humanVisual.root);
      entry.root.remove(entry.vehicleVisual.root);
      entry.root.add(entry.humanVisual.root);
      entry.humanVisual.root.position.set(0, 0, 0);
      entry.humanVisual.root.rotation.set(0, 0, 0);
      if (entry.humanVisual.contactShadow) entry.humanVisual.contactShadow.visible = true;
      entry.vehicleVisual = null;
      entry.vehicleKind = null;
      entry.nameplate.position.set(0, 2.55, 0);
    }
  }

  private removeRemotePlayer(id: string): void {
    const entry = this.remotePlayers.get(id);
    if (!entry) return;
    this.scene.remove(entry.root);
    entry.nameplate.material.map?.dispose();
    entry.nameplate.material.dispose();
    this.remotePlayers.delete(id);
  }

  private clearAllRemotePlayers(): void {
    for (const id of Array.from(this.remotePlayers.keys())) {
      this.removeRemotePlayer(id);
    }
  }

  private updateRemotePlayers(dt: number): void {
    for (const entry of this.remotePlayers.values()) {
      const s = entry.state;
      const lerpFactor = 1 - Math.exp(-12 * dt);
      entry.renderX = THREE.MathUtils.lerp(entry.renderX, s.x, lerpFactor);
      entry.renderY = THREE.MathUtils.lerp(entry.renderY, s.y, lerpFactor);
      entry.renderZ = THREE.MathUtils.lerp(entry.renderZ, s.z, lerpFactor);

      let diff = s.yaw - entry.renderYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      entry.renderYaw += diff * lerpFactor;

      entry.root.position.set(entry.renderX, entry.renderY, entry.renderZ);
      if (entry.vehicleVisual) {
        entry.vehicleVisual.root.rotation.y = entry.renderYaw;
        entry.humanVisual.root.rotation.y = 0;
        if (Math.abs(s.speed) > 0.2) {
          const spin = (s.speed * dt) / 0.36;
          entry.vehicleVisual.wheels.forEach((w) => {
            w.rotation.x += spin;
          });
        }
        applyHumanPose(
          entry.humanVisual,
          s.vehicleKind === 'scooter' ? 'drive_scooter' : 'drive_car',
          0,
          0
        );
      } else {
        entry.humanVisual.root.rotation.y = entry.renderYaw;
        entry.animTime += dt * (s.animState === 'run' ? 11 : s.animState === 'walk' ? 7.5 : 1.5);
        applyHumanPose(entry.humanVisual, s.animState, entry.animTime);
      }
    }

    // Send local player state at ~15Hz
    if (this.mpConnected && this.mpWs?.readyState === WebSocket.OPEN && this.phase === 'playing') {
      this.mpSendAccum += dt;
      if (this.mpSendAccum >= 0.066) {
        this.mpSendAccum = 0;
        const px = this.currentVehicle ? this.currentVehicle.x : this.playerX;
        const py = this.currentVehicle ? this.currentVehicle.y : this.playerY;
        const pz = this.currentVehicle ? this.currentVehicle.z : this.playerZ;
        const yaw = this.currentVehicle ? this.currentVehicle.yaw : this.playerYaw;
        this.mpWs.send(
          JSON.stringify({
            type: 'mp:state',
            state: {
              name: this.mpPlayerName,
              protagonist: this.activeProtagonist,
              x: Number(px.toFixed(2)),
              y: Number(py.toFixed(2)),
              z: Number(pz.toFixed(2)),
              yaw: Number(yaw.toFixed(3)),
              speed: this.currentVehicle ? Number(this.currentVehicle.speed.toFixed(2)) : 0,
              inVehicle: Boolean(this.currentVehicle),
              vehicleKind: this.currentVehicle?.kind ?? null,
              vehicleColor: this.currentVehicle?.colorHex ?? 0x111827,
              vehicleName: this.currentVehicle?.name ?? '步行探索',
              animState: this.currentVehicle
                ? this.currentVehicle.kind === 'scooter'
                  ? 'drive_scooter'
                  : 'drive_car'
                : this.lastAnimState,
              district: this.world.getDistrictAt(px, pz, py),
              flashlightOn: this.flashlightOn,
            },
          })
        );
      }
    }
  }

  // --- EVENTS ---

  private onKeyDown = (e: KeyboardEvent) => {
    if (this.uiBlockingInput) return;

    if (e.code === 'Escape') {
      if (this.lockpick.active) {
        this.cancelLockpick();
        return;
      }
      if (this.phase === 'playing' || this.phase === 'paused') {
        this.togglePause();
      }
      return;
    }

    if (this.phase === 'intro' && (e.code === 'Space' || e.code === 'Enter')) {
      e.preventDefault();
      this.skipIntro();
      return;
    }

    if (this.phase === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
      e.preventDefault();
      this.startGame();
      return;
    }

    if (!this.heldKeys.has(e.code)) {
      this.justPressed.add(e.code);
    }
    this.heldKeys.add(e.code);
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.heldKeys.delete(e.code);
  };

  private onBlur = () => {
    this.heldKeys.clear();
    this.mobileInput = {
      steerX: 0,
      moveY: 0,
      throttle: false,
      brake: false,
      handbrake: false,
      nitro: false,
      jump: false,
    };
  };

  private onPointerDown = (e: PointerEvent) => {
    if (this.phase !== 'playing') return;
    if (e.target !== this.renderer.domElement) return;
    this.audio.unlock();
    this.isDraggingCam = true;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  };

  private onPointerMove = (e: PointerEvent) => {
    if (!this.isDraggingCam) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    if (this.currentVehicle) {
      this.camYawOffset -= dx * 0.0055;
    } else {
      this.freeCamYaw -= dx * 0.0055;
    }
    this.camPitchOffset = THREE.MathUtils.clamp(this.camPitchOffset + dy * 0.004, 0.08, 0.72);
  };

  private onPointerUp = () => {
    this.isDraggingCam = false;
  };

  private onContextLost = (e: Event) => {
    e.preventDefault();
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
  };

  private onContextRestored = () => {
    if (!this.disposed) {
      this.startLoop();
    }
  };

  private onResize = () => {
    if (this.disposed) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    if (this.composer) {
      this.composer.setSize(width, height);
    }
    if (this.bloomPass) {
      this.bloomPass.resolution.set(width, height);
    }
  };

  private onBeforeUnload = () => {
    this.saveToLocalSync();
  };

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    window.addEventListener('resize', this.onResize);
    window.addEventListener('beforeunload', this.onBeforeUnload);
    window.addEventListener('pagehide', this.onBeforeUnload);
    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.onContextRestored);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
  }

  // --- SIMULATION LOOP ---

  private startLoop(): void {
    this.clock.start();

    const afterDraw = (cb: () => void) => {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      gl.flush();
      const poll = () => {
        if (this.disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (sync && state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    };

    const tick = (now?: number) => {
      if (this.disposed) return;
      // 60FPS 節流：120/144Hz 螢幕每兩幀才模擬與繪製一次，讓節奏固定在 60
      const stamp = now ?? performance.now();
      if (
        !this.isSoftwareGl &&
        this.lastFrameStampMs > 0 &&
        stamp - this.lastFrameStampMs < FRAME_INTERVAL_MS - 2
      ) {
        this.frameId = requestAnimationFrame(tick);
        return;
      }
      this.lastFrameStampMs = stamp;
      const rawDt = this.clock.getDelta();
      const dt = Math.min(rawDt, 0.05);

      this.fpsAccum += rawDt;
      this.fpsFrames++;
      if (this.fpsAccum >= 0.5) {
        this.currentFps = Math.max(1, Math.round(this.fpsFrames / this.fpsAccum));
        // Adaptive 60FPS Governor：降解析度 → 縮遠景；回升時反向恢復
        if (!this.isSoftwareGl && this.phase === 'playing') {
          this.runPerformanceGovernor(this.currentFps);
        }
        this.fpsAccum = 0;
        this.fpsFrames = 0;
      }

      this.update(dt);

      if (!this.isSoftwareGl && this.composer) {
        this.composer.render();
      } else {
        this.renderer.render(this.scene, this.camera);
      }

      if (this.isSoftwareGl) {
        afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.renderer.render(this.scene, this.camera);
      afterDraw(tick);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  private update(dt: number): void {
    // 世界時鐘與天氣：暫停與標題畫面不推進
    if (this.phase !== 'title' && this.phase !== 'paused') {
      if (this.hourTarget !== null) {
        // 最短路徑平滑過渡（例如 23 點到 1 點會走過午夜）
        const diff = ((this.hourTarget - this.worldHour + 12) % 24 + 24) % 24 - 12;
        const step = dt * HOUR_TWEEN_RATE;
        if (Math.abs(diff) <= step) {
          this.worldHour = this.hourTarget;
          this.hourTarget = null;
        } else {
          this.worldHour += Math.sign(diff) * step;
        }
      }
      this.worldHour = (this.worldHour + dt * DAY_HOURS_PER_SEC + 24) % 24;
    }
    this.signalTime += dt;
    this.world.updateSignals(this.signalTime);
    const weatherChanged = this.weather.update(dt);
    if (weatherChanged && this.phase === 'playing') {
      this.showToast(`天氣轉變：${WEATHER_LABEL[weatherChanged]}`);
    }
    this.envCooldown = Math.max(0, this.envCooldown - dt);
    this.syncDayPhase(false, dt);

    // Animate ocean waves, water normal ripples & moored boats
    this.world.waterUniforms.uTime.value += dt;
    this.world.waterNormalTex.offset.x = (this.world.waterNormalTex.offset.x + dt * 0.025) % 1;
    this.world.waterNormalTex.offset.y = (this.world.waterNormalTex.offset.y + dt * 0.018) % 1;
    const t = this.world.waterUniforms.uTime.value;

    for (const b of this.world.boats) {
      b.mesh.position.y = b.baseY + Math.sin(t * 1.5 + b.phase) * 0.14;
      b.mesh.rotation.z = Math.sin(t * 1.1 + b.phase) * 0.02;
      b.mesh.rotation.x = Math.cos(t * 1.0 + b.phase) * 0.012;
    }

    for (const rotor of this.world.windTurbineRotors) {
      rotor.rotation.z -= dt * 1.15;
    }
    for (const pw of this.world.paddleWheels) {
      pw.rotation.x += dt * 3.2;
    }

    for (const pkg of this.world.collectibles) {
      if (!pkg.collected) {
        pkg.mesh.children[0].rotation.y += dt * 2.2;
        pkg.mesh.children[0].position.y = 1.4 + Math.sin(t * 3 + pkg.id) * 0.22;
      }
    }
    for (const sal of this.world.seaSalvageItems) {
      if (!sal.collected) {
        sal.mesh.position.y = -0.95 + Math.sin(t * 2.2 + sal.id * 1.1) * 0.18;
        sal.mesh.rotation.y += dt * 0.9;
      }
    }

    for (const m of this.world.missionTriggers) {
      m.ringMesh.rotation.y += dt * 1.4;
    }
    if (this.missionWaypointMesh.visible) {
      this.missionWaypointMesh.rotation.y += dt * 1.8;
    }
    if (this.gpsWaypointMesh.visible) {
      this.gpsWaypointMesh.rotation.y -= dt * 1.6;
    }
    if (this.storyWaypointMesh.visible) {
      this.storyWaypointMesh.rotation.y += dt * 2.2;
    }

    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.toastMessage = null;
    }
    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer = Math.max(0, this.hitFlashTimer - dt * 2.6);
    }
    if (this.dialogueTimer > 0) {
      this.dialogueTimer -= dt;
      if (this.dialogueTimer <= 0) this.activeDialogue = null;
    }

    // Keep sky dome centered on camera
    this.skyDome.position.copy(this.camera.position);

    if (this.phase === 'title') {
      this.titlePanTime += dt * 0.18;
      const focusX = -104 + Math.sin(this.titlePanTime * 0.7) * 35;
      const focusZ = -58 + Math.cos(this.titlePanTime * 0.5) * 45;
      const camX = focusX + Math.cos(this.titlePanTime) * 92;
      const camZ = focusZ + Math.sin(this.titlePanTime) * 92;
      this.camera.position.set(camX, 34 + Math.sin(this.titlePanTime * 1.2) * 6, camZ);
      this.camera.lookAt(focusX, 4.0, focusZ);
      this.skyDome.position.copy(this.camera.position);
      this.updateTrafficAndPolice(dt);
      this.updatePedestrians(dt);
      this.audio.updateContinuous(false, 0, false, 0, 0, false);
      return;
    }

    if (this.phase === 'intro') {
      this.updateIntroCutscene(dt);
      this.updateTrafficAndPolice(dt);
      this.updatePedestrians(dt);
      this.audio.updateContinuous(false, 0, false, 0, 0, false);
      this.hudSyncAccum += dt;
      if (this.hudSyncAccum >= 0.066) {
        this.hudSyncAccum = 0;
        this.pushHudSnapshot();
      }
      return;
    }

    if (this.phase !== 'playing') {
      this.audio.updateContinuous(false, 0, false, 0, 0, false);
      return;
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      return;
    }

    if (this.lockpick.active) {
      const moveDir =
        (this.heldKeys.has('ArrowRight') || this.heldKeys.has('KeyD') ? 1 : 0) -
        (this.heldKeys.has('ArrowLeft') || this.heldKeys.has('KeyA') ? 1 : 0) +
        this.lockpickHoldDir;
      if (moveDir !== 0) {
        this.lockpick.cursorPos = THREE.MathUtils.clamp(
          this.lockpick.cursorPos + Math.sign(moveDir) * 0.68 * dt,
          0.03,
          0.97
        );
      }

      if (
        this.justPressed.has('Space') ||
        this.justPressed.has('KeyE') ||
        this.justPressed.has('KeyW') ||
        this.justPressed.has('ArrowUp')
      ) {
        this.attemptLockpickPin();
      } else if (this.justPressed.has('KeyG')) {
        this.smashLockedVehicleWindow();
      } else if (this.justPressed.has('KeyF')) {
        this.cancelLockpick();
      }
      this.justPressed.clear();

      this.updateTrafficAndPolice(dt);
      this.updatePedestrians(dt);
      this.updateParticles(dt);
      this.updateCamera(dt);
      this.skyDome.position.copy(this.camera.position);
      this.audio.updateContinuous(false, 0, false, 0, this.wantedLevel, true);

      this.hudSyncAccum += dt;
      if (this.hudSyncAccum >= 0.033) {
        this.hudSyncAccum = 0;
        this.pushHudSnapshot();
      }
      return;
    }

    if (this.wastedSlowMoTimer > 0) {
      this.wastedSlowMoTimer -= dt;
      const slowDt = dt * 0.25;
      this.updateTrafficAndPolice(slowDt);
      this.updateParticles(slowDt);
      this.updateRemotePlayers(dt);
      this.camera.position.y += dt * 2.2;
      this.camera.lookAt(
        this.currentVehicle ? this.currentVehicle.x : this.playerX,
        (this.currentVehicle ? this.currentVehicle.y : this.playerY) + 0.8,
        this.currentVehicle ? this.currentVehicle.z : this.playerZ
      );
      this.camera.rotateZ(0.09);
      this.skyDome.position.copy(this.camera.position);
      this.audio.updateContinuous(false, 0, false, 0, 0, false);
      if (this.wastedSlowMoTimer <= 0) {
        this.phase = 'wasted';
        this.heldKeys.clear();
        this.pushHudSnapshot();
      }
      return;
    }

    if (this.skyZoomTimer > 0) {
      this.skyZoomTimer = Math.max(0, this.skyZoomTimer - dt);
      const u = 1 - this.skyZoomTimer / this.skyZoomDuration;
      // 3-Stage GTA 6 Sky-Zoom Camera Trajectory
      const midX = THREE.MathUtils.lerp(this.skyZoomFrom.x, this.skyZoomTo.x, Math.max(0, Math.min(1, (u - 0.15) / 0.7)));
      const midZ = THREE.MathUtils.lerp(this.skyZoomFrom.z, this.skyZoomTo.z, Math.max(0, Math.min(1, (u - 0.15) / 0.7)));
      const arcHeight = Math.sin(u * Math.PI) * 165;
      const camH = Math.max(4.5, arcHeight + 6.5);
      this.camera.position.set(midX - 6 * (1 - Math.sin(u * Math.PI)), camH, midZ + 10 * (1 - Math.sin(u * Math.PI)));
      this.camera.lookAt(midX, 1.5, midZ);
      this.camPos.copy(this.camera.position);
      this.camLook.set(midX, 1.5, midZ);
      this.skyDome.position.copy(this.camera.position);
      this.updateTrafficAndPolice(dt);
      this.updateRemotePlayers(dt);
      if (this.skyZoomTimer <= 0) {
        this.pushHudSnapshot();
      }
      return;
    }

    if (this.cameraFlashTimer > 0) this.cameraFlashTimer -= dt;

    if (this.justPressed.has('KeyF')) this.handleEnterExitVehicle();
    if (this.justPressed.has('KeyE')) {
      if (this.activeTool === 'camera') this.useCameraPhotoCheckin();
      else this.tryAcceptNearbyMission();
    }
    if (this.justPressed.has('KeyC')) this.cycleCameraMode();
    if (this.justPressed.has('KeyT')) this.cycleTimeOfDay();
    if (this.justPressed.has('KeyY')) this.cycleWeather();
    if (this.justPressed.has('KeyN')) this.toggleMute();
    if (this.justPressed.has('KeyH')) this.triggerHorn();
    if (this.justPressed.has('KeyV')) this.switchProtagonist();
    if (this.justPressed.has('KeyR')) this.cycleRadioStation();
    this.justPressed.clear();

    let driftIntensity = 0;
    if (this.currentVehicle) {
      driftIntensity = this.updatePlayerVehicle(this.currentVehicle, dt);
    } else {
      this.updatePlayerOnFoot(dt);
    }

    this.updateTrafficAndPolice(dt);
    this.updatePedestrians(dt);
    this.updateRemotePlayers(dt);
    this.updateWorldInteractions(dt);
    this.updateParticles(dt);

    // Update Attached Tactical Flashlight SpotLight
    if (this.flashlightOn && !this.currentVehicle) {
      const lx = this.playerX + Math.sin(this.playerYaw) * 0.45;
      const ly = this.playerY + 1.35;
      const lz = this.playerZ + Math.cos(this.playerYaw) * 0.45;
      this.flashlight.position.set(lx, ly, lz);
      this.flashlightTarget.position.set(
        lx + Math.sin(this.playerYaw) * 18,
        ly - 0.8,
        lz + Math.cos(this.playerYaw) * 18
      );
      this.flashlight.intensity = this.timeOfDay === 'night' ? 7.5 : 4.2;
    } else {
      this.flashlight.intensity = 0;
    }

    // Update Night Streetlight Pool (closest 8 streetlamps light the road at night) & Vehicle Headlight
    const refPx = this.currentVehicle ? this.currentVehicle.x : this.playerX;
    const refPz = this.currentVehicle ? this.currentVehicle.z : this.playerZ;
    if (this.skyFrame.lampEmissive > 0.25 && !this.isSoftwareGl) {
      const lampInt = Math.min(5.5, (this.skyFrame.lampEmissive - 0.25) * 3.8);
      this.streetLightAccum += dt;
      if (this.streetLightAccum >= 0.15) {
        this.streetLightAccum = 0;
        const candidates: Array<{ idx: number; distSq: number }> = [];
        const list = this.world.lampHeadPositions;
        for (let i = 0; i < list.length; i++) {
          const lp = list[i];
          const dx = lp.x - refPx;
          const dz = lp.z - refPz;
          const d2 = dx * dx + dz * dz;
          if (d2 < 115 * 115) {
            candidates.push({ idx: i, distSq: d2 });
          }
        }
        candidates.sort((a, b) => a.distSq - b.distSq);
        for (let slot = 0; slot < this.streetLightPool.length; slot++) {
          const pl = this.streetLightPool[slot];
          if (slot < candidates.length) {
            const lp = list[candidates[slot].idx];
            pl.position.set(lp.x, lp.y, lp.z);
            pl.intensity = lampInt;
          } else {
            pl.intensity = 0;
          }
        }
      } else {
        for (let slot = 0; slot < this.streetLightPool.length; slot++) {
          if (this.streetLightPool[slot].intensity > 0) {
            this.streetLightPool[slot].intensity = lampInt;
          }
        }
      }
    } else {
      for (let slot = 0; slot < this.streetLightPool.length; slot++) {
        this.streetLightPool[slot].intensity = 0;
      }
    }

    if (this.currentVehicle && this.skyFrame.lampEmissive > 0.2) {
      const cv = this.currentVehicle;
      const hx = cv.x + Math.sin(cv.yaw) * 2.15;
      const hy = cv.y + 0.95;
      const hz = cv.z + Math.cos(cv.yaw) * 2.15;
      this.vehicleHeadlight.position.set(hx, hy, hz);
      this.vehicleHeadlightTarget.position.set(
        cv.x + Math.sin(cv.yaw) * 36,
        cv.y - 1.2,
        cv.z + Math.cos(cv.yaw) * 36
      );
      const factor = Math.min(1.6, (this.skyFrame.lampEmissive - 0.2) * 0.95);
      this.vehicleHeadlight.intensity = 6.5 * factor;
    } else {
      this.vehicleHeadlight.intensity = 0;
    }

    if (this.saltDryingActive) {
      this.saltDryingElapsed += dt;
      if (this.saltDryingElapsed >= this.saltDryingDuration) {
        this.saltDryingActive = false;
        this.saltDryingElapsed = 0;
        this.saltBags += 5;
        this.audio.playPickup();
        const pxCur = this.currentVehicle ? this.currentVehicle.x : this.playerX;
        const pzCur = this.currentVehicle ? this.currentVehicle.z : this.playerZ;
        this.spawnParticles(pxCur, 1.2, pzCur, 8, 0xf8fafc, 5);
        this.showToast(`日曬收鹽完成！獲得 +5 包海鹽 (目前共 ${this.saltBags} 包 · 每 5 包可賣 $200)`);
        void this.saveProgress('autosave', false);
      }
    }

    const px = this.currentVehicle ? this.currentVehicle.x : this.playerX;
    const pz = this.currentVehicle ? this.currentVehicle.z : this.playerZ;
    const sunOffset = this.skyFrame.sunPos;
    this.sunLight.position.set(px + sunOffset.x, sunOffset.y, pz + sunOffset.z);
    this.sunLight.target.position.set(px, 0, pz);

    this.updateCamera(dt);
    this.skyDome.position.copy(this.camera.position);

    const rainPlayerY = this.currentVehicle ? this.currentVehicle.y : this.playerY;
    const rainIndoor = !!this.getCurrentInteriorZone(px, rainPlayerY, pz);
    const wl = this.weather.levels;
    const rainAmount = rainIndoor ? 0 : Math.max(wl.rain, wl.storm);
    this.rain.update(dt, this.camera.position, rainAmount, -0.5 - 0.6 * wl.storm);

    const spdRatio = this.currentVehicle
      ? Math.abs(this.currentVehicle.speed) / this.currentVehicle.maxSpeed
      : 0;
    this.audio.updateContinuous(
      Boolean(this.currentVehicle),
      spdRatio,
      this.currentVehicle?.kind === 'scooter',
      driftIntensity,
      this.wantedLevel,
      true
    );
    this.audio.updateBgm(this.resolveBgmZone(px, pz), this.wantedLevel, true);

    this.autoSaveAccum += dt;
    if (this.autoSaveAccum >= this.autoSaveIntervalSec && this.wastedSlowMoTimer <= 0) {
      this.autoSaveAccum = 0;
      void this.saveProgress('autosave', false);
    }

    this.hudSyncAccum += dt;
    if (this.hudSyncAccum >= 0.10) {
      this.hudSyncAccum = 0;
      this.pushHudSnapshot();
    }
  }

  private resolveBgmZone(px: number, pz: number): BgmZone {
    if (this.wantedLevel > 0) return 'pursuit';
    for (const sc of BUDAI_SCHOOL_CAMPUSES) {
      if (Math.hypot(px - sc.x, pz - sc.z) < 85) {
        return 'campus';
      }
    }
    if (
      Math.hypot(px - 525, pz - -195) < 90 ||
      Math.hypot(px - 1260, pz - -4055) < 110 ||
      Math.hypot(px - -1620, pz - 4415) < 95 ||
      Math.hypot(px - -1375, pz - 10105) < 160
    ) {
      return 'temple';
    }
    if (Math.abs(px - HWY61_X) <= 45) return 'highway';
    if (
      (px < -140 && pz >= -340 && pz < -80) ||
      (pz > 4640 && pz < 5400 && px < -1150) ||
      pz > 11700 ||
      (pz < -350 && px >= 450 && px <= 980)
    ) {
      return 'scenic';
    }
    if ((px < -140 && pz >= 220 && pz <= 580) || (px >= -140 && px <= 40 && pz >= -20 && pz <= 80)) {
      return 'harbor';
    }
    return 'town';
  }

  private updateIntroCutscene(dt: number): void {
    this.introElapsed += dt;
    const p = this.introElapsed;

    if (p >= this.introDuration) {
      this.finishIntroCutscene();
      return;
    }

    // Both GTA 6-style protagonists walk side by side from Fish Market boardwalk toward the GT car
    const walkFrac = THREE.MathUtils.clamp((p - 1.0) / 8.5, 0, 1);
    const walkZ = THREE.MathUtils.lerp(24, 15.2, walkFrac);
    const ahhaiX = THREE.MathUtils.lerp(-90.4, -93.8, walkFrac);
    const xiaolanX = THREE.MathUtils.lerp(-88.6, -92.1, walkFrac);
    const yawToCar = Math.atan2(-93.8 - -90.4, 15.2 - 24);

    this.playerVisuals.ahhai.root.position.set(ahhaiX, 0, walkZ);
    this.playerVisuals.ahhai.root.rotation.y = yawToCar;
    this.playerVisuals.xiaolan.root.position.set(xiaolanX, 0, walkZ + 0.45);
    this.playerVisuals.xiaolan.root.rotation.y = yawToCar;

    const anim = p > 1.0 && p < 9.5 ? 'walk' : 'idle';
    applyHumanPose(this.playerVisuals.ahhai, anim, p * 5.2);
    applyHumanPose(this.playerVisuals.xiaolan, anim, p * 5.2 + 0.35);

    // Sun tracks the boardwalk during intro
    this.sunLight.position.set(-92 - 140, 48, 16 + 80);
    this.sunLight.target.position.set(-92, 0, 16);

    if (p < 4.2) {
      this.introShotIndex = 0;
      this.introCaptionTitle = '嘉義縣布袋鎮 · BUDAI COAST';
      this.introCaptionSubtitle = '高跟鞋教堂與觀光魚市的海風裡，港灣暗流正在重新洗牌';
      const u = p / 4.2;
      this.camera.position.set(
        THREE.MathUtils.lerp(-225, -124, u),
        THREE.MathUtils.lerp(42, 14, u),
        THREE.MathUtils.lerp(-145, -14, u)
      );
      this.camera.lookAt(
        THREE.MathUtils.lerp(-155, -92, u),
        THREE.MathUtils.lerp(10, 2.2, u),
        THREE.MathUtils.lerp(-85, 16, u)
      );
    } else if (p < 8.6) {
      this.introShotIndex = 1;
      this.introCaptionTitle = '阿海 AH-HAI  ×  小嵐 XIAO-LAN';
      this.introCaptionSubtitle = '「魚市、鹽田到西濱高架，今晚把整條布袋海岸拿回來。」';
      const u = (p - 4.2) / 4.4;
      this.camera.position.set(
        ahhaiX - 2.6 + u * 2.2,
        1.75 + u * 0.35,
        walkZ - 4.2
      );
      this.camera.lookAt(ahhaiX + 0.7, 1.35, walkZ + 0.4);
    } else {
      this.introShotIndex = 2;
      this.introCaptionTitle = '第一章：港灣暗流';
      this.introCaptionSubtitle = '黑金 GT 跑車已經發動——準備跨過布新橋迎戰今夜第一筆單';
      const u = (p - 8.6) / 3.4;
      const gt = this.vehicles[0];
      if (gt) {
        gt.visual.headlightMat.emissiveIntensity = 2.6;
      }
      const ang = THREE.MathUtils.lerp(-0.9, 0.25, u);
      this.camera.position.set(-96 + Math.sin(ang) * 8.5, 2.8 - u * 0.4, 12 + Math.cos(ang) * 8.5);
      this.camera.lookAt(-95.5, 1.15, 12.5);
    }
    this.skyDome.position.copy(this.camera.position);
  }

  private updatePedestrians(dt: number): void {
    const refX = this.currentVehicle ? this.currentVehicle.x : this.playerX;
    const refZ = this.currentVehicle ? this.currentVehicle.z : this.playerZ;
    const baseVisDist = this.platform === 'desktop' ? 245 : this.platform === 'tablet' ? 185 : 140;
    const visDist = baseVisDist * this.visRangeScale;
    const maxTier = this.platform === 'desktop' ? 2 : this.platform === 'tablet' ? 1 : 0;

    for (const ped of this.pedestrians) {
      if (!ped.isStudent && ped.tierRank > maxTier) {
        ped.visual.root.visible = false;
        continue;
      }

      const midX = (ped.x1 + ped.x2) * 0.5;
      const midZ = (ped.z1 + ped.z2) * 0.5;
      const dist = Math.hypot(midX - refX, midZ - refZ);
      if (this.phase === 'playing' && dist > visDist) {
        ped.visual.root.visible = false;
        continue;
      }
      ped.visual.root.visible = true;

      ped.t += ped.dir * (ped.speed / Math.max(4, Math.hypot(ped.x2 - ped.x1, ped.z2 - ped.z1))) * dt;
      if (ped.t >= 1) {
        ped.t = 1;
        ped.dir = -1;
      } else if (ped.t <= 0) {
        ped.t = 0;
        ped.dir = 1;
      }
      const px = THREE.MathUtils.lerp(ped.x1, ped.x2, ped.t);
      const pz = THREE.MathUtils.lerp(ped.z1, ped.z2, ped.t);
      const py = this.world.groundHeightAt(px, pz, ped.visual.root.position.y);
      const dx = (ped.x2 - ped.x1) * ped.dir;
      const dz = (ped.z2 - ped.z1) * ped.dir;
      ped.visual.root.position.set(px, py, pz);
      ped.visual.root.rotation.y = Math.atan2(dx, dz);

      if (dist < 175 || this.phase !== 'playing') {
        ped.animTime += dt * (ped.isRunning ? 11.2 : 7.2);
        applyHumanPose(ped.visual, ped.isRunning ? 'run' : 'walk', ped.animTime);
      }
    }
  }

  private updatePlayerOnFoot(dt: number): void {
    const moveFwd =
      (this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp') ? 1 : 0) -
      (this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown') ? 1 : 0) +
      this.mobileInput.moveY;
    const moveStrafe =
      (this.heldKeys.has('KeyD') || this.heldKeys.has('ArrowRight') ? 1 : 0) -
      (this.heldKeys.has('KeyA') || this.heldKeys.has('ArrowLeft') ? 1 : 0) +
      this.mobileInput.steerX;

    const sprint = this.heldKeys.has('ShiftLeft') || this.heldKeys.has('ShiftRight') || this.mobileInput.nitro;
    const moveSpeed = sprint ? 11.5 : 6.8;

    const wadingNow = this.world.isShallowWadingAt(this.playerX, this.playerZ);
    if (wadingNow !== this.wading) {
      this.wading = wadingNow;
      if (wadingNow) this.showToast('進入淺灘：涉水前進中，速度減慢');
    }

    const inputLen = Math.hypot(moveFwd, moveStrafe);
    if (inputLen > 0.08) {
      // Camera yaw remains strictly independent when walking; only character model faces move direction
      const camAngle = this.freeCamYaw;
      const localAngle = Math.atan2(moveStrafe, moveFwd);
      const worldMoveYaw = camAngle - localAngle;

      // 淺灘涉水：速度減慢，但允許走進去（深水仍然擋住）
      const speedNow = moveSpeed * (this.world.isShallowWadingAt(this.playerX, this.playerZ) ? 0.55 : 1);
      const nx = this.playerX + Math.sin(worldMoveYaw) * speedNow * dt;
      const nz = this.playerZ + Math.cos(worldMoveYaw) * speedNow * dt;

      const enterable = !this.world.isWaterAt(nx, nz) || this.world.isShallowWadingAt(nx, nz);
      if (enterable && !this.collidesWithBuildings(nx, nz, 0.52, this.playerY)) {
        this.playerX = THREE.MathUtils.clamp(nx, WORLD_BOUNDS.minX + 40, WORLD_BOUNDS.maxX - 40);
        this.playerZ = THREE.MathUtils.clamp(nz, WORLD_BOUNDS.minZ + 40, WORLD_BOUNDS.maxZ - 40);
      }
      this.playerYaw = worldMoveYaw;
      this.walkAnimTime += dt * (sprint ? 12.5 : 8.2);
    } else {
      this.walkAnimTime += dt * 1.4;
    }

    const groundY = this.world.groundHeightAt(this.playerX, this.playerZ, this.playerY);
    if ((this.heldKeys.has('Space') || this.mobileInput.jump) && this.playerY <= groundY + 0.05) {
      this.playerVy = 7.4;
    }
    this.playerVy -= 20 * dt;
    this.playerY += this.playerVy * dt;
    if (this.playerY <= groundY) {
      this.playerY = groundY;
      this.playerVy = 0;
    }

    this.playerVisual.root.visible = true;
    this.playerVisual.root.position.set(this.playerX, this.playerY, this.playerZ);
    this.playerVisual.root.rotation.y = this.playerYaw;
    if (this.playerVisual.contactShadow) {
      this.playerVisual.contactShadow.visible = true;
    }

    this.lastAnimState = inputLen > 0.08 ? (sprint ? 'run' : 'walk') : 'idle';
    applyHumanPose(this.playerVisual, this.lastAnimState, this.walkAnimTime);
  }

  private updatePlayerVehicle(v: VehicleEntity, dt: number): number {
    this.playerVisual.root.visible = true;
    if (this.playerVisual.contactShadow) {
      this.playerVisual.contactShadow.visible = false;
    }

    const throttle =
      this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp') || this.mobileInput.throttle;
    const brake =
      this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown') || this.mobileInput.brake;
    const handbrake = this.heldKeys.has('Space') || this.mobileInput.handbrake;
    const useNitro =
      (this.heldKeys.has('ShiftLeft') || this.heldKeys.has('ShiftRight') || this.mobileInput.nitro) &&
      this.nitro > 2;

    let steerInput =
      (this.heldKeys.has('KeyA') || this.heldKeys.has('ArrowLeft') ? 1 : 0) -
      (this.heldKeys.has('KeyD') || this.heldKeys.has('ArrowRight') ? 1 : 0);
    if (Math.abs(this.mobileInput.steerX) > 0.05) {
      steerInput = -this.mobileInput.steerX;
    }

    const phys = interpolateWeatherDrivingPhysics(this.weather.state, this.weather.levels.wetness);

    const boostMult = useNitro ? 1.38 : 1.0;
    if (useNitro && throttle) {
      this.nitro = Math.max(0, this.nitro - 28 * dt);
    } else {
      this.nitro = Math.min(100, this.nitro + 9 * dt);
    }

    if (throttle) {
      v.speed += v.accel * phys.accelTraction * boostMult * dt;
    } else if (brake) {
      if (v.speed > 1.5) {
        v.speed -= v.accel * 1.9 * phys.brakeFactor * dt;
      } else {
        v.speed -= v.accel * 0.8 * phys.accelTraction * dt;
      }
    } else {
      v.speed *= Math.exp(-(1.35 + phys.tireGrip * 0.2) * dt);
      if (Math.abs(v.speed) < 0.15) v.speed = 0;
    }

    if (handbrake) {
      v.speed *= Math.exp(-(2.1 + 0.85 * phys.brakeFactor) * dt);
    }

    v.speed = THREE.MathUtils.clamp(v.speed, -14, v.maxSpeed * phys.topSpeedFactor * boostMult);

    v.steerAngle = THREE.MathUtils.damp(v.steerAngle, steerInput * 0.48, 12, dt);
    const speedFactor = THREE.MathUtils.clamp(Math.abs(v.speed) / 9, 0.18, 1.0);
    const dirSign = v.speed >= -0.2 ? 1 : -1;
    const driftBoost = handbrake ? 1.48 : 1.0;
    const gripTurnScale = 0.72 + phys.tireGrip * 0.28;
    if (Math.abs(v.speed) > 0.5) {
      v.yaw += steerInput * v.turnSpeed * speedFactor * driftBoost * gripTurnScale * dirSign * dt;
    }

    // Wet/low-grip lateral slip angle: in thunderstorm, cornering at speed induces noticeable rear drift
    const speedNorm = THREE.MathUtils.clamp(Math.abs(v.speed) / 28, 0, 1);
    const targetDrift =
      Math.abs(v.speed) > 8 && Math.abs(steerInput) > 0.1
        ? steerInput * (1 - phys.tireGrip) * speedNorm * (handbrake ? 0.78 : 0.48)
        : 0;
    v.driftAngle = THREE.MathUtils.damp(
      v.driftAngle,
      targetDrift,
      3.5 + phys.lateralRecovery * 8.0,
      dt
    );
    const moveYaw = v.yaw - v.driftAngle;
    const nextX = v.x + Math.sin(moveYaw) * v.speed * dt;
    const nextZ = v.z + Math.cos(moveYaw) * v.speed * dt;

    if (v.kind === 'boat') {
      if (this.collidesWithBuildings(nextX, nextZ, v.radius, v.y)) {
        const impact = Math.abs(v.speed);
        if (impact > 8) {
          this.shakeIntensity = Math.min(0.85, impact / 28);
          this.audio.playImpact(impact / 38);
          this.spawnParticles(v.x, v.y + 0.7, v.z, 6, 0xe0f2fe, 4);
        }
        v.speed = -v.speed * 0.3;
      } else if (!this.world.isWaterAt(nextX, nextZ)) {
        this.spawnParticles(nextX, 0.2, nextZ, 4, 0xe0f2fe, 4);
        v.speed = -v.speed * 0.25;
        this.showToast('船隻請航行於水域！靠近岸邊或碼頭按 F 可登岸');
      } else {
        v.x = THREE.MathUtils.clamp(nextX, WORLD_BOUNDS.minX + 40, WORLD_BOUNDS.maxX - 40);
        v.z = THREE.MathUtils.clamp(nextZ, WORLD_BOUNDS.minZ + 40, WORLD_BOUNDS.maxZ - 40);
      }

      const waveTime = this.world.waterUniforms.uTime.value;
      v.y = -0.35 + Math.sin(waveTime * 2.2) * 0.14;
      v.vy = 0;
      this.airborneTime = 0;
    } else {
      if (this.collidesWithBuildings(nextX, nextZ, v.radius, v.y)) {
        const impact = Math.abs(v.speed);
        if (impact > 10) {
          this.shakeIntensity = Math.min(1.1, impact / 26);
          this.hitstopTimer = 0.038;
          this.audio.playImpact(impact / 35);
          this.spawnParticles(v.x, v.y + 0.7, v.z, 8, 0xfbbf24, 6);
          if (impact > 22) {
            this.damageVehicleGlass(v, 1, v.x, v.y + 1.25, v.z);
          }
        }
        v.speed = -v.speed * 0.35;
      } else if (v.y < 0.8 && isOnFourLaneMedian(nextX, nextZ, v.radius * 0.35)) {
        // Raised central median curb deflection / bump on 4-lane roads
        if (Math.abs(v.speed) > 20) {
          // High-speed hop over median with slight curb kick
          v.vy = Math.max(v.vy, 2.4);
          v.speed *= 0.86;
          v.x = THREE.MathUtils.clamp(nextX, WORLD_BOUNDS.minX + 40, WORLD_BOUNDS.maxX - 40);
          v.z = THREE.MathUtils.clamp(nextZ, WORLD_BOUNDS.minZ + 40, WORLD_BOUNDS.maxZ - 40);
        } else {
          v.speed *= 0.65;
          this.shakeIntensity = Math.max(this.shakeIntensity, 0.14);
        }
      } else if (this.world.isWaterAt(nextX, nextZ)) {
        this.spawnParticles(nextX, 0.2, nextZ, 6, 0x7dd3fc, 5);
        v.speed = -v.speed * 0.4;
        this.showToast('前方海域與港道，請沿跨港橋樑或防波堤行駛！');
      } else {
        v.x = THREE.MathUtils.clamp(nextX, WORLD_BOUNDS.minX + 40, WORLD_BOUNDS.maxX - 40);
        v.z = THREE.MathUtils.clamp(nextZ, WORLD_BOUNDS.minZ + 40, WORLD_BOUNDS.maxZ - 40);
      }

      const groundY = this.world.groundHeightAt(v.x, v.z, v.y);
      const prevGroundY = this.world.groundHeightAt(
        v.x - Math.sin(v.yaw) * 0.5,
        v.z - Math.cos(v.yaw) * 0.5,
        v.y
      );
      if (v.y <= groundY + 0.08 && groundY > prevGroundY + 0.04 && v.speed > 18) {
        v.vy = Math.max(v.vy, v.speed * 0.28);
      }

      v.vy -= 22 * dt;
      v.y += v.vy * dt;
      if (v.y <= groundY) {
        if (this.airborneTime > 0.65) {
          const bonus = Math.round(this.airborneTime * 320);
          this.cash += bonus;
          this.audio.playPickup();
          this.showToast(`特技飛車落地！獎勵 +$${bonus}`);
          if (this.mission.active && this.mission.id === 'high_heel_stunt') {
            this.completeMission(1500, '高跟鞋飛車挑戰完成！');
          }
        }
        this.airborneTime = 0;
        v.y = groundY;
        v.vy = 0;
      } else {
        this.airborneTime += dt;
      }
    }

    this.playerX = v.x;
    this.playerY = v.y;
    this.playerZ = v.z;
    this.playerYaw = v.yaw;

    v.visual.root.position.set(v.x, v.y, v.z);
    v.visual.root.rotation.y = v.yaw;
    v.visual.bodyPivot.rotation.z = THREE.MathUtils.damp(
      v.visual.bodyPivot.rotation.z,
      steerInput *
        (Math.abs(v.speed) / v.maxSpeed) *
        (v.kind === 'scooter' ? 0.24 : v.kind === 'boat' ? 0.16 : 0.065),
      10,
      dt
    );
    v.visual.bodyPivot.rotation.x = THREE.MathUtils.damp(
      v.visual.bodyPivot.rotation.x,
      v.kind === 'boat'
        ? throttle
          ? -0.055
          : brake
            ? 0.035
            : 0
        : throttle
          ? -0.025
          : brake
            ? 0.04
            : 0,
      10,
      dt
    );

    v.visual.taillightMat.emissiveIntensity = brake || handbrake ? 2.6 : 0.7;
    v.visual.headlightMat.emissiveIntensity = this.timeOfDay === 'night' ? 2.4 : 0.85;

    const wheelSpin = (v.speed * dt) / 0.36;
    v.visual.wheels.forEach((w) => {
      w.rotation.x += wheelSpin;
    });
    v.visual.frontSteerPivots.forEach((p) => {
      p.rotation.y = v.steerAngle;
    });

    if (v.visual.steeringWheel) {
      if (v.kind === 'scooter') {
        v.visual.steeringWheel.rotation.y = v.steerAngle * 0.88;
      } else {
        v.visual.steeringWheel.rotation.z = -v.steerAngle * 2.2;
      }
    }
    applyHumanPose(
      this.playerVisual,
      v.kind === 'scooter' ? 'drive_scooter' : 'drive_car',
      0,
      v.steerAngle
    );

    const drifting =
      (handbrake ||
        Math.abs(steerInput) > 0.7 ||
        (phys.tireGrip < 0.8 && Math.abs(v.driftAngle) > 0.06)) &&
      Math.abs(v.speed) > 13;
    if (v.kind === 'boat' && Math.abs(v.speed) > 4) {
      if (Math.random() < 0.72) {
        this.spawnParticles(
          v.x - Math.sin(v.yaw) * 2.9,
          0.15,
          v.z - Math.cos(v.yaw) * 2.9,
          1,
          0xe0f2fe,
          3.4
        );
      }
    } else if (drifting) {
      this.spawnParticles(
        v.x - Math.sin(v.yaw) * 1.5,
        v.y + 0.25,
        v.z - Math.cos(v.yaw) * 1.5,
        1,
        this.weather.levels.wetness > 0.25 ? 0xcbd5e1 : 0xe2e8f0,
        2.2
      );
    } else if (this.weather.levels.wetness > 0.35 && Math.abs(v.speed) > 16 && Math.random() < 0.45) {
      this.spawnParticles(
        v.x - Math.sin(v.yaw) * 1.6,
        v.y + 0.22,
        v.z - Math.cos(v.yaw) * 1.6,
        1,
        0x94a3b8,
        1.8
      );
    }
    if (useNitro && throttle) {
      this.spawnParticles(
        v.x - Math.sin(v.yaw) * 2.1,
        v.y + 0.35,
        v.z - Math.cos(v.yaw) * 2.1,
        1,
        0x38bdf8,
        3.5
      );
    }

    if (throttle && !this.isDraggingCam) {
      this.camYawOffset = THREE.MathUtils.damp(this.camYawOffset, 0, 3.2, dt);
    }

    return drifting ? Math.min(1, Math.abs(v.speed) / 28) : 0;
  }

  private updateTrafficAndPolice(dt: number): void {
    if (this.wantedLevel > 0) {
      this.wantedCooldown -= dt;
      if (this.wantedCooldown <= 0) {
        this.wantedLevel = Math.max(0, this.wantedLevel - 1);
        this.wantedCooldown = 14;
      }

      let activePoliceCount = 0;
      for (let k = 0; k < this.vehicles.length; k++) {
        const pv = this.vehicles[k];
        if (pv.isPolice && !pv.occupiedByPlayer) activePoliceCount++;
      }
      const targetPolice = Math.min(3, this.wantedLevel);
      this.policeSpawnTimer -= dt;
      if (activePoliceCount < targetPolice && this.policeSpawnTimer <= 0) {
        this.policeSpawnTimer = 5;
        const spawnX = 1056; // 台17線濱海公路
        const spawnZ = THREE.MathUtils.clamp(
          this.playerZ + (this.playerZ > 0 ? -110 : 110),
          WORLD_BOUNDS.minZ + 200,
          WORLD_BOUNDS.maxZ - 200
        );
        this.spawnPoliceCruiser(spawnX, spawnZ, 0, false);
      }
    }

    const px = this.currentVehicle ? this.currentVehicle.x : this.playerX;
    const pz = this.currentVehicle ? this.currentVehicle.z : this.playerZ;
    const maxTier = this.platform === 'desktop' ? 2 : this.platform === 'tablet' ? 1 : 0;
    const baseVisDist = this.platform === 'desktop' ? 380 : this.platform === 'tablet' ? 280 : 210;
    const visDist = baseVisDist * this.visRangeScale;

    let closestPoliceDist = 999;

    for (const v of this.vehicles) {
      if (v.occupiedByPlayer) continue;
      if (!v.isPolice && v.tierRank > maxTier) {
        v.visual.root.visible = false;
        continue;
      }

      if (v.isPolice) {
        v.flashTimer += dt * 11;
        const redOn = Math.sin(v.flashTimer) > 0;
        if (v.visual.lightbarRed && v.visual.lightbarBlue) {
          if (this.wantedLevel > 0) {
            v.visual.lightbarRed.emissiveIntensity = redOn ? 3.0 : 0.15;
            v.visual.lightbarBlue.emissiveIntensity = redOn ? 0.15 : 3.0;
          } else {
            v.visual.lightbarRed.emissiveIntensity = 0.25;
            v.visual.lightbarBlue.emissiveIntensity = 0.25;
          }
        }

        if (this.wantedLevel > 0) {
          const dx = px - v.x;
          const dz = pz - v.z;
          const dist = Math.hypot(dx, dz);
          if (dist < closestPoliceDist) closestPoliceDist = dist;
          const targetYaw = Math.atan2(dx, dz);
          let diff = targetYaw - v.yaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;

          v.yaw += THREE.MathUtils.clamp(diff, -2.4 * dt, 2.4 * dt);
          v.speed = THREE.MathUtils.damp(v.speed, dist > 6 ? 27 + this.wantedLevel * 2.5 : 8, 3, dt);

          const nx = v.x + Math.sin(v.yaw) * v.speed * dt;
          const nz = v.z + Math.cos(v.yaw) * v.speed * dt;
          if (!this.collidesWithBuildings(nx, nz, v.radius, v.y) && !this.world.isWaterAt(nx, nz)) {
            v.x = nx;
            v.z = nz;
          } else {
            v.yaw += 1.2 * dt;
          }
        }
      } else if (v.speed > 0.5) {
        const isHwy61 = v.aiAxis === 'z' && v.aiBaseRoute === HWY61_X;
        const laneHalf = isHwy61 ? 7.0 : Math.abs(v.aiLaneCoord - v.aiBaseRoute);

        if (v.aiAxis === 'z') {
          v.z += v.aiDir * v.speed * dt;
          if (v.z > v.aiRouteMax) {
            v.aiDir = -1;
            v.yaw = Math.PI;
            v.x = v.aiBaseRoute - laneHalf;
          } else if (v.z < v.aiRouteMin) {
            v.aiDir = 1;
            v.yaw = 0;
            v.x = v.aiBaseRoute + laneHalf;
          }
        } else {
          v.x += v.aiDir * v.speed * dt;
          if (v.x > v.aiRouteMax) {
            v.aiDir = -1;
            v.yaw = -Math.PI / 2;
            v.z = v.aiBaseRoute + laneHalf;
          } else if (v.x < v.aiRouteMin) {
            v.aiDir = 1;
            v.yaw = Math.PI / 2;
            v.z = v.aiBaseRoute - laneHalf;
          }
        }

        // Spatial NPC recycling: keep moving traffic smoothly populated within ~1150m of the player across the 18km world
        if (this.phase === 'playing' && !v.isParkedLocked && Math.hypot(v.x - px, v.z - pz) > 1350) {
          const nearbySpans = ROAD_SPANS.filter((sp) => {
            if (sp.max - sp.min < 160) return false;
            if (sp.axis === 'ns') {
              return Math.abs(sp.coord - px) < 950 && pz >= sp.min - 450 && pz <= sp.max + 450;
            }
            return Math.abs(sp.coord - pz) < 950 && px >= sp.min - 450 && px <= sp.max + 450;
          });
          if (nearbySpans.length > 0 && !isHwy61) {
            const pick = nearbySpans[v.id % nearbySpans.length];
            v.aiAxis = pick.axis === 'ns' ? 'z' : 'x';
            v.aiBaseRoute = pick.coord;
            v.aiRouteMin = pick.min + 12;
            v.aiRouteMax = pick.max - 12;
            const lOff = pick.lanes === 4 ? (v.id % 2 === 0 ? 7.2 : 3.6) : 3.2;
            const targetPos = v.aiAxis === 'z' ? pz : px;
            const clampedAlong = THREE.MathUtils.clamp(
              targetPos + (v.aiDir > 0 ? -340 : 340),
              v.aiRouteMin,
              v.aiRouteMax
            );
            if (v.aiAxis === 'z') {
              v.x = pick.coord + v.aiDir * lOff;
              v.z = clampedAlong;
              v.yaw = v.aiDir > 0 ? 0 : Math.PI;
            } else {
              v.z = pick.coord - v.aiDir * lOff;
              v.x = clampedAlong;
              v.yaw = v.aiDir > 0 ? Math.PI / 2 : -Math.PI / 2;
            }
          } else if (isHwy61) {
            v.z = THREE.MathUtils.clamp(pz + (v.aiDir > 0 ? -360 : 360), -4350, 13150);
          }
        }
      }

      const dCam = Math.hypot(v.x - px, v.z - pz);
      if (this.phase === 'playing' && !v.isPolice && dCam > visDist) {
        v.visual.root.visible = false;
        continue;
      }
      v.visual.root.visible = true;

      v.y =
        v.kind === 'boat'
          ? -0.35 + Math.sin(this.world.waterUniforms.uTime.value * 1.6 + v.id) * 0.1
          : this.world.groundHeightAt(v.x, v.z, v.y);
      v.visual.root.position.set(v.x, v.y, v.z);
      v.visual.root.rotation.y = v.yaw;
      if (v.speed > 0.1) {
        v.visual.wheels.forEach((w) => {
          w.rotation.x += (v.speed * dt) / 0.36;
        });
      }

      if (this.currentVehicle) {
        const dx = this.currentVehicle.x - v.x;
        const dz = this.currentVehicle.z - v.z;
        const minDist = this.currentVehicle.radius + v.radius;
        const dist = Math.hypot(dx, dz);
        if (dist < minDist && dist > 0.01) {
          const nx = dx / dist;
          const nz = dz / dist;
          const overlap = minDist - dist;
          this.currentVehicle.x += nx * overlap * 0.6;
          this.currentVehicle.z += nz * overlap * 0.6;
          v.x -= nx * overlap * 0.4;
          v.z -= nz * overlap * 0.4;

          const relSpeed = Math.abs(this.currentVehicle.speed);
          if (relSpeed > 9) {
            this.audio.playImpact(relSpeed / 32);
            this.shakeIntensity = Math.min(0.95, relSpeed / 30);
            this.hitstopTimer = 0.032;
            this.spawnParticles(v.x, v.y + 0.8, v.z, 7, 0xfbbf24, 5);
            this.currentVehicle.speed *= 0.62;
            this.raiseWanted(v.isPolice ? 2 : 1);
            if (relSpeed > 26) {
              this.damageVehicleGlass(
                this.currentVehicle,
                1,
                this.currentVehicle.x,
                this.currentVehicle.y + 1.25,
                this.currentVehicle.z
              );
            }
          }
        }
      }
    }

    if (this.phase === 'playing' && this.wastedSlowMoTimer <= 0 && !this.lockpick.active) {
      this.updateArmedPoliceAndBullets(dt);
    }

    // GTA 6 BUSTED check: if wanted >= 2 and cornered/stopped near a patrol cruiser
    const playerSpeedAbs = this.currentVehicle ? Math.abs(this.currentVehicle.speed) : 0;
    if (this.wantedLevel >= 2 && closestPoliceDist < 6.5 && playerSpeedAbs < 3.2 && this.wastedSlowMoTimer <= 0) {
      this.policeBustTimer += dt;
      if (this.policeBustTimer >= 2.6) {
        this.policeBustTimer = 0;
        this.wastedReason = 'busted';
        this.wastedSlowMoTimer = 1.65;
        this.audio.playWastedStinger();
        this.showToast('BUSTED · 警方包圍逮捕！');
      }
    } else {
      this.policeBustTimer = Math.max(0, this.policeBustTimer - dt * 1.5);
    }
  }

  private updateWorldInteractions(dt: number): void {
    const px = this.currentVehicle ? this.currentVehicle.x : this.playerX;
    const py = this.currentVehicle ? this.currentVehicle.y : this.playerY;
    const pz = this.currentVehicle ? this.currentVehicle.z : this.playerZ;

    if (this.interiorActionCooldown > 0) this.interiorActionCooldown -= dt;

    // 1. Collectibles (3D distance check so Hwy 61 elevated packages require driving on deck)
    for (const pkg of this.world.collectibles) {
      if (pkg.collected) continue;
      if (Math.hypot(px - pkg.x, py - pkg.y, pz - pkg.z) < 4.0) {
        pkg.collected = true;
        pkg.mesh.visible = false;
        this.packagesFound++;
        this.cash += 500;
        this.audio.playPickup();
        this.showToast(`拾獲布袋秘密鮮蚵包裹 (${this.packagesFound}/${this.world.collectibles.length}) +$500`);
        void this.saveProgress('autosave', false);
      }
    }

    // 1b. Offshore Sea Salvage Crates (海上飄流寶箱：開船接近即可打撈)
    for (const sal of this.world.seaSalvageItems) {
      if (sal.collected) continue;
      if (Math.hypot(px - sal.x, pz - sal.z) < 5.8) {
        sal.collected = true;
        sal.mesh.visible = false;
        this.salvageFound++;
        this.cash += 650;
        this.armor = Math.min(100, this.armor + 25);
        this.nitro = 100;
        this.audio.playPickup();
        this.spawnParticles(sal.x, 0.8, sal.z, 10, 0x38bdf8, 5);
        this.showToast(`打撈海上秘寶箱 (${this.salvageFound}/${this.world.seaSalvageItems.length})！+$650 · 護甲+25 · 氮氣全滿`);
        void this.saveProgress('autosave', false);
      }
    }

    // 1c. Hwy 61 & Tai-17 Speed Trap Gates (高速測速挑戰門)
    if (this.speedTrapToastCooldown > 0) this.speedTrapToastCooldown -= dt;
    if (this.currentVehicle && this.currentVehicle.kind !== 'boat') {
      const kmh = Math.round(Math.abs(this.currentVehicle.speed) * 3.8);
      for (const tr of this.world.speedTrapGates) {
        if (tr.cleared) continue;
        const gateY = tr.x === HWY61_X ? 11.5 : 0;
        if (Math.hypot(px - tr.x, pz - tr.z) < 13 && Math.abs(py - gateY) < 5) {
          if (kmh >= tr.targetKmh) {
            tr.cleared = true;
            this.speedTrapsCleared++;
            this.cash += 500;
            this.audio.playMissionComplete();
            this.spawnParticles(tr.x, gateY + 2, tr.z, 12, 0xf59e0b, 6);
            this.showToast(`測速挑戰達成！${tr.name.split(' ')[0]} 實測 ${kmh} km/h (+$500)`);
            void this.saveProgress('autosave', false);
          } else if (this.speedTrapToastCooldown <= 0 && kmh > 30) {
            this.speedTrapToastCooldown = 2.5;
            this.showToast(`${tr.name}：目前僅 ${kmh} km/h，再加速衝破門柱！`);
          }
        }
      }
    }

    // 2. GPS Arrival Check
    if (this.gpsTarget && Math.hypot(px - this.gpsTarget.x, pz - this.gpsTarget.z) < 10.0) {
      this.showToast(`已抵達 GPS 目的地：${this.gpsTarget.name}`);
      this.audio.playPickup();
      this.clearGpsTarget();
    }

    // 3. Pay 'n' Spray Garage (Drive right inside the open garage bay!)
    if (this.sprayCooldown > 0) this.sprayCooldown -= dt;
    const sp = this.world.sprayZone;
    if (this.currentVehicle && this.sprayCooldown <= 0 && Math.hypot(px - sp.x, pz - sp.z) < sp.radius) {
      this.sprayCooldown = 6;
      const palette = [0xef4444, 0x06b6d4, 0xf59e0b, 0x10b981, 0x111827, 0xdbe2ea, 0x8b5cf6];
      const nextColor = palette[Math.floor(Math.random() * palette.length)];
      this.currentVehicle.colorHex = nextColor;
      applyVehicleWorkshopAppearance(
        this.currentVehicle.visual,
        nextColor,
        this.currentVehicle.rimStyle,
        this.currentVehicle.rimColorHex
      );
      this.restoreVehicleGlass(this.currentVehicle);
      this.health = 100;
      this.wantedLevel = 0;
      this.wantedCooldown = 0;
      this.clearPoliceCombat();
      this.audio.playMissionComplete();
      this.spawnParticles(px, 1.2, pz, 14, 0x22c55e, 6);
      this.showToast('布袋塗裝修車廠：烤漆與車窗修復完成，通緝星級已清除！');
    }

    // 3b. CPC Gas Station (中油布袋加油站 - Refill Nitro & Repair Vehicle)
    if (this.fuelCooldown > 0) this.fuelCooldown -= dt;
    const fz = this.world.fuelZone;
    if (this.currentVehicle && this.fuelCooldown <= 0 && Math.hypot(px - fz.x, pz - fz.z) < fz.radius) {
      this.fuelCooldown = 6;
      this.nitro = 100;
      this.health = Math.min(100, this.health + 25);
      this.audio.playPickup();
      this.spawnParticles(px, 1.0, pz, 10, 0x38bdf8, 5);
      this.showToast('中油布袋加油站：氮氣已補滿 100%，車況回復！');
    }

    // 4b. Storyline Chapter Progression
    if (!this.storyCompleted && this.storyChapterIndex < BUDAI_STORY_CHAPTERS.length) {
      const ch = BUDAI_STORY_CHAPTERS[this.storyChapterIndex];
      const dStory = Math.hypot(px - ch.targetX, pz - ch.targetZ);
      if (dStory < ch.triggerRadius) {
        this.cash += ch.reward;
        this.audio.playMissionComplete();
        if (ch.clearWantedOnComplete) {
          this.wantedLevel = 0;
          this.wantedCooldown = 0;
        } else if (ch.wantedGain > 0) {
          this.raiseWanted(ch.wantedGain);
        }
        this.showToast(`${ch.title} 完成！獲得劇情賞金 +$${ch.reward.toLocaleString()}`);
        this.activateStoryChapter(this.storyChapterIndex + 1);
        void this.saveProgress('autosave', false);
      }
    }

    // 4. Active Mission Logic
    if (this.mission.active) {
      this.mission.timeLeft -= dt;
      if (this.mission.timeLeft <= 0) {
        this.mission.active = false;
        this.missionWaypointMesh.visible = false;
        this.showToast('任務超時失敗！再試一次吧');
        return;
      }

      const distToTarget = Math.hypot(px - this.mission.targetX, pz - this.mission.targetZ);
      if (this.mission.id === 'oyster_express' && distToTarget < 8.5) {
        this.completeMission(1800, '鮮蚵急速外送成功！獲得賞金 $1,800');
      } else if (this.mission.id === 'haomeili_express' && distToTarget < 9.5) {
        this.completeMission(2400, '台61線南下好美里彩繪村送達！獲得賞金 $2,400');
      } else if (this.mission.id === 'salt_smuggler' && distToTarget < 8.5) {
        this.mission.progress++;
        this.audio.playPickup();
        if (this.mission.progress >= this.mission.total) {
          this.completeMission(2600, '洲南鹽場走私全部送達！獲得賞金 $2,600');
        } else {
          const nextPt = this.saltTargets[this.mission.progress];
          this.mission.targetX = nextPt[0];
          this.mission.targetZ = nextPt[1];
          this.missionWaypointMesh.position.set(nextPt[0], 14, nextPt[1]);
          this.raiseWanted(1);
          this.showToast(`貨物送達 (${this.mission.progress}/${this.mission.total})！前往下一個鹽堆據點`);
        }
      } else if (this.mission.id === 'beimen_salt_run' && distToTarget < 12) {
        this.completeMission(3600, '北門鮮鹽跨縣急運成功送達布袋觀光魚市！獲得賞金 $3,600');
      } else if (this.mission.id === 'campus_courier' && distToTarget < 14) {
        this.mission.progress++;
        this.audio.playPickup();
        if (this.mission.progress >= this.mission.total) {
          this.completeMission(3200, '布袋全區校際教材急件派送成功！獲得賞金 $3,200');
        } else {
          const nextPt = this.campusTargets[this.mission.progress];
          this.mission.targetX = nextPt[0];
          this.mission.targetZ = nextPt[1];
          this.missionWaypointMesh.position.set(nextPt[0], 14, nextPt[1]);
          this.showToast(`教材送達 (${this.mission.progress}/${this.mission.total})！下一站：${nextPt[2]}`);
        }
      } else if (this.mission.id === 'puppet_delivery' && distToTarget < 14) {
        this.mission.progress++;
        this.audio.playPickup();
        if (this.mission.progress >= this.mission.total) {
          this.completeMission(2600, '布袋戲偶順利登台！掌中戲開演，獲得賞金 $2,600');
        } else {
          const nextPt = this.puppetTargets[this.mission.progress];
          this.mission.targetX = nextPt[0];
          this.mission.targetZ = nextPt[1];
          this.missionWaypointMesh.position.set(nextPt[0], 14, nextPt[1]);
          this.showToast(`戲偶送達 (${this.mission.progress}/${this.mission.total})！下一站：${nextPt[2]}`);
        }
      } else if (this.mission.id === 'sea_patrol' && distToTarget < 16) {
        this.mission.progress++;
        this.audio.playPickup();
        if (this.mission.progress >= this.mission.total) {
          this.completeMission(1800, '海岸快艇巡航圓滿完成！獲得海巡賞金 $1,800');
        } else {
          const nextPt = this.seaPatrolTargets[this.mission.progress];
          this.mission.targetX = nextPt[0];
          this.mission.targetZ = nextPt[1];
          this.missionWaypointMesh.position.set(nextPt[0], 14, nextPt[1]);
          this.showToast(`浮標報到 (${this.mission.progress}/${this.mission.total})！下一航點：${nextPt[2]}`);
        }
      }
    }
  }

  private completeMission(reward: number, msg: string): void {
    this.cash += reward;
    this.mission.active = false;
    this.mission.id = null;
    this.missionWaypointMesh.visible = false;
    this.audio.playMissionComplete();
    this.showToast(msg);
    void this.saveProgress('autosave', false);
  }

  private tryAcceptNearbyMission(): void {
    const px = this.currentVehicle ? this.currentVehicle.x : this.playerX;
    const pz = this.currentVehicle ? this.currentVehicle.z : this.playerZ;

    // First check Interior & Salt Field Action Zones
    for (const ia of this.world.interiorActions) {
      if (Math.hypot(px - ia.x, pz - ia.z) < ia.radius) {
        if (this.interiorActionCooldown > 0) return;
        this.interiorActionCooldown = 1.6;
        if (ia.actionType === 'oyster_heal') {
          if (this.cash >= 80) this.cash -= 80;
          this.health = 100;
          this.audio.playPickup();
          this.showToast('享用布袋鮮蚵美味！生命值已回復至 100');
        } else if (ia.actionType === 'store_heal') {
          if (this.cash >= 50) this.cash -= 50;
          this.health = 100;
          this.nitro = 100;
          this.audio.playPickup();
          this.showToast('7-11 補給完成！生命與氮氣已補滿');
        } else if (ia.actionType === 'temple_pray') {
          this.armor = Math.min(100, this.armor + 50);
          this.wantedLevel = Math.max(0, this.wantedLevel - 1);
          this.audio.playMissionComplete();
          this.showToast(
            pz > 2260
              ? '南鯤鯓代天府五府千歲保佑！護甲 +50，通緝星級降低'
              : '嘉應廟媽祖保佑！護甲 +50，通緝星級降低'
          );
        } else if (ia.actionType === 'police_armor') {
          this.armor = 100;
          this.audio.playPickup();
          this.raiseWanted(1);
          this.showToast('已取得警用防彈背心 (護甲 100)！小心警方注意');
        } else if (ia.actionType === 'salt_info') {
          this.cash += 250;
          this.audio.playPickup();
          this.showToast('完成鹽田文化導覽！獲得觀光獎勵 +$250');
        } else if (ia.actionType === 'salt_dry') {
          if (this.saltDryingActive) {
            const left = Math.max(1, Math.ceil(this.saltDryingDuration - this.saltDryingElapsed));
            this.showToast(`鹽田日曬結晶進行中，還剩 ${left} 秒即可收成 +5 包海鹽！`);
          } else {
            this.saltDryingActive = true;
            this.saltDryingElapsed = 0;
            this.audio.playPickup();
            this.spawnParticles(ia.x, 1.0, ia.z, 6, 0xf8fafc, 3.2);
            this.showToast(`開始在鹽田曬鹽 (${this.saltDryingDuration} 秒完成結晶，每次產出 5 包海鹽)！`);
          }
        } else if (ia.actionType === 'salt_sell') {
          const batches = Math.floor(this.saltBags / 5);
          if (batches >= 1) {
            const soldBags = batches * 5;
            const earned = batches * 200;
            this.saltBags -= soldBags;
            this.cash += earned;
            this.audio.playMissionComplete();
            this.spawnParticles(ia.x, 1.2, ia.z, 10, 0x34d399, 5);
            this.showToast(`收購成功！賣出 ${soldBags} 包日曬海鹽 (每 5 包 $200)，獲得 +$${earned.toLocaleString()}`);
            void this.saveProgress('autosave', false);
          } else {
            this.showToast(`目前共有 ${this.saltBags} 包海鹽，需集滿 5 包才能整批賣出 $200！`);
          }
        } else if (ia.actionType === 'house_rest') {
          this.health = Math.min(100, this.health + 35);
          this.audio.playPickup();
          this.showToast('在家中客廳沙發喝茶休息，體力回復 +35！');
        } else if (ia.actionType === 'fishing') {
          const catchVal = 120 + Math.floor(Math.random() * 121);
          this.cash += catchVal;
          this.health = Math.min(100, this.health + 10);
          this.audio.playPickup();
          this.spawnParticles(ia.x, 0.8, ia.z, 8, 0x38bdf8, 4);
          this.showToast(`海釣大豐收！現場漁獲售得 +$${catchVal}，體力 +10`);
        }
        return;
      }
    }

    if (this.mission.active) return;

    for (const m of this.world.missionTriggers) {
      if (Math.hypot(px - m.x, pz - m.z) < 7.0) {
        this.audio.playPickup();
        if (m.id === 'oyster_express') {
          this.mission = {
            active: true,
            id: 'oyster_express',
            title: '鮮蚵急速外送',
            objective: '駕駛車輛跨過布新橋，將鮮蚵送至高跟鞋教堂海景公園',
            timeLeft: 85,
            targetX: -790,
            targetZ: -240,
            progress: 0,
            total: 1,
          };
          this.missionWaypointMesh.position.set(-790, 14, -240);
          this.missionWaypointMesh.visible = true;
          this.showToast('任務開始：鮮蚵急速外送！沿布新橋衝向高跟鞋教堂');
        } else if (m.id === 'salt_smuggler') {
          const pt = this.saltTargets[0];
          this.mission = {
            active: true,
            id: 'salt_smuggler',
            title: '洲南鹽場走私',
            objective: '收集洲南鹽場 4 處結晶鹽堆貨物並閃避警方追緝',
            timeLeft: 105,
            targetX: pt[0],
            targetZ: pt[1],
            progress: 0,
            total: this.saltTargets.length,
          };
          this.missionWaypointMesh.position.set(pt[0], 14, pt[1]);
          this.missionWaypointMesh.visible = true;
          this.showToast('任務開始：洲南鹽場走私！前往金色光柱領貨');
        } else if (m.id === 'high_heel_stunt') {
          this.mission = {
            active: true,
            id: 'high_heel_stunt',
            title: '高跟鞋飛車挑戰',
            objective: '加速衝上高跟鞋教堂旁海岸跳台，完成滯空特技',
            timeLeft: 65,
            targetX: -790,
            targetZ: -98,
            progress: 0,
            total: 1,
          };
          this.missionWaypointMesh.position.set(-790, 14, -98);
          this.missionWaypointMesh.visible = true;
          this.showToast('任務開始：全速衝上高跟鞋教堂海景跳台！');
        } else if (m.id === 'haomeili_express') {
          this.mission = {
            active: true,
            id: 'haomeili_express',
            title: '好美里南堤急速直送',
            objective: '沿台17線或台61線南下 4.4 公里衝往好美里 3D 彩繪村廣場',
            timeLeft: 165,
            targetX: -1620,
            targetZ: 4415,
            progress: 0,
            total: 1,
          };
          this.missionWaypointMesh.position.set(-1620, 14, 4415);
          this.missionWaypointMesh.visible = true;
          this.showToast('任務開始：南下衝往好美里彩繪村！');
        } else if (m.id === 'beimen_salt_run') {
          this.mission = {
            active: true,
            id: 'beimen_salt_run',
            title: '北門鮮鹽跨縣急運',
            objective: '將北門現曬海鹽沿台17線或台61線全速北返送往布袋觀光魚市',
            timeLeft: 260,
            targetX: -68,
            targetZ: 16,
            progress: 0,
            total: 1,
          };
          this.missionWaypointMesh.position.set(-68, 14, 16);
          this.missionWaypointMesh.visible = true;
          this.showToast('任務開始：北返布袋觀光魚市交付北門海鹽！');
        } else if (m.id === 'campus_courier') {
          const pt = this.campusTargets[0];
          this.mission = {
            active: true,
            id: 'campus_courier',
            title: '校際教材急件派送',
            objective: '依序送達課本與體育器材至布袋國小、布袋國中、過溝國中、好美國小',
            timeLeft: 180,
            targetX: pt[0],
            targetZ: pt[1],
            progress: 0,
            total: this.campusTargets.length,
          };
          this.missionWaypointMesh.position.set(pt[0], 14, pt[1]);
          this.missionWaypointMesh.visible = true;
          this.showToast(`任務開始：派送教材至 ${pt[2]} 等 4 所布袋校區！`);
        } else if (m.id === 'puppet_delivery') {
          const pt = this.puppetTargets[0];
          this.mission = {
            active: true,
            id: 'puppet_delivery',
            title: '布袋戲偶急送登台',
            objective: '依序將布袋戲偶送到嘉應廟牌樓、布袋郵局與布袋國小校門，讓掌中戲準時開演',
            timeLeft: 240,
            targetX: pt[0],
            targetZ: pt[1],
            progress: 0,
            total: this.puppetTargets.length,
          };
          this.missionWaypointMesh.position.set(pt[0], 14, pt[1]);
          this.missionWaypointMesh.visible = true;
          this.showToast(`任務開始：戲偶箱已上車，先送往 ${pt[2]}！`);
        } else if (m.id === 'sea_patrol') {
          const pt = this.seaPatrolTargets[0];
          this.mission = {
            active: true,
            id: 'sea_patrol',
            title: '海岸快艇巡航',
            objective: '駕駛快艇依序巡航高跟鞋海灣、外航道、商港防波堤浮標並返回碼頭',
            timeLeft: 140,
            targetX: pt[0],
            targetZ: pt[1],
            progress: 0,
            total: this.seaPatrolTargets.length,
          };
          this.missionWaypointMesh.position.set(pt[0], 14, pt[1]);
          this.missionWaypointMesh.visible = true;
          this.showToast(`任務開始：請登船駕艇，依序航向 ${pt[2]} 等海域浮標！`);
        }
        return;
      }
    }
  }

  private handleEnterExitVehicle(): void {
    if (this.currentVehicle) {
      this.exitVehicle();
      return;
    }

    let best: VehicleEntity | null = null;
    let bestDist = 7.2;
    for (const v of this.vehicles) {
      const maxRange = v.kind === 'boat' ? 7.2 : 4.8;
      const d = Math.hypot(v.x - this.playerX, v.z - this.playerZ);
      if (d < maxRange && d < bestDist) {
        bestDist = d;
        best = v;
      }
    }

    if (best) {
      if (best.isParkedLocked) {
        this.beginLockpick(best);
        return;
      }
      this.enterVehicle(best);
      if (best.isPolice) {
        this.raiseWanted(2);
        this.showToast('你搶走了嘉義縣警局巡邏車！警方通緝中');
      } else {
        this.showToast(`已上車：${best.name}`);
      }
    }
  }

  private beginLockpick(v: VehicleEntity): void {
    const difficulty = v.kind === 'sports' || v.kind === 'suv' ? 4 : 3;
    const baseWidth = difficulty === 4 ? 0.14 : 0.19;
    const width = this.activeTool === 'lockpick_kit' ? baseWidth * 1.38 : baseWidth;
    this.heldKeys.clear();
    this.lockpickHoldDir = 0;
    this.lockpick = {
      active: true,
      vehicleId: v.id,
      vehicleName: v.name,
      difficulty,
      currentPin: 0,
      pinsUnlocked: Array(difficulty).fill(false),
      cursorPos: 0.5,
      targetCenter: 0.2 + Math.random() * 0.6,
      targetWidth: width,
      tension: 100,
      lastFeedback: 'none',
    };
    this.audio.playLockClick(true);
    this.pushHudSnapshot();
  }

  public nudgeLockpick(dir: -1 | 0 | 1): void {
    this.lockpickHoldDir = dir;
  }

  public attemptLockpickPin(): void {
    if (!this.lockpick.active || this.lockpick.vehicleId === null) return;
    const v = this.vehicles.find((item) => item.id === this.lockpick.vehicleId);
    if (!v) {
      this.cancelLockpick();
      return;
    }

    const hit =
      Math.abs(this.lockpick.cursorPos - this.lockpick.targetCenter) <=
      this.lockpick.targetWidth * 0.55;

    if (hit) {
      this.audio.playLockClick(true);
      this.lockpick.lastFeedback = 'hit';
      this.lockpick.pinsUnlocked[this.lockpick.currentPin] = true;
      this.lockpick.currentPin++;

      if (this.lockpick.currentPin >= this.lockpick.difficulty) {
        this.audio.playLockUnlock();
        v.isParkedLocked = false;
        this.lockpick.active = false;
        this.lockpickHoldDir = 0;
        this.cash += 150;
        this.enterVehicle(v);
        this.showToast(`撬鎖成功！俐落發動 ${v.name} (+$150 無聲偷車獎金)`);
      } else {
        this.lockpick.targetCenter = 0.16 + Math.random() * 0.68;
      }
    } else {
      this.audio.playLockClick(false);
      this.lockpick.lastFeedback = 'miss';
      const loss = this.activeTool === 'lockpick_kit' ? 14 : 28;
      this.lockpick.tension = Math.max(0, this.lockpick.tension - loss);
      if (this.lockpick.tension <= 0) {
        this.audio.playCarAlarm();
        this.lockpick.active = false;
        this.lockpickHoldDir = 0;
        this.raiseWanted(1);
        this.showToast('撬針斷裂並觸發防盜警報！(+1 ★ 通緝)');
      }
    }
    this.pushHudSnapshot();
  }

  public smashLockedVehicleWindow(): void {
    if (!this.lockpick.active || this.lockpick.vehicleId === null) return;
    const v = this.vehicles.find((item) => item.id === this.lockpick.vehicleId);
    this.lockpick.active = false;
    this.lockpickHoldDir = 0;
    if (!v) {
      this.pushHudSnapshot();
      return;
    }

    this.audio.playCarAlarm();
    this.damageVehicleGlass(v, 2, v.x, v.y + 1.15, v.z);
    v.isParkedLocked = false;
    this.raiseWanted(1);
    this.enterVehicle(v);
    this.showToast(`已敲破車窗強行偷走 ${v.name}！觸發防盜警報 (+1 ★ 通緝)`);
    this.pushHudSnapshot();
  }

  public cancelLockpick(): void {
    if (!this.lockpick.active) return;
    this.lockpick.active = false;
    this.lockpickHoldDir = 0;
    this.showToast('已放棄撬鎖');
    this.pushHudSnapshot();
  }

  private enterVehicle(v: VehicleEntity, silent = false): void {
    this.currentVehicle = v;
    this.lastDrivenVehicleId = v.id;
    v.occupiedByPlayer = true;
    v.visual.root.visible = true;
    v.speed = Math.max(0, v.speed * 0.4);
    v.driftAngle = 0;

    // Clear NPC driver from seat when player takes the wheel
    if (!v.driverRemoved) {
      for (const child of v.visual.driverAnchor.children) {
        child.visible = false;
      }
      v.driverRemoved = true;
    }

    // Seat realistic human protagonist cleanly inside driverAnchor
    v.visual.driverAnchor.add(this.playerVisual.root);
    this.playerVisual.root.position.set(0, 0, 0);
    this.playerVisual.root.rotation.set(0, 0, 0);
    this.playerVisual.root.visible = true;
    if (this.playerVisual.contactShadow) {
      this.playerVisual.contactShadow.visible = false;
    }
    applyHumanPose(
      this.playerVisual,
      v.kind === 'scooter' ? 'drive_scooter' : 'drive_car',
      0,
      v.steerAngle
    );

    if (!silent) {
      this.audio.playHorn();
    }
  }

  private exitVehicle(): void {
    if (!this.currentVehicle) return;
    const v = this.currentVehicle;
    v.occupiedByPlayer = false;
    v.visual.driverAnchor.remove(this.playerVisual.root);
    this.scene.add(this.playerVisual.root);

    if (v.kind === 'boat') {
      let foundShore = false;
      const radii = [4, 7, 10, 14, 18];
      outer: for (const r of radii) {
        for (let a = 0; a < 12; a++) {
          const ang = (a / 12) * Math.PI * 2;
          const cx = v.x + Math.cos(ang) * r;
          const cz = v.z + Math.sin(ang) * r;
          const gy = this.world.groundHeightAt(cx, cz, 0);
          if (!this.world.isWaterAt(cx, cz) && !this.collidesWithBuildings(cx, cz, 0.6, gy)) {
            this.playerX = cx;
            this.playerZ = cz;
            this.playerY = gy;
            foundShore = true;
            break outer;
          }
        }
      }
      if (!foundShore) {
        this.playerX = -348;
        this.playerZ = -125;
        this.playerY = this.world.groundHeightAt(-348, -125, 0);
        this.showToast('外海無法涉水，已接駁返回布袋遊艇碼頭！');
      } else {
        this.showToast('已靠岸登陸！');
      }
    } else {
      this.playerX = v.x - Math.cos(v.yaw) * 2.2;
      this.playerZ = v.z + Math.sin(v.yaw) * 2.2;
      this.playerY = this.world.groundHeightAt(this.playerX, this.playerZ, v.y);
    }
    this.playerYaw = v.yaw;
    this.freeCamYaw = v.yaw + this.camYawOffset;
    this.camYawOffset = 0;
    this.currentVehicle = null;
    this.playerVisual.root.position.set(this.playerX, this.playerY, this.playerZ);
    this.playerVisual.root.rotation.set(0, this.playerYaw, 0);
    this.playerVisual.root.visible = true;
    if (this.playerVisual.contactShadow) {
      this.playerVisual.contactShadow.visible = true;
    }
    applyHumanPose(this.playerVisual, 'idle', 0);
  }

  private raiseWanted(amount: number): void {
    const prev = this.wantedLevel;
    this.wantedLevel = Math.min(5, this.wantedLevel + amount);
    this.wantedCooldown = 18;
    if (this.wantedLevel > prev) {
      this.showToast(`通緝等級提升至 ${this.wantedLevel} ★！前往「塗裝修車廠」可消除通緝`);
    }
  }

  private damagePlayer(dmg: number, isBodyHit = false): void {
    if (this.wastedSlowMoTimer > 0) return;
    if (isBodyHit) {
      this.hitFlashTimer = 1;
      this.audio.playBodyHit();
      const bx = this.currentVehicle ? this.currentVehicle.x : this.playerX;
      const by = (this.currentVehicle ? this.currentVehicle.y : this.playerY) + 1.15;
      const bz = this.currentVehicle ? this.currentVehicle.z : this.playerZ;
      this.spawnBloodSplatter(bx, by, bz, 12);
    }
    if (this.armor > 0) {
      const absorb = Math.min(this.armor, dmg * 0.7);
      this.armor -= absorb;
      dmg -= absorb;
    }
    this.health = Math.max(0, this.health - dmg);
    if (this.health <= 0) {
      this.wastedReason = 'wasted';
      this.wastedSlowMoTimer = 1.65;
      this.audio.playWastedStinger();
      this.showToast('WASTED · 中彈倒地！');
    }
  }

  private damageVehicleGlass(v: VehicleEntity, amount: number, hx: number, hy: number, hz: number): void {
    if (v.glassHp <= 0 || v.visual.glassMeshes.length === 0) return;
    const prev = v.glassHp;
    v.glassHp = Math.max(0, v.glassHp - amount);
    if (v.glassHp > 0 && prev > v.glassHp) {
      v.visual.glassMat.map = this.crackedGlassTex;
      v.visual.glassMat.opacity = 0.72;
      v.visual.glassMat.needsUpdate = true;
      this.audio.playGlassShatter();
      this.spawnParticles(hx, hy, hz, 8, 0xe0f2fe, 5.5);
      if (v.occupiedByPlayer) {
        this.showToast('警示：車窗玻璃出現裂痕！');
      }
    } else if (v.glassHp <= 0 && !v.visual.glassBroken) {
      v.visual.glassBroken = true;
      v.visual.glassMeshes.forEach((m) => {
        m.visible = false;
      });
      this.audio.playGlassShatter();
      this.spawnParticles(hx, hy, hz, 16, 0xbae6fd, 7.2);
      if (v.occupiedByPlayer) {
        this.showToast('車窗玻璃已碎裂！人員已無車窗防護，小心警員子彈！');
      }
    }
  }

  private restoreVehicleGlass(v: VehicleEntity): void {
    v.glassHp = 2;
    v.visual.glassBroken = false;
    v.visual.glassMat.map = null;
    v.visual.glassMat.opacity = 0.56;
    v.visual.glassMat.needsUpdate = true;
    v.visual.glassMeshes.forEach((m) => {
      m.visible = true;
    });
  }

  private spawnBloodSplatter(x: number, y: number, z: number, count: number): void {
    const maxParticles = this.platform === 'desktop' ? 110 : this.platform === 'tablet' ? 65 : 38;
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= maxParticles) break;
      const tone = i % 2 === 0 ? 0xb91c1c : 0x7f1d1d;
      const mat = new THREE.SpriteMaterial({
        map: this.smokeTex,
        color: tone,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.position.set(
        x + (Math.random() - 0.5) * 0.25,
        y + (Math.random() - 0.5) * 0.25,
        z + (Math.random() - 0.5) * 0.25
      );
      sprite.scale.setScalar(0.32);
      this.scene.add(sprite);
      this.particles.push({
        mesh: sprite,
        vx: (Math.random() - 0.5) * 5.2,
        vy: 1.4 + Math.random() * 2.6,
        vz: (Math.random() - 0.5) * 5.2,
        gravity: 16,
        life: 0,
        maxLife: 0.55 + Math.random() * 0.35,
        scaleStart: 0.28 + Math.random() * 0.12,
        scaleEnd: 0.65,
      });
    }
  }

  private clearPoliceCombat(): void {
    for (const off of this.policeOfficers) {
      this.scene.remove(off.visual.root);
    }
    this.policeOfficers = [];
    for (const b of this.bullets) {
      this.scene.remove(b.mesh);
      (b.mesh.material as THREE.Material).dispose();
      b.mesh.geometry.dispose();
    }
    this.bullets = [];
    this.officerSpawnTimer = 0;
  }

  private spawnArmedOfficer(x: number, z: number): void {
    const visual = createRealisticHumanMesh(
      {
        skinHex: '#e0ad8c',
        shirtHex: '#1e3a8a',
        shirtPattern: 'police',
        pantsHex: '#0f172a',
        headgear: 'police_cap',
        shades: this.officerIdSeq % 2 === 0,
        scale: 1.0,
      },
      this.contactShadowTex
    );
    attachHandgun(visual);
    const y = this.world.groundHeightAt(x, z, 0);
    visual.root.position.set(x, y, z);
    this.scene.add(visual.root);
    this.policeOfficers.push({
      id: this.officerIdSeq++,
      visual,
      x,
      y,
      z,
      yaw: 0,
      hp: 45,
      shootCooldown: 0.75 + Math.random() * 0.6,
      animTime: Math.random() * 3,
      alive: true,
      deadTimer: 0,
    });
  }

  private updateArmedPoliceAndBullets(dt: number): void {
    const px = this.currentVehicle ? this.currentVehicle.x : this.playerX;
    const py = this.currentVehicle ? this.currentVehicle.y : this.playerY;
    const pz = this.currentVehicle ? this.currentVehicle.z : this.playerZ;

    // 1. Deploy dismounted armed police officers when wanted > 0 and cruiser is near player
    this.officerSpawnTimer = Math.max(0, this.officerSpawnTimer - dt);
    const aliveCount = this.policeOfficers.filter((o) => o.alive).length;
    const maxOfficers = this.wantedLevel > 0 ? Math.min(5, this.wantedLevel + 1) : 0;

    if (this.wantedLevel > 0 && aliveCount < maxOfficers && this.officerSpawnTimer <= 0) {
      let deployed = false;
      for (const v of this.vehicles) {
        if (!v.isPolice || v.occupiedByPlayer) continue;
        const d = Math.hypot(v.x - px, v.z - pz);
        if (d < 30 && !this.world.isWaterAt(v.x, v.z)) {
          const sx = v.x - Math.cos(v.yaw) * 2.3;
          const sz = v.z + Math.sin(v.yaw) * 2.3;
          if (!this.world.isWaterAt(sx, sz) && !this.collidesWithBuildings(sx, sz, 0.5, v.y)) {
            this.spawnArmedOfficer(sx, sz);
            this.officerSpawnTimer = 2.6;
            deployed = true;
            if (aliveCount === 0) {
              this.showToast('警告：警員已下車拔槍追擊！掩體與車窗可擋下首波子彈');
            }
            break;
          }
        }
      }
      if (!deployed && !this.currentVehicle && this.wantedLevel >= 1) {
        // Fallback tactical perimeter unit if player is on foot far from patrol road
        const ang = Math.random() * Math.PI * 2;
        const sx = px + Math.cos(ang) * 24;
        const sz = pz + Math.sin(ang) * 24;
        const sy = this.world.groundHeightAt(sx, sz, 0);
        if (!this.world.isWaterAt(sx, sz) && !this.collidesWithBuildings(sx, sz, 0.5, sy)) {
          this.spawnArmedOfficer(sx, sz);
          this.officerSpawnTimer = 3.2;
        }
      }
    }

    // 2. Update each armed officer: pursue, aim_gun, fire bullets, or get knocked down by player car
    for (let i = this.policeOfficers.length - 1; i >= 0; i--) {
      const off = this.policeOfficers[i];
      if (!off.alive) {
        off.deadTimer += dt;
        off.visual.root.rotation.x = THREE.MathUtils.lerp(off.visual.root.rotation.x, -Math.PI / 2, Math.min(1, dt * 10));
        if (off.deadTimer > 4.5) {
          this.scene.remove(off.visual.root);
          this.policeOfficers.splice(i, 1);
        }
        continue;
      }

      const distToPlayer = Math.hypot(px - off.x, pz - off.z);
      if (this.wantedLevel === 0 || distToPlayer > 140) {
        this.scene.remove(off.visual.root);
        this.policeOfficers.splice(i, 1);
        continue;
      }

      // Knockdown check if player rams officer with a vehicle
      if (this.currentVehicle && Math.abs(this.currentVehicle.speed) > 6.5) {
        const dCar = Math.hypot(this.currentVehicle.x - off.x, this.currentVehicle.z - off.z);
        if (dCar < this.currentVehicle.radius + 0.7) {
          off.alive = false;
          off.deadTimer = 0;
          this.spawnBloodSplatter(off.x, off.y + 1.0, off.z, 14);
          this.audio.playBodyHit();
          this.raiseWanted(1);
          this.showToast('撞倒持槍警員！通緝等級上升');
          continue;
        }
      }

      const targetYaw = Math.atan2(px - off.x, pz - off.z);
      let diff = targetYaw - off.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      off.yaw += THREE.MathUtils.clamp(diff, -6.5 * dt, 6.5 * dt);

      if (distToPlayer > 14) {
        const spd = distToPlayer > 26 ? 6.2 : 4.2;
        const nx = off.x + Math.sin(off.yaw) * spd * dt;
        const nz = off.z + Math.cos(off.yaw) * spd * dt;
        if (!this.world.isWaterAt(nx, nz) && !this.collidesWithBuildings(nx, nz, 0.45, off.y)) {
          off.x = nx;
          off.z = nz;
        }
        off.animTime += dt * (spd > 5 ? 10 : 7);
        applyHumanPose(off.visual, spd > 5 ? 'run' : 'walk', off.animTime);
      } else {
        off.animTime += dt;
        applyHumanPose(off.visual, 'aim_gun', off.animTime);
      }

      off.y = this.world.groundHeightAt(off.x, off.z, off.y);
      off.visual.root.position.set(off.x, off.y, off.z);
      off.visual.root.rotation.y = off.yaw;

      // Fire weapon when within 38m and aligned
      off.shootCooldown -= dt;
      if (distToPlayer < 38 && Math.abs(diff) < 0.42 && off.shootCooldown <= 0) {
        off.shootCooldown = Math.max(0.55, 1.45 - this.wantedLevel * 0.16) + Math.random() * 0.35;
        const muzzleX = off.x + Math.sin(off.yaw) * 0.65;
        const muzzleY = off.y + 1.38;
        const muzzleZ = off.z + Math.cos(off.yaw) * 0.65;

        const targetAimY = py + (this.currentVehicle ? 1.15 : 1.18);
        const dx = px - muzzleX;
        const dy = targetAimY - muzzleY;
        const dz = pz - muzzleZ;
        const len = Math.max(0.01, Math.hypot(dx, dy, dz));
        const spread = 0.045;
        const vx = (dx / len + (Math.random() - 0.5) * spread) * 74;
        const vy = (dy / len + (Math.random() - 0.5) * spread * 0.5) * 74;
        const vz = (dz / len + (Math.random() - 0.5) * spread) * 74;

        const bMesh = new THREE.Mesh(
          new THREE.SphereGeometry(0.11, 6, 6),
          new THREE.MeshBasicMaterial({ color: 0xfef08a })
        );
        bMesh.position.set(muzzleX, muzzleY, muzzleZ);
        this.scene.add(bMesh);
        this.bullets.push({
          mesh: bMesh,
          x: muzzleX,
          y: muzzleY,
          z: muzzleZ,
          vx,
          vy,
          vz,
          life: 0,
          damage: 9 + this.wantedLevel * 2,
        });
        this.audio.playGunshot(distToPlayer);
        this.spawnParticles(muzzleX, muzzleY, muzzleZ, 2, 0xfde047, 2.5);
      }
    }

    // 3. Advance bullet projectiles & resolve car glass vs player body hits
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      b.life += dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      b.mesh.position.set(b.x, b.y, b.z);

      let remove = b.life > 1.2 || this.collidesWithBuildings(b.x, b.z, 0.15, b.y);
      if (!remove) {
        if (this.currentVehicle) {
          const cv = this.currentVehicle;
          const dHoriz = Math.hypot(b.x - cv.x, b.z - cv.z);
          if (dHoriz < cv.radius * 0.92 && Math.abs(b.y - (cv.y + 1.05)) < 1.3) {
            remove = true;
            const openVehicle = cv.kind === 'scooter' || cv.kind === 'boat';
            if (!openVehicle && cv.glassHp > 0) {
              // Enclosed car window/windshield intercepts the bullet first!
              this.damageVehicleGlass(cv, 1, b.x, b.y, b.z);
            } else {
              // Glass already broken or open scooter/boat -> bullet hits the person directly!
              this.damagePlayer(b.damage, true);
              this.shakeIntensity = Math.max(this.shakeIntensity, 0.35);
            }
          }
        } else {
          const dFoot = Math.hypot(b.x - this.playerX, b.z - this.playerZ);
          if (dFoot < 0.72 && Math.abs(b.y - (this.playerY + 1.0)) < 1.05) {
            remove = true;
            this.damagePlayer(b.damage, true);
            this.shakeIntensity = Math.max(this.shakeIntensity, 0.42);
          }
        }
      }

      if (remove) {
        this.scene.remove(b.mesh);
        (b.mesh.material as THREE.Material).dispose();
        b.mesh.geometry.dispose();
        this.bullets.splice(i, 1);
      }
    }
  }

  private collidesWithBuildings(x: number, z: number, radius: number, entityY = 0): boolean {
    for (const c of this.world.colliders) {
      const minY = c.minY ?? 0;
      if (entityY >= c.maxY - 0.5 || entityY + 1.8 <= minY) continue;
      if (
        x + radius > c.minX &&
        x - radius < c.maxX &&
        z + radius > c.minZ &&
        z - radius < c.maxZ
      ) {
        return true;
      }
    }
    return false;
  }

  private getCurrentInteriorZone(x: number, y: number, z: number) {
    for (const iz of this.world.interiorZones) {
      if (x >= iz.minX && x <= iz.maxX && z >= iz.minZ && z <= iz.maxZ && y < iz.ceilingY) {
        return iz;
      }
    }
    return null;
  }

  private updateCamera(dt: number): void {
    const targetX = this.currentVehicle ? this.currentVehicle.x : this.playerX;
    const targetY = this.currentVehicle ? this.currentVehicle.y : this.playerY;
    const targetZ = this.currentVehicle ? this.currentVehicle.z : this.playerZ;
    const yaw = this.currentVehicle
      ? this.currentVehicle.yaw + this.camYawOffset
      : this.freeCamYaw;

    const interior = this.getCurrentInteriorZone(targetX, targetY, targetZ);
    if (interior) {
      this.interiorLight.position.set(
        (interior.minX + interior.maxX) / 2,
        interior.ceilingY - 0.7,
        (interior.minZ + interior.maxZ) / 2
      );
      this.interiorLight.intensity = THREE.MathUtils.damp(this.interiorLight.intensity, 2.5, 8, dt);
    } else {
      this.interiorLight.intensity = THREE.MathUtils.damp(this.interiorLight.intensity, 0, 8, dt);
    }

    const speedRatio = this.currentVehicle
      ? Math.abs(this.currentVehicle.speed) / this.currentVehicle.maxSpeed
      : 0;

    const isPortrait = this.camera.aspect < 0.85;
    const baseFov = isPortrait ? 74 : this.platform === 'mobile' ? 66 : 58;
    const targetFov = baseFov + speedRatio * (this.platform === 'desktop' ? 14 : 8);
    const nextFov = THREE.MathUtils.damp(this.camera.fov, targetFov, 6, dt);
    if (Math.abs(nextFov - this.lastCamFov) > 0.08) {
      this.camera.fov = nextFov;
      this.lastCamFov = nextFov;
      this.camera.updateProjectionMatrix();
    }

    if (this.currentVehicle && this.cameraMode === 'hood') {
      _vec3B.set(
        targetX + Math.sin(yaw) * 1.1,
        targetY + 1.55,
        targetZ + Math.cos(yaw) * 1.1
      );
      _vec3C.set(
        targetX + Math.sin(yaw) * 20,
        targetY + 1.2,
        targetZ + Math.cos(yaw) * 20
      );
      this.camPos.copy(_vec3B);
      this.camLook.copy(_vec3C);
    } else {
      const dist = interior
        ? this.currentVehicle
          ? 4.6
          : 2.4
        : this.cameraMode === 'cinematic'
          ? 18
          : this.currentVehicle
            ? this.platform === 'mobile'
              ? 8.8
              : 10.2
            : 5.6;
      const height = interior
        ? Math.min(interior.ceilingY - 0.85, this.currentVehicle ? 2.1 : 1.58)
        : this.cameraMode === 'cinematic'
          ? 7.5
          : (this.currentVehicle ? 3.8 : 2.6) + this.camPitchOffset * 4.5;

      let desiredX = targetX - Math.sin(yaw) * dist;
      let desiredZ = targetZ - Math.cos(yaw) * dist;
      const desiredY = targetY + height;

      if (interior && !this.currentVehicle) {
        desiredX = THREE.MathUtils.clamp(desiredX, interior.minX + 0.5, interior.maxX - 0.5);
        desiredZ = THREE.MathUtils.clamp(desiredZ, interior.minZ + 0.5, interior.maxZ - 0.5);
      }

      this.camPos.x = THREE.MathUtils.damp(this.camPos.x, desiredX, interior ? 12 : 8, dt);
      this.camPos.y = THREE.MathUtils.damp(this.camPos.y, desiredY, interior ? 12 : 7, dt);
      this.camPos.z = THREE.MathUtils.damp(this.camPos.z, desiredZ, interior ? 12 : 8, dt);

      const lookAhead = interior ? 2.2 : this.currentVehicle ? 4.5 : 1.5;
      _vec3C.set(
        targetX + Math.sin(yaw) * lookAhead,
        targetY + (interior ? 1.25 : 1.4),
        targetZ + Math.cos(yaw) * lookAhead
      );
      this.camLook.lerp(_vec3C, 1 - Math.exp(-12 * dt));
    }

    if (this.shakeIntensity > 0.005) {
      this.camera.position.set(
        this.camPos.x + (Math.random() - 0.5) * this.shakeIntensity,
        this.camPos.y + (Math.random() - 0.5) * this.shakeIntensity,
        this.camPos.z + (Math.random() - 0.5) * this.shakeIntensity
      );
      this.shakeIntensity = THREE.MathUtils.damp(this.shakeIntensity, 0, 10, dt);
    } else {
      this.camera.position.copy(this.camPos);
    }
    this.camera.lookAt(this.camLook);
  }

  private spawnParticles(
    x: number,
    y: number,
    z: number,
    count: number,
    colorHex: number,
    speed: number
  ): void {
    const maxParticles = this.platform === 'desktop' ? 85 : this.platform === 'tablet' ? 50 : 30;
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= maxParticles) break;
      const mat = new THREE.SpriteMaterial({
        map: this.smokeTex,
        color: colorHex,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.position.set(x, y, z);
      sprite.scale.setScalar(0.6);
      this.scene.add(sprite);
      this.particles.push({
        mesh: sprite,
        vx: (Math.random() - 0.5) * speed,
        vy: Math.random() * speed * 0.6 + 0.8,
        vz: (Math.random() - 0.5) * speed,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.35,
        scaleStart: 0.55,
        scaleEnd: 2.2,
      });
    }
  }

  private updateParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.scene.remove(p.mesh);
        p.mesh.material.dispose();
        this.particles.splice(i, 1);
        continue;
      }
      const t = p.life / p.maxLife;
      if (p.gravity) {
        p.vy -= p.gravity * dt;
      }
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y = Math.max(0.04, p.mesh.position.y + p.vy * dt);
      p.mesh.position.z += p.vz * dt;
      p.mesh.scale.setScalar(THREE.MathUtils.lerp(p.scaleStart, p.scaleEnd, t));
      p.mesh.material.opacity = 0.72 * (1 - t);
    }
  }

  private showToast(msg: string): void {
    this.toastMessage = msg;
    this.toastTimer = 4.0;
  }

  private pushHudSnapshot(): void {
    const px = this.currentVehicle ? this.currentVehicle.x : this.playerX;
    const py = this.currentVehicle ? this.currentVehicle.y : this.playerY;
    const pz = this.currentVehicle ? this.currentVehicle.z : this.playerZ;
    const yaw = this.currentVehicle ? this.currentVehicle.yaw : this.playerYaw;

    let nearVehiclePrompt: string | null = null;
    if (!this.currentVehicle) {
      let bestDist = 7.2;
      for (const v of this.vehicles) {
        const maxRange = v.kind === 'boat' ? 7.2 : 4.8;
        const d = Math.hypot(v.x - px, v.z - pz);
        if (d < maxRange && d < bestDist) {
          bestDist = d;
          nearVehiclePrompt = v.isParkedLocked
            ? `按 F 撬鎖／敲破車窗偷車：${v.name} [已上鎖]`
            : v.kind === 'boat'
              ? `按 F 登船駕艇：${v.name}`
              : `按 F 上車：${v.name}`;
        }
      }
    }

    let nearActionPrompt: string | null = null;
    for (const ia of this.world.interiorActions) {
      if (Math.hypot(px - ia.x, pz - ia.z) < ia.radius) {
        if (ia.actionType === 'salt_dry' && this.saltDryingActive) {
          const left = Math.max(1, Math.ceil(this.saltDryingDuration - this.saltDryingElapsed));
          nearActionPrompt = `正在日曬結晶中... 剩 ${left} 秒 (收成 +5 包海鹽)`;
        } else if (ia.actionType === 'salt_sell') {
          const batches = Math.floor(this.saltBags / 5);
          nearActionPrompt =
            batches >= 1
              ? `按 E 賣出 ${batches * 5} 包海鹽 (+$${batches * 200})`
              : `目前有 ${this.saltBags} 包海鹽 (需滿 5 包才可賣 $200)`;
        } else {
          nearActionPrompt = ia.prompt;
        }
        break;
      }
    }
    if (!nearActionPrompt && !this.mission.active) {
      for (const m of this.world.missionTriggers) {
        if (Math.hypot(px - m.x, pz - m.z) < 7.0) {
          nearActionPrompt = m.label;
          break;
        }
      }
    }

    const blips: MinimapBlip[] = [
      {
        x: this.world.sprayZone.x,
        z: this.world.sprayZone.z,
        type: 'spray',
        color: '#22c55e',
      },
      {
        x: this.world.fuelZone.x,
        z: this.world.fuelZone.z,
        type: 'gas',
        color: '#ef4444',
      },
      { x: 700, z: -610, type: 'salt', color: '#f8fafc', label: '洲南曬鹽' },
      { x: -1720, z: 13000, type: 'salt', color: '#f8fafc', label: '井仔腳曬鹽' },
    ];
    if (this.gpsTarget) {
      blips.push({
        x: this.gpsTarget.x,
        z: this.gpsTarget.z,
        type: 'gps',
        color: '#38bdf8',
      });
    }
    if (this.mission.active) {
      blips.push({
        x: this.mission.targetX,
        z: this.mission.targetZ,
        type: 'mission',
        color: '#facc15',
        emphasis: true,
      });
    } else {
      for (const m of this.world.missionTriggers) {
        blips.push({ x: m.x, z: m.z, type: 'mission', color: '#facc15' });
      }
    }
    const activeCh =
      !this.storyCompleted && this.storyChapterIndex < BUDAI_STORY_CHAPTERS.length
        ? BUDAI_STORY_CHAPTERS[this.storyChapterIndex]
        : null;
    if (activeCh) {
      blips.push({
        x: activeCh.targetX,
        z: activeCh.targetZ,
        type: 'story',
        color: '#f43f5e',
      });
    }

    for (const sc of this.world.schoolCampuses) {
      blips.push({
        x: sc.x,
        z: sc.z,
        type: 'school',
        color: sc.accentColor,
        label: sc.shortName,
      });
    }

    for (const v of this.vehicles) {
      if (v.isPolice && !v.occupiedByPlayer) {
        blips.push({ x: v.x, z: v.z, type: 'police', color: '#ef4444' });
      } else if (v.kind === 'boat' && !v.occupiedByPlayer) {
        blips.push({ x: v.x, z: v.z, type: 'boat', color: '#38bdf8', label: v.name });
      }
    }
    for (const off of this.policeOfficers) {
      if (off.alive) {
        blips.push({ x: off.x, z: off.z, type: 'officer', color: '#fb7185', label: '持槍警員' });
      }
    }
    for (const sal of this.world.seaSalvageItems) {
      if (!sal.collected) {
        blips.push({ x: sal.x, z: sal.z, type: 'salvage', color: '#0ea5e9', label: '海上打撈' });
      }
    }
    for (const tr of this.world.speedTrapGates) {
      if (!tr.cleared) {
        blips.push({ x: tr.x, z: tr.z, type: 'speedtrap', color: '#f59e0b', label: tr.name });
      }
    }

    const mpPlayersHud: RemotePlayerHud[] = [];
    for (const entry of this.remotePlayers.values()) {
      const s = entry.state;
      mpPlayersHud.push({
        id: s.id,
        name: s.name,
        protagonist: s.protagonist,
        x: s.x,
        z: s.z,
        district: s.district,
        inVehicle: s.inVehicle,
        vehicleName: s.vehicleName,
      });
      blips.push({
        x: s.x,
        z: s.z,
        type: 'player',
        color: '#22d3ee',
        label: s.name,
      });
    }

    const story: StoryState = {
      chapter: this.storyCompleted ? BUDAI_STORY_CHAPTERS.length : this.storyChapterIndex + 1,
      totalChapters: BUDAI_STORY_CHAPTERS.length,
      chapterTitle: activeCh ? activeCh.title : '全主線章節完成',
      objective: activeCh ? activeCh.objective : '恭喜通關！繼續暢遊布袋海岸與台南北門支線及曬鹽賺錢',
      targetX: activeCh ? activeCh.targetX : -92,
      targetZ: activeCh ? activeCh.targetZ : 16,
      completed: this.storyCompleted,
      activeDialogue: this.activeDialogue,
    };

    const intro: IntroState = {
      shotIndex: this.introShotIndex,
      progress: THREE.MathUtils.clamp(this.introElapsed / this.introDuration, 0, 1),
      captionTitle: this.introCaptionTitle,
      captionSubtitle: this.introCaptionSubtitle,
    };

    const activeCamYaw = this.currentVehicle
      ? this.currentVehicle.yaw + this.camYawOffset
      : this.freeCamYaw;

    const phys = interpolateWeatherDrivingPhysics(this.weather.state, this.weather.levels.wetness);
    const workshopVeh = this.getWorkshopTargetVehicle();
    const baseSpecs = workshopVeh ? getBaseSpecsForKind(workshopVeh.kind) : null;
    const workshop: VehicleWorkshopState = workshopVeh && baseSpecs
      ? {
          vehicleId: workshopVeh.id,
          vehicleName: workshopVeh.name,
          vehicleKind: workshopVeh.kind,
          paintHex: workshopVeh.colorHex,
          rimStyle: workshopVeh.rimStyle,
          rimColorHex: workshopVeh.rimColorHex,
          accelLevel: workshopVeh.accelLevel,
          topSpeedLevel: workshopVeh.topSpeedLevel,
          maxUpgradeLevel: WORKSHOP_MAX_UPGRADE_LEVEL,
          baseAccel: baseSpecs.accel,
          baseMaxSpeedKmh: Math.round(baseSpecs.maxSpeed * 3.8),
          effectiveAccel: workshopVeh.accel,
          effectiveMaxSpeedKmh: Math.round(workshopVeh.maxSpeed * 3.8),
        }
      : {
          vehicleId: null,
          vehicleName: '尚未選取車輛',
          vehicleKind: null,
          paintHex: 0x111827,
          rimStyle: 'classic_5spoke',
          rimColorHex: 0xd4d8e0,
          accelLevel: 0,
          topSpeedLevel: 0,
          maxUpgradeLevel: WORKSHOP_MAX_UPGRADE_LEVEL,
          baseAccel: 0,
          baseMaxSpeedKmh: 0,
          effectiveAccel: 0,
          effectiveMaxSpeedKmh: 0,
        };

    this.onHudUpdate({
      phase: this.phase,
      wastedReason: this.wastedReason,
      platform: this.platform,
      timeOfDay: this.timeOfDay,
      worldHour: this.worldHour,
      weather: this.weather.state,
      weatherLabel: WEATHER_LABEL[this.weather.state],
      roadWetness: phys.roadWetness,
      tireGrip: phys.tireGrip,
      renderScale: this.renderScale,
      cameraMode: this.cameraMode,
      protagonist: this.activeProtagonist,
      protagonistName: this.activeProtagonist === 'ahhai' ? '阿海 Ah-Hai' : '小嵐 Xiao-Lan',
      skyZoomActive: this.skyZoomTimer > 0,
      bloomEnabled: this.bloomEnabled,
      activeTool: this.activeTool,
      flashlightOn: this.flashlightOn,
      radioStation: this.audio.getRadioStation(),
      radioLabel: this.audio.getRadioLabel(),
      cash: this.cash,
      health: Math.round(this.health),
      armor: Math.round(this.armor),
      hitFlash: Number(this.hitFlashTimer.toFixed(2)),
      wantedLevel: this.wantedLevel,
      wantedCooldown: Math.ceil(this.wantedCooldown),
      inVehicle: Boolean(this.currentVehicle),
      vehicleName: this.currentVehicle?.name ?? '步行探索',
      vehicleKind: this.currentVehicle?.kind ?? null,
      speedKmh: this.currentVehicle ? Math.round(Math.abs(this.currentVehicle.speed) * 3.8) : 0,
      nitro: Math.round(this.nitro),
      district: this.world.getDistrictAt(px, pz, py),
      bgmLabel: this.audio.getBgmLabel(),
      bgmEnabled: this.audio.isBgmEnabled(),
      nearVehiclePrompt,
      nearActionPrompt,
      playerX: px,
      playerZ: pz,
      playerYaw: yaw,
      camYaw: activeCamYaw,
      packagesFound: this.packagesFound,
      packagesTotal: this.world.collectibles.length,
      salvageFound: this.salvageFound,
      salvageTotal: this.world.seaSalvageItems.length,
      speedTrapsCleared: this.speedTrapsCleared,
      saltBags: this.saltBags,
      saltDryingActive: this.saltDryingActive,
      saltDryingProgress: this.saltDryingActive
        ? THREE.MathUtils.clamp(this.saltDryingElapsed / this.saltDryingDuration, 0, 1)
        : 0,
      saltDryingSecondsLeft: this.saltDryingActive
        ? Math.max(0, Math.ceil(this.saltDryingDuration - this.saltDryingElapsed))
        : 0,
      mission: { ...this.mission },
      story,
      intro,
      lockpick: {
        ...this.lockpick,
        pinsUnlocked: [...this.lockpick.pinsUnlocked],
      },
      workshop,
      gpsTarget: this.gpsTarget,
      blips,
      toastMessage: this.toastMessage,
      isMuted: this.audio.isMuted(),
      fps: this.currentFps,
      mpConnected: this.mpConnected,
      mpConnecting: this.mpConnecting,
      mpClientId: this.mpClientId,
      mpRoom: this.mpRoom,
      mpPlayerName: this.mpPlayerName,
      mpPlayers: mpPlayersHud,
      mpChat: [...this.mpChat],
      hasLocalSave: this.saveSlots.length > 0,
      lastSavedAt: this.lastSavedAt,
      saveSlots: this.saveSlots,
      cloudUser: this.cloudUser,
      cloudSyncing: this.cloudSyncing,
    });
  }

  public dispose(): void {
    this.saveToLocalSync();
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    if (this.mpReconnectTimer !== null) {
      clearTimeout(this.mpReconnectTimer);
      this.mpReconnectTimer = null;
    }
    try {
      this.mpWs?.close();
    } catch {
      // ignore close error
    }
    this.clearAllRemotePlayers();

    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('beforeunload', this.onBeforeUnload);
    window.removeEventListener('pagehide', this.onBeforeUnload);
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.onContextRestored);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);

    this.clearPoliceCombat();
    this.audio.dispose();
    this.contactShadowTex.dispose();
    this.smokeTex.dispose();
    this.crackedGlassTex.dispose();
    this.currentEnvRT?.dispose();
    this.currentSkyTex?.dispose();
    this.rain?.dispose();
    this.pmremGenerator.dispose();
    this.world.disposables.forEach((d) => d.dispose());
    this.composer?.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
