import {
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import {
  BudaiSavePayload,
  PlatformMode,
  PlayerToolId,
  ProtagonistId,
  RadioStationId,
  SavedVehicleState,
  SaveSlotId,
  SaveSlotSummary,
  TimeOfDay,
  WeatherState,
  WheelRimStyle,
} from '../types/game';

export const LOCAL_SLOT_PREFIX = 'budai_coast_save_v1_';
const LEGACY_LOCAL_KEY = 'budai_coast_save_v1';

export const SAVE_SLOTS: SaveSlotId[] = ['autosave', 'slot_1', 'slot_2'];

export const SAVE_SLOT_LABELS: Record<SaveSlotId, string> = {
  autosave: '自動存檔',
  slot_1: '手動存檔槽 1',
  slot_2: '手動存檔槽 2',
};

const VALID_PLATFORMS: PlatformMode[] = ['desktop', 'tablet', 'mobile'];
const VALID_TOD: TimeOfDay[] = ['sunset', 'noon', 'night'];
const VALID_WEATHER: WeatherState[] = ['clear', 'overcast', 'thunderstorm', 'haze'];
const VALID_PROTAGONISTS: ProtagonistId[] = ['ahhai', 'xiaolan'];
const VALID_TOOLS: PlayerToolId[] = ['unarmed', 'flashlight', 'camera', 'lockpick_kit', 'oyster_meal'];
const VALID_RADIOS: RadioStationId[] = ['auto', 'chill', 'synthwave', 'folk', 'hiphop', 'off'];
const VALID_RIMS: WheelRimStyle[] = ['classic_5spoke', 'mesh_10spoke', 'deep_dish', 'aero_turbine'];

const clampNum = (val: unknown, min: number, max: number, fallback: number): number => {
  const n = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  return Math.min(max, Math.max(min, n));
};

const clampInt = (val: unknown, min: number, max: number, fallback: number): number =>
  Math.round(clampNum(val, min, max, fallback));

const cleanDistrict = (val: unknown): string => {
  const raw = typeof val === 'string' ? val.trim() : '';
  return (raw || '布袋觀光魚市 · 中山路').slice(0, 64);
};

const cleanSlotLabel = (slotId: SaveSlotId, val?: string): string => {
  const raw = (val ?? SAVE_SLOT_LABELS[slotId]).trim();
  return (raw || SAVE_SLOT_LABELS[slotId]).slice(0, 40);
};

function sanitizePos(
  pos: unknown,
  fallback: { x: number; y: number; z: number; yaw: number }
): { x: number; y: number; z: number; yaw: number } {
  if (!pos || typeof pos !== 'object') return fallback;
  const p = pos as Record<string, unknown>;
  return {
    x: Number(clampNum(p.x, -5000, 6000, fallback.x).toFixed(2)),
    y: Number(clampNum(p.y, -50, 500, fallback.y).toFixed(2)),
    z: Number(clampNum(p.z, -6000, 15000, fallback.z).toFixed(2)),
    yaw: Number(clampNum(p.yaw, -100, 100, fallback.yaw).toFixed(4)),
  };
}

function sanitizeVehicles(rawList: unknown): SavedVehicleState[] {
  if (!Array.isArray(rawList)) return [];
  const out: SavedVehicleState[] = [];
  for (const item of rawList.slice(0, 12)) {
    if (!item || typeof item !== 'object') continue;
    const v = item as Record<string, unknown>;
    const id = clampInt(v.id, 1, 9999, 0);
    if (id < 1) continue;
    out.push({
      id,
      colorHex: clampInt(v.colorHex, 0, 0xffffff, 0x111827),
      rimStyle: VALID_RIMS.includes(v.rimStyle as WheelRimStyle)
        ? (v.rimStyle as WheelRimStyle)
        : 'classic_5spoke',
      rimColorHex: clampInt(v.rimColorHex, 0, 0xffffff, 0xd4d8e0),
      accelLevel: clampInt(v.accelLevel, 0, 5, 0),
      topSpeedLevel: clampInt(v.topSpeedLevel, 0, 5, 0),
      x: Number(clampNum(v.x, -5000, 6000, -96).toFixed(2)),
      y: Number(clampNum(v.y, -50, 500, 0).toFixed(2)),
      z: Number(clampNum(v.z, -6000, 15000, 12).toFixed(2)),
      yaw: Number(clampNum(v.yaw, -100, 100, Math.PI).toFixed(4)),
      glassHp: clampInt(v.glassHp, 0, 2, 2),
      unlocked: Boolean(v.unlocked),
    });
  }
  return out;
}

function sanitizeIntArray(raw: unknown, maxLen: number, maxVal: number): number[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<number>();
  for (const item of raw) {
    if (typeof item === 'number' && Number.isFinite(item)) {
      const idx = Math.round(item);
      if (idx >= 0 && idx <= maxVal) {
        seen.add(idx);
        if (seen.size >= maxLen) break;
      }
    }
  }
  return Array.from(seen).sort((a, b) => a - b);
}

/**
 * Guarantees outgoing payloads conform strictly to firebase-blueprint.json & firestore.rules bounds.
 */
export function sanitizeSavePayload(raw: BudaiSavePayload): BudaiSavePayload {
  const gps =
    raw.gpsTarget && typeof raw.gpsTarget === 'object' && typeof raw.gpsTarget.name === 'string'
      ? {
          x: Number(clampNum(raw.gpsTarget.x, -5000, 6000, 0).toFixed(2)),
          z: Number(clampNum(raw.gpsTarget.z, -6000, 15000, 0).toFixed(2)),
          name: raw.gpsTarget.name.trim().slice(0, 64) || '導航目標',
        }
      : null;

  return {
    version: 1,
    platform: VALID_PLATFORMS.includes(raw.platform) ? raw.platform : 'desktop',
    bloomEnabled: Boolean(raw.bloomEnabled),
    timeOfDay: VALID_TOD.includes(raw.timeOfDay) ? raw.timeOfDay : 'sunset',
    worldHour: Number(clampNum(((raw.worldHour % 24) + 24) % 24, 0, 24, 18).toFixed(3)),
    weather: VALID_WEATHER.includes(raw.weather) ? raw.weather : 'clear',
    activeProtagonist: VALID_PROTAGONISTS.includes(raw.activeProtagonist)
      ? raw.activeProtagonist
      : 'ahhai',
    ahhaiPos: sanitizePos(raw.ahhaiPos, { x: -92, y: 0, z: 16, yaw: Math.PI }),
    xiaolanPos: sanitizePos(raw.xiaolanPos, { x: -790, y: 0, z: -220, yaw: 0.4 }),
    playerX: Number(clampNum(raw.playerX, -5000, 6000, -96).toFixed(2)),
    playerY: Number(clampNum(raw.playerY, -50, 500, 0).toFixed(2)),
    playerZ: Number(clampNum(raw.playerZ, -6000, 15000, 12).toFixed(2)),
    playerYaw: Number(clampNum(raw.playerYaw, -100, 100, Math.PI).toFixed(4)),
    cash: clampInt(raw.cash, 0, 999999999, 1200),
    health: clampInt(raw.health, 0, 100, 100),
    armor: clampInt(raw.armor, 0, 100, 50),
    nitro: clampInt(raw.nitro, 0, 100, 100),
    saltBags: clampInt(raw.saltBags, 0, 9999, 0),
    storyChapterIndex: clampInt(raw.storyChapterIndex, 0, 18, 0),
    storyCompleted: Boolean(raw.storyCompleted),
    activeTool: VALID_TOOLS.includes(raw.activeTool) ? raw.activeTool : 'unarmed',
    flashlightOn: Boolean(raw.flashlightOn),
    radioStation: VALID_RADIOS.includes(raw.radioStation) ? raw.radioStation : 'auto',
    lastDrivenVehicleId:
      raw.lastDrivenVehicleId === null || raw.lastDrivenVehicleId === undefined
        ? null
        : clampInt(raw.lastDrivenVehicleId, 1, 9999, 1),
    inVehicle: Boolean(raw.inVehicle),
    gpsTarget: gps,
    collectedPackages: sanitizeIntArray(raw.collectedPackages, 30, 30),
    collectedSalvages: sanitizeIntArray(raw.collectedSalvages, 20, 20),
    clearedSpeedTraps: sanitizeIntArray(raw.clearedSpeedTraps, 20, 20),
    vehicles: sanitizeVehicles(raw.vehicles),
  };
}

function readLocalSlot(slotId: SaveSlotId): SaveSlotSummary | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${LOCAL_SLOT_PREFIX}${slotId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SaveSlotSummary>;
    if (!parsed || !parsed.payload) return null;
    const payload = sanitizeSavePayload(parsed.payload);
    return {
      slotId,
      slotLabel: cleanSlotLabel(slotId, parsed.slotLabel),
      protagonist: payload.activeProtagonist,
      district: cleanDistrict(parsed.district),
      storyChapter: clampInt(parsed.storyChapter, 1, 18, Math.min(18, payload.storyChapterIndex + 1)),
      cash: payload.cash,
      packagesFound: payload.collectedPackages.length,
      salvageFound: payload.collectedSalvages.length,
      savedAtMs: typeof parsed.savedAtMs === 'number' ? parsed.savedAtMs : Date.now(),
      source: 'local',
      payload,
    };
  } catch {
    return null;
  }
}

export function loadAllLocalSlots(): SaveSlotSummary[] {
  const results: SaveSlotSummary[] = [];
  for (const id of SAVE_SLOTS) {
    const entry = readLocalSlot(id);
    if (entry) results.push(entry);
  }
  return results.sort((a, b) => b.savedAtMs - a.savedAtMs);
}

export function getLatestLocalSlot(): SaveSlotSummary | null {
  return loadAllLocalSlots()[0] ?? null;
}

export function saveLocalSlot(params: {
  slotId: SaveSlotId;
  district: string;
  storyChapter: number;
  payload: BudaiSavePayload;
}): SaveSlotSummary {
  const cleanPayload = sanitizeSavePayload(params.payload);
  const summary: SaveSlotSummary = {
    slotId: params.slotId,
    slotLabel: cleanSlotLabel(params.slotId),
    protagonist: cleanPayload.activeProtagonist,
    district: cleanDistrict(params.district),
    storyChapter: clampInt(params.storyChapter, 1, 18, 1),
    cash: cleanPayload.cash,
    packagesFound: cleanPayload.collectedPackages.length,
    salvageFound: cleanPayload.collectedSalvages.length,
    savedAtMs: Date.now(),
    source: 'local',
    payload: cleanPayload,
  };

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(`${LOCAL_SLOT_PREFIX}${params.slotId}`, JSON.stringify(summary));
      if (params.slotId === 'autosave') {
        window.localStorage.setItem(LEGACY_LOCAL_KEY, JSON.stringify(summary));
      }
    } catch {
      // Ignore storage quota / private mode restrictions
    }
  }
  return summary;
}

export function deleteLocalSlot(slotId: SaveSlotId): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(`${LOCAL_SLOT_PREFIX}${slotId}`);
    if (slotId === 'autosave') {
      window.localStorage.removeItem(LEGACY_LOCAL_KEY);
    }
  } catch {
    // ignore
  }
}

function timestampToMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as { toMillis: unknown }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  return Date.now();
}

export async function saveCloudSlot(params: {
  slotId: SaveSlotId;
  district: string;
  storyChapter: number;
  payload: BudaiSavePayload;
}): Promise<SaveSlotSummary | null> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return null;

  const cleanPayload = sanitizeSavePayload(params.payload);
  const slotLabel = cleanSlotLabel(params.slotId);
  const district = cleanDistrict(params.district);
  const storyChapter = clampInt(params.storyChapter, 1, 18, 1);
  const packagesFound = clampInt(cleanPayload.collectedPackages.length, 0, 30, 0);
  const salvageFound = clampInt(cleanPayload.collectedSalvages.length, 0, 20, 0);
  const docPath = `users/${user.uid}/saves/${params.slotId}`;
  const docRef = doc(db, 'users', user.uid, 'saves', params.slotId);

  let exists = false;
  try {
    const snap = await getDoc(docRef);
    exists = snap.exists();
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, docPath);
  }

  try {
    if (exists) {
      await updateDoc(docRef, {
        slotLabel,
        protagonist: cleanPayload.activeProtagonist,
        district,
        storyChapter,
        cash: cleanPayload.cash,
        packagesFound,
        salvageFound,
        saveData: cleanPayload,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(docRef, {
        ownerId: user.uid,
        slotId: params.slotId,
        slotLabel,
        protagonist: cleanPayload.activeProtagonist,
        district,
        storyChapter,
        cash: cleanPayload.cash,
        packagesFound,
        salvageFound,
        saveData: cleanPayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, exists ? OperationType.UPDATE : OperationType.CREATE, docPath);
  }

  return {
    slotId: params.slotId,
    slotLabel,
    protagonist: cleanPayload.activeProtagonist,
    district,
    storyChapter,
    cash: cleanPayload.cash,
    packagesFound,
    salvageFound,
    savedAtMs: Date.now(),
    source: 'synced',
    payload: cleanPayload,
  };
}

export async function loadCloudSlots(): Promise<SaveSlotSummary[]> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return [];

  const results = await Promise.all(
    SAVE_SLOTS.map(async (slotId) => {
      const docPath = `users/${user.uid}/saves/${slotId}`;
      try {
        const snap = await getDoc(doc(db, 'users', user.uid, 'saves', slotId));
        if (!snap.exists()) return null;
        const data = snap.data() as Record<string, unknown>;
        if (!data.saveData || typeof data.saveData !== 'object') return null;
        const payload = sanitizeSavePayload(data.saveData as BudaiSavePayload);
        const summary: SaveSlotSummary = {
          slotId,
          slotLabel: cleanSlotLabel(slotId, typeof data.slotLabel === 'string' ? data.slotLabel : undefined),
          protagonist: payload.activeProtagonist,
          district: cleanDistrict(data.district),
          storyChapter: clampInt(data.storyChapter, 1, 18, 1),
          cash: payload.cash,
          packagesFound: payload.collectedPackages.length,
          salvageFound: payload.collectedSalvages.length,
          savedAtMs: timestampToMs(data.updatedAt),
          source: 'cloud',
          payload,
        };
        return summary;
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, docPath);
      }
    })
  );

  return results
    .filter((s): s is SaveSlotSummary => s !== null)
    .sort((a, b) => b.savedAtMs - a.savedAtMs);
}

export async function deleteCloudSlot(slotId: SaveSlotId): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;

  const docPath = `users/${user.uid}/saves/${slotId}`;
  try {
    await deleteDoc(doc(db, 'users', user.uid, 'saves', slotId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, docPath);
  }
}

export function mergeSaveSlots(
  localSlots: SaveSlotSummary[],
  cloudSlots: SaveSlotSummary[]
): SaveSlotSummary[] {
  const byId = new Map<SaveSlotId, SaveSlotSummary>();
  for (const l of localSlots) {
    byId.set(l.slotId, l);
  }
  for (const c of cloudSlots) {
    const existing = byId.get(c.slotId);
    if (!existing) {
      byId.set(c.slotId, c);
    } else if (c.savedAtMs > existing.savedAtMs + 2000) {
      byId.set(c.slotId, { ...c, source: 'cloud' });
    } else if (Math.abs(c.savedAtMs - existing.savedAtMs) <= 2000) {
      byId.set(c.slotId, { ...existing, source: 'synced' });
    }
  }
  return Array.from(byId.values()).sort((a, b) => b.savedAtMs - a.savedAtMs);
}
