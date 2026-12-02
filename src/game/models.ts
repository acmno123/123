import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ProtagonistId, VehicleKind, WheelRimStyle } from '../types/game';
import type { TaiwanStreetCarVariant } from './worldLayout';
import {
  ClothingPatternKind,
  createClothingTexture,
  createFabricNormalTexture,
  createHumanFaceTexture,
  createMetallicFlakeNormalTexture,
  createNameplateTexture,
  createPaintedSteelTexture,
  createPlateTexture,
  createTireTreadTexture,
} from './textures';

export type HumanPose =
  | 'idle'
  | 'walk'
  | 'run'
  | 'drive_car'
  | 'drive_scooter'
  | 'passenger'
  | 'aim_gun';

export type HumanHeadgear = 'swept' | 'ponytail' | 'helmet' | 'police_cap';

export interface HumanBuildOptions {
  skinHex?: string;
  shirtHex?: string;
  shirtPattern?: ClothingPatternKind;
  pantsHex?: string;
  hairHex?: string;
  shoeHex?: string;
  helmetHex?: string;
  headgear?: HumanHeadgear;
  shades?: boolean;
  stubble?: boolean;
  lipstick?: boolean;
  backpack?: boolean;
  backpackHex?: string;
  tieColorHex?: string;
  scale?: number;
  withShadow?: boolean;
}

export interface HumanVisual {
  root: THREE.Group;
  contactShadow: THREE.Mesh | null;
  pelvis: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftKnee: THREE.Group;
  rightKnee: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftElbow: THREE.Group;
  rightElbow: THREE.Group;
  handgun?: THREE.Group;
}

export type PlayerVisual = HumanVisual;

export interface VehicleVisual {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  driverAnchor: THREE.Group;
  passengerAnchor: THREE.Group;
  steeringWheel?: THREE.Group;
  wheels: THREE.Group[];
  frontSteerPivots: THREE.Group[];
  rimMeshes: THREE.Mesh[];
  wheelDims: Array<{ radius: number; width: number }>;
  rimStyle: WheelRimStyle;
  rimColorHex: number;
  paintMat: THREE.MeshPhysicalMaterial;
  taillightMat: THREE.MeshStandardMaterial;
  headlightMat: THREE.MeshStandardMaterial;
  lightbarRed?: THREE.MeshStandardMaterial;
  lightbarBlue?: THREE.MeshStandardMaterial;
  glassMeshes: THREE.Mesh[];
  glassMat: THREE.MeshPhysicalMaterial;
  glassBroken: boolean;
}

let cachedTireTex: THREE.CanvasTexture | null = null;
function getTireTex(): THREE.CanvasTexture {
  if (!cachedTireTex) {
    cachedTireTex = createTireTreadTexture();
  }
  return cachedTireTex;
}

let cachedFabricNormal: THREE.DataTexture | null = null;
function getFabricNormal(): THREE.DataTexture {
  if (!cachedFabricNormal) {
    cachedFabricNormal = createFabricNormalTexture(4);
  }
  return cachedFabricNormal;
}

let cachedFlakeNormal: THREE.DataTexture | null = null;
function getFlakeNormal(): THREE.DataTexture {
  if (!cachedFlakeNormal) {
    cachedFlakeNormal = createMetallicFlakeNormalTexture(4);
  }
  return cachedFlakeNormal;
}

export function createPlayerNameplate(name: string, accentColor = '#38bdf8'): THREE.Sprite {
  const tex = createNameplateTexture(name, accentColor);
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: true,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.35, 0.58, 1);
  return sprite;
}

const faceTexCache = new Map<string, THREE.CanvasTexture>();
function getFaceTex(skinHex: string, stubble: boolean, lipstick: boolean): THREE.CanvasTexture {
  const key = `${skinHex}_${stubble ? 1 : 0}_${lipstick ? 1 : 0}`;
  let tex = faceTexCache.get(key);
  if (!tex) {
    tex = createHumanFaceTexture(skinHex, { stubble, lipstick }, 4);
    faceTexCache.set(key, tex);
  }
  return tex;
}

const clothTexCache = new Map<string, THREE.CanvasTexture>();
function getClothTex(
  baseHex: string,
  pattern: ClothingPatternKind
): THREE.CanvasTexture {
  const key = `${baseHex}_${pattern}`;
  let tex = clothTexCache.get(key);
  if (!tex) {
    tex = createClothingTexture(baseHex, pattern, 4);
    clothTexCache.set(key, tex);
  }
  return tex;
}

const steelTexCache = new Map<number, THREE.CanvasTexture>();
function getSteelTex(hex: number): THREE.CanvasTexture {
  let tex = steelTexCache.get(hex);
  if (!tex) {
    tex = createPaintedSteelTexture(hex, 4);
    steelTexCache.set(hex, tex);
  }
  return tex;
}

interface WheelRubberBundle {
  mergedRubberGeo: THREE.BufferGeometry;
  caliperGeo: THREE.BoxGeometry;
}

const wheelRubberCache = new Map<string, WheelRubberBundle>();
const wheelRimGeoCache = new Map<string, THREE.BufferGeometry>();
const wheelRimMatCache = new Map<number, THREE.MeshStandardMaterial>();
const wheelCaliperMatCache = new Map<number, THREE.MeshStandardMaterial>();
let sharedTireMat: THREE.MeshStandardMaterial | null = null;

function mergeSimpleParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const allHaveUv = parts.every((g) => Boolean(g.getAttribute('uv')));
  const nonIdx = parts.map((g) => {
    const target = g.index ? g.toNonIndexed() : g;
    if (target !== g) g.dispose();
    if (!target.getAttribute('normal')) {
      target.computeVertexNormals();
    }
    if (!allHaveUv && target.getAttribute('uv')) {
      target.deleteAttribute('uv');
    }
    for (const attrName of Object.keys(target.attributes)) {
      if (attrName !== 'position' && attrName !== 'normal' && !(allHaveUv && attrName === 'uv')) {
        target.deleteAttribute(attrName);
      }
    }
    return target;
  });
  const merged = mergeGeometries(nonIdx, false) ?? nonIdx[0].clone();
  nonIdx.forEach((g) => g.dispose());
  return merged;
}

function getWheelRimMaterial(rimColor: number): THREE.MeshStandardMaterial {
  let rimMat = wheelRimMatCache.get(rimColor);
  if (!rimMat) {
    rimMat = new THREE.MeshStandardMaterial({
      color: rimColor,
      roughness: 0.22,
      metalness: 0.88,
      envMapIntensity: 0.95,
    });
    wheelRimMatCache.set(rimColor, rimMat);
  }
  return rimMat;
}

function getRimGeo(radius: number, width: number, rimStyle: WheelRimStyle): THREE.BufferGeometry {
  const rKey = `${radius.toFixed(3)}_${width.toFixed(3)}_${rimStyle}`;
  const cached = wheelRimGeoCache.get(rKey);
  if (cached) return cached;

  const rimParts: THREE.BufferGeometry[] = [];
  if (rimStyle === 'mesh_10spoke') {
    const discGeo = new THREE.CylinderGeometry(radius * 0.42, radius * 0.42, width * 0.56, 14);
    discGeo.rotateZ(Math.PI / 2);
    rimParts.push(discGeo);
    [-width * 0.48, width * 0.48].forEach((ox) => {
      const ringGeo = new THREE.TorusGeometry(radius * 0.63, radius * 0.044, 6, 20);
      ringGeo.rotateY(Math.PI / 2);
      ringGeo.translate(ox, 0, 0);
      rimParts.push(ringGeo);
    });
    const innerRing = new THREE.TorusGeometry(radius * 0.44, radius * 0.032, 6, 16);
    innerRing.rotateY(Math.PI / 2);
    innerRing.translate(width * 0.36, 0, 0);
    rimParts.push(innerRing);
    for (let i = 0; i < 10; i++) {
      const spokeGeo = new THREE.BoxGeometry(width + 0.015, radius * 1.2, radius * 0.055);
      spokeGeo.rotateX((i * Math.PI) / 10 + (i % 2 === 0 ? 0.09 : -0.09));
      rimParts.push(spokeGeo);
    }
    const hubGeo = new THREE.CylinderGeometry(radius * 0.17, radius * 0.17, width + 0.04, 10);
    hubGeo.rotateZ(Math.PI / 2);
    rimParts.push(hubGeo);
  } else if (rimStyle === 'deep_dish') {
    const discGeo = new THREE.CylinderGeometry(radius * 0.48, radius * 0.48, width * 0.42, 16);
    discGeo.rotateZ(Math.PI / 2);
    rimParts.push(discGeo);
    [-width * 0.49, width * 0.49].forEach((ox) => {
      const lipGeo = new THREE.TorusGeometry(radius * 0.63, radius * 0.068, 7, 20);
      lipGeo.rotateY(Math.PI / 2);
      lipGeo.translate(ox, 0, 0);
      rimParts.push(lipGeo);
    });
    [-width * 0.3, width * 0.3].forEach((ox) => {
      const stepBarrel = new THREE.CylinderGeometry(radius * 0.62, radius * 0.56, width * 0.24, 16, 1, true);
      stepBarrel.rotateZ(Math.PI / 2);
      stepBarrel.translate(ox, 0, 0);
      rimParts.push(stepBarrel);
    });
    for (let i = 0; i < 6; i++) {
      const spokeGeo = new THREE.BoxGeometry(width * 0.68, radius * 1.12, radius * 0.11);
      spokeGeo.rotateX((i * Math.PI) / 6);
      rimParts.push(spokeGeo);
    }
    const hubGeo = new THREE.CylinderGeometry(radius * 0.21, radius * 0.21, width * 0.85, 12);
    hubGeo.rotateZ(Math.PI / 2);
    rimParts.push(hubGeo);
  } else if (rimStyle === 'aero_turbine') {
    const aeroPlate = new THREE.CylinderGeometry(radius * 0.6, radius * 0.56, width * 0.78, 18);
    aeroPlate.rotateZ(Math.PI / 2);
    rimParts.push(aeroPlate);
    [-width * 0.46, width * 0.46].forEach((ox) => {
      const ringGeo = new THREE.TorusGeometry(radius * 0.62, radius * 0.048, 6, 20);
      ringGeo.rotateY(Math.PI / 2);
      ringGeo.translate(ox, 0, 0);
      rimParts.push(ringGeo);
    });
    for (let i = 0; i < 12; i++) {
      const vane = new THREE.BoxGeometry(width + 0.028, radius * 0.46, radius * 0.075);
      const ang = (i * Math.PI * 2) / 12;
      vane.rotateX(ang + 0.35);
      vane.translate(0, Math.cos(ang) * radius * 0.34, Math.sin(ang) * radius * 0.34);
      rimParts.push(vane);
    }
    const lockCap = new THREE.CylinderGeometry(radius * 0.16, radius * 0.2, width + 0.055, 6);
    lockCap.rotateZ(Math.PI / 2);
    rimParts.push(lockCap);
  } else {
    const discGeo = new THREE.CylinderGeometry(radius * 0.56, radius * 0.56, width * 0.65, 12);
    discGeo.rotateZ(Math.PI / 2);
    rimParts.push(discGeo);

    [-width * 0.48, width * 0.48].forEach((ox) => {
      const ringGeo = new THREE.TorusGeometry(radius * 0.61, radius * 0.052, 6, 16);
      ringGeo.rotateY(Math.PI / 2);
      ringGeo.translate(ox, 0, 0);
      rimParts.push(ringGeo);
    });
    for (let i = 0; i < 5; i++) {
      const spokeGeo = new THREE.BoxGeometry(width + 0.015, radius * 1.18, radius * 0.11);
      spokeGeo.rotateX((i * Math.PI) / 5);
      rimParts.push(spokeGeo);
    }
    const hubGeo = new THREE.CylinderGeometry(radius * 0.19, radius * 0.19, width + 0.035, 10);
    hubGeo.rotateZ(Math.PI / 2);
    rimParts.push(hubGeo);
  }

  const mergedRimGeo = mergeSimpleParts(rimParts);
  rimParts.forEach((g) => g.dispose());
  wheelRimGeoCache.set(rKey, mergedRimGeo);
  return mergedRimGeo;
}

function getWheelResources(
  radius: number,
  width: number,
  rimColor: number,
  caliperColor: number,
  rimStyle: WheelRimStyle = 'classic_5spoke'
) {
  if (!sharedTireMat) {
    sharedTireMat = new THREE.MeshStandardMaterial({
      map: getTireTex(),
      color: 0x22262e,
      roughness: 0.88,
      metalness: 0.04,
    });
  }

  const gKey = `${radius.toFixed(3)}_${width.toFixed(3)}`;
  let geos = wheelRubberCache.get(gKey);
  if (!geos) {
    const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 16);
    tireGeo.rotateZ(Math.PI / 2);
    const wallGeo = new THREE.CylinderGeometry(radius * 0.82, radius * 0.82, width + 0.01, 14);
    wallGeo.rotateZ(Math.PI / 2);
    const mergedRubberGeo = mergeSimpleParts([tireGeo, wallGeo]);
    tireGeo.dispose();
    wallGeo.dispose();

    const caliperGeo = new THREE.BoxGeometry(width * 0.72, radius * 0.36, radius * 0.24);
    geos = { mergedRubberGeo, caliperGeo };
    wheelRubberCache.set(gKey, geos);
  }

  const mergedRimGeo = getRimGeo(radius, width, rimStyle);
  const rimMat = getWheelRimMaterial(rimColor);

  let caliperMat = wheelCaliperMatCache.get(caliperColor);
  if (!caliperMat) {
    caliperMat = new THREE.MeshStandardMaterial({
      color: caliperColor,
      roughness: 0.35,
      metalness: 0.5,
    });
    wheelCaliperMatCache.set(caliperColor, caliperMat);
  }

  return {
    geos,
    mergedRimGeo,
    tireMat: sharedTireMat,
    rimMat,
    caliperMat,
  };
}

function createWheel(
  radius: number,
  width: number,
  rimColor = 0xd4d8e0,
  caliperColor = 0xdc2626,
  rimStyle: WheelRimStyle = 'classic_5spoke'
): { wheel: THREE.Group; rimMesh: THREE.Mesh } {
  const wheel = new THREE.Group();
  const res = getWheelResources(radius, width, rimColor, caliperColor, rimStyle);

  wheel.add(new THREE.Mesh(res.geos.mergedRubberGeo, res.tireMat));
  const rimMesh = new THREE.Mesh(res.mergedRimGeo, res.rimMat);
  wheel.add(rimMesh);

  const caliper = new THREE.Mesh(res.geos.caliperGeo, res.caliperMat);
  caliper.position.set(0, radius * 0.28, radius * 0.25);
  wheel.add(caliper);
  return { wheel, rimMesh };
}

export function applyVehicleWorkshopAppearance(
  visual: VehicleVisual,
  paintHex: number,
  rimStyle: WheelRimStyle,
  rimColorHex: number
): void {
  visual.paintMat.color.setHex(paintHex);
  visual.rimStyle = rimStyle;
  visual.rimColorHex = rimColorHex;
  const rimMat = getWheelRimMaterial(rimColorHex);
  for (let i = 0; i < visual.rimMeshes.length; i++) {
    const dim = visual.wheelDims[i];
    if (!dim) continue;
    visual.rimMeshes[i].geometry = getRimGeo(dim.radius, dim.width, rimStyle);
    visual.rimMeshes[i].material = rimMat;
  }
}

const shadowGeoCache = new Map<string, THREE.PlaneGeometry>();
const shadowMatCache = new WeakMap<THREE.Texture, THREE.MeshBasicMaterial>();

function createContactShadowPlane(
  width: number,
  length: number,
  shadowTex: THREE.Texture
): THREE.Mesh {
  const gKey = `${width.toFixed(2)}_${length.toFixed(2)}`;
  let geo = shadowGeoCache.get(gKey);
  if (!geo) {
    geo = new THREE.PlaneGeometry(width, length);
    geo.rotateX(-Math.PI / 2);
    shadowGeoCache.set(gKey, geo);
  }
  let mat = shadowMatCache.get(shadowTex);
  if (!mat) {
    mat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.54,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    shadowMatCache.set(shadowTex, mat);
  }
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0.025;
  return mesh;
}

const extrudeGeoCache = new Map<string, THREE.ExtrudeGeometry>();

function createSymmetricProfileExtrude(
  width: number,
  profilePts: Array<[number, number]>,
  bevelSize = 0.07,
  bevelThickness = 0.08
): THREE.ExtrudeGeometry {
  const key = `${width.toFixed(3)}|${bevelSize.toFixed(3)}|${bevelThickness.toFixed(3)}|${profilePts
    .map(([x, y]) => `${x.toFixed(3)},${y.toFixed(3)}`)
    .join(';')}`;
  const cached = extrudeGeoCache.get(key);
  if (cached) return cached;

  const shape = new THREE.Shape();
  shape.moveTo(profilePts[0][0], profilePts[0][1]);
  for (let i = 1; i < profilePts.length; i++) {
    shape.lineTo(profilePts[i][0], profilePts[i][1]);
  }
  shape.closePath();

  const innerDepth = Math.max(0.1, width - bevelThickness * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: innerDepth,
    bevelEnabled: true,
    bevelThickness,
    bevelSize,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -innerDepth / 2);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  extrudeGeoCache.set(key, geo);
  return geo;
}

function createContouredSeat(seatMat: THREE.Material): THREE.Group {
  const seat = new THREE.Group();
  const cushion = new THREE.Mesh(
    createSymmetricProfileExtrude(
      0.44,
      [
        [-0.24, 0.0],
        [0.24, 0.0],
        [0.26, 0.11],
        [-0.22, 0.13],
      ],
      0.02,
      0.025
    ),
    seatMat
  );
  const backrest = new THREE.Mesh(
    createSymmetricProfileExtrude(
      0.42,
      [
        [-0.24, 0.1],
        [-0.1, 0.1],
        [-0.18, 0.62],
        [-0.31, 0.62],
      ],
      0.02,
      0.025
    ),
    seatMat
  );
  const headrest = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.08, 4, 10), seatMat);
  headrest.scale.set(1.25, 1.0, 0.65);
  headrest.position.set(0, 0.72, -0.25);
  seat.add(cushion, backrest, headrest);
  return seat;
}

interface SharedCarMaterials {
  trimMat: THREE.MeshStandardMaterial;
  seatMat: THREE.MeshStandardMaterial;
  carbonMat: THREE.MeshStandardMaterial;
  chromeMat: THREE.MeshStandardMaterial;
  glassMat: THREE.MeshPhysicalMaterial;
  amberMat: THREE.MeshStandardMaterial;
  mirrorGlassMat: THREE.MeshStandardMaterial;
}

let cachedCarMats: SharedCarMaterials | null = null;
function getSharedCarMaterials(): SharedCarMaterials {
  if (!cachedCarMats) {
    cachedCarMats = {
      trimMat: new THREE.MeshStandardMaterial({
        color: 0x161922,
        roughness: 0.82,
        metalness: 0.14,
        envMapIntensity: 0.32,
      }),
      seatMat: new THREE.MeshStandardMaterial({
        color: 0x222630,
        roughness: 0.78,
        metalness: 0.08,
      }),
      carbonMat: new THREE.MeshStandardMaterial({
        color: 0x1e2430,
        roughness: 0.4,
        metalness: 0.42,
        envMapIntensity: 0.6,
      }),
      chromeMat: new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        roughness: 0.16,
        metalness: 0.92,
        envMapIntensity: 1.0,
      }),
      glassMat: new THREE.MeshPhysicalMaterial({
        color: 0x102238,
        metalness: 0.08,
        roughness: 0.06,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
        clearcoat: 0.95,
        clearcoatRoughness: 0.05,
        envMapIntensity: 1.1,
      }),
      amberMat: new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        emissive: 0xd97706,
        emissiveIntensity: 0.75,
        roughness: 0.25,
      }),
      mirrorGlassMat: new THREE.MeshStandardMaterial({
        color: 0xcbd5e1,
        metalness: 0.98,
        roughness: 0.04,
        envMapIntensity: 1.25,
      }),
    };
  }
  return cachedCarMats;
}

const plateMatCache = new Map<string, THREE.MeshBasicMaterial>();
function getPlateMat(code: string, bg = '#f8fafc', fg = '#0f172a'): THREE.MeshBasicMaterial {
  const k = `${code}_${bg}_${fg}`;
  let m = plateMatCache.get(k);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ map: createPlateTexture(code, bg, fg) });
    plateMatCache.set(k, m);
  }
  return m;
}

export function createVehicleMesh(
  kind: VehicleKind,
  primaryHex: number,
  shadowTex: THREE.Texture,
  isSoftwareGl: boolean,
  streetVariant?: TaiwanStreetCarVariant
): VehicleVisual {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const driverAnchor = new THREE.Group();
  const passengerAnchor = new THREE.Group();
  bodyPivot.add(driverAnchor, passengerAnchor);

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: primaryHex,
    map: kind === 'pickup' || kind === 'police' ? getSteelTex(0xffffff) : null,
    normalMap: isSoftwareGl ? null : getFlakeNormal(),
    normalScale: new THREE.Vector2(0.06, 0.06),
    metalness: kind === 'pickup' ? 0.3 : kind === 'sports' ? 0.36 : kind === 'suv' ? 0.32 : 0.32,
    roughness: kind === 'sports' ? 0.2 : 0.25,
    clearcoat: isSoftwareGl ? 0.28 : 1.0,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.08,
  });

  const { trimMat, seatMat, carbonMat, chromeMat, glassMat: sharedGlassMat, amberMat, mirrorGlassMat } =
    getSharedCarMaterials();
  const glassMat = sharedGlassMat.clone();
  const glassMeshes: THREE.Mesh[] = [];

  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfff9e6,
    emissive: 0xffe4a0,
    emissiveIntensity: 0.95,
    roughness: 0.18,
  });

  const taillightMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    emissive: 0xef4444,
    emissiveIntensity: 0.85,
    roughness: 0.22,
  });

  const wheels: THREE.Group[] = [];
  const frontSteerPivots: THREE.Group[] = [];
  const rimMeshes: THREE.Mesh[] = [];
  const wheelDims: Array<{ radius: number; width: number }> = [];
  let steeringWheel: THREE.Group | undefined;

  if (kind === 'scooter') {
    root.add(createContactShadowPlane(1.05, 2.15, shadowTex));

    const frameProfile: Array<[number, number]> = [
      [-0.78, 0.44],
      [-0.22, 0.3],
      [0.36, 0.3],
      [0.72, 0.46],
      [0.78, 0.94],
      [0.54, 1.04],
      [0.42, 0.46],
      [-0.14, 0.46],
      [-0.24, 0.78],
      [-0.82, 0.76],
    ];
    const bodyGeo = createSymmetricProfileExtrude(0.46, frameProfile, 0.04, 0.05);
    const body = new THREE.Mesh(bodyGeo, paintMat);
    body.castShadow = true;
    bodyPivot.add(body);

    const deck = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.05, 0.56), trimMat);
    deck.position.set(0, 0.47, 0.14);
    bodyPivot.add(deck);

    const seatBase = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.64), trimMat);
    seatBase.position.set(0, 0.84, -0.44);
    const seatBolster = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.08, 0.28), carbonMat);
    seatBolster.position.set(0, 0.91, -0.6);
    bodyPivot.add(seatBase, seatBolster);

    const grabRail = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.025, 8, 16, Math.PI), chromeMat);
    grabRail.rotation.x = Math.PI / 2;
    grabRail.rotation.z = Math.PI;
    grabRail.position.set(0, 0.85, -0.78);
    bodyPivot.add(grabRail);

    const frontFender = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.32, 0.18, 14, 1, false, -0.4, 1.8),
      paintMat
    );
    frontFender.rotation.z = Math.PI / 2;
    frontFender.position.set(0, 0.3, 0.68);
    bodyPivot.add(frontFender);

    [-0.1, 0.1].forEach((fx) => {
      const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.54, 8), chromeMat);
      fork.position.set(fx, 0.54, 0.64);
      fork.rotation.x = 0.22;
      bodyPivot.add(fork);
    });

    const handleGroup = new THREE.Group();
    handleGroup.position.set(0, 1.12, 0.5);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.78, 8), trimMat);
    bar.rotation.z = Math.PI / 2;
    handleGroup.add(bar);

    const cowl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.18, 0.22), paintMat);
    cowl.position.set(0, 0.03, 0.06);
    handleGroup.add(cowl);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.22, 0.04), glassMat);
    visor.position.set(0, 0.18, 0.04);
    visor.rotation.x = -0.35;
    glassMeshes.push(visor);
    handleGroup.add(visor);

    const headLamp = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.11, 0.08), headlightMat);
    headLamp.position.set(0, 0.02, 0.17);
    handleGroup.add(headLamp);

    [-0.3, 0.3].forEach((mx) => {
      const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.2, 6), trimMat);
      stalk.position.set(mx, 0.1, 0);
      stalk.rotation.z = mx < 0 ? 0.35 : -0.35;
      const mir = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.07, 0.04), trimMat);
      mir.position.set(mx * 1.18, 0.2, 0);
      handleGroup.add(stalk, mir);
    });
    bodyPivot.add(handleGroup);
    steeringWheel = handleGroup;

    const apronLight = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.09, 0.06), headlightMat);
    apronLight.position.set(0, 0.72, 0.78);
    const tailLamp = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.1, 0.06), taillightMat);
    tailLamp.position.set(0, 0.72, -0.85);
    const plateMat = new THREE.MeshBasicMaterial({ map: createPlateTexture('MXY-128', '#f8fafc', '#0f172a') });
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.02), plateMat);
    plate.position.set(0, 0.56, -0.84);
    bodyPivot.add(apronLight, tailLamp, plate);

    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.68, 10), trimMat);
    exhaust.rotation.x = Math.PI / 2;
    exhaust.rotation.z = -0.06;
    exhaust.position.set(0.29, 0.32, -0.45);
    const heatShield = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.09, 0.46), chromeMat);
    heatShield.position.set(0.34, 0.32, -0.45);
    bodyPivot.add(exhaust, heatShield);

    driverAnchor.position.set(0, 0.36, -0.24);
    passengerAnchor.position.set(0, 0.42, -0.62);

    const frontPivot = new THREE.Group();
    frontPivot.position.set(0, 0.27, 0.68);
    const fw = createWheel(0.27, 0.14, 0xd4d8e0, 0xeab308);
    frontPivot.add(fw.wheel);
    root.add(frontPivot);
    wheels.push(fw.wheel);
    rimMeshes.push(fw.rimMesh);
    wheelDims.push({ radius: 0.27, width: 0.14 });
    frontSteerPivots.push(frontPivot);

    const rw = createWheel(0.27, 0.16, 0xd4d8e0, 0xeab308);
    rw.wheel.position.set(0, 0.27, -0.62);
    root.add(rw.wheel);
    wheels.push(rw.wheel);
    rimMeshes.push(rw.rimMesh);
    wheelDims.push({ radius: 0.27, width: 0.16 });

    return {
      root,
      bodyPivot,
      driverAnchor,
      passengerAnchor,
      steeringWheel,
      wheels,
      frontSteerPivots,
      rimMeshes,
      wheelDims,
      rimStyle: 'classic_5spoke',
      rimColorHex: 0xd4d8e0,
      paintMat,
      taillightMat,
      headlightMat,
      glassMeshes,
      glassMat,
      glassBroken: false,
    };
  }

  if (kind === 'boat') {
    root.add(createContactShadowPlane(2.6, 5.6, shadowTex));

    const deckMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.42,
      metalness: 0.08,
      envMapIntensity: 0.65,
    });
    const teakMat = new THREE.MeshStandardMaterial({
      color: 0x9a6539,
      roughness: 0.72,
      metalness: 0.04,
    });

    // Sculpted V-hull
    const hullProfile: Array<[number, number]> = [
      [-2.55, 0.12],
      [1.85, 0.12],
      [2.75, 0.56],
      [2.65, 0.88],
      [-2.5, 0.84],
    ];
    const hullGeo = createSymmetricProfileExtrude(2.08, hullProfile, 0.08, 0.12);
    const hull = new THREE.Mesh(hullGeo, paintMat);
    hull.castShadow = true;
    hull.receiveShadow = true;
    bodyPivot.add(hull);

    // Tapered bow nose cone
    const bowNose = new THREE.Mesh(new THREE.ConeGeometry(1.06, 1.8, 4), paintMat);
    bowNose.rotation.x = Math.PI / 2;
    bowNose.rotation.y = Math.PI / 4;
    bowNose.scale.set(1.0, 1.0, 0.48);
    bowNose.position.set(0, 0.54, 2.95);
    bowNose.castShadow = true;
    bodyPivot.add(bowNose);

    // White gunwale & teak cockpit floor
    const gunwale = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.12, 4.9), deckMat);
    gunwale.position.set(0, 0.9, -0.02);
    const teakFloor = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.08, 3.3), teakMat);
    teakFloor.position.set(0, 0.56, -0.45);
    bodyPivot.add(gunwale, teakFloor);

    // Bow sunpad + chrome bow rail
    const bowPad = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.12, 1.4), deckMat);
    bowPad.position.set(0, 0.96, 1.55);
    bodyPivot.add(bowPad);

    // Tinted wraparound marine windshield
    const wsCenter = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.52, 0.07), glassMat);
    wsCenter.position.set(0, 1.2, 0.72);
    wsCenter.rotation.x = -0.58;
    wsCenter.renderOrder = 3;
    glassMeshes.push(wsCenter);
    bodyPivot.add(wsCenter);

    // Helm console & stainless steering wheel
    const consoleBox = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.58, 0.56), deckMat);
    consoleBox.position.set(0.32, 0.88, 0.42);
    const helmGroup = new THREE.Group();
    helmGroup.position.set(0.34, 1.1, 0.14);
    helmGroup.rotation.x = -0.42;
    const helmRim = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.022, 8, 20), chromeMat);
    const helmHub = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.04, 10), trimMat);
    helmHub.rotation.x = Math.PI / 2;
    helmGroup.add(helmRim, helmHub);
    bodyPivot.add(consoleBox, helmGroup);
    steeringWheel = helmGroup;

    // Captain & passenger seats
    const helmSeat = createContouredSeat(deckMat);
    helmSeat.position.set(0.34, 0.62, -0.32);
    const coSeat = createContouredSeat(deckMat);
    coSeat.position.set(-0.42, 0.62, -0.32);
    const sternBench = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.44, 0.54), deckMat);
    sternBench.position.set(0, 0.78, -1.75);
    bodyPivot.add(helmSeat, coSeat, sternBench);

    driverAnchor.position.set(0.34, 0.54, -0.32);
    passengerAnchor.position.set(-0.42, 0.54, -0.32);

    // Outboard motor + arch spotlight
    const outboard = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.82, 0.56), trimMat);
    outboard.position.set(0, 0.76, -2.62);
    const cowlStripe = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.12, 0.58), paintMat);
    cowlStripe.position.set(0, 1.02, -2.62);
    const radarArch = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.06, 8, 18, Math.PI), chromeMat);
    radarArch.position.set(0, 1.0, -1.25);
    bodyPivot.add(outboard, cowlStripe, radarArch);

    // Marine bow headlights & stern/port/starboard lights
    const bowLampL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.1, 0.08), headlightMat);
    bowLampL.position.set(-0.48, 0.88, 2.52);
    const bowLampR = bowLampL.clone();
    bowLampR.position.x = 0.48;
    const sternLamp = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), taillightMat);
    sternLamp.position.set(0, 1.98, -1.25);
    bodyPivot.add(bowLampL, bowLampR, sternLamp);

    return {
      root,
      bodyPivot,
      driverAnchor,
      passengerAnchor,
      steeringWheel,
      wheels,
      frontSteerPivots,
      rimMeshes,
      wheelDims,
      rimStyle: 'classic_5spoke',
      rimColorHex: 0xd4d8e0,
      paintMat,
      taillightMat,
      headlightMat,
      glassMeshes,
      glassMat,
      glassBroken: false,
    };
  }

  // --- 4-WHEEL VEHICLES ---
  const isSports = kind === 'sports';
  const isSuv = kind === 'suv';
  const isPickup = kind === 'pickup';
  const isPolice = kind === 'police';
  const isHatchback = streetVariant?.bodyStyle === 'hatchback';
  const streetId = streetVariant?.id;
  const streetYear = streetVariant?.year ?? 2016;

  const length = isPickup
    ? 4.95
    : isSuv
      ? 4.72
      : isHatchback
        ? 4.24
        : streetId === 'toyota_camry' || streetId === 'nissan_teana'
          ? 4.88
          : streetId === 'toyota_altis' || streetId === 'nissan_sentra'
            ? 4.52
            : isSports
              ? 4.55
              : 4.62;
  const halfL = length / 2;
  const width = isPickup
    ? 2.04
    : isSuv
      ? 2.0
      : isHatchback
        ? 1.86
        : streetId === 'toyota_camry' || streetId === 'nissan_teana'
          ? 1.98
          : isSports
            ? 1.98
            : 1.89;
  const wheelRadius = isPickup ? 0.43 : isSuv ? 0.41 : 0.36;
  const wheelY = wheelRadius;
  const axleFrontZ = length * (isSports ? 0.32 : 0.315);
  const axleRearZ = -length * (isHatchback ? 0.325 : isSports ? 0.31 : 0.305);
  const trackHalfX = width * 0.465;

  root.add(createContactShadowPlane(width * 1.32, length * 1.15, shadowTex));

  const underbody = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.88, 0.16, length * 0.94),
    trimMat
  );
  underbody.position.set(0, wheelRadius * 0.62, 0);
  bodyPivot.add(underbody);

  const archGeo = new THREE.TorusGeometry(wheelRadius + 0.085, 0.07, 8, 16, Math.PI);
  archGeo.rotateY(Math.PI / 2);
  const archMat = isPickup || isSuv ? trimMat : paintMat;
  [
    [-width * 0.47, axleFrontZ],
    [width * 0.47, axleFrontZ],
    [-width * 0.47, axleRearZ],
    [width * 0.47, axleRearZ],
  ].forEach(([ax, az]) => {
    const arch = new THREE.Mesh(archGeo, archMat);
    arch.position.set(ax, wheelRadius * 0.96, az);
    bodyPivot.add(arch);
  });

  // Interior Cabin Setup (Bucket seats, dashboard, and steering wheel)
  const interiorY = isPickup ? 0.72 : isSuv ? 0.68 : isSports ? 0.34 : 0.46;
  const seatZ = isPickup ? 0.12 : isSuv ? -0.05 : -0.18;
  const seatL = createContouredSeat(seatMat);
  seatL.position.set(0.39, interiorY, seatZ);
  const seatR = createContouredSeat(seatMat);
  seatR.position.set(-0.39, interiorY, seatZ);
  const dash = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.76, 0.24, 0.36),
    trimMat
  );
  dash.position.set(0, interiorY + 0.42, seatZ + 0.56);
  bodyPivot.add(seatL, seatR, dash);

  const steerGroup = new THREE.Group();
  steerGroup.position.set(0.39, interiorY + 0.52, seatZ + 0.36);
  steerGroup.rotation.x = -0.35;
  const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.022, 8, 20), trimMat);
  const wheelCenter = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.04, 10), carbonMat);
  wheelCenter.rotation.x = Math.PI / 2;
  steerGroup.add(wheelRim, wheelCenter);
  bodyPivot.add(steerGroup);
  steeringWheel = steerGroup;

  // Driver (Taiwan LHD +X) & Passenger (-X) anchors
  driverAnchor.position.set(0.39, interiorY - 0.14, seatZ);
  passengerAnchor.position.set(-0.39, interiorY - 0.14, seatZ);

  if (isPickup) {
    const noseProfile: Array<[number, number]> = [
      [-0.1, 0.42],
      [halfL - 0.06, 0.42],
      [halfL, 0.56],
      [halfL - 0.05, 1.02],
      [0.65, 1.12],
      [-0.1, 1.12],
    ];
    const noseGeo = createSymmetricProfileExtrude(width * 0.94, noseProfile, 0.06, 0.07);
    const nose = new THREE.Mesh(noseGeo, paintMat);
    nose.castShadow = true;
    nose.receiveShadow = true;
    bodyPivot.add(nose);

    const cabBaseProfile: Array<[number, number]> = [
      [-0.45, 0.45],
      [0.75, 0.45],
      [0.72, 1.14],
      [-0.45, 1.14],
    ];
    const cabBase = new THREE.Mesh(
      createSymmetricProfileExtrude(width * 0.9, cabBaseProfile, 0.05, 0.06),
      paintMat
    );
    cabBase.castShadow = true;
    bodyPivot.add(cabBase);

    // Roof cap & A/B/C pillars leaving glass translucent
    const cabRoof = new THREE.Mesh(
      createSymmetricProfileExtrude(
        width * 0.82,
        [
          [-0.4, 1.6],
          [0.34, 1.6],
          [0.3, 1.68],
          [-0.38, 1.68],
        ],
        0.03,
        0.04
      ),
      paintMat
    );
    cabRoof.castShadow = true;
    bodyPivot.add(cabRoof);

    // Translucent windshield & side window wrap
    const glassProfile: Array<[number, number]> = [
      [-0.38, 1.15],
      [0.66, 1.15],
      [0.32, 1.6],
      [-0.36, 1.6],
    ];
    const winGeo = createSymmetricProfileExtrude(width * 0.84, glassProfile, 0.02, 0.02);
    const winMesh = new THREE.Mesh(winGeo, glassMat);
    winMesh.renderOrder = 3;
    glassMeshes.push(winMesh);
    bodyPivot.add(winMesh);

    // A-Pillars
    [-width * 0.4, width * 0.4].forEach((px) => {
      const aPillar = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.56, 8), paintMat);
      aPillar.position.set(px, 1.38, 0.5);
      aPillar.rotation.x = -0.58;
      const rearPillar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.48, 0.14), paintMat);
      rearPillar.position.set(px, 1.38, -0.36);
      bodyPivot.add(aPillar, rearPillar);
    });

    [-width * 0.48, width * 0.48].forEach((sx) => {
      const step = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 1.45), trimMat);
      step.position.set(sx, 0.36, 0.15);
      bodyPivot.add(step);
    });

    const bedFloor = new THREE.Mesh(new THREE.BoxGeometry(width * 0.86, 0.24, 1.95), trimMat);
    bedFloor.position.set(0, 0.62, -1.42);
    bodyPivot.add(bedFloor);

    const sideL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.56, 1.98), paintMat);
    sideL.position.set(-width * 0.43, 0.9, -1.42);
    sideL.castShadow = true;
    const sideR = sideL.clone();
    sideR.position.x = width * 0.43;
    const tailgate = new THREE.Mesh(new THREE.BoxGeometry(width * 0.94, 0.56, 0.14), paintMat);
    tailgate.position.set(0, 0.9, -halfL + 0.08);
    tailgate.castShadow = true;
    bodyPivot.add(sideL, sideR, tailgate);

    const fBumper = new THREE.Mesh(new THREE.BoxGeometry(width * 0.98, 0.22, 0.18), trimMat);
    fBumper.position.set(0, 0.42, halfL + 0.02);
    const rBumper = new THREE.Mesh(new THREE.BoxGeometry(width * 0.98, 0.2, 0.18), trimMat);
    rBumper.position.set(0, 0.44, -halfL - 0.02);
    bodyPivot.add(fBumper, rBumper);

    // Pickup Rollbar behind cab
    const rollBar = new THREE.Mesh(new THREE.TorusGeometry(width * 0.41, 0.055, 8, 16, Math.PI), chromeMat);
    rollBar.position.set(0, 1.15, -0.52);
    bodyPivot.add(rollBar);

    const crate1 = new THREE.Mesh(
      new THREE.BoxGeometry(0.7, 0.36, 0.56),
      new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.6 })
    );
    crate1.position.set(-0.34, 0.92, -1.25);
    const crate2 = new THREE.Mesh(
      new THREE.BoxGeometry(0.65, 0.34, 0.55),
      new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.6 })
    );
    crate2.position.set(0.36, 0.91, -1.6);
    const cooler = new THREE.Mesh(
      new THREE.BoxGeometry(0.64, 0.38, 0.46),
      new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.45 })
    );
    cooler.position.set(-0.32, 0.93, -1.85);
    bodyPivot.add(crate1, crate2, cooler);
  } else if (isSuv) {
    // 5-Door Urban & Coastal SUV with higher ground clearance, roof rails & full tailgate
    const suvLower: Array<[number, number]> = [
      [-halfL + 0.04, 0.38],
      [halfL - 0.06, 0.38],
      [halfL, 0.58],
      [halfL - 0.04, 0.98],
      [halfL * 0.46, 1.08],
      [-halfL + 0.04, 1.08],
      [-halfL, 0.72],
    ];
    const lowerHull = new THREE.Mesh(
      createSymmetricProfileExtrude(width * 0.95, suvLower, 0.06, 0.07),
      paintMat
    );
    lowerHull.castShadow = true;
    lowerHull.receiveShadow = true;
    bodyPivot.add(lowerHull);

    // Tall panoramic SUV greenhouse
    const suvGlass: Array<[number, number]> = [
      [-halfL + 0.14, 1.06],
      [halfL * 0.44, 1.06],
      [halfL * 0.16, 1.68],
      [-halfL + 0.22, 1.66],
    ];
    const winMesh = new THREE.Mesh(
      createSymmetricProfileExtrude(width * 0.84, suvGlass, 0.03, 0.04),
      glassMat
    );
    winMesh.renderOrder = 3;
    glassMeshes.push(winMesh);
    bodyPivot.add(winMesh);

    const suvRoof: Array<[number, number]> = [
      [-halfL + 0.2, 1.64],
      [halfL * 0.18, 1.64],
      [halfL * 0.14, 1.72],
      [-halfL + 0.24, 1.72],
    ];
    const roofCap = new THREE.Mesh(
      createSymmetricProfileExtrude(width * 0.82, suvRoof, 0.03, 0.04),
      paintMat
    );
    roofCap.castShadow = true;
    bodyPivot.add(roofCap);

    // Roof rack rails & rear spoiler lip
    [-width * 0.34, width * 0.34].forEach((rx) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, length * 0.56), chromeMat);
      rail.position.set(rx, 1.76, -0.45);
      bodyPivot.add(rail);
    });
    const suvSpoiler = new THREE.Mesh(new THREE.BoxGeometry(width * 0.78, 0.08, 0.24), trimMat);
    suvSpoiler.position.set(0, 1.67, -halfL + 0.2);
    bodyPivot.add(suvSpoiler);

    // Rugged black SUV body cladding + A/B/C/D pillars + side steps
    [-width * 0.4, width * 0.4].forEach((px) => {
      const aP = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.72, 8), paintMat);
      aP.position.set(px, 1.38, 0.66);
      aP.rotation.x = -0.68;
      const bP = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.58, 0.12), trimMat);
      bP.position.set(px, 1.38, -0.05);
      const cP = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.58, 0.12), trimMat);
      cP.position.set(px, 1.38, -0.95);
      const dP = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.62, 8), paintMat);
      dP.position.set(px, 1.38, -halfL + 0.22);
      dP.rotation.x = 0.22;
      bodyPivot.add(aP, bP, cP, dP);
    });
    [-width * 0.48, width * 0.48].forEach((sx) => {
      const clad = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.18, length * 0.6), trimMat);
      clad.position.set(sx, 0.42, 0);
      bodyPivot.add(clad);
    });
    const skidF = new THREE.Mesh(new THREE.BoxGeometry(width * 0.64, 0.14, 0.18), chromeMat);
    skidF.position.set(0, 0.38, halfL + 0.02);
    const skidR = new THREE.Mesh(new THREE.BoxGeometry(width * 0.64, 0.14, 0.18), chromeMat);
    skidR.position.set(0, 0.4, -halfL - 0.02);
    bodyPivot.add(skidF, skidR);
  } else {
    const lowerProfile: Array<[number, number]> = isHatchback
      ? [
          [-halfL + 0.05, 0.27],
          [halfL - 0.08, 0.26],
          [halfL, 0.44],
          [halfL - 0.05, 0.7],
          [halfL * 0.44, 0.84],
          [-halfL + 0.04, 0.86],
          [-halfL, 0.56],
        ]
      : isSports
        ? [
            [-halfL + 0.05, 0.24],
            [halfL - 0.1, 0.22],
            [halfL, 0.36],
            [halfL - 0.06, 0.56],
            [halfL * 0.44, 0.74],
            [-halfL * 0.58, 0.8],
            [-halfL + 0.02, 0.78],
            [-halfL, 0.48],
          ]
        : [
            [-halfL + 0.05, 0.26],
            [halfL - 0.08, 0.26],
            [halfL, 0.44],
            [halfL - 0.04, 0.68],
            [halfL * 0.45, 0.82],
            [-halfL * 0.64, 0.84],
            [-halfL + 0.03, 0.8],
            [-halfL, 0.5],
          ];

    const lowerGeo = createSymmetricProfileExtrude(width * 0.93, lowerProfile, 0.06, 0.07);
    const lowerHull = new THREE.Mesh(lowerGeo, paintMat);
    lowerHull.castShadow = true;
    lowerHull.receiveShadow = true;
    bodyPivot.add(lowerHull);

    // Translucent Glass Cabin Wrap (steep 5-door hatch tailgate for Nissan Tiida!)
    const cabinProfile: Array<[number, number]> = isHatchback
      ? [
          [-halfL + 0.12, 0.84],
          [halfL * 0.38, 0.82],
          [halfL * 0.12, 1.4],
          [-halfL + 0.34, 1.4],
        ]
      : isSports
        ? [
            [-halfL * 0.68, 0.78],
            [halfL * 0.34, 0.72],
            [halfL * 0.04, 1.15],
            [-halfL * 0.36, 1.16],
          ]
        : [
            [-halfL * 0.66, 0.82],
            [halfL * 0.38, 0.8],
            [halfL * 0.14, 1.32],
            [-halfL * 0.36, 1.32],
          ];

    const glassGeo = createSymmetricProfileExtrude(width * 0.78, cabinProfile, 0.04, 0.05);
    const glassCabin = new THREE.Mesh(glassGeo, glassMat);
    glassCabin.renderOrder = 3;
    glassMeshes.push(glassCabin);
    bodyPivot.add(glassCabin);

    const roofCapProfile: Array<[number, number]> = isHatchback
      ? [
          [-halfL + 0.3, 1.38],
          [halfL * 0.14, 1.38],
          [halfL * 0.1, 1.44],
          [-halfL + 0.28, 1.44],
        ]
      : isSports
        ? [
            [-halfL * 0.38, 1.12],
            [halfL * 0.05, 1.12],
            [halfL * 0.02, 1.18],
            [-halfL * 0.35, 1.18],
          ]
        : [
            [-halfL * 0.38, 1.28],
            [halfL * 0.15, 1.28],
            [halfL * 0.12, 1.35],
            [-halfL * 0.35, 1.35],
          ];
    const roofCapGeo = createSymmetricProfileExtrude(width * 0.74, roofCapProfile, 0.02, 0.03);
    const roofMat = isPolice
      ? new THREE.MeshPhysicalMaterial({
          color: 0xf8fafc,
          metalness: 0.35,
          roughness: 0.24,
          clearcoat: isSoftwareGl ? 0.2 : 0.9,
        })
      : paintMat;
    const roofCap = new THREE.Mesh(roofCapGeo, roofMat);
    roofCap.castShadow = true;
    bodyPivot.add(roofCap);

    if (isHatchback) {
      // Rear hatch roof spoiler lip for Big Tiida / Tiida 5D
      const hatchWing = new THREE.Mesh(new THREE.BoxGeometry(width * 0.78, 0.06, 0.22), trimMat);
      hatchWing.position.set(0, 1.43, -halfL + 0.26);
      bodyPivot.add(hatchWing);
    }

    // Sculpted A, B, and C Pillars framing the see-through interior!
    const pillarY = isSports ? 0.96 : 1.07;
    const pillarH = isSports ? 0.34 : 0.44;
    [-width * 0.39, width * 0.39].forEach((px) => {
      const bPillar = new THREE.Mesh(new THREE.BoxGeometry(0.05, pillarH, 0.11), trimMat);
      bPillar.position.set(px, pillarY, -0.15);
      const aPillar = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, isSports ? 0.72 : 0.68, 8), paintMat);
      aPillar.position.set(px, pillarY + 0.01, isSports ? 0.44 : 0.56);
      aPillar.rotation.x = isSports ? -0.96 : -0.78;
      const cPillar = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, isSports ? 0.72 : 0.7, 8), paintMat);
      cPillar.position.set(px, pillarY, isSports ? -1.14 : -1.16);
      cPillar.rotation.x = isSports ? 0.98 : 0.84;
      bodyPivot.add(aPillar, bPillar, cPillar);
    });

    [-width * 0.47, width * 0.47].forEach((sx) => {
      const skirt = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 0.1, length * 0.56),
        isSports ? carbonMat : trimMat
      );
      skirt.position.set(sx, 0.23, 0);
      bodyPivot.add(skirt);
    });
    const frontSplitter = new THREE.Mesh(
      new THREE.BoxGeometry(width * 0.95, 0.06, 0.22),
      isSports ? carbonMat : trimMat
    );
    frontSplitter.position.set(0, 0.21, halfL - 0.02);
    const rearDiffuser = new THREE.Mesh(
      new THREE.BoxGeometry(width * 0.88, 0.14, 0.16),
      isSports ? carbonMat : trimMat
    );
    rearDiffuser.position.set(0, 0.28, -halfL + 0.01);
    bodyPivot.add(frontSplitter, rearDiffuser);

    // Distinct Sedan chrome window beltline trim
    if (!isSports && !isPolice) {
      [-width * 0.41, width * 0.41].forEach((tx) => {
        const belt = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.035, length * 0.48), chromeMat);
        belt.position.set(tx, 0.84, -0.2);
        bodyPivot.add(belt);
      });
    }

    if (isPolice) {
      const doorWhiteMat = new THREE.MeshPhysicalMaterial({
        color: 0xf8fafc,
        metalness: 0.3,
        roughness: 0.25,
        clearcoat: isSoftwareGl ? 0.2 : 0.9,
      });
      const whiteDoors = new THREE.Mesh(
        new THREE.BoxGeometry(width * 0.95, 0.46, length * 0.43),
        doorWhiteMat
      );
      whiteDoors.position.set(0, 0.56, -0.05);
      bodyPivot.add(whiteDoors);

      const liveryTex = createPlateTexture('POLICE 警車', '#f8fafc', '#1e3a8a');
      const liveryMat = new THREE.MeshStandardMaterial({ map: liveryTex, roughness: 0.35 });
      [-width * 0.482, width * 0.482].forEach((lx) => {
        const decal = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.24, 0.86), liveryMat);
        decal.position.set(lx, 0.58, -0.05);
        bodyPivot.add(decal);
      });

      const pushBar = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.34, 0.14), trimMat);
      pushBar.position.set(0, 0.46, halfL + 0.06);
      bodyPivot.add(pushBar);
    }

    if (isSports) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(width * 0.92, 0.06, 0.32), carbonMat);
      wing.position.set(0, 1.02, -halfL + 0.2);
      wing.castShadow = true;
      const strutL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 0.2), carbonMat);
      strutL.position.set(-0.56, 0.88, -halfL + 0.22);
      const strutR = strutL.clone();
      strutR.position.x = 0.56;
      const hoodScoop = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.06, 0.62), carbonMat);
      hoodScoop.position.set(0, 0.72, halfL * 0.52);
      bodyPivot.add(wing, strutL, strutR, hoodScoop);

      [-width * 0.475, width * 0.475].forEach((vx) => {
        const vent = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.24, 0.42), carbonMat);
        vent.position.set(vx, 0.55, -0.68);
        bodyPivot.add(vent);
      });
    }
  }

  const grilleY = isPickup ? 0.72 : isSuv ? 0.76 : 0.46;
  const isNissanVMotion =
    (streetId === 'nissan_sentra' && streetYear >= 2014) ||
    (streetId === 'nissan_tiida' && streetYear >= 2013);
  const isToyotaWideGrille =
    (streetId === 'toyota_altis' && streetYear >= 2014) ||
    (streetId === 'toyota_camry' && streetYear >= 2015);

  const grilleW = isToyotaWideGrille ? width * 0.66 : width * (isSuv ? 0.56 : 0.52);
  const grilleH = isToyotaWideGrille ? 0.26 : isPickup || isSuv ? 0.32 : 0.19;
  const grilleMesh = new THREE.Mesh(new THREE.BoxGeometry(grilleW, grilleH, 0.08), trimMat);
  grilleMesh.position.set(0, isToyotaWideGrille ? 0.4 : grilleY, halfL);
  bodyPivot.add(grilleMesh);

  if (isNissanVMotion) {
    // Nissan V-Motion chrome V-blades flanking dark honeycomb grille
    [-1, 1].forEach((s) => {
      const vArm = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.26, 0.1), chromeMat);
      vArm.position.set(s * 0.24, grilleY + 0.01, halfL + 0.01);
      vArm.rotation.z = s * -0.45;
      bodyPivot.add(vArm);
    });
    const vBottom = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.045, 0.1), chromeMat);
    vBottom.position.set(0, grilleY - 0.09, halfL + 0.01);
    bodyPivot.add(vBottom);
  } else if (streetId === 'nissan_teana' || streetId === 'toyota_camry') {
    // Executive 3-slat chrome grille
    [-0.06, 0, 0.06].forEach((gy) => {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(grilleW * 0.94, 0.03, 0.095), chromeMat);
      slat.position.set(0, grilleY + gy, halfL + 0.005);
      bodyPivot.add(slat);
    });
  } else {
    const grilleBar = new THREE.Mesh(
      new THREE.BoxGeometry(width * (isSuv ? 0.58 : 0.56), 0.045, 0.095),
      chromeMat
    );
    grilleBar.position.set(0, grilleY + (isToyotaWideGrille ? 0.09 : 0), halfL);
    bodyPivot.add(grilleBar);
  }

  const hlY = isPickup ? 0.76 : isSuv ? 0.8 : 0.54;
  [-width * 0.35, width * 0.35].forEach((hx) => {
    const hl = new THREE.Mesh(
      new THREE.BoxGeometry(streetYear >= 2018 ? 0.4 : 0.36, isSports || streetYear >= 2018 ? 0.1 : 0.13, 0.08),
      headlightMat
    );
    hl.position.set(hx, hlY, halfL - 0.01);
    const drl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.035, 0.09), chromeMat);
    drl.position.set(hx, hlY - 0.065, halfL - 0.005);
    const frontTurn = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.055, 0.085), amberMat);
    frontTurn.position.set(hx * 1.16, hlY - 0.01, halfL - 0.02);
    bodyPivot.add(hl, drl, frontTurn);
  });

  const tlY = isPickup ? 0.78 : isSuv ? 0.86 : isHatchback ? 0.72 : 0.64;
  [-width * 0.33, width * 0.33].forEach((tx) => {
    const tl = new THREE.Mesh(
      new THREE.BoxGeometry(isHatchback ? 0.28 : 0.42, isHatchback ? 0.26 : 0.13, 0.08),
      taillightMat
    );
    tl.position.set(tx, tlY, -halfL + 0.01);
    const rearTurn = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.05, 0.085), amberMat);
    rearTurn.position.set(tx * 1.14, tlY - 0.055, -halfL + 0.005);
    bodyPivot.add(tl, rearTurn);
  });
  if (isSports || isSuv || (streetId === 'toyota_camry' && streetYear >= 2015)) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(width * 0.66, 0.045, 0.07), taillightMat);
    bar.position.set(0, tlY, -halfL + 0.005);
    bodyPivot.add(bar);
  }

  const plateStr = isPolice
    ? '警-0168'
    : streetId === 'toyota_altis'
      ? `ALT-${String(streetYear).slice(2)}88`
      : streetId === 'toyota_camry'
        ? `CAM-${String(streetYear).slice(2)}66`
        : streetId === 'nissan_sentra'
          ? `SEN-${String(streetYear).slice(2)}52`
          : streetId === 'nissan_teana'
            ? `TEA-${String(streetYear).slice(2)}39`
            : streetId === 'nissan_tiida'
              ? `TII-${String(streetYear).slice(2)}18`
              : isSports
                ? 'BU-9988'
                : isSuv
                  ? 'BV-7721'
                  : isPickup
                    ? 'BDP-668'
                    : 'BU-5218';
  const plateMat = getPlateMat(plateStr);
  const rPlate = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.18, 0.03), plateMat);
  rPlate.position.set(0, isPickup || isSuv ? 0.64 : 0.46, -halfL - 0.01);
  const fPlate = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.03), plateMat);
  fPlate.position.set(0, isPickup || isSuv ? 0.46 : 0.32, halfL + 0.02);
  bodyPivot.add(rPlate, fPlate);

  // Realistic side mirrors with reflective glass + door handles + windshield wipers
  const mirY = isPickup ? 1.18 : isSuv ? 1.14 : isSports ? 0.84 : 0.94;
  const mirZ = isPickup ? 0.6 : isSuv ? 0.46 : 0.32;
  const handleY = isPickup ? 0.92 : isSuv ? 0.92 : isSports ? 0.64 : 0.72;
  [-1, 1].forEach((dir) => {
    const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.04, 0.06), trimMat);
    stalk.position.set(dir * (width * 0.46), mirY - 0.02, mirZ);
    const mir = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.14), paintMat);
    mir.position.set(dir * (width * 0.52), mirY, mirZ - 0.02);
    const mirGlass = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.075, 0.02), mirrorGlassMat);
    mirGlass.position.set(dir * (width * 0.52), mirY, mirZ - 0.092);
    const mirBlink = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.02, 0.03), amberMat);
    mirBlink.position.set(dir * (width * 0.54), mirY - 0.02, mirZ + 0.04);

    // Front & rear exterior door handles
    const handleF = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.035, 0.16), isSports ? paintMat : chromeMat);
    handleF.position.set(dir * (width * 0.47), handleY, 0.02);
    bodyPivot.add(stalk, mir, mirGlass, mirBlink, handleF);
    if (!isSports) {
      const handleR = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.035, 0.15), chromeMat);
      handleR.position.set(dir * (width * 0.47), handleY, -0.78);
      bodyPivot.add(handleR);
    }
  });

  // Windshield wipers & shark-fin roof antenna
  const wiperY = isPickup ? 1.15 : isSuv ? 1.09 : isSports ? 0.75 : 0.83;
  const wiperZ = isPickup ? 0.68 : isSuv ? 0.98 : isSports ? 0.78 : 0.85;
  [-0.26, 0.24].forEach((wx) => {
    const wiper = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.022, 0.025), trimMat);
    wiper.position.set(wx, wiperY, wiperZ);
    wiper.rotation.z = -0.14;
    bodyPivot.add(wiper);
  });
  const antenna = new THREE.Mesh(new THREE.ConeGeometry(0.038, 0.11, 5), trimMat);
  antenna.position.set(0, isPickup ? 1.72 : isSuv ? 1.75 : isSports ? 1.2 : 1.38, -halfL * 0.3);
  antenna.rotation.x = -0.45;
  bodyPivot.add(antenna);

  const exGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.22, 10);
  exGeo.rotateX(Math.PI / 2);
  const exPositions = isSports ? [-0.52, -0.38, 0.38, 0.52] : [-0.46, 0.46];
  exPositions.forEach((ex) => {
    const tip = new THREE.Mesh(exGeo, chromeMat);
    tip.position.set(ex, isSuv ? 0.34 : 0.27, -halfL - 0.03);
    bodyPivot.add(tip);
  });

  let lightbarRed: THREE.MeshStandardMaterial | undefined;
  let lightbarBlue: THREE.MeshStandardMaterial | undefined;
  if (isPolice) {
    lightbarRed = new THREE.MeshStandardMaterial({
      color: 0xff2222,
      emissive: 0xff1111,
      emissiveIntensity: 2.2,
      roughness: 0.2,
    });
    lightbarBlue = new THREE.MeshStandardMaterial({
      color: 0x2563eb,
      emissive: 0x3b82f6,
      emissiveIntensity: 0.25,
      roughness: 0.2,
    });

    const barBase = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.06, 0.28), trimMat);
    barBase.position.set(0, 1.38, -0.2);
    const centerBridge = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.11, 0.24), chromeMat);
    centerBridge.position.set(0, 1.44, -0.2);
    const redPod = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.12, 0.24), lightbarRed);
    redPod.position.set(-0.35, 1.44, -0.2);
    const bluePod = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.12, 0.24), lightbarBlue);
    bluePod.position.set(0.35, 1.44, -0.2);
    bodyPivot.add(barBase, centerBridge, redPod, bluePod);
  }

  const wheelW = isSports ? 0.29 : isSuv ? 0.27 : 0.25;
  const rimCol = isSports ? 0xfbbf24 : isSuv ? 0xcbd5e1 : isPolice ? 0x94a3b8 : 0xd4d8e0;
  const calCol = isSports ? 0xef4444 : isPolice ? 0x3b82f6 : 0x64748b;
  const positions: Array<[number, number, boolean]> = [
    [-trackHalfX, axleFrontZ, true],
    [trackHalfX, axleFrontZ, true],
    [-trackHalfX, axleRearZ, false],
    [trackHalfX, axleRearZ, false],
  ];

  for (const [wx, wz, isFront] of positions) {
    const w = createWheel(wheelRadius, wheelW, rimCol, calCol);
    if (isFront) {
      const steerPivot = new THREE.Group();
      steerPivot.position.set(wx, wheelY, wz);
      steerPivot.add(w.wheel);
      root.add(steerPivot);
      frontSteerPivots.push(steerPivot);
    } else {
      w.wheel.position.set(wx, wheelY, wz);
      root.add(w.wheel);
    }
    wheels.push(w.wheel);
    rimMeshes.push(w.rimMesh);
    wheelDims.push({ radius: wheelRadius, width: wheelW });
  }

  return {
    root,
    bodyPivot,
    driverAnchor,
    passengerAnchor,
    steeringWheel,
    wheels,
    frontSteerPivots,
    rimMeshes,
    wheelDims,
    rimStyle: 'classic_5spoke',
    rimColorHex: rimCol,
    paintMat,
    taillightMat,
    headlightMat,
    lightbarRed,
    lightbarBlue,
    glassMeshes,
    glassMat,
    glassBroken: false,
  };
}

// --- SCULPTED ARTICULATED REALISTIC HUMAN CHARACTER (ZERO BOXES & SHARED GEOMETRIES FOR 60FPS) ---

interface HumanSharedGeos {
  sole: THREE.ExtrudeGeometry;
  shoeUpper: THREE.CapsuleGeometry;
  hip: THREE.SphereGeometry;
  torso: THREE.LatheGeometry;
  collar: THREE.TorusGeometry;
  belt: THREE.TorusGeometry;
  buckle: THREE.TorusGeometry;
  neck: THREE.LatheGeometry;
  skull: THREE.SphereGeometry;
  nose: THREE.CapsuleGeometry;
  ear: THREE.SphereGeometry;
  hairCrown: THREE.SphereGeometry;
  hairBangs: THREE.CapsuleGeometry;
  hairSideLock: THREE.CapsuleGeometry;
  ponytail: THREE.TubeGeometry;
  thigh: THREE.LatheGeometry;
  kneeCap: THREE.SphereGeometry;
  calf: THREE.LatheGeometry;
  deltoid: THREE.SphereGeometry;
  upperArm: THREE.LatheGeometry;
  sleeve: THREE.LatheGeometry;
  elbowJoint: THREE.SphereGeometry;
  forearm: THREE.LatheGeometry;
  hand: THREE.SphereGeometry;
  thumb: THREE.CapsuleGeometry;
  backpack: THREE.CapsuleGeometry;
  packPocket: THREE.BoxGeometry;
  packStrap: THREE.CylinderGeometry;
}

let humanGeos: HumanSharedGeos | null = null;
function getHumanGeos(): HumanSharedGeos {
  if (humanGeos) return humanGeos;

  const soleShape = new THREE.Shape();
  soleShape.moveTo(-0.048, -0.09);
  soleShape.quadraticCurveTo(0, -0.11, 0.048, -0.09);
  soleShape.lineTo(0.056, 0.08);
  soleShape.quadraticCurveTo(0.052, 0.16, 0, 0.165);
  soleShape.quadraticCurveTo(-0.052, 0.16, -0.056, 0.08);
  soleShape.closePath();
  const sole = new THREE.ExtrudeGeometry(soleShape, {
    depth: 0.028,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.008,
    bevelSegments: 2,
  });
  sole.rotateX(Math.PI / 2);

  const shoeUpper = new THREE.CapsuleGeometry(0.048, 0.14, 5, 10);
  shoeUpper.rotateX(Math.PI / 2);

  const hip = new THREE.SphereGeometry(0.165, 14, 10);

  const torso = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.155, 0.01),
      new THREE.Vector2(0.145, 0.12),
      new THREE.Vector2(0.19, 0.28),
      new THREE.Vector2(0.225, 0.44),
      new THREE.Vector2(0.18, 0.53),
      new THREE.Vector2(0.075, 0.56),
      new THREE.Vector2(0.0, 0.56),
    ],
    16
  );
  torso.scale(1.0, 1.0, 0.62);
  torso.computeVertexNormals();

  const collar = new THREE.TorusGeometry(0.088, 0.022, 7, 16);
  const belt = new THREE.TorusGeometry(0.142, 0.022, 7, 20);
  const buckle = new THREE.TorusGeometry(0.024, 0.008, 6, 10);

  const neck = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.068, -0.02),
      new THREE.Vector2(0.056, 0.045),
      new THREE.Vector2(0.058, 0.105),
    ],
    12
  );

  const skull = new THREE.SphereGeometry(0.132, 20, 16);
  skull.rotateY(-Math.PI / 2);

  const nose = new THREE.CapsuleGeometry(0.013, 0.028, 4, 8);
  const ear = new THREE.SphereGeometry(0.024, 8, 8);

  const hairCrown = new THREE.SphereGeometry(0.138, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62);
  const hairBangs = new THREE.CapsuleGeometry(0.036, 0.11, 5, 10);
  const hairSideLock = new THREE.CapsuleGeometry(0.02, 0.08, 4, 8);

  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.24, -0.13),
    new THREE.Vector3(0, 0.18, -0.21),
    new THREE.Vector3(0.02, 0.06, -0.23),
    new THREE.Vector3(0.03, -0.05, -0.19),
  ]);
  const ponytail = new THREE.TubeGeometry(tailCurve, 10, 0.034, 8, false);

  const thigh = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.068, -0.4),
      new THREE.Vector2(0.086, -0.2),
      new THREE.Vector2(0.098, -0.02),
      new THREE.Vector2(0.085, 0.02),
    ],
    12
  );
  const kneeCap = new THREE.SphereGeometry(0.068, 10, 8);
  const calf = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.046, -0.38),
      new THREE.Vector2(0.068, -0.18),
      new THREE.Vector2(0.066, 0.0),
    ],
    12
  );

  const deltoid = new THREE.SphereGeometry(0.068, 10, 8);
  const upperArm = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.046, -0.24),
      new THREE.Vector2(0.058, -0.1),
      new THREE.Vector2(0.062, 0.0),
    ],
    10
  );
  const sleeve = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.06, -0.14),
      new THREE.Vector2(0.068, -0.02),
      new THREE.Vector2(0.055, 0.02),
    ],
    10
  );
  const elbowJoint = new THREE.SphereGeometry(0.045, 8, 8);
  const forearm = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.032, -0.23),
      new THREE.Vector2(0.044, -0.08),
      new THREE.Vector2(0.046, 0.0),
    ],
    10
  );
  const hand = new THREE.SphereGeometry(0.038, 9, 8);
  const thumb = new THREE.CapsuleGeometry(0.011, 0.026, 3, 6);

  const backpack = new THREE.CapsuleGeometry(0.11, 0.18, 5, 10);
  const packPocket = new THREE.BoxGeometry(0.16, 0.13, 0.055);
  const packStrap = new THREE.CylinderGeometry(0.016, 0.016, 0.36, 6);

  humanGeos = {
    sole,
    shoeUpper,
    hip,
    torso,
    collar,
    belt,
    buckle,
    neck,
    skull,
    nose,
    ear,
    hairCrown,
    hairBangs,
    hairSideLock,
    ponytail,
    thigh,
    kneeCap,
    calf,
    deltoid,
    upperArm,
    sleeve,
    elbowJoint,
    forearm,
    hand,
    thumb,
    backpack,
    packPocket,
    packStrap,
  };
  return humanGeos;
}

const matCache = new Map<string, THREE.MeshStandardMaterial>();
function getCachedStdMat(key: string, createFn: () => THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  let m = matCache.get(key);
  if (!m) {
    m = createFn();
    matCache.set(key, m);
  }
  return m;
}

function createSneakerMesh(shoeMat: THREE.Material, soleMat: THREE.Material): THREE.Group {
  const g = getHumanGeos();
  const shoe = new THREE.Group();
  const sole = new THREE.Mesh(g.sole, soleMat);
  sole.position.set(0, 0.022, 0.025);
  shoe.add(sole);

  const upper = new THREE.Mesh(g.shoeUpper, shoeMat);
  upper.scale.set(1.04, 0.72, 1.0);
  upper.position.set(0, 0.054, 0.036);
  upper.castShadow = true;
  shoe.add(upper);
  return shoe;
}

export function createRealisticHumanMesh(
  opts: HumanBuildOptions,
  shadowTex?: THREE.Texture
): HumanVisual {
  const g = getHumanGeos();
  const root = new THREE.Group();
  const scale = opts.scale ?? 1.0;
  root.scale.setScalar(scale);

  let contactShadow: THREE.Mesh | null = null;
  if (shadowTex && opts.withShadow !== false) {
    contactShadow = createContactShadowPlane(0.92, 0.92, shadowTex);
    root.add(contactShadow);
  }

  const skinHex = opts.skinHex ?? '#e2b294';
  const shirtHex = opts.shirtHex ?? '#0f766e';
  const shirtPattern = opts.shirtPattern ?? 'hawaiian';
  const pantsHex = opts.pantsHex ?? '#1e3a5f';
  const hairHex = opts.hairHex ?? '#14151a';
  const shoeHex = opts.shoeHex ?? '#f8fafc';

  const fabricNormal = getFabricNormal();
  const skinMat = getCachedStdMat(`skin_${skinHex}`, () =>
    new THREE.MeshStandardMaterial({
      color: skinHex,
      roughness: 0.62,
      metalness: 0.02,
      envMapIntensity: 0.35,
    })
  );
  const faceMat = getCachedStdMat(
    `face_${skinHex}_${opts.stubble ? 1 : 0}_${opts.lipstick ? 1 : 0}`,
    () =>
      new THREE.MeshStandardMaterial({
        map: getFaceTex(skinHex, Boolean(opts.stubble), Boolean(opts.lipstick)),
        roughness: 0.58,
        metalness: 0.02,
        envMapIntensity: 0.35,
      })
  );
  const shirtMat = getCachedStdMat(`shirt_${shirtHex}_${shirtPattern}`, () =>
    new THREE.MeshStandardMaterial({
      map: getClothTex(shirtHex, shirtPattern),
      normalMap: fabricNormal,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughness: 0.74,
      metalness: 0.03,
    })
  );
  const pantsMat = getCachedStdMat(`pants_${pantsHex}`, () =>
    new THREE.MeshStandardMaterial({
      map: getClothTex(pantsHex, 'denim'),
      normalMap: fabricNormal,
      normalScale: new THREE.Vector2(0.4, 0.4),
      roughness: 0.82,
      metalness: 0.02,
    })
  );
  const hairMat = getCachedStdMat(`hair_${hairHex}`, () =>
    new THREE.MeshStandardMaterial({
      color: hairHex,
      roughness: 0.56,
      metalness: 0.14,
    })
  );
  const shoeMat = getCachedStdMat(`shoe_${shoeHex}`, () =>
    new THREE.MeshStandardMaterial({
      color: shoeHex,
      roughness: 0.5,
      metalness: 0.05,
    })
  );
  const soleMat = getCachedStdMat('sole_white', () =>
    new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.84,
    })
  );
  const beltMat = getCachedStdMat('belt_black', () =>
    new THREE.MeshStandardMaterial({
      color: 0x1c1917,
      roughness: 0.45,
      metalness: 0.15,
    })
  );
  const metalMat = getCachedStdMat('buckle_gold', () =>
    new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      roughness: 0.25,
      metalness: 0.88,
    })
  );

  // Pelvis anchor (centered at hip height y = 0.88)
  const pelvis = new THREE.Group();
  pelvis.position.set(0, 0.88, 0);
  root.add(pelvis);

  const hipMesh = new THREE.Mesh(g.hip, pantsMat);
  hipMesh.scale.set(1.06, 0.72, 0.74);
  hipMesh.position.set(0, 0.02, 0);
  hipMesh.castShadow = true;
  pelvis.add(hipMesh);

  // Sculpted Anatomical Torso
  const torso = new THREE.Group();
  torso.position.set(0, 0.06, 0);
  pelvis.add(torso);

  const torsoMesh = new THREE.Mesh(g.torso, shirtMat);
  torsoMesh.castShadow = true;
  torso.add(torsoMesh);

  const collar = new THREE.Mesh(g.collar, shirtMat);
  collar.rotation.x = Math.PI / 2 - 0.18;
  collar.position.set(0, 0.535, 0.018);
  torso.add(collar);

  // Student uniform tie/ribbon when wearing school uniform
  if (opts.tieColorHex || shirtPattern === 'uniform_jhs' || shirtPattern === 'uniform_elem') {
    const tieHex = opts.tieColorHex ?? (shirtPattern === 'uniform_jhs' ? '#1e3a8a' : '#ef4444');
    const tieMat = getCachedStdMat(`tie_${tieHex}`, () =>
      new THREE.MeshStandardMaterial({ color: tieHex, roughness: 0.65 })
    );
    const tieMesh = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.22, 4), tieMat);
    tieMesh.rotation.x = Math.PI;
    tieMesh.scale.set(0.95, 1.0, 0.35);
    tieMesh.position.set(0, 0.41, 0.145);
    torso.add(tieMesh);
  }

  // Optional 3D School Backpack on torso
  if (opts.backpack) {
    const bpHex = opts.backpackHex ?? '#1e3a8a';
    const bpMat = getCachedStdMat(`bp_${bpHex}`, () =>
      new THREE.MeshStandardMaterial({ color: bpHex, roughness: 0.72 })
    );
    const pack = new THREE.Mesh(g.backpack, bpMat);
    pack.scale.set(1.25, 1.0, 0.75);
    pack.position.set(0, 0.31, -0.17);
    pack.castShadow = true;
    const pocket = new THREE.Mesh(g.packPocket, beltMat);
    pocket.position.set(0, 0.24, -0.24);
    torso.add(pack, pocket);

    [-0.1, 0.1].forEach((sx) => {
      const strap = new THREE.Mesh(g.packStrap, beltMat);
      strap.position.set(sx, 0.34, 0.04);
      torso.add(strap);
    });
  }

  const belt = new THREE.Mesh(g.belt, beltMat);
  belt.rotation.x = Math.PI / 2;
  belt.scale.set(1.12, 0.74, 1);
  belt.position.set(0, 0.02, 0);
  const buckle = new THREE.Mesh(g.buckle, metalMat);
  buckle.position.set(0, 0.02, 0.115);
  torso.add(belt, buckle);

  // Contoured Neck & Realistic Oval Skull with UV-aligned Face Texture
  const head = new THREE.Group();
  head.position.set(0, 0.56, 0.01);
  torso.add(head);

  const neckMesh = new THREE.Mesh(g.neck, skinMat);
  neckMesh.castShadow = true;
  head.add(neckMesh);

  const skullMesh = new THREE.Mesh(g.skull, faceMat);
  skullMesh.scale.set(0.92, 1.12, 0.98);
  skullMesh.position.set(0, 0.205, 0.01);
  skullMesh.castShadow = true;
  head.add(skullMesh);

  const nose = new THREE.Mesh(g.nose, skinMat);
  nose.rotation.x = -0.28;
  nose.position.set(0, 0.195, 0.136);
  head.add(nose);

  [-0.122, 0.122].forEach((ex) => {
    const ear = new THREE.Mesh(g.ear, skinMat);
    ear.scale.set(0.45, 1.0, 0.72);
    ear.position.set(ex, 0.202, -0.004);
    head.add(ear);
  });

  // Headgear / Hair Variants (with natural side-locks framing the jaw/cheeks)
  const headgear = opts.headgear ?? 'swept';
  if (headgear === 'helmet') {
    const helmetHex = opts.helmetHex ?? '#f8fafc';
    const helmetMat = getCachedStdMat(`helmet_${helmetHex}`, () =>
      new THREE.MeshPhysicalMaterial({
        color: helmetHex,
        roughness: 0.18,
        metalness: 0.18,
        clearcoat: 0.95,
      })
    );
    const shell = new THREE.Mesh(
      new THREE.SphereGeometry(0.156, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.64),
      helmetMat
    );
    shell.position.set(0, 0.22, 0.0);
    shell.rotation.x = -0.18;
    shell.castShadow = true;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.152, 0.014, 6, 20), beltMat);
    rim.rotation.x = Math.PI / 2 - 0.18;
    rim.position.set(0, 0.19, 0.0);
    const visor = new THREE.Mesh(
      new THREE.CylinderGeometry(0.158, 0.158, 0.085, 14, 1, true, -Math.PI * 0.36, Math.PI * 0.72),
      new THREE.MeshPhysicalMaterial({
        color: 0x0f172a,
        transparent: true,
        opacity: 0.55,
        roughness: 0.06,
      })
    );
    visor.position.set(0, 0.22, 0.015);
    head.add(shell, rim, visor);
  } else {
    const crown = new THREE.Mesh(g.hairCrown, hairMat);
    crown.scale.set(0.95, 1.06, 1.04);
    crown.position.set(0, 0.215, -0.012);
    crown.rotation.x = -0.24;
    head.add(crown);

    const bangs = new THREE.Mesh(g.hairBangs, hairMat);
    bangs.rotation.z = Math.PI / 2 - 0.15;
    bangs.position.set(0.01, 0.315, 0.082);
    head.add(bangs);

    // Side temple hair locks for refined facial framing
    [-0.112, 0.112].forEach((lx) => {
      const lock = new THREE.Mesh(g.hairSideLock, hairMat);
      lock.position.set(lx, 0.23, 0.042);
      lock.rotation.x = -0.12;
      head.add(lock);
    });

    if (headgear === 'ponytail') {
      const tailMesh = new THREE.Mesh(g.ponytail, hairMat);
      tailMesh.castShadow = true;
      head.add(tailMesh);
    } else if (headgear === 'police_cap') {
      const capMat = getCachedStdMat('police_cap', () =>
        new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.6 })
      );
      const capCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.132, 0.075, 16), capMat);
      capCrown.position.set(0, 0.34, 0.005);
      const brim = new THREE.Mesh(
        new THREE.CylinderGeometry(0.15, 0.15, 0.014, 14, 1, false, -Math.PI * 0.35, Math.PI * 0.7),
        beltMat
      );
      brim.position.set(0, 0.305, 0.05);
      const emblem = new THREE.Mesh(new THREE.OctahedronGeometry(0.018, 0), metalMat);
      emblem.position.set(0, 0.34, 0.14);
      head.add(capCrown, brim, emblem);
    }
  }

  if (opts.shades) {
    const shadeLensMat = getCachedStdMat('shades_lens', () =>
      new THREE.MeshStandardMaterial({
        color: 0x080d16,
        roughness: 0.08,
        metalness: 0.65,
      })
    );
    const frameMat = metalMat;
    [-0.044, 0.044].forEach((lx) => {
      const lens = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), shadeLensMat);
      lens.scale.set(1.12, 0.76, 0.42);
      lens.position.set(lx, 0.222, 0.125);
      head.add(lens);
    });
    const bridge = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.03, 6), frameMat);
    bridge.rotation.z = Math.PI / 2;
    bridge.position.set(0, 0.232, 0.136);
    head.add(bridge);
  }

  // Sculpted Articulated Legs
  const buildLeg = (sideX: number) => {
    const legHip = new THREE.Group();
    legHip.position.set(sideX, -0.02, 0);

    const thigh = new THREE.Mesh(g.thigh, pantsMat);
    thigh.castShadow = true;
    legHip.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.4, 0);
    legHip.add(knee);

    const kneeCap = new THREE.Mesh(g.kneeCap, pantsMat);
    knee.add(kneeCap);

    const calf = new THREE.Mesh(g.calf, pantsMat);
    calf.castShadow = true;
    knee.add(calf);

    const shoe = createSneakerMesh(shoeMat, soleMat);
    shoe.position.set(0, -0.46, 0);
    knee.add(shoe);

    return { legHip, knee };
  };

  const legL = buildLeg(-0.105);
  const legR = buildLeg(0.105);
  pelvis.add(legL.legHip, legR.legHip);

  // Sculpted Articulated Arms + Refined Hand & Thumb
  const buildArm = (sideX: number) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(sideX, 0.47, 0);

    const deltoid = new THREE.Mesh(g.deltoid, shirtMat);
    shoulder.add(deltoid);

    const isLongSleeve = shirtPattern === 'jacket' || shirtPattern === 'pe_track';
    const upperMat = isLongSleeve ? shirtMat : skinMat;
    const sleeve = new THREE.Mesh(g.sleeve, shirtMat);
    const upper = new THREE.Mesh(g.upperArm, upperMat);
    upper.castShadow = true;
    shoulder.add(upper, sleeve);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.25, 0);
    shoulder.add(elbow);

    const elbowJoint = new THREE.Mesh(g.elbowJoint, upperMat);
    elbow.add(elbowJoint);

    const forearm = new THREE.Mesh(g.forearm, upperMat);
    forearm.castShadow = true;
    elbow.add(forearm);

    const hand = new THREE.Mesh(g.hand, skinMat);
    hand.scale.set(0.68, 1.32, 0.94);
    hand.position.set(0, -0.26, 0.01);
    const thumb = new THREE.Mesh(g.thumb, skinMat);
    thumb.position.set(sideX < 0 ? 0.022 : -0.022, -0.245, 0.032);
    thumb.rotation.x = 0.35;
    elbow.add(hand, thumb);

    return { shoulder, elbow };
  };

  const armL = buildArm(-0.245);
  const armR = buildArm(0.245);
  torso.add(armL.shoulder, armR.shoulder);

  return {
    root,
    contactShadow,
    pelvis,
    torso,
    head,
    leftLeg: legL.legHip,
    rightLeg: legR.legHip,
    leftKnee: legL.knee,
    rightKnee: legR.knee,
    leftArm: armL.shoulder,
    rightArm: armR.shoulder,
    leftElbow: armL.elbow,
    rightElbow: armR.elbow,
  };
}

export function applyHumanPose(
  human: HumanVisual,
  pose: HumanPose,
  animTime = 0,
  steerAngle = 0
): void {
  if (pose === 'idle') {
    const breath = Math.sin(animTime * 2.2) * 0.015;
    human.pelvis.position.set(0, 0.88 + breath * 0.4, 0);
    human.torso.rotation.set(0.02 + breath, Math.sin(animTime * 0.8) * 0.03, 0);
    human.head.rotation.set(-0.02, Math.sin(animTime * 0.7) * 0.06, 0);
    human.leftLeg.rotation.set(0, 0, -0.03);
    human.rightLeg.rotation.set(0, 0, 0.03);
    human.leftKnee.rotation.x = 0.04;
    human.rightKnee.rotation.x = 0.04;
    human.leftArm.rotation.set(0.04, 0, -0.09);
    human.rightArm.rotation.set(0.04, 0, 0.09);
    human.leftElbow.rotation.x = -0.18;
    human.rightElbow.rotation.x = -0.18;
    return;
  }

  if (pose === 'walk' || pose === 'run') {
    const amp = pose === 'run' ? 0.88 : 0.56;
    const phase = animTime;
    const s = Math.sin(phase);
    const c = Math.cos(phase);

    human.pelvis.position.set(0, 0.88 + Math.abs(c) * (pose === 'run' ? 0.055 : 0.025), 0);
    human.torso.rotation.set(pose === 'run' ? 0.16 : 0.05, s * 0.1, 0);
    human.head.rotation.set(pose === 'run' ? -0.1 : -0.02, -s * 0.06, 0);

    human.leftLeg.rotation.set(s * amp, 0, -0.02);
    human.rightLeg.rotation.set(-s * amp, 0, 0.02);

    // Authentic knee bend on leg swing lift
    human.leftKnee.rotation.x = Math.max(0.06, -c * amp * 0.95 + 0.16);
    human.rightKnee.rotation.x = Math.max(0.06, c * amp * 0.95 + 0.16);

    human.leftArm.rotation.set(-s * amp * 0.75, 0, -0.08);
    human.rightArm.rotation.set(s * amp * 0.75, 0, 0.08);
    human.leftElbow.rotation.x = pose === 'run' ? -1.15 : -0.35 - Math.max(0, s) * 0.25;
    human.rightElbow.rotation.x = pose === 'run' ? -1.15 : -0.35 - Math.max(0, -s) * 0.25;
    return;
  }

  if (pose === 'drive_car' || pose === 'passenger') {
    human.pelvis.position.set(0, 0.34, -0.04);
    human.torso.rotation.set(-0.14, 0, 0);
    human.head.rotation.set(0.12, steerAngle * 0.35, 0);
    human.leftLeg.rotation.set(-1.38, 0.06, -0.04);
    human.rightLeg.rotation.set(-1.38, -0.06, 0.04);
    human.leftKnee.rotation.x = 1.32;
    human.rightKnee.rotation.x = 1.32;

    if (pose === 'drive_car') {
      human.leftArm.rotation.set(-0.88 - steerAngle * 0.28, 0.12, -0.14);
      human.rightArm.rotation.set(-0.88 + steerAngle * 0.28, -0.12, 0.14);
      human.leftElbow.rotation.x = -0.68;
      human.rightElbow.rotation.x = -0.68;
    } else {
      human.leftArm.rotation.set(-0.42, 0, -0.12);
      human.rightArm.rotation.set(-0.42, 0, 0.12);
      human.leftElbow.rotation.x = -0.95;
      human.rightElbow.rotation.x = -0.95;
    }
    return;
  }

  if (pose === 'aim_gun') {
    const sway = Math.sin(animTime * 2.4) * 0.02;
    human.pelvis.position.set(0, 0.86, 0);
    human.torso.rotation.set(0.06, -0.18 + sway, 0);
    human.head.rotation.set(-0.04, 0.16, 0);
    human.leftLeg.rotation.set(-0.18, 0.06, -0.06);
    human.rightLeg.rotation.set(0.22, -0.06, 0.06);
    human.leftKnee.rotation.x = 0.24;
    human.rightKnee.rotation.x = 0.18;
    // Two-handed tactical Weaver handgun stance aimed forward (+Z)
    human.rightArm.rotation.set(-1.48, -0.14, 0.04);
    human.rightElbow.rotation.x = -0.08;
    human.leftArm.rotation.set(-1.35, 0.34, -0.08);
    human.leftElbow.rotation.x = -0.32;
    return;
  }

  // 'drive_scooter'
  human.pelvis.position.set(0, 0.56, -0.06);
  human.torso.rotation.set(0.24, 0, steerAngle * 0.15);
  human.head.rotation.set(-0.14, steerAngle * 0.45, 0);
  human.leftLeg.rotation.set(-1.02, 0.24, -0.18);
  human.rightLeg.rotation.set(-1.02, -0.24, 0.18);
  human.leftKnee.rotation.x = 1.18;
  human.rightKnee.rotation.x = 1.18;
  human.leftArm.rotation.set(-0.84 - steerAngle * 0.2, 0.06, -0.14);
  human.rightArm.rotation.set(-0.84 + steerAngle * 0.2, -0.06, 0.14);
  human.leftElbow.rotation.x = -0.45;
  human.rightElbow.rotation.x = -0.45;
}

export function attachHandgun(human: HumanVisual): THREE.Group {
  if (human.handgun) return human.handgun;
  const gun = new THREE.Group();
  const gunMetal = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.78,
    roughness: 0.32,
  });
  const gripMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.72,
  });
  const slide = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.044, 0.22), gunMetal);
  slide.position.set(0, 0.022, 0.09);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.04, 8), gunMetal);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.022, 0.21);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.11, 0.046), gripMat);
  grip.position.set(0, -0.038, 0.01);
  grip.rotation.x = -0.22;
  gun.add(slide, barrel, grip);
  // Mount into right hand pointing forward along arm (-Y becomes +Z when arm pitches -PI/2)
  gun.position.set(0, -0.27, 0.03);
  gun.rotation.x = Math.PI / 2;
  human.rightElbow.add(gun);
  human.handgun = gun;
  return gun;
}

export function createProtagonistMesh(
  id: ProtagonistId,
  shadowTex: THREE.Texture
): HumanVisual {
  if (id === 'xiaolan') {
    return createRealisticHumanMesh(
      {
        skinHex: '#f0c5ad',
        shirtHex: '#be123c',
        shirtPattern: 'jacket',
        pantsHex: '#172554',
        hairHex: '#1c1512',
        shoeHex: '#f8fafc',
        headgear: 'ponytail',
        shades: true,
        lipstick: true,
        scale: 0.96,
      },
      shadowTex
    );
  }
  return createRealisticHumanMesh(
    {
      skinHex: '#e0ad8c',
      shirtHex: '#0f766e',
      shirtPattern: 'hawaiian',
      pantsHex: '#1e3a5f',
      hairHex: '#11131a',
      shoeHex: '#f8fafc',
      headgear: 'swept',
      shades: true,
      stubble: true,
      scale: 1.02,
    },
    shadowTex
  );
}

export function createPlayerMesh(shadowTex: THREE.Texture): PlayerVisual {
  return createProtagonistMesh('ahhai', shadowTex);
}

export function populateVehicleWithNpcCrew(
  visual: VehicleVisual,
  kind: VehicleKind,
  isPolice: boolean,
  seed: number
): void {
  const skinTones = ['#e5b699', '#d89f7c', '#ecc6ae', '#c88c6a'];
  const shirtPalette = ['#0369a1', '#b45309', '#be123c', '#0f766e', '#475569', '#15803d'];
  const helmetPalette = ['#f8fafc', '#ef4444', '#eab308', '#0284c7', '#1e293b'];

  const driver = createRealisticHumanMesh({
    skinHex: skinTones[seed % skinTones.length],
    shirtHex: isPolice ? '#1e3a8a' : shirtPalette[seed % shirtPalette.length],
    shirtPattern: isPolice ? 'police' : seed % 3 === 0 ? 'jacket' : 'casual',
    pantsHex: isPolice ? '#0f172a' : '#1e293b',
    headgear: isPolice ? 'police_cap' : kind === 'scooter' ? 'helmet' : 'swept',
    helmetHex: helmetPalette[seed % helmetPalette.length],
    shades: !isPolice && seed % 2 === 0,
    withShadow: false,
    scale: 0.94,
  });
  applyHumanPose(driver, kind === 'scooter' ? 'drive_scooter' : 'drive_car', 0, 0);
  visual.driverAnchor.add(driver.root);

  // Add front / rear passenger on ~55% of cars and ~35% of scooters
  const hasPassenger = kind === 'scooter' ? seed % 3 === 0 : seed % 2 === 0;
  if (hasPassenger) {
    const pass = createRealisticHumanMesh({
      skinHex: skinTones[(seed + 1) % skinTones.length],
      shirtHex: isPolice ? '#1e3a8a' : shirtPalette[(seed + 3) % shirtPalette.length],
      shirtPattern: isPolice ? 'police' : 'casual',
      pantsHex: isPolice ? '#0f172a' : '#334155',
      headgear: isPolice
        ? 'police_cap'
        : kind === 'scooter'
          ? 'helmet'
          : seed % 2 === 1
            ? 'ponytail'
            : 'swept',
      helmetHex: helmetPalette[(seed + 2) % helmetPalette.length],
      lipstick: seed % 2 === 1 && !isPolice,
      withShadow: false,
      scale: 0.92,
    });
    applyHumanPose(pass, kind === 'scooter' ? 'drive_scooter' : 'passenger', 0, 0);
    visual.passengerAnchor.add(pass.root);
  }
}

export function createFishingBoatMesh(): THREE.Group {
  const boat = new THREE.Group();

  const hullMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: getSteelTex(0x1e40af),
    roughness: 0.62,
    metalness: 0.16,
    envMapIntensity: 0.45,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: getSteelTex(0xdc2626),
    roughness: 0.62,
    envMapIntensity: 0.3,
  });
  const deckMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: getSteelTex(0xdbe2ea),
    roughness: 0.85,
    envMapIntensity: 0.25,
  });
  const cabinMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: getSteelTex(0xf1f5f9),
    roughness: 0.7,
    envMapIntensity: 0.3,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    roughness: 0.12,
    clearcoat: 0.75,
    envMapIntensity: 0.9,
  });
  const lampMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfacc15,
    emissiveIntensity: 1.5,
  });

  const hull = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.5, 13.5), hullMat);
  hull.position.set(0, 0.4, 0);
  hull.castShadow = true;
  boat.add(hull);

  const bow = new THREE.Mesh(new THREE.ConeGeometry(2.1, 3.6, 4), hullMat);
  bow.rotation.x = Math.PI / 2;
  bow.rotation.y = Math.PI / 4;
  bow.scale.set(1, 1, 0.55);
  bow.position.set(0, 0.45, 8.2);
  boat.add(bow);

  const stripe = new THREE.Mesh(new THREE.BoxGeometry(4.32, 0.24, 13.6), trimMat);
  stripe.position.set(0, 1.15, 0);
  boat.add(stripe);

  const deck = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.2, 12.6), deckMat);
  deck.position.set(0, 1.2, 0);
  boat.add(deck);

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2.2, 3.6), cabinMat);
  cabin.position.set(0, 2.35, -1.8);
  cabin.castShadow = true;
  boat.add(cabin);

  const cabinWindow = new THREE.Mesh(new THREE.BoxGeometry(2.86, 0.65, 2.6), glassMat);
  cabinWindow.position.set(0, 2.65, -1.3);
  boat.add(cabinWindow);

  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 4.4, 8), cabinMat);
  mast.position.set(0, 4.4, -1.2);
  boat.add(mast);

  const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 5.2, 8), cabinMat);
  boom.rotation.x = Math.PI / 2;
  boom.position.set(0, 5.2, 0.6);
  boat.add(boom);

  for (let i = 0; i < 3; i++) {
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), lampMat);
    lamp.position.set(0, 4.95, -0.4 + i * 1.4);
    boat.add(lamp);
  }

  return boat;
}

export function createFerryShipMesh(): THREE.Group {
  const ship = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: getSteelTex(0x0f172a),
    roughness: 0.58,
    metalness: 0.24,
    envMapIntensity: 0.45,
  });
  const upperMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: getSteelTex(0xf8fafc),
    roughness: 0.52,
    envMapIntensity: 0.35,
  });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: getSteelTex(0x0284c7),
    roughness: 0.48,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x0b1628, roughness: 0.1, clearcoat: 0.85, envMapIntensity: 0.95 });

  const hull = new THREE.Mesh(new THREE.BoxGeometry(8.5, 3.2, 34), hullMat);
  hull.position.set(0, 1.2, 0);
  hull.castShadow = true;
  ship.add(hull);

  const bow = new THREE.Mesh(new THREE.ConeGeometry(4.25, 8.5, 4), hullMat);
  bow.rotation.x = Math.PI / 2;
  bow.rotation.y = Math.PI / 4;
  bow.scale.set(1, 1, 0.58);
  bow.position.set(0, 1.2, 20.5);
  ship.add(bow);

  const blueBand = new THREE.Mesh(new THREE.BoxGeometry(8.65, 0.6, 34.2), stripeMat);
  blueBand.position.set(0, 2.7, 0);
  ship.add(blueBand);

  const deck1 = new THREE.Mesh(new THREE.BoxGeometry(7.6, 2.8, 25), upperMat);
  deck1.position.set(0, 4.2, -2);
  deck1.castShadow = true;
  ship.add(deck1);

  const winStrip = new THREE.Mesh(new THREE.BoxGeometry(7.72, 1.0, 21), glassMat);
  winStrip.position.set(0, 4.4, -1.5);
  ship.add(winStrip);

  const bridge = new THREE.Mesh(new THREE.BoxGeometry(6.8, 2.2, 7.5), upperMat);
  bridge.position.set(0, 6.6, 4.5);
  bridge.castShadow = true;
  ship.add(bridge);

  const bridgeWin = new THREE.Mesh(new THREE.BoxGeometry(6.95, 0.9, 6.2), glassMat);
  bridgeWin.position.set(0, 6.8, 4.9);
  ship.add(bridgeWin);

  const funnel = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.2, 3.2, 10), stripeMat);
  funnel.position.set(0, 6.9, -9.5);
  ship.add(funnel);

  return ship;
}

/**
 * Realistic flared tree trunk with diverging primary boughs (for InstancedMesh broadleaves)
 */
export function createFlaredTreeTrunkGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Main tapered trunk with flared root base
  const trunk = new THREE.CylinderGeometry(0.24, 0.54, 4.0, 9);
  trunk.translate(0, 2.0, 0);
  parts.push(trunk);

  // 4 root buttress spurs
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + 0.35;
    const rootSpur = new THREE.CylinderGeometry(0.12, 0.28, 1.15, 6);
    rootSpur.rotateZ(0.45);
    rootSpur.rotateY(a);
    rootSpur.translate(Math.cos(a) * 0.28, 0.42, Math.sin(a) * 0.28);
    parts.push(rootSpur);
  }

  // 3 primary upper limbs branching outward into canopy
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI * 2) / 3 + 0.4;
    const branch = new THREE.CylinderGeometry(0.1, 0.19, 2.1, 7);
    branch.rotateZ(0.55);
    branch.rotateY(a);
    branch.translate(Math.cos(a) * 0.62, 3.85, Math.sin(a) * 0.62);
    parts.push(branch);
  }

  const merged = mergeSimpleParts(parts);
  merged.computeVertexNormals();
  return merged;
}

/**
 * Layered multi-lobe Taiwanese banyan/camphor canopy geometry
 */
export function createRealisticBanyanCanopyGeometry(): THREE.BufferGeometry {
  const lobes: Array<[number, number, number, number, number, number]> = [
    [0, 5.2, 0, 2.35, 1.48, 2.25],
    [-1.45, 4.75, 0.85, 1.72, 1.18, 1.65],
    [1.48, 4.82, 0.72, 1.68, 1.16, 1.62],
    [0.25, 4.68, -1.48, 1.75, 1.22, 1.68],
    [-1.12, 5.1, -1.05, 1.45, 1.05, 1.42],
    [1.15, 5.18, -0.95, 1.42, 1.08, 1.38],
    [0.05, 6.08, 0.12, 1.55, 1.12, 1.5],
  ];
  const parts: THREE.BufferGeometry[] = [];
  for (const [lx, ly, lz, sx, sy, sz] of lobes) {
    const g = new THREE.IcosahedronGeometry(1.0, 1);
    g.scale(sx, sy, sz);
    g.translate(lx, ly, lz);
    parts.push(g);
  }
  const merged = mergeSimpleParts(parts);
  merged.computeVertexNormals();
  return merged;
}

/**
 * Gently arched coastal coconut/royal palm trunk geometry
 */
export function createPalmTrunkGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const segs = 6;
  const segH = 1.15;
  for (let i = 0; i < segs; i++) {
    const t = i / segs;
    const g = new THREE.CylinderGeometry(0.18 - t * 0.05, 0.22 - t * 0.05, segH * 1.06, 7);
    const leanX = Math.pow(t, 1.6) * 0.65;
    g.rotateZ(-0.08 * t);
    g.translate(leanX, i * segH + segH * 0.5, 0);
    parts.push(g);
  }
  const merged = mergeSimpleParts(parts);
  merged.computeVertexNormals();
  return merged;
}

/**
 * Radiating arched palm frond crown
 */
export function createPalmCrownGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const topX = 0.54;
  const topY = 6.85;
  const frondCount = 9;
  for (let i = 0; i < frondCount; i++) {
    const a = (i * Math.PI * 2) / frondCount;
    const frond = new THREE.ConeGeometry(0.42, 2.8, 5);
    frond.scale(1.0, 1.0, 0.24);
    frond.rotateX(Math.PI / 2 + 0.34);
    frond.rotateY(a);
    frond.translate(topX + Math.sin(a) * 1.18, topY - 0.16, Math.cos(a) * 1.18);
    parts.push(frond);
  }
  const core = new THREE.DodecahedronGeometry(0.38, 0);
  core.translate(topX, topY, 0);
  parts.push(core);
  const merged = mergeSimpleParts(parts);
  merged.computeVertexNormals();
  return merged;
}

/**
 * Multi-tier coastal casuarina windbreak spire (木麻黃防風林)
 */
export function createCasuarinaCrownGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const tiers: Array<[number, number, number]> = [
    [3.3, 1.45, 2.2],
    [4.4, 1.22, 2.1],
    [5.5, 0.96, 1.9],
    [6.5, 0.68, 1.6],
  ];
  for (const [ty, r, h] of tiers) {
    const cone = new THREE.ConeGeometry(r, h, 7);
    cone.translate(0, ty, 0);
    parts.push(cone);
  }
  const merged = mergeSimpleParts(parts);
  merged.computeVertexNormals();
  return merged;
}
