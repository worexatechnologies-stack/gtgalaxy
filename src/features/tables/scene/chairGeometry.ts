import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { ProceduralTextureBundle } from "./textures";
import type { ChairVisualState } from "./types";

function createTaperedBackShape(
  bottomWidth: number,
  hipWidth: number,
  shoulderWidth: number,
  height: number,
  bottomY: number,
  cornerTop: number,
  cornerBottom: number
) {
  const shape = new THREE.Shape();
  const topY = bottomY + height;
  const bw = bottomWidth / 2;
  const hw = hipWidth / 2;
  const sw = shoulderWidth / 2;

  shape.moveTo(-bw + cornerBottom, bottomY);
  shape.lineTo(bw - cornerBottom, bottomY);
  shape.quadraticCurveTo(bw, bottomY, hw, bottomY + cornerBottom * 1.3);
  // Subtle hourglass waist -> graceful tall taper to headrest
  shape.bezierCurveTo(
    hw * 1.03,
    bottomY + height * 0.25,
    sw * 1.06,
    bottomY + height * 0.62,
    sw,
    topY - cornerTop
  );
  shape.quadraticCurveTo(sw, topY, sw - cornerTop, topY);
  shape.lineTo(-sw + cornerTop, topY);
  shape.quadraticCurveTo(-sw, topY, -sw, topY - cornerTop);
  shape.bezierCurveTo(
    -sw * 1.06,
    bottomY + height * 0.62,
    -hw * 1.03,
    bottomY + height * 0.25,
    -hw,
    bottomY + cornerBottom * 1.3
  );
  shape.quadraticCurveTo(-bw, bottomY, -bw + cornerBottom, bottomY);
  shape.closePath();
  return shape;
}

/**
 * Curves backrest geometry in 3D with a realistic S-curve lumbar profile,
 * gentle horizontal wrap-around hug, and subtle bottom scoop cradling the seat.
 */
function applyErgonomicBackCurve(
  geo: THREE.BufferGeometry,
  bottomY: number,
  height: number,
  wrapStrength: number,
  tiltBack: number,
  bottomScoopForward: number
) {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);

    const t = THREE.MathUtils.clamp((y - bottomY) / Math.max(height, 0.001), 0, 1);

    // Ergonomic lumbar curve: slightly forward at lower back (t ~ 0.25), recline smoothly upward
    const lumbar = Math.sin(t * Math.PI * 1.35) * 0.055 * (1 - t * 0.4);
    const headrestLean = Math.pow(Math.max(0, t - 0.66) / 0.34, 1.8) * 0.06;
    const scoop = Math.pow(Math.max(0, 1 - t / 0.24), 2.1) * bottomScoopForward;

    // Gentle side wing wrap (curves slightly forward on left & right edges)
    const wrap = x * x * wrapStrength * (1 - t * 0.35);

    const nextZ = z - t * tiltBack + lumbar + headrestLean + wrap + scoop;
    pos.setZ(i, nextZ);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

function createSeatCushionGeometry() {
  const geo = new RoundedBoxGeometry(0.92, 0.145, 0.86, 6, 0.062);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);

    // Taper slightly toward rear to tuck neatly into the backrest cradle
    const zNorm = THREE.MathUtils.clamp((z + 0.43) / 0.86, 0, 1);
    const widthScale = 0.91 + 0.11 * Math.sin(zNorm * Math.PI * 0.82);

    // Waterfall front knee roll (droops gently along +Z front edge)
    const frontDrop = Math.pow(Math.max(0, zNorm - 0.72) / 0.28, 2) * 0.048;

    // Subtle contoured concavity in center of seat + slight side bolster rise
    const bolster = y > 0 ? Math.min(0.022, x * x * 0.085) - 0.01 * Math.exp(-x * x * 6) : 0;

    pos.setX(i, x * widthScale);
    pos.setY(i, y - frontDrop + bolster);
    pos.setZ(i, z);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

function createLowerShellGeometry() {
  const geo = new RoundedBoxGeometry(1.04, 0.16, 0.92, 5, 0.068);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const zNorm = THREE.MathUtils.clamp((z + 0.46) / 0.92, 0, 1);
    const widthScale = 0.92 + 0.09 * Math.sin(zNorm * Math.PI * 0.82);
    // Curve upward smoothly toward outer rim & rear for the signature cradle cup look
    const rimCurve = y < 0 ? (x * x * 0.14 + Math.pow(1 - zNorm, 2) * 0.09) : 0;
    pos.setX(i, x * widthScale);
    pos.setY(i, y + rimCurve);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

function createArmFrameCurve(side: number) {
  return new THREE.CatmullRomCurve3([
    new THREE.Vector3(side * 0.44, 0.78, -0.18),
    new THREE.Vector3(side * 0.56, 0.88, -0.1),
    new THREE.Vector3(side * 0.59, 1.07, -0.16),
    new THREE.Vector3(side * 0.56, 1.19, -0.02),
    new THREE.Vector3(side * 0.56, 1.2, 0.24),
  ]);
}

function createArmChromeCurve(side: number) {
  return new THREE.CatmullRomCurve3([
    new THREE.Vector3(side * 0.47, 0.79, -0.12),
    new THREE.Vector3(side * 0.595, 0.92, -0.08),
    new THREE.Vector3(side * 0.615, 1.12, -0.14),
    new THREE.Vector3(side * 0.59, 1.215, 0.04),
    new THREE.Vector3(side * 0.585, 1.215, 0.21),
  ]);
}

function createPedestalLatheGeometry() {
  const points = [
    new THREE.Vector2(0.0, 0.14),
    new THREE.Vector2(0.068, 0.14),
    new THREE.Vector2(0.068, 0.24),
    new THREE.Vector2(0.095, 0.26),
    new THREE.Vector2(0.092, 0.49),
    new THREE.Vector2(0.072, 0.505),
    new THREE.Vector2(0.072, 0.69),
    new THREE.Vector2(0.11, 0.71),
    new THREE.Vector2(0.0, 0.71),
  ];
  return new THREE.LatheGeometry(points, 24);
}

function createSpokeGeometry() {
  // Arched chrome leg extending along +Z from hub (r=0.06, y=0.25) to caster socket (r=0.65, y=0.145)
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.25, 0.06),
    new THREE.Vector3(0, 0.225, 0.24),
    new THREE.Vector3(0, 0.185, 0.46),
    new THREE.Vector3(0, 0.155, 0.63),
  ]);
  const geo = new THREE.TubeGeometry(curve, 12, 0.036, 10, false);
  // Gently flatten spoke vertically for an architectural cast-chrome profile
  geo.scale(0.88, 0.76, 1);
  geo.computeVertexNormals();
  return geo;
}

export type ChairUpholsteryPalette = {
  seat: THREE.MeshPhysicalMaterial;
  back: THREE.MeshPhysicalMaterial;
  rearPanel: THREE.MeshPhysicalMaterial;
  shell: THREE.MeshPhysicalMaterial;
  armPad: THREE.MeshPhysicalMaterial;
};

export type ChairSharedAssets = {
  geometries: {
    backShell: THREE.BufferGeometry;
    backRearInset: THREE.BufferGeometry;
    backFrontCushion: THREE.BufferGeometry;
    lowerShell: THREE.BufferGeometry;
    seatCushion: THREE.BufferGeometry;
    armPad: THREE.BufferGeometry;
    armFrameLeft: THREE.BufferGeometry;
    armFrameRight: THREE.BufferGeometry;
    armChromeLeft: THREE.BufferGeometry;
    armChromeRight: THREE.BufferGeometry;
    tiltBox: THREE.BufferGeometry;
    lever: THREE.BufferGeometry;
    pedestal: THREE.BufferGeometry;
    hub: THREE.BufferGeometry;
    spoke: THREE.BufferGeometry;
    casterHood: THREE.BufferGeometry;
    casterWheel: THREE.BufferGeometry;
    casterSocket: THREE.BufferGeometry;
    ring: THREE.BufferGeometry;
    haloRing: THREE.BufferGeometry;
    shadowDecal: THREE.BufferGeometry;
  };
  materials: {
    chrome: THREE.MeshPhysicalMaterial;
    darkMetal: THREE.MeshStandardMaterial;
    casterRubber: THREE.MeshStandardMaterial;
    walnutArm: THREE.MeshStandardMaterial;
    shadowDecal: THREE.MeshBasicMaterial;
    states: Record<
      "AVAILABLE" | "SELECTED" | "BOOKED" | "RESERVED" | "UNAVAILABLE",
      ChairUpholsteryPalette
    >;
  };
  dispose: () => void;
};

export function createChairSharedAssets(
  textures: ProceduralTextureBundle
): ChairSharedAssets {
  // Sculpted light-grey outer shell frame matching photo #4 silhouette
  const shellShape = createTaperedBackShape(0.84, 1.06, 0.84, 1.56, 0.84, 0.16, 0.24);
  const backShell = applyErgonomicBackCurve(
    new THREE.ExtrudeGeometry(shellShape, {
      depth: 0.15,
      bevelEnabled: true,
      bevelThickness: 0.048,
      bevelSize: 0.038,
      bevelSegments: 4,
      curveSegments: 16,
    }),
    0.84,
    1.56,
    0.34,
    0.22,
    0.24
  );
  backShell.translate(0, 0, -0.45);

  // Warm saddle-brown inset rear upholstered panel (exact rear design of photo #4)
  const rearPanelShape = createTaperedBackShape(0.68, 0.88, 0.71, 1.44, 0.91, 0.13, 0.21);
  const backRearInset = applyErgonomicBackCurve(
    new THREE.ExtrudeGeometry(rearPanelShape, {
      depth: 0.04,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.018,
      bevelSegments: 3,
      curveSegments: 14,
    }),
    0.84,
    1.56,
    0.34,
    0.22,
    0.24
  );
  backRearInset.translate(0, 0, -0.502);

  // Front ergonomic cushioned backrest with headrest stitching texture
  const frontPanelShape = createTaperedBackShape(0.76, 0.94, 0.77, 1.48, 0.9, 0.14, 0.2);
  const backFrontCushion = applyErgonomicBackCurve(
    new THREE.ExtrudeGeometry(frontPanelShape, {
      depth: 0.068,
      bevelEnabled: true,
      bevelThickness: 0.036,
      bevelSize: 0.022,
      bevelSegments: 3,
      curveSegments: 14,
    }),
    0.84,
    1.56,
    0.32,
    0.22,
    0.23
  );
  // Normalize UVs across front panel so the headrest seam sits at the proper height
  const fPos = backFrontCushion.attributes.position as THREE.BufferAttribute;
  const fUv = backFrontCushion.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < fPos.count; i += 1) {
    const u = THREE.MathUtils.clamp((fPos.getX(i) + 0.5) / 1.0, 0, 1);
    const v = THREE.MathUtils.clamp((fPos.getY(i) - 0.88) / 1.52, 0, 1);
    fUv.setXY(i, u, v);
  }
  fUv.needsUpdate = true;
  backFrontCushion.translate(0, 0, -0.32);

  const lowerShell = createLowerShellGeometry();
  const seatCushion = createSeatCushionGeometry();
  const armPad = new RoundedBoxGeometry(0.165, 0.072, 0.54, 4, 0.032);
  const armFrameLeft = new THREE.TubeGeometry(createArmFrameCurve(-1), 16, 0.042, 10, false);
  const armFrameRight = new THREE.TubeGeometry(createArmFrameCurve(1), 16, 0.042, 10, false);
  const armChromeLeft = new THREE.TubeGeometry(createArmChromeCurve(-1), 16, 0.018, 8, false);
  const armChromeRight = new THREE.TubeGeometry(createArmChromeCurve(1), 16, 0.018, 8, false);

  const tiltBox = new RoundedBoxGeometry(0.38, 0.09, 0.36, 2, 0.02);
  const lever = new THREE.CylinderGeometry(0.011, 0.011, 0.24, 8);
  lever.rotateZ(Math.PI / 2);

  const pedestal = createPedestalLatheGeometry();
  const hub = new THREE.CylinderGeometry(0.098, 0.118, 0.115, 18);
  const spoke = createSpokeGeometry();
  const casterSocket = new THREE.CylinderGeometry(0.036, 0.032, 0.068, 12);
  const casterHood = new THREE.BoxGeometry(0.092, 0.056, 0.076);
  const casterWheel = new THREE.CylinderGeometry(0.072, 0.072, 0.024, 16);
  casterWheel.rotateZ(Math.PI / 2);

  const ring = new THREE.RingGeometry(0.7, 0.81, 48);
  const haloRing = new THREE.RingGeometry(0.81, 0.92, 48);
  const shadowDecal = new THREE.PlaneGeometry(1.75, 1.75);

  const makeLeather = (hex: number, useStitch = false, rough = 0.62) =>
    new THREE.MeshPhysicalMaterial({
      color: hex,
      map: useStitch ? textures.backrestStitchMap : undefined,
      bumpMap: textures.leatherBump,
      bumpScale: 0.008,
      roughnessMap: textures.leatherRoughness,
      roughness: rough,
      metalness: 0.04,
      sheen: 0.22,
      sheenRoughness: 0.72,
      sheenColor: new THREE.Color(hex).offsetHSL(0, 0, 0.14),
    });

  const makeShell = (hex: number, rough = 0.44) =>
    new THREE.MeshPhysicalMaterial({
      color: hex,
      bumpMap: textures.leatherBump,
      bumpScale: 0.003,
      roughness: rough,
      metalness: 0.08,
      clearcoat: 0.12,
      clearcoatRoughness: 0.55,
    });

  const chrome = new THREE.MeshPhysicalMaterial({
    color: 0xe6e8e9,
    metalness: 0.96,
    roughness: 0.12,
    envMapIntensity: 1.4,
    clearcoat: 0.35,
    clearcoatRoughness: 0.1,
  });

  const darkMetal = new THREE.MeshStandardMaterial({
    color: 0x222325,
    metalness: 0.7,
    roughness: 0.38,
  });

  const casterRubber = new THREE.MeshStandardMaterial({
    color: 0x181818,
    metalness: 0.1,
    roughness: 0.84,
  });

  const walnutArm = new THREE.MeshStandardMaterial({
    color: 0x4b2e20,
    map: textures.walnutColor,
    roughness: 0.36,
    metalness: 0.08,
  });

  const shadowDecalMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadowMap,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
  });

  // 3-color seat state system: Green = Empty, Yellow = Booked (not checked in), Red = Checked-In
  const states: ChairSharedAssets["materials"]["states"] = {
    // Available / Empty: vibrant unmistakable emerald green
    AVAILABLE: {
      seat: makeLeather(0x16a34a, false, 0.5),
      back: makeLeather(0x15803d, true, 0.52),
      rearPanel: makeLeather(0x166534, false, 0.54),
      shell: makeShell(0x14532d, 0.42),
      armPad: makeLeather(0x15803d, false, 0.48),
    },
    // Selected: bright rose-gold highlight while user is picking a seat before confirming
    SELECTED: {
      seat: makeLeather(0xb76e79, false, 0.46),
      back: makeLeather(0xad6470, true, 0.46),
      rearPanel: makeLeather(0x8e4c57, false, 0.5),
      shell: makeShell(0xf0dfd4, 0.34),
      armPad: makeLeather(0x92505b, false, 0.42),
    },
    // Booked & Checked-In: crisp crimson red across seat, backrest, rear, shell & armrests
    BOOKED: {
      seat: makeLeather(0xdc2626, false, 0.54),
      back: makeLeather(0xc81e1e, true, 0.56),
      rearPanel: makeLeather(0xa31616, false, 0.58),
      shell: makeShell(0x991b1b, 0.44),
      armPad: makeLeather(0x7f1d1d, false, 0.48),
    },
    // Booked (not checked in yet) / Temporarily Held: clear bright yellow
    RESERVED: {
      seat: makeLeather(0xeab308, false, 0.48),
      back: makeLeather(0xca8a04, true, 0.5),
      rearPanel: makeLeather(0xa16207, false, 0.52),
      shell: makeShell(0xfde047, 0.42),
      armPad: makeLeather(0x854d0e, false, 0.48),
    },
    // Unavailable / Locked: dimmed desaturated charcoal
    UNAVAILABLE: {
      seat: makeLeather(0x4e4c4b, false, 0.88),
      back: makeLeather(0x484544, true, 0.88),
      rearPanel: makeLeather(0x3a3837, false, 0.88),
      shell: makeShell(0x757372, 0.68),
      armPad: makeLeather(0x32302f, false, 0.75),
    },
  };

  // Subtle emissive cues so Empty (Green), Pending (Yellow), and Checked-In (Red) pop cleanly
  states.AVAILABLE.back.emissive.setHex(0x0b3d1e);
  states.AVAILABLE.back.emissiveIntensity = 0.2;
  states.AVAILABLE.seat.emissive.setHex(0x0b3d1e);
  states.AVAILABLE.seat.emissiveIntensity = 0.18;
  states.SELECTED.back.emissive.setHex(0x4a242b);
  states.SELECTED.back.emissiveIntensity = 0.28;
  states.SELECTED.seat.emissive.setHex(0x4a242b);
  states.SELECTED.seat.emissiveIntensity = 0.24;
  states.SELECTED.rearPanel.emissive.setHex(0x421e25);
  states.SELECTED.rearPanel.emissiveIntensity = 0.22;
  states.BOOKED.back.emissive.setHex(0x5a0b0b);
  states.BOOKED.back.emissiveIntensity = 0.24;
  states.BOOKED.seat.emissive.setHex(0x5a0b0b);
  states.BOOKED.seat.emissiveIntensity = 0.22;
  states.BOOKED.rearPanel.emissive.setHex(0x4f0909);
  states.BOOKED.rearPanel.emissiveIntensity = 0.22;
  states.RESERVED.back.emissive.setHex(0x523b00);
  states.RESERVED.back.emissiveIntensity = 0.24;
  states.RESERVED.seat.emissive.setHex(0x523b00);
  states.RESERVED.seat.emissiveIntensity = 0.22;

  const geometries = {
    backShell,
    backRearInset,
    backFrontCushion,
    lowerShell,
    seatCushion,
    armPad,
    armFrameLeft,
    armFrameRight,
    armChromeLeft,
    armChromeRight,
    tiltBox,
    lever,
    pedestal,
    hub,
    spoke,
    casterHood,
    casterWheel,
    casterSocket,
    ring,
    haloRing,
    shadowDecal,
  };

  return {
    geometries,
    materials: {
      chrome,
      darkMetal,
      casterRubber,
      walnutArm,
      shadowDecal: shadowDecalMat,
      states,
    },
    dispose: () => {
      Object.values(geometries).forEach((g) => g.dispose());
      chrome.dispose();
      darkMetal.dispose();
      casterRubber.dispose();
      walnutArm.dispose();
      shadowDecalMat.dispose();
      Object.values(states).forEach((palette) => {
        palette.seat.dispose();
        palette.back.dispose();
        palette.rearPanel.dispose();
        palette.shell.dispose();
        palette.armPad.dispose();
      });
    },
  };
}

export function getPaletteKeyForState(
  state: ChairVisualState
): keyof ChairSharedAssets["materials"]["states"] {
  if (state === "SELECTED") return "SELECTED";
  if (state === "BOOKED" || state === "MINE") return "BOOKED";
  if (
    state === "BOOKED_PENDING" ||
    state === "MINE_PENDING" ||
    state === "RESERVED" ||
    state === "HELD_BY_ME"
  ) {
    return "RESERVED";
  }
  if (state === "UNAVAILABLE") return "UNAVAILABLE";
  return "AVAILABLE";
}

export function getRingVisuals(state: ChairVisualState): {
  color: number;
  haloColor: number;
  opacity: number;
  haloOpacity: number;
} {
  switch (state) {
    case "SELECTED":
      return { color: 0xf4c869, haloColor: 0xffdd94, opacity: 0.96, haloOpacity: 0.42 };
    case "MINE":
      return { color: 0xef4444, haloColor: 0xfca5a5, opacity: 0.95, haloOpacity: 0.38 };
    case "MINE_PENDING":
      return { color: 0xfacc15, haloColor: 0xfef08a, opacity: 0.95, haloOpacity: 0.38 };
    case "HOVERED":
      return { color: 0x4ade80, haloColor: 0x86efac, opacity: 0.92, haloOpacity: 0.32 };
    case "BOOKED":
      return { color: 0xef4444, haloColor: 0xdc2626, opacity: 0.84, haloOpacity: 0.26 };
    case "BOOKED_PENDING":
    case "RESERVED":
      return { color: 0xfacc15, haloColor: 0xeab308, opacity: 0.92, haloOpacity: 0.3 };
    case "HELD_BY_ME":
      return { color: 0xfacc15, haloColor: 0xfef08a, opacity: 0.94, haloOpacity: 0.38 };
    case "UNAVAILABLE":
      return { color: 0x525252, haloColor: 0x3f3f46, opacity: 0.36, haloOpacity: 0 };
    case "LOCKED":
      return { color: 0x22c55e, haloColor: 0x16a34a, opacity: 0.56, haloOpacity: 0.14 };
    default:
      return { color: 0x22c55e, haloColor: 0x16a34a, opacity: 0.72, haloOpacity: 0.2 };
  }
}

/**
 * Instanced hardware layer for all chair chrome bases, pedestals, spokes,
 * caster housings, and dual wheels across the entire seating area.
 * Updating a single chair's lift smoothly re-syncs only that chair's matrices.
 */
export class ChairHardwareInstances {
  public readonly group = new THREE.Group();
  private readonly pedestals: THREE.InstancedMesh;
  private readonly hubs: THREE.InstancedMesh;
  private readonly spokes: THREE.InstancedMesh;
  private readonly sockets: THREE.InstancedMesh;
  private readonly hoods: THREE.InstancedMesh;
  private readonly wheels: THREE.InstancedMesh;
  private readonly chairBasePos: THREE.Vector3[] = [];
  private readonly chairYaw: number[] = [];
  private readonly tempMat = new THREE.Matrix4();
  private readonly partMat = new THREE.Matrix4();
  private readonly worldBaseMat = new THREE.Matrix4();
  private readonly tempQuat = new THREE.Quaternion();
  private readonly tempScale = new THREE.Vector3(1, 1, 1);
  private readonly yAxis = new THREE.Vector3(0, 1, 0);

  constructor(
    assets: ChairSharedAssets,
    chairCount: number,
    castShadow: boolean
  ) {
    const safeCount = Math.max(1, chairCount);
    this.pedestals = new THREE.InstancedMesh(
      assets.geometries.pedestal,
      assets.materials.chrome,
      safeCount
    );
    this.hubs = new THREE.InstancedMesh(
      assets.geometries.hub,
      assets.materials.chrome,
      safeCount
    );
    this.spokes = new THREE.InstancedMesh(
      assets.geometries.spoke,
      assets.materials.chrome,
      safeCount * 5
    );
    this.sockets = new THREE.InstancedMesh(
      assets.geometries.casterSocket,
      assets.materials.chrome,
      safeCount * 5
    );
    this.hoods = new THREE.InstancedMesh(
      assets.geometries.casterHood,
      assets.materials.darkMetal,
      safeCount * 5
    );
    this.wheels = new THREE.InstancedMesh(
      assets.geometries.casterWheel,
      assets.materials.casterRubber,
      safeCount * 10
    );

    const all = [
      this.pedestals,
      this.hubs,
      this.spokes,
      this.sockets,
      this.hoods,
      this.wheels,
    ];
    all.forEach((mesh) => {
      mesh.castShadow = castShadow;
      mesh.receiveShadow = false;
      mesh.frustumCulled = false;
      this.group.add(mesh);
    });
  }

  public registerChair(
    index: number,
    worldPosition: THREE.Vector3,
    yaw: number
  ) {
    this.chairBasePos[index] = worldPosition.clone();
    this.chairYaw[index] = yaw;
    this.updateChairLift(index, 0);
  }

  public updateChairLift(index: number, liftY: number) {
    const base = this.chairBasePos[index];
    if (!base) return;
    const yaw = this.chairYaw[index] ?? 0;

    this.tempQuat.setFromAxisAngle(this.yAxis, yaw);
    this.worldBaseMat.compose(
      new THREE.Vector3(base.x, base.y + liftY, base.z),
      this.tempQuat,
      this.tempScale
    );

    // Central chrome pedestal
    this.pedestals.setMatrixAt(index, this.worldBaseMat);

    // Central base hub
    this.partMat.makeTranslation(0, 0.21, 0);
    this.tempMat.multiplyMatrices(this.worldBaseMat, this.partMat);
    this.hubs.setMatrixAt(index, this.tempMat);

    // Five arched chrome spokes + cast sockets + dual-wheel swivel casters
    for (let s = 0; s < 5; s += 1) {
      const spokeIdx = index * 5 + s;
      const spokeAngle = (s / 5) * Math.PI * 2 + Math.PI / 5;
      const spokeQuat = new THREE.Quaternion().setFromAxisAngle(
        this.yAxis,
        spokeAngle
      );

      // Spoke
      this.partMat.compose(new THREE.Vector3(0, 0, 0), spokeQuat, this.tempScale);
      this.tempMat.multiplyMatrices(this.worldBaseMat, this.partMat);
      this.spokes.setMatrixAt(spokeIdx, this.tempMat);

      const cx = Math.sin(spokeAngle) * 0.63;
      const cz = Math.cos(spokeAngle) * 0.63;

      // Cast socket collar at tip of spoke
      this.partMat.compose(
        new THREE.Vector3(cx, 0.145, cz),
        spokeQuat,
        this.tempScale
      );
      this.tempMat.multiplyMatrices(this.worldBaseMat, this.partMat);
      this.sockets.setMatrixAt(spokeIdx, this.tempMat);

      // Caster fork hood angled slightly for organic realism
      const casterQuat = new THREE.Quaternion().setFromAxisAngle(
        this.yAxis,
        spokeAngle + 0.18
      );
      this.partMat.compose(
        new THREE.Vector3(cx, 0.095, cz),
        casterQuat,
        this.tempScale
      );
      this.tempMat.multiplyMatrices(this.worldBaseMat, this.partMat);
      this.hoods.setMatrixAt(spokeIdx, this.tempMat);

      // Dual black caster wheels resting flush at y = 0 (radius 0.072)
      for (let w = 0; w < 2; w += 1) {
        const wheelOffset = w === 0 ? -0.036 : 0.036;
        const localWheel = new THREE.Vector3(wheelOffset, 0.072, -0.012).applyQuaternion(
          casterQuat
        );
        this.partMat.compose(
          new THREE.Vector3(cx + localWheel.x, localWheel.y, cz + localWheel.z),
          casterQuat,
          this.tempScale
        );
        this.tempMat.multiplyMatrices(this.worldBaseMat, this.partMat);
        this.wheels.setMatrixAt(spokeIdx * 2 + w, this.tempMat);
      }
    }

    this.markDirty();
  }

  public markDirty() {
    this.pedestals.instanceMatrix.needsUpdate = true;
    this.hubs.instanceMatrix.needsUpdate = true;
    this.spokes.instanceMatrix.needsUpdate = true;
    this.sockets.instanceMatrix.needsUpdate = true;
    this.hoods.instanceMatrix.needsUpdate = true;
    this.wheels.instanceMatrix.needsUpdate = true;
  }

  public dispose() {
    // Geometries & materials are owned and disposed by ChairSharedAssets
    this.group.clear();
  }
}
