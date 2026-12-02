import * as THREE from 'three';
import {
  createBuildingFacadeTexture,
  createCorrugatedMetalTexture,
  createCorrugatedNormalTexture,
  createHaomeiliMuralTexture,
  createPaverNormalTexture,
  createPlazaPaverTexture,
  createRoofTileNormalTexture,
  createSignboardTexture,
  createTaiwanWallTileTexture,
  createTempleLanternTexture,
  createTempleRoofTexture,
  createTileFloorTexture,
  createTileWallNormalTexture,
  createWoodFloorTexture,
  createWoodNormalTexture,
} from './textures';

export interface BoxCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY?: number;
  maxY: number;
}

export interface InteriorZone {
  id: string;
  name: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  ceilingY: number;
}

export interface InteriorActionZone {
  id: string;
  x: number;
  z: number;
  radius: number;
  prompt: string;
  actionType:
    | 'oyster_heal'
    | 'temple_pray'
    | 'police_armor'
    | 'store_heal'
    | 'salt_info'
    | 'salt_dry'
    | 'salt_sell'
    | 'house_rest'
    | 'fishing';
  ringMesh: THREE.Mesh;
}

export type DoorSide = 'north' | 'south' | 'east' | 'west';

export interface BuildingShellOptions {
  id: string;
  name: string;
  x: number;
  z: number;
  w: number;
  d: number;
  wallH: number;
  doorSide: DoorSide;
  doorWidth?: number;
  doorHeight?: number;
  backDoorSide?: DoorSide;
  wallColor: number;
  interiorWallColor?: number;
  floorType: 'tile' | 'wood' | 'terrazzo' | 'concrete';
  roofStyle: 'gable' | 'arch' | 'temple' | 'flat_shophouse' | 'hangar';
  roofColor: number;
  hasArcade?: boolean;
  upperFloors?: number;
  facadeColorHex?: string;
  sign?: [string, string, string];
  muralWall?: boolean;
}

export interface BuildingBuildContext {
  scene: THREE.Scene;
  colliders: BoxCollider[];
  interiorZones: InteriorZone[];
  interiorActions: InteriorActionZone[];
  signEmissiveMats: THREE.MeshStandardMaterial[];
  streetLampGlowMats: THREE.MeshStandardMaterial[];
  facadeMaterials: THREE.MeshStandardMaterial[];
  maxAnisotropy: number;
  isSoftwareGl: boolean;
  track: <T extends { dispose: () => void }>(item: T) => T;
}

function addWallWithOptionalDoor(
  group: THREE.Group,
  ctx: BuildingBuildContext,
  cx: number,
  cz: number,
  side: DoorSide,
  wallLen: number,
  wallH: number,
  wallThick: number,
  offsetDist: number,
  hasDoor: boolean,
  doorW: number,
  doorH: number,
  wallMat: THREE.Material,
  trimMat: THREE.Material,
  glassMat: THREE.Material
) {
  const { track, colliders } = ctx;
  const isEW = side === 'north' || side === 'south';
  const sign = side === 'south' || side === 'east' ? 1 : -1;

  const placeSegment = (alongOffset: number, segLen: number, segH: number, yCenter: number, addCol: boolean, colMinY = 0) => {
    const geo = track(
      new THREE.BoxGeometry(isEW ? segLen : wallThick, segH, isEW ? wallThick : segLen)
    );
    const mesh = new THREE.Mesh(geo, wallMat);
    const wx = isEW ? alongOffset : sign * offsetDist;
    const wz = isEW ? sign * offsetDist : alongOffset;
    mesh.position.set(wx, yCenter, wz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);

    if (addCol) {
      const halfX = (isEW ? segLen : wallThick) / 2;
      const halfZ = (isEW ? wallThick : segLen) / 2;
      colliders.push({
        minX: cx + wx - halfX,
        maxX: cx + wx + halfX,
        minZ: cz + wz - halfZ,
        maxZ: cz + wz + halfZ,
        minY: colMinY,
        maxY: yCenter + segH / 2,
      });
    }
  };

  if (hasDoor) {
    const sideLen = Math.max(0.8, (wallLen - doorW) / 2);
    const along = doorW / 2 + sideLen / 2;
    placeSegment(-along, sideLen, wallH, wallH / 2, true);
    placeSegment(along, sideLen, wallH, wallH / 2, true);

    // Lintel above doorway (walkable underneath!)
    if (wallH > doorH) {
      const lintelH = wallH - doorH;
      placeSegment(0, doorW, lintelH, doorH + lintelH / 2, true, doorH);
    }

    // Door frame posts & open angled door leaves
    const frameThick = 0.18;
    const postGeo = track(new THREE.BoxGeometry(frameThick, doorH, wallThick + 0.12));
    [-doorW / 2, doorW / 2].forEach((dp) => {
      const post = new THREE.Mesh(postGeo, trimMat);
      post.position.set(isEW ? dp : sign * offsetDist, doorH / 2, isEW ? sign * offsetDist : dp);
      if (!isEW) post.rotation.y = Math.PI / 2;
      group.add(post);
    });

    // Open glass/wood door leaves swung inside
    const leafW = Math.min(1.15, doorW * 0.38);
    const leafGeo = track(new THREE.BoxGeometry(leafW, doorH - 0.15, 0.08));
    [-1, 1].forEach((dir) => {
      const leaf = new THREE.Mesh(leafGeo, glassMat);
      if (isEW) {
        leaf.position.set(dir * (doorW / 2 - 0.12), (doorH - 0.15) / 2, sign * (offsetDist - sign * leafW * 0.45));
        leaf.rotation.y = dir * sign * 1.15;
      } else {
        leaf.position.set(sign * (offsetDist - sign * leafW * 0.45), (doorH - 0.15) / 2, dir * (doorW / 2 - 0.12));
        leaf.rotation.y = Math.PI / 2 + dir * sign * 1.15;
      }
      group.add(leaf);
    });
  } else {
    // Solid wall with recessed decorative window band
    placeSegment(0, wallLen, wallH, wallH / 2, true);
    if (wallLen > 5) {
      const winW = wallLen * 0.52;
      const winGeo = track(
        new THREE.BoxGeometry(isEW ? winW : wallThick + 0.08, 1.35, isEW ? wallThick + 0.08 : winW)
      );
      const winMesh = new THREE.Mesh(winGeo, glassMat);
      winMesh.position.set(isEW ? 0 : sign * offsetDist, Math.min(wallH * 0.56, 2.5), isEW ? sign * offsetDist : 0);
      group.add(winMesh);
    }
  }
}

export function buildEnterableBuilding(
  ctx: BuildingBuildContext,
  opts: BuildingShellOptions
): THREE.Group {
  const { scene, track, colliders, interiorZones, signEmissiveMats, facadeMaterials, maxAnisotropy, isSoftwareGl } = ctx;
  const group = new THREE.Group();
  group.position.set(opts.x, 0, opts.z);

  const wallThick = 0.42;
  const doorW = opts.doorWidth ?? 3.4;
  const doorH = opts.doorHeight ?? 3.3;

  const tileWallNormal = track(createTileWallNormalTexture(maxAnisotropy, 3, 2));
  const wallMat = track(
    opts.muralWall
      ? new THREE.MeshStandardMaterial({
          map: track(createHaomeiliMuralTexture('#fef3c7', maxAnisotropy)),
          roughness: 0.85,
          envMapIntensity: 0.2,
        })
      : new THREE.MeshStandardMaterial({
          map: track(createTaiwanWallTileTexture(opts.wallColor, maxAnisotropy, 3, 2)),
          normalMap: tileWallNormal,
          normalScale: new THREE.Vector2(0.45, 0.45),
          roughness: 0.8,
          metalness: 0.02,
          envMapIntensity: 0.24,
        })
  );

  const trimMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.55,
      metalness: 0.32,
      envMapIntensity: 0.38,
    })
  );

  const glassMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x7dd3fc,
      roughness: 0.12,
      metalness: 0.05,
      transparent: true,
      opacity: isSoftwareGl ? 0.55 : 0.45,
      clearcoat: 0.7,
      envMapIntensity: 0.75,
    })
  );

  // Floor inside building
  let floorTex: THREE.Texture | null = null;
  let floorNormal: THREE.Texture | null = null;
  if (opts.floorType === 'tile') {
    floorTex = track(createTileFloorTexture('#e2e8f0', '#cbd5e1', maxAnisotropy, 4));
    floorNormal = track(createPaverNormalTexture(maxAnisotropy, 4, 4));
  } else if (opts.floorType === 'wood') {
    floorTex = track(createWoodFloorTexture(maxAnisotropy, 3));
    floorNormal = track(createWoodNormalTexture(maxAnisotropy, 3, 6));
  } else if (opts.floorType === 'terrazzo') {
    floorTex = track(createTileFloorTexture('#f5d0a9', '#e5b88b', maxAnisotropy, 5));
    floorNormal = track(createPaverNormalTexture(maxAnisotropy, 5, 5));
  } else {
    floorTex = track(createPlazaPaverTexture(maxAnisotropy, 4, 4));
    floorNormal = track(createPaverNormalTexture(maxAnisotropy, 4, 4));
  }
  const floorMat = track(
    new THREE.MeshStandardMaterial({
      map: floorTex,
      normalMap: floorNormal,
      normalScale: new THREE.Vector2(0.32, 0.32),
      color: opts.floorType === 'concrete' ? 0x94a3b8 : 0xffffff,
      roughness: opts.floorType === 'wood' ? 0.72 : 0.65,
      metalness: 0.0,
      envMapIntensity: 0.25,
    })
  );
  const floorMesh = new THREE.Mesh(
    track(new THREE.BoxGeometry(opts.w - 0.1, 0.12, opts.d - 0.1)),
    floorMat
  );
  floorMesh.position.y = 0.06;
  floorMesh.receiveShadow = true;
  group.add(floorMesh);

  // Build 4 Exterior Walls with real doorway openings
  const sides: DoorSide[] = ['north', 'south', 'east', 'west'];
  sides.forEach((side) => {
    const isEW = side === 'north' || side === 'south';
    const len = isEW ? opts.w : opts.d;
    const off = (isEW ? opts.d : opts.w) / 2 - wallThick / 2;
    const hasDoor = side === opts.doorSide || side === opts.backDoorSide;
    addWallWithOptionalDoor(
      group,
      ctx,
      opts.x,
      opts.z,
      side,
      len,
      opts.wallH,
      wallThick,
      off,
      hasDoor,
      doorW,
      doorH,
      wallMat,
      trimMat,
      glassMat
    );
  });

  // Interior warm ceiling light strips
  const ceilingLightMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xfffbeb,
      emissive: 0xfde68a,
      emissiveIntensity: 1.35,
      roughness: 0.3,
    })
  );
  const strip = new THREE.Mesh(
    track(new THREE.BoxGeometry(opts.w * 0.45, 0.12, opts.d * 0.24)),
    ceilingLightMat
  );
  strip.position.y = opts.wallH - 0.15;
  group.add(strip);

  // Upper Floors for multi-story Taiwanese shophouses (透天厝)
  let roofBaseY = opts.wallH;
  if (opts.upperFloors && opts.upperFloors > 0) {
    const upperH = opts.upperFloors * 3.5;
    const facadeTex = track(
      createBuildingFacadeTexture(opts.facadeColorHex ?? '#e2e8f0', '#fde68a', true, maxAnisotropy)
    );
    const upperMat = track(
      new THREE.MeshStandardMaterial({
        map: facadeTex,
        normalMap: tileWallNormal,
        normalScale: new THREE.Vector2(0.35, 0.35),
        roughness: 0.84,
        metalness: 0.0,
        envMapIntensity: 0.2,
        emissive: 0xfef08a,
        emissiveMap: facadeTex,
        emissiveIntensity: 0.08,
      })
    );
    facadeMaterials.push(upperMat);

    const upperBox = new THREE.Mesh(
      track(new THREE.BoxGeometry(opts.w, upperH, opts.d)),
      upperMat
    );
    upperBox.position.y = opts.wallH + upperH / 2;
    upperBox.castShadow = true;
    upperBox.receiveShadow = true;
    group.add(upperBox);

    // 2nd Floor Balcony + Railing on door side
    const isEW = opts.doorSide === 'north' || opts.doorSide === 'south';
    const dir = opts.doorSide === 'south' || opts.doorSide === 'east' ? 1 : -1;
    const balW = isEW ? opts.w * 0.72 : 1.4;
    const balD = isEW ? 1.4 : opts.d * 0.72;
    const balSlab = new THREE.Mesh(track(new THREE.BoxGeometry(balW, 0.2, balD)), trimMat);
    balSlab.position.set(
      isEW ? 0 : dir * (opts.w / 2 + 0.7),
      opts.wallH + 0.2,
      isEW ? dir * (opts.d / 2 + 0.7) : 0
    );
    balSlab.castShadow = true;
    group.add(balSlab);

    const rail = new THREE.Mesh(
      track(new THREE.BoxGeometry(isEW ? balW : 0.12, 0.9, isEW ? 0.12 : balD)),
      trimMat
    );
    rail.position.set(
      isEW ? 0 : dir * (opts.w / 2 + 1.32),
      opts.wallH + 0.72,
      isEW ? dir * (opts.d / 2 + 1.32) : 0
    );
    group.add(rail);

    // Exterior AC units
    const acMat = track(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.6 }));
    const ac = new THREE.Mesh(track(new THREE.BoxGeometry(0.9, 0.65, 0.45)), acMat);
    ac.position.set(isEW ? opts.w * 0.36 : dir * (opts.w / 2 + 0.25), opts.wallH + 1.5, isEW ? dir * (opts.d / 2 + 0.25) : opts.d * 0.36);
    group.add(ac);

    roofBaseY += upperH;
  }

  // Taiwanese 騎樓 (Arcade Colonnade) in front of door side
  if (opts.hasArcade) {
    const isEW = opts.doorSide === 'north' || opts.doorSide === 'south';
    const dir = opts.doorSide === 'south' || opts.doorSide === 'east' ? 1 : -1;
    const canopyMat = track(new THREE.MeshStandardMaterial({ color: opts.roofColor, roughness: 0.72 }));
    const canopy = new THREE.Mesh(
      track(new THREE.BoxGeometry(isEW ? opts.w + 0.6 : 2.8, 0.28, isEW ? 2.8 : opts.d + 0.6)),
      canopyMat
    );
    canopy.position.set(
      isEW ? 0 : dir * (opts.w / 2 + 1.3),
      Math.min(opts.wallH, 3.8),
      isEW ? dir * (opts.d / 2 + 1.3) : 0
    );
    canopy.castShadow = true;
    group.add(canopy);

    const pillarGeo = track(new THREE.CylinderGeometry(0.2, 0.22, Math.min(opts.wallH, 3.8), 10));
    [-1, 1].forEach((sideSign) => {
      const p = new THREE.Mesh(pillarGeo, wallMat);
      const px = isEW ? sideSign * (opts.w / 2 - 0.6) : dir * (opts.w / 2 + 2.3);
      const pz = isEW ? dir * (opts.d / 2 + 2.3) : sideSign * (opts.d / 2 - 0.6);
      p.position.set(px, Math.min(opts.wallH, 3.8) / 2, pz);
      p.castShadow = true;
      group.add(p);
    });
  }

  // Textured Architectural Roof Materials
  const roofTex =
    opts.roofStyle === 'temple' || opts.roofStyle === 'gable'
      ? track(createTempleRoofTexture(opts.roofColor, maxAnisotropy))
      : opts.roofStyle === 'arch' || opts.roofStyle === 'hangar'
        ? track(createCorrugatedMetalTexture(opts.roofColor, maxAnisotropy, 8, 5))
        : null;
  const roofNormal =
    opts.roofStyle === 'temple' || opts.roofStyle === 'gable'
      ? track(createRoofTileNormalTexture(maxAnisotropy))
      : opts.roofStyle === 'arch' || opts.roofStyle === 'hangar'
        ? track(createCorrugatedNormalTexture(maxAnisotropy, 8, 5))
        : null;
  const roofMat = track(
    new THREE.MeshStandardMaterial({
      map: roofTex,
      normalMap: roofNormal,
      normalScale: new THREE.Vector2(0.55, 0.55),
      color: roofTex ? 0xffffff : opts.roofColor,
      roughness: opts.roofStyle === 'arch' || opts.roofStyle === 'hangar' ? 0.44 : 0.56,
      metalness: opts.roofStyle === 'arch' || opts.roofStyle === 'hangar' ? 0.45 : 0.18,
      envMapIntensity: 0.46,
    })
  );

  if (opts.roofStyle === 'arch') {
    const archR = opts.w * 0.54;
    const roof = new THREE.Mesh(
      track(new THREE.CylinderGeometry(archR, archR, opts.d + 1.6, 16, 1, false, 0, Math.PI)),
      roofMat
    );
    roof.rotation.z = Math.PI / 2;
    roof.rotation.y = Math.PI / 2;
    roof.scale.set(1, 0.36, 1);
    roof.position.y = roofBaseY - 0.1;
    roof.castShadow = true;
    group.add(roof);
  } else if (opts.roofStyle === 'temple') {
    // Multi-tiered Minnan temple curved eaves
    const lowerRoof = new THREE.Mesh(track(new THREE.ConeGeometry(Math.max(opts.w, opts.d) * 0.82, 2.8, 4)), roofMat);
    lowerRoof.rotation.y = Math.PI / 4;
    lowerRoof.position.y = roofBaseY + 1.3;
    lowerRoof.castShadow = true;
    const upperRoof = new THREE.Mesh(track(new THREE.ConeGeometry(Math.max(opts.w, opts.d) * 0.56, 2.5, 4)), roofMat);
    upperRoof.rotation.y = Math.PI / 4;
    upperRoof.position.y = roofBaseY + 3.4;
    upperRoof.castShadow = true;
    group.add(lowerRoof, upperRoof);
  } else if (opts.roofStyle === 'gable' || opts.roofStyle === 'hangar') {
    const gableShape = new THREE.Shape();
    const hw = opts.w / 2 + 0.7;
    const peak = opts.roofStyle === 'hangar' ? 2.1 : 2.6;
    gableShape.moveTo(-hw, 0);
    gableShape.lineTo(hw, 0);
    gableShape.lineTo(0, peak);
    gableShape.closePath();
    const gableGeo = track(
      new THREE.ExtrudeGeometry(gableShape, { depth: opts.d + 1.4, bevelEnabled: false })
    );
    gableGeo.translate(0, 0, -(opts.d + 1.4) / 2);
    const gableMesh = new THREE.Mesh(gableGeo, roofMat);
    gableMesh.position.y = roofBaseY - 0.05;
    gableMesh.castShadow = true;
    group.add(gableMesh);
  } else {
    // Taiwanese flat shophouse parapet + stainless steel rooftop water tower (不鏽鋼水塔)
    const parapet = new THREE.Mesh(track(new THREE.BoxGeometry(opts.w + 0.5, 0.65, opts.d + 0.5)), trimMat);
    parapet.position.y = roofBaseY + 0.32;
    group.add(parapet);

    const steelMat = track(new THREE.MeshStandardMaterial({ color: 0xdbe2ea, roughness: 0.25, metalness: 0.85, envMapIntensity: 0.75 }));
    const tank = new THREE.Mesh(track(new THREE.CylinderGeometry(0.95, 0.95, 2.1, 14)), steelMat);
    tank.position.set(opts.w * 0.22, roofBaseY + 2.0, -opts.d * 0.22);
    tank.castShadow = true;
    const tankCap = new THREE.Mesh(track(new THREE.ConeGeometry(1.0, 0.55, 14)), steelMat);
    tankCap.position.set(opts.w * 0.22, roofBaseY + 3.3, -opts.d * 0.22);
    group.add(tank, tankCap);
  }

  // Signboard above entrance
  if (opts.sign) {
    const [sTitle, sSub, sBg] = opts.sign;
    const sTex = track(createSignboardTexture(sTitle, sSub, sBg, '#ffffff', '#fde047', maxAnisotropy));
    const sMat = track(
      new THREE.MeshStandardMaterial({
        map: sTex,
        emissiveMap: sTex,
        emissive: 0xffffff,
        emissiveIntensity: 0.42,
      })
    );
    signEmissiveMats.push(sMat);

    const isEW = opts.doorSide === 'north' || opts.doorSide === 'south';
    const dir = opts.doorSide === 'south' || opts.doorSide === 'east' ? 1 : -1;
    const signW = Math.min(10, (isEW ? opts.w : opts.d) * 0.65);
    const signMesh = new THREE.Mesh(
      track(new THREE.BoxGeometry(isEW ? signW : 0.32, 2.0, isEW ? 0.32 : signW)),
      sMat
    );
    signMesh.position.set(
      isEW ? 0 : dir * (opts.w / 2 + (opts.hasArcade ? 2.5 : 0.35)),
      Math.min(opts.wallH + 0.5, 4.9),
      isEW ? dir * (opts.d / 2 + (opts.hasArcade ? 2.5 : 0.35)) : 0
    );
    group.add(signMesh);
  }

  scene.add(group);

  // Register Interior Zone for indoor camera & lighting
  interiorZones.push({
    id: opts.id,
    name: opts.name,
    minX: opts.x - opts.w / 2 + 0.3,
    maxX: opts.x + opts.w / 2 - 0.3,
    minZ: opts.z - opts.d / 2 + 0.3,
    maxZ: opts.z + opts.d / 2 - 0.3,
    ceilingY: opts.wallH,
  });

  // Add Roof Collider above wallH so nothing drops through roof from above
  colliders.push({
    minX: opts.x - opts.w / 2,
    maxX: opts.x + opts.w / 2,
    minZ: opts.z - opts.d / 2,
    maxZ: opts.z + opts.d / 2,
    minY: opts.wallH - 0.2,
    maxY: roofBaseY + 3.0,
  });

  return group;
}

export function addInteriorAction(
  ctx: BuildingBuildContext,
  id: string,
  x: number,
  z: number,
  prompt: string,
  actionType: InteriorActionZone['actionType'],
  color: number
): void {
  const ringMesh = new THREE.Mesh(
    ctx.track(new THREE.RingGeometry(1.1, 1.5, 24)),
    ctx.track(new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }))
  );
  ringMesh.rotation.x = -Math.PI / 2;
  ringMesh.position.set(x, 0.14, z);
  ctx.scene.add(ringMesh);
  ctx.interiorActions.push({ id, x, z, radius: 2.6, prompt, actionType, ringMesh });
}

export function populateFishMarketInterior(ctx: BuildingBuildContext, cx: number, cz: number): void {
  const { track, colliders, scene, streetLampGlowMats } = ctx;
  const counterMat = track(new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.6 }));
  const iceMat = track(new THREE.MeshStandardMaterial({ color: 0xe0f2fe, roughness: 0.25 }));
  const stoolMat = track(new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.65 }));
  const fishMat = track(new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.55, roughness: 0.3 }));
  const basketMat = track(new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.72 }));
  const bulbMat = track(new THREE.MeshStandardMaterial({ color: 0xfffbeb, emissive: 0xf59e0b, emissiveIntensity: 1.4 }));
  streetLampGlowMats.push(bulbMat);

  // Two rows of seafood stalls along North & South inside Fish Market + fresh catch trays & hanging bulbs
  [-7.5, 7.5].forEach((dz) => {
    const stall = new THREE.Mesh(track(new THREE.BoxGeometry(16, 1.1, 2.4)), counterMat);
    stall.position.set(cx, 0.55, cz + dz);
    stall.castShadow = true;
    scene.add(stall);

    const iceTray = new THREE.Mesh(track(new THREE.BoxGeometry(14.5, 0.25, 1.8)), iceMat);
    iceTray.position.set(cx, 1.2, cz + dz);
    scene.add(iceTray);

    // Silver fish, shellfish baskets & warm hanging market lamps
    for (let dx = -5.5; dx <= 5.5; dx += 2.75) {
      const fish = new THREE.Mesh(track(new THREE.BoxGeometry(1.1, 0.18, 0.45)), fishMat);
      fish.position.set(cx + dx, 1.38, cz + dz - 0.2);
      const basket = new THREE.Mesh(track(new THREE.CylinderGeometry(0.45, 0.36, 0.38, 10)), basketMat);
      basket.position.set(cx + dx + 0.65, 1.48, cz + dz + 0.28);
      const lamp = new THREE.Mesh(track(new THREE.SphereGeometry(0.22, 8, 8)), bulbMat);
      lamp.position.set(cx + dx, 3.65, cz + dz);
      scene.add(fish, basket, lamp);
    }

    colliders.push({
      minX: cx - 8,
      maxX: cx + 8,
      minZ: cz + dz - 1.2,
      maxZ: cz + dz + 1.2,
      maxY: 1.5,
    });
  });

  // Central seafood dining tables + red Taiwanese plastic stools + oyster plates
  [-4, 4].forEach((dx) => {
    const table = new THREE.Mesh(track(new THREE.CylinderGeometry(1.1, 1.1, 0.85, 16)), iceMat);
    table.position.set(cx + dx, 0.425, cz);
    const plate = new THREE.Mesh(track(new THREE.CylinderGeometry(0.42, 0.35, 0.12, 12)), basketMat);
    plate.position.set(cx + dx, 0.9, cz);
    scene.add(table, plate);
    colliders.push({ minX: cx + dx - 1.1, maxX: cx + dx + 1.1, minZ: cz - 1.1, maxZ: cz + 1.1, maxY: 1.1 });

    [-1.5, 1.5].forEach((sz) => {
      const stool = new THREE.Mesh(track(new THREE.CylinderGeometry(0.28, 0.34, 0.46, 10)), stoolMat);
      stool.position.set(cx + dx, 0.23, cz + sz);
      scene.add(stool);
    });
  });

  addInteriorAction(
    ctx,
    'market_oyster_feast',
    cx + 10,
    cz,
    '按 E 享用布袋現烤鮮蚵大餐 ($80 回復滿血)',
    'oyster_heal',
    0x06b6d4
  );
}

export function populateTempleInterior(
  ctx: BuildingBuildContext,
  cx: number,
  cz: number,
  zoneId = 'temple_pray_zone',
  templeName = '嘉應廟媽祖'
): void {
  const { track, colliders, scene, maxAnisotropy, signEmissiveMats } = ctx;
  const goldMat = track(new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.35, metalness: 0.65 }));
  const redWoodMat = track(new THREE.MeshStandardMaterial({ color: 0x7f1d1d, roughness: 0.62 }));
  const emberMat = track(new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf97316, emissiveIntensity: 1.8 }));
  const lanternTex = track(createTempleLanternTexture(maxAnisotropy));
  const lanternMat = track(
    new THREE.MeshStandardMaterial({
      map: lanternTex,
      emissiveMap: lanternTex,
      emissive: 0xef4444,
      emissiveIntensity: 0.85,
      roughness: 0.45,
    })
  );
  signEmissiveMats.push(lanternMat);

  // Carved Red Temple Pillars with stone plinths
  [[-5.2, -3.2], [5.2, -3.2], [-5.2, 2.2], [5.2, 2.2]].forEach(([px, pz]) => {
    const plinth = new THREE.Mesh(track(new THREE.CylinderGeometry(0.42, 0.46, 0.45, 12)), goldMat);
    plinth.position.set(cx + px, 0.22, cz + pz);
    const col = new THREE.Mesh(track(new THREE.CylinderGeometry(0.28, 0.3, 5.2, 12)), redWoodMat);
    col.position.set(cx + px, 2.8, cz + pz);
    scene.add(plinth, col);
    colliders.push({ minX: cx + px - 0.4, maxX: cx + px + 0.4, minZ: cz + pz - 0.4, maxZ: cz + pz + 0.4, maxY: 5.5 });
  });

  // Hanging Red Temple Lanterns
  [[-3.2, -2.5], [3.2, -2.5], [-3.2, 2.6], [3.2, 2.6]].forEach(([lx, lz]) => {
    const lantern = new THREE.Mesh(track(new THREE.SphereGeometry(0.45, 12, 10)), lanternMat);
    lantern.scale.set(1, 1.25, 1);
    lantern.position.set(cx + lx, 4.35, cz + lz);
    scene.add(lantern);
  });

  // Grand Altar Table (神桌) + Offering bowls at North of temple
  const altar = new THREE.Mesh(track(new THREE.BoxGeometry(7.2, 1.5, 2.2)), redWoodMat);
  altar.position.set(cx, 0.75, cz - 4.4);
  scene.add(altar);

  const shrine = new THREE.Mesh(track(new THREE.BoxGeometry(4.2, 2.8, 1.2)), goldMat);
  shrine.position.set(cx, 2.4, cz - 5.0);
  scene.add(shrine);

  [-2.2, 0, 2.2].forEach((ox) => {
    const bowl = new THREE.Mesh(track(new THREE.CylinderGeometry(0.28, 0.18, 0.25, 10)), goldMat);
    bowl.position.set(cx + ox, 1.62, cz - 3.9);
    scene.add(bowl);
  });

  // Incense Burner (香爐)
  const censer = new THREE.Mesh(track(new THREE.CylinderGeometry(0.65, 0.5, 1.1, 14)), goldMat);
  censer.position.set(cx, 0.55, cz - 1.2);
  scene.add(censer);
  const embers = new THREE.Mesh(track(new THREE.CylinderGeometry(0.48, 0.48, 0.15, 12)), emberMat);
  embers.position.set(cx, 1.12, cz - 1.2);
  scene.add(embers);

  // Red kneeling cushions
  [-1.8, 1.8].forEach((kx) => {
    const cushion = new THREE.Mesh(track(new THREE.BoxGeometry(1.1, 0.16, 0.9)), redWoodMat);
    cushion.position.set(cx + kx, 0.16, cz + 0.8);
    scene.add(cushion);
  });

  colliders.push({ minX: cx - 3.6, maxX: cx + 3.6, minZ: cz - 5.5, maxZ: cz - 3.3, maxY: 3.5 });
  colliders.push({ minX: cx - 0.7, maxX: cx + 0.7, minZ: cz - 1.9, maxZ: cz - 0.5, maxY: 1.5 });

  addInteriorAction(
    ctx,
    zoneId,
    cx,
    cz + 1.5,
    `按 E 向${templeName}祈福 (護甲 +50 · 通緝 -1★)`,
    'temple_pray',
    0xf59e0b
  );
}

export function populateStore711Interior(ctx: BuildingBuildContext, cx: number, cz: number): void {
  const { track, colliders, scene } = ctx;
  const counterMat = track(new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.55 }));
  const orangeStripeMat = track(new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.5 }));
  const shelfMat = track(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.6 }));
  const coffeeMat = track(new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.55, roughness: 0.35 }));
  const coolerGlow = track(new THREE.MeshStandardMaterial({ color: 0xe0f2fe, emissive: 0x38bdf8, emissiveIntensity: 0.7 }));

  // Refrigerated drink wall along East wall
  const cooler = new THREE.Mesh(track(new THREE.BoxGeometry(1.4, 2.8, 11)), coolerGlow);
  cooler.position.set(cx + 6.5, 1.4, cz);
  scene.add(cooler);
  colliders.push({ minX: cx + 5.8, maxX: cx + 7.2, minZ: cz - 5.5, maxZ: cz + 5.5, maxY: 3 });

  // Snack aisles with orange convenience stripe trim
  [-1.8, 2.2].forEach((sz) => {
    const aisle = new THREE.Mesh(track(new THREE.BoxGeometry(5.5, 1.7, 1.1)), shelfMat);
    aisle.position.set(cx - 0.5, 0.85, cz + sz);
    const trim = new THREE.Mesh(track(new THREE.BoxGeometry(5.55, 0.16, 1.14)), orangeStripeMat);
    trim.position.set(cx - 0.5, 1.65, cz + sz);
    scene.add(aisle, trim);
    colliders.push({ minX: cx - 3.25, maxX: cx + 2.25, minZ: cz + sz - 0.55, maxZ: cz + sz + 0.55, maxY: 2 });
  });

  // Checkout counter + City Cafe espresso machine & Slurpee kiosk
  const checkout = new THREE.Mesh(track(new THREE.BoxGeometry(1.8, 1.1, 4.8)), counterMat);
  checkout.position.set(cx - 5.4, 0.55, cz - 2.5);
  const coffeeMaker = new THREE.Mesh(track(new THREE.BoxGeometry(0.75, 0.8, 1.1)), coffeeMat);
  coffeeMaker.position.set(cx - 5.4, 1.5, cz - 3.8);
  const atm = new THREE.Mesh(track(new THREE.BoxGeometry(0.9, 1.9, 0.9)), counterMat);
  atm.position.set(cx - 5.6, 0.95, cz + 4.4);
  scene.add(checkout, coffeeMaker, atm);
  colliders.push({ minX: cx - 6.3, maxX: cx - 4.5, minZ: cz - 4.9, maxZ: cz - 0.1, maxY: 1.5 });
  colliders.push({ minX: cx - 6.1, maxX: cx - 5.1, minZ: cz + 3.9, maxZ: cz + 4.9, maxY: 2.0 });

  addInteriorAction(
    ctx,
    '711_heal_zone',
    cx - 3.0,
    cz - 2.5,
    '按 E 購買咖啡與關東煮 ($50 回復滿血與滿氮氣)',
    'store_heal',
    0x22c55e
  );
}

export function populatePoliceInterior(ctx: BuildingBuildContext, cx: number, cz: number): void {
  const { track, colliders, scene } = ctx;
  const deskMat = track(new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.6 }));
  const steelMat = track(new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.35, metalness: 0.85 }));
  const screenMat = track(new THREE.MeshStandardMaterial({ color: 0x0f172a, emissive: 0x38bdf8, emissiveIntensity: 0.85 }));

  const reception = new THREE.Mesh(track(new THREE.BoxGeometry(2.0, 1.2, 8.0)), deskMat);
  reception.position.set(cx + 2.5, 0.6, cz);
  scene.add(reception);
  colliders.push({ minX: cx + 1.5, maxX: cx + 3.5, minZ: cz - 4.0, maxZ: cz + 4.0, maxY: 1.5 });

  // Dual dispatch monitors & filing cabinet
  [-1.8, 1.8].forEach((mz) => {
    const mon = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 0.55, 0.9)), screenMat);
    mon.position.set(cx + 2.5, 1.55, cz + mz);
    scene.add(mon);
  });
  const patrolBoard = new THREE.Mesh(track(new THREE.BoxGeometry(4.8, 1.8, 0.15)), screenMat);
  patrolBoard.position.set(cx - 2.5, 2.5, cz - 8.4);
  scene.add(patrolBoard);

  // Holding cell bars at back
  for (let bz = -5; bz <= 5; bz += 1.2) {
    const bar = new THREE.Mesh(track(new THREE.CylinderGeometry(0.06, 0.06, 4.2, 6)), steelMat);
    bar.position.set(cx + 6.5, 2.1, cz + bz);
    scene.add(bar);
  }
  colliders.push({ minX: cx + 6.2, maxX: cx + 6.8, minZ: cz - 5.2, maxZ: cz + 5.2, maxY: 4.5 });

  addInteriorAction(
    ctx,
    'police_armor_zone',
    cx + 4.8,
    cz + 4.5,
    '按 E 領取警局防彈背心 (護甲補滿至 100)',
    'police_armor',
    0x3b82f6
  );
}

export function populateGarageInterior(ctx: BuildingBuildContext, cx: number, cz: number): void {
  const { track, colliders, scene } = ctx;
  const redSteel = track(new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45, metalness: 0.6 }));
  const blueSteel = track(new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.5, metalness: 0.45 }));
  const tireMat = track(new THREE.MeshStandardMaterial({ color: 0x181b20, roughness: 0.88 }));

  // Hydraulic lift posts (open in the center so cars drive right between them!)
  [-4.2, 4.2].forEach((dz) => {
    const post = new THREE.Mesh(track(new THREE.BoxGeometry(0.6, 3.8, 0.6)), redSteel);
    post.position.set(cx + 1.5, 1.9, cz + dz);
    scene.add(post);
    colliders.push({ minX: cx + 1.2, maxX: cx + 1.8, minZ: cz + dz - 0.3, maxZ: cz + dz + 0.3, maxY: 4 });
  });

  // Tire stacks, air compressor & tool cabinet in back
  for (let i = 0; i < 3; i++) {
    const tire = new THREE.Mesh(track(new THREE.TorusGeometry(0.45, 0.18, 8, 16)), tireMat);
    tire.rotation.x = Math.PI / 2;
    tire.position.set(cx + 7.2, 0.2 + i * 0.36, cz - 5.2);
    scene.add(tire);
  }
  const compressor = new THREE.Mesh(track(new THREE.CylinderGeometry(0.42, 0.42, 1.4, 12)), blueSteel);
  compressor.rotation.z = Math.PI / 2;
  compressor.position.set(cx + 7.2, 0.55, cz - 3.2);
  const bench = new THREE.Mesh(track(new THREE.BoxGeometry(1.6, 1.1, 6.0)), redSteel);
  bench.position.set(cx + 7.5, 0.55, cz + 2.0);
  scene.add(compressor, bench);
  colliders.push({ minX: cx + 6.7, maxX: cx + 8.3, minZ: cz - 1.0, maxZ: cz + 5.0, maxY: 1.5 });
}

export function populateCottageInterior(ctx: BuildingBuildContext, cx: number, cz: number, withSaltMode = false): void {
  const { track, colliders, scene } = ctx;
  const woodMat = track(new THREE.MeshStandardMaterial({ color: 0x7c4a2d, roughness: 0.78 }));
  const sofaMat = track(new THREE.MeshStandardMaterial({ color: withSaltMode ? 0xe2e8f0 : 0x0ea5e9, roughness: 0.8 }));
  const rugMat = track(new THREE.MeshStandardMaterial({ color: withSaltMode ? 0xbae6fd : 0xfde68a, roughness: 0.92 }));
  const ceramicMat = track(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 }));

  const rug = new THREE.Mesh(track(new THREE.BoxGeometry(4.0, 0.04, 3.0)), rugMat);
  rug.position.set(cx, 0.13, cz - 0.3);
  const table = new THREE.Mesh(track(new THREE.BoxGeometry(2.4, 0.78, 1.6)), woodMat);
  table.position.set(cx, 0.39, cz);
  const teaTray = new THREE.Mesh(track(new THREE.CylinderGeometry(0.35, 0.35, 0.14, 10)), ceramicMat);
  teaTray.position.set(cx, 0.85, cz);
  scene.add(rug, table, teaTray);
  colliders.push({ minX: cx - 1.2, maxX: cx + 1.2, minZ: cz - 0.8, maxZ: cz + 0.8, maxY: 1.1 });

  const sofa = new THREE.Mesh(track(new THREE.BoxGeometry(3.2, 0.9, 1.2)), sofaMat);
  sofa.position.set(cx, 0.45, cz - 3.2);
  scene.add(sofa);
  colliders.push({ minX: cx - 1.6, maxX: cx + 1.6, minZ: cz - 3.8, maxZ: cz - 2.6, maxY: 1.2 });

  if (withSaltMode) {
    const saltBagMat = track(new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.85 }));
    [-4.5, -3.5].forEach((sx) => {
      const bag = new THREE.Mesh(track(new THREE.BoxGeometry(0.85, 0.55, 1.1)), saltBagMat);
      bag.position.set(cx + sx, 0.38, cz - 2.8);
      scene.add(bag);
    });
    addInteriorAction(
      ctx,
      'salt_hall_info',
      cx,
      cz + 2.0,
      '按 E 參觀洲南鹽場製鹽體驗 (獲得觀光獎勵 $250)',
      'salt_info',
      0xfbbf24
    );
  }
}

export interface TownHouseAssetCache {
  wallMats: THREE.MeshStandardMaterial[];
  upperFacadeMats: THREE.MeshStandardMaterial[];
  roofMats: THREE.MeshStandardMaterial[];
  shedWallMat: THREE.MeshStandardMaterial;
  shedRoofMat: THREE.MeshStandardMaterial;
  floorTileMat: THREE.MeshStandardMaterial;
  floorWoodMat: THREE.MeshStandardMaterial;
  trimMat: THREE.MeshStandardMaterial;
  glassMat: THREE.MeshPhysicalMaterial;
  canopyMat: THREE.MeshStandardMaterial;
  parapetMat: THREE.MeshStandardMaterial;
  tankMat: THREE.MeshStandardMaterial;
  acMat: THREE.MeshStandardMaterial;
  ceilingLightMat: THREE.MeshStandardMaterial;
  woodMat: THREE.MeshStandardMaterial;
  sofaMatA: THREE.MeshStandardMaterial;
  sofaMatB: THREE.MeshStandardMaterial;
  rugMat: THREE.MeshStandardMaterial;
  ceramicMat: THREE.MeshStandardMaterial;
  tvMat: THREE.MeshStandardMaterial;
  unitBoxGeo: THREE.BoxGeometry;
  tankGeo: THREE.CylinderGeometry;
  teaGeo: THREE.CylinderGeometry;
}

export function createTownHouseAssetCache(
  ctx: BuildingBuildContext,
  styles: Array<{ wall: number; facade: string; roof: number }>,
  upperFacadeMats: THREE.MeshStandardMaterial[],
  wallMats: THREE.MeshStandardMaterial[],
  roofMats: THREE.MeshStandardMaterial[],
  shedWallMat: THREE.MeshStandardMaterial,
  shedRoofMat: THREE.MeshStandardMaterial,
  parapetMat: THREE.MeshStandardMaterial,
  canopyMat: THREE.MeshStandardMaterial,
  acMat: THREE.MeshStandardMaterial,
  tankMat: THREE.MeshStandardMaterial
): TownHouseAssetCache {
  const { track, maxAnisotropy, isSoftwareGl } = ctx;

  const tileFloorTex = track(createTileFloorTexture('#e2e8f0', '#cbd5e1', maxAnisotropy, 3));
  const woodFloorTex = track(createWoodFloorTexture(maxAnisotropy, 3));
  const paverNorm = track(createPaverNormalTexture(maxAnisotropy, 3, 3));
  const woodNorm = track(createWoodNormalTexture(maxAnisotropy, 3, 5));

  return {
    wallMats,
    upperFacadeMats,
    roofMats,
    shedWallMat,
    shedRoofMat,
    floorTileMat: track(
      new THREE.MeshStandardMaterial({
        map: tileFloorTex,
        normalMap: paverNorm,
        normalScale: new THREE.Vector2(0.28, 0.28),
        roughness: 0.68,
        envMapIntensity: 0.22,
      })
    ),
    floorWoodMat: track(
      new THREE.MeshStandardMaterial({
        map: woodFloorTex,
        normalMap: woodNorm,
        normalScale: new THREE.Vector2(0.3, 0.3),
        roughness: 0.74,
        envMapIntensity: 0.2,
      })
    ),
    trimMat: track(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55, metalness: 0.3 })),
    glassMat: track(
      new THREE.MeshPhysicalMaterial({
        color: 0x7dd3fc,
        roughness: 0.14,
        transparent: true,
        opacity: isSoftwareGl ? 0.56 : 0.42,
        envMapIntensity: 0.7,
      })
    ),
    canopyMat,
    parapetMat,
    tankMat,
    acMat,
    ceilingLightMat: track(
      new THREE.MeshStandardMaterial({
        color: 0xfffbeb,
        emissive: 0xfde68a,
        emissiveIntensity: 1.15,
        roughness: 0.35,
      })
    ),
    woodMat: track(new THREE.MeshStandardMaterial({ color: 0x7c4a2d, roughness: 0.78 })),
    sofaMatA: track(new THREE.MeshStandardMaterial({ color: 0x0369a1, roughness: 0.82 })),
    sofaMatB: track(new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.82 })),
    rugMat: track(new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.92 })),
    ceramicMat: track(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 })),
    tvMat: track(new THREE.MeshStandardMaterial({ color: 0x0f172a, emissive: 0x1e293b, emissiveIntensity: 0.6 })),
    unitBoxGeo: track(new THREE.BoxGeometry(1, 1, 1)),
    tankGeo: track(new THREE.CylinderGeometry(0.65, 0.65, 1.38, 10)),
    teaGeo: track(new THREE.CylinderGeometry(0.32, 0.32, 0.12, 8)),
  };
}

export interface TownHouseOpts {
  id: string;
  name: string;
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  kind: 'shophouse' | 'gable' | 'shed' | 'townhouse' | 'sanheyuan' | 'apartment';
  doorSide: DoorSide;
  styleIdx: number;
  isMobileProfile: boolean;
  withRestAction?: boolean;
}

/**
 * Lightweight 60fps-optimized enterable Taiwanese town house using shared textures, materials & unit BoxGeometry.
 * Every town building has a real walk-in doorway facing the street, hollow furnished interior, ceiling lamp,
 * and automatic interior lighting/camera zone registration.
 */
export function buildEnterableTownHouse(
  ctx: BuildingBuildContext,
  cache: TownHouseAssetCache,
  opts: TownHouseOpts
): void {
  const { scene, colliders, interiorZones, track } = ctx;
  const { x, z, w, d, h, kind, doorSide, styleIdx, isMobileProfile } = opts;

  const group = new THREE.Group();
  group.position.set(x, 0, z);

  const wallH =
    kind === 'shophouse' || kind === 'apartment' || kind === 'townhouse'
      ? 3.8
      : kind === 'shed'
        ? Math.min(4.2, h)
        : 3.6;
  const wallThick = 0.36;
  const doorW = 3.0;
  const doorH = 2.95;

  const groundWallMat = kind === 'shed' ? cache.shedWallMat : cache.wallMats[styleIdx % cache.wallMats.length];
  const upperWallMat =
    kind === 'shophouse' || kind === 'apartment' || kind === 'townhouse'
      ? cache.upperFacadeMats[styleIdx % cache.upperFacadeMats.length]
      : cache.wallMats[styleIdx % cache.wallMats.length];
  const roofMat = kind === 'shed' ? cache.shedRoofMat : cache.roofMats[styleIdx % cache.roofMats.length];

  const addBox = (
    sx: number,
    sy: number,
    sz: number,
    px: number,
    py: number,
    pz: number,
    mat: THREE.Material,
    cast = false,
    receive = false
  ) => {
    const m = new THREE.Mesh(cache.unitBoxGeo, mat);
    m.scale.set(sx, sy, sz);
    m.position.set(px, py, pz);
    if (cast && !isMobileProfile) m.castShadow = true;
    if (receive) m.receiveShadow = true;
    group.add(m);
  };

  // Floor slab (interior tile or wood)
  addBox(
    w - 0.15,
    0.1,
    d - 0.15,
    0,
    0.05,
    0,
    kind === 'gable' ? cache.floorWoodMat : cache.floorTileMat,
    false,
    true
  );

  // Build 4 ground-floor walls (doorSide has real walk-in doorway + lintel)
  (['north', 'south', 'east', 'west'] as DoorSide[]).forEach((side) => {
    const isEW = side === 'north' || side === 'south';
    const sign = side === 'south' || side === 'east' ? 1 : -1;
    const len = isEW ? w : d;
    const off = (isEW ? d : w) / 2 - wallThick / 2;

    if (side === doorSide) {
      const sideLen = Math.max(0.7, (len - doorW) / 2);
      const along = doorW / 2 + sideLen / 2;
      [-along, along].forEach((aOff) => {
        const wx = isEW ? aOff : sign * off;
        const wz = isEW ? sign * off : aOff;
        const sx = isEW ? sideLen : wallThick;
        const sz = isEW ? wallThick : sideLen;
        addBox(sx, wallH, sz, wx, wallH / 2, wz, groundWallMat, false, true);
        colliders.push({
          minX: x + wx - sx / 2,
          maxX: x + wx + sx / 2,
          minZ: z + wz - sz / 2,
          maxZ: z + wz + sz / 2,
          minY: 0,
          maxY: wallH,
        });
      });

      // Doorway lintel above head height
      if (wallH > doorH) {
        const lH = wallH - doorH;
        const wx = isEW ? 0 : sign * off;
        const wz = isEW ? sign * off : 0;
        const sx = isEW ? doorW : wallThick;
        const sz = isEW ? wallThick : doorW;
        addBox(sx, lH, sz, wx, doorH + lH / 2, wz, groundWallMat, false, false);
        colliders.push({
          minX: x + wx - sx / 2,
          maxX: x + wx + sx / 2,
          minZ: z + wz - sz / 2,
          maxZ: z + wz + sz / 2,
          minY: doorH,
          maxY: wallH,
        });
      }

      // Door frame trim pillars & open glass transom highlight
      [-doorW / 2, doorW / 2].forEach((dp) => {
        const wx = isEW ? dp : sign * off;
        const wz = isEW ? sign * off : dp;
        addBox(0.16, doorH, wallThick + 0.08, wx, doorH / 2, wz, cache.trimMat);
      });
    } else {
      const wx = isEW ? 0 : sign * off;
      const wz = isEW ? sign * off : 0;
      const sx = isEW ? len : wallThick;
      const sz = isEW ? wallThick : len;
      addBox(sx, wallH, sz, wx, wallH / 2, wz, groundWallMat, false, true);
      colliders.push({
        minX: x + wx - sx / 2,
        maxX: x + wx + sx / 2,
        minZ: z + wz - sz / 2,
        maxZ: z + wz + sz / 2,
        minY: 0,
        maxY: wallH,
      });

      // Side/Back glass window pane
      if (len > 4.5) {
        addBox(
          isEW ? len * 0.45 : wallThick + 0.06,
          1.2,
          isEW ? wallThick + 0.06 : len * 0.45,
          wx,
          2.1,
          wz,
          cache.glassMat
        );
      }
    }
  });

  // Interior ceiling slab + warm ceiling LED strip
  addBox(w - 0.1, 0.16, d - 0.1, 0, wallH - 0.08, 0, cache.trimMat);
  addBox(w * 0.42, 0.1, d * 0.22, 0, wallH - 0.18, 0, cache.ceilingLightMat);

  // Furnished Taiwanese Interior (Rug, Dining Table + Tea Tray, Sofa opposite entrance, TV cabinet)
  const isEW = doorSide === 'north' || doorSide === 'south';
  const doorDir = doorSide === 'south' || doorSide === 'east' ? 1 : -1;
  // Place sofa/TV on opposite interior half from entrance so doorway stays wide open
  const oppOff = -doorDir * ((isEW ? d : w) * 0.26);
  const rugX = isEW ? 0 : oppOff * 0.35;
  const rugZ = isEW ? oppOff * 0.35 : 0;

  addBox(3.4, 0.03, 2.4, rugX, 0.11, rugZ, cache.rugMat);
  addBox(1.9, 0.74, 1.2, rugX, 0.37, rugZ, cache.woodMat);
  const teaMesh = new THREE.Mesh(cache.teaGeo, cache.ceramicMat);
  teaMesh.position.set(rugX, 0.8, rugZ);
  group.add(teaMesh);
  colliders.push({
    minX: x + rugX - 0.95,
    maxX: x + rugX + 0.95,
    minZ: z + rugZ - 0.6,
    maxZ: z + rugZ + 0.6,
    minY: 0,
    maxY: 1.0,
  });

  const sofaX = isEW ? 0 : oppOff;
  const sofaZ = isEW ? oppOff : 0;
  const sofaW = isEW ? Math.min(3.2, w * 0.35) : 1.05;
  const sofaD = isEW ? 1.05 : Math.min(3.2, d * 0.35);
  addBox(sofaW, 0.86, sofaD, sofaX, 0.43, sofaZ, styleIdx % 2 === 0 ? cache.sofaMatA : cache.sofaMatB);
  colliders.push({
    minX: x + sofaX - sofaW / 2,
    maxX: x + sofaX + sofaW / 2,
    minZ: z + sofaZ - sofaD / 2,
    maxZ: z + sofaZ + sofaD / 2,
    minY: 0,
    maxY: 1.1,
  });

  // Side wooden cabinet / TV counter along non-door flank wall
  const cabX = isEW ? -w * 0.34 : 0;
  const cabZ = isEW ? 0 : -d * 0.34;
  addBox(isEW ? 0.85 : 2.2, 0.9, isEW ? 2.2 : 0.85, cabX, 0.45, cabZ, cache.woodMat);
  addBox(isEW ? 0.18 : 1.4, 0.8, isEW ? 1.4 : 0.18, cabX, 1.3, cabZ, cache.tvMat);

  // Upper Floors & Roof
  let roofBaseY = wallH;
  if (kind === 'shophouse' || kind === 'townhouse' || kind === 'apartment') {
    const upperH = Math.max(3.5, h - wallH);
    addBox(w, upperH, d, 0, wallH + upperH / 2, 0, upperWallMat, true, true);

    // Street-front arcade canopy / 2nd-floor balcony ledge on doorSide
    addBox(
      isEW ? w + 0.4 : 1.5,
      0.24,
      isEW ? 1.5 : d + 0.4,
      isEW ? 0 : doorDir * (w / 2 + 0.65),
      wallH,
      isEW ? doorDir * (d / 2 + 0.65) : 0,
      cache.canopyMat
    );
    if (kind === 'apartment') {
      // Mid-tier balcony slab + stairwell penthouse on roof
      addBox(
        isEW ? w + 0.35 : 1.35,
        0.22,
        isEW ? 1.35 : d + 0.35,
        isEW ? 0 : doorDir * (w / 2 + 0.55),
        wallH + upperH * 0.5,
        isEW ? doorDir * (d / 2 + 0.55) : 0,
        cache.parapetMat
      );
      addBox(w * 0.32, 2.2, d * 0.32, -w * 0.2, wallH + upperH + 1.1, d * 0.16, groundWallMat);
    }

    const topY = wallH + upperH;
    addBox(w + 0.35, 0.55, d + 0.35, 0, topY + 0.25, 0, cache.parapetMat);
    const tank = new THREE.Mesh(cache.tankGeo, cache.tankMat);
    tank.position.set(w * 0.25, topY + 1.15, -d * 0.22);
    group.add(tank);
    addBox(
      isEW ? 0.8 : 0.4,
      0.55,
      isEW ? 0.4 : 0.8,
      isEW ? -w * 0.3 : doorDir * (w / 2 + 0.2),
      wallH + 1.6,
      isEW ? doorDir * (d / 2 + 0.2) : -d * 0.3,
      cache.acMat
    );
    roofBaseY = topY + (kind === 'apartment' ? 2.4 : 1.0);
  } else if (kind === 'shed') {
    addBox(w + 0.9, 0.55, d + 0.9, 0, wallH + 0.25, 0, roofMat, true, false);
    roofBaseY = wallH + 0.6;
  } else {
    const upperH = Math.max(2.6, h - wallH);
    addBox(w, upperH, d, 0, wallH + upperH / 2, 0, upperWallMat, true, true);
    const topY = wallH + upperH;

    // Pitched roof built via rotated sloped box leaves (zero per-house ExtrudeGeometry!)
    const hw = w / 2 + 0.55;
    const peak = 2.0;
    const slopeLen = Math.hypot(hw, peak);
    const slopeAng = Math.atan2(peak, hw);
    [-1, 1].forEach((s) => {
      const leaf = new THREE.Mesh(cache.unitBoxGeo, roofMat);
      leaf.scale.set(slopeLen, 0.22, d + 1.0);
      leaf.position.set(s * (hw / 2), topY + peak / 2 - 0.05, 0);
      leaf.rotation.z = -s * slopeAng;
      if (!isMobileProfile) leaf.castShadow = true;
      group.add(leaf);
    });

    const tank = new THREE.Mesh(cache.tankGeo, cache.tankMat);
    tank.position.set(w * 0.26, topY + 1.1, -d * 0.25);
    group.add(tank);
    addBox(
      isEW ? 0.75 : 0.38,
      0.5,
      isEW ? 0.38 : 0.75,
      isEW ? w * 0.28 : doorDir * (w / 2 + 0.19),
      wallH + 1.2,
      isEW ? doorDir * (d / 2 + 0.19) : w * 0.28,
      cache.acMat
    );
    roofBaseY = topY + peak;
  }

  scene.add(group);

  // Register Interior Zone so walking in smoothly toggles indoor camera & ceiling lighting
  interiorZones.push({
    id: opts.id,
    name: opts.name,
    minX: x - w / 2 + 0.25,
    maxX: x + w / 2 - 0.25,
    minZ: z - d / 2 + 0.25,
    maxZ: z + d / 2 - 0.25,
    ceilingY: wallH,
  });

  // Roof Collider above wallH so players/cars never clip through the roof from above
  colliders.push({
    minX: x - w / 2,
    maxX: x + w / 2,
    minZ: z - d / 2,
    maxZ: z + d / 2,
    minY: wallH - 0.15,
    maxY: roofBaseY + 1.8,
  });

  if (opts.withRestAction) {
    addInteriorAction(
      ctx,
      `${opts.id}_rest`,
      x + (isEW ? 0 : doorDir * 0.6),
      z + (isEW ? doorDir * 0.6 : 0),
      `按 E 進入「${opts.name}」屋內歇息喝茶 (+35 生命值)`,
      'house_rest',
      0x38bdf8
    );
  }

  void track;
}
