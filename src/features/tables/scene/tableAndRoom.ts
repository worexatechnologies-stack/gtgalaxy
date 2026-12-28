import * as THREE from "three";
import type { ProceduralTextureBundle } from "./textures";
import type { FloorTable } from "./types";

function makeLabelSprite(text: string, bg: string, fg: string, borderColor: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.roundRect(6, 6, 244, 52, 16);
    ctx.fill();
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = fg;
    ctx.font = "bold 24px ui-sans-serif, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, 128, 33);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: true,
  });
  return new THREE.Sprite(material);
}

export function buildLuxuryPokerRoom(
  scene: THREE.Scene,
  textures: ProceduralTextureBundle,
  roomWidth: number,
  roomDepth: number
) {
  const group = new THREE.Group();

  // Patterned woven carpet inspired directly by the attached venue photos
  const carpetMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.carpetColor,
    bumpMap: textures.carpetBump,
    bumpScale: 0.018,
    roughness: 0.94,
    metalness: 0.02,
  });
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(roomWidth, roomDepth),
    carpetMat
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0;
  floor.receiveShadow = true;
  group.add(floor);

  // Warm Venetian plaster walls (matching background of photo #4)
  const wallMat = new THREE.MeshStandardMaterial({
    color: 0xd9cbb8,
    bumpMap: textures.wallPlasterBump,
    bumpScale: 0.01,
    roughness: 0.88,
  });
  const wainscotMat = new THREE.MeshStandardMaterial({
    color: 0x5c3e2f,
    map: textures.walnutColor,
    roughness: 0.56,
    metalness: 0.08,
  });
  const trimGoldMat = new THREE.MeshStandardMaterial({
    color: 0xc99f54,
    metalness: 0.85,
    roughness: 0.25,
  });
  const wallH = 12.5;
  const backZ = -roomDepth / 2;
  const sideX = roomWidth / 2;

  const backWall = new THREE.Mesh(new THREE.PlaneGeometry(roomWidth, wallH), wallMat);
  backWall.position.set(0, wallH / 2, backZ);
  backWall.receiveShadow = true;
  group.add(backWall);

  const leftWall = new THREE.Mesh(new THREE.PlaneGeometry(roomDepth, wallH), wallMat);
  leftWall.rotation.y = Math.PI / 2;
  leftWall.position.set(-sideX, wallH / 2, 0);
  leftWall.receiveShadow = true;
  group.add(leftWall);

  const rightWall = new THREE.Mesh(new THREE.PlaneGeometry(roomDepth, wallH), wallMat);
  rightWall.rotation.y = -Math.PI / 2;
  rightWall.position.set(sideX, wallH / 2, 0);
  rightWall.receiveShadow = true;
  group.add(rightWall);

  // Lower walnut wainscoting & gold molding along back wall
  const wainscot = new THREE.Mesh(new THREE.BoxGeometry(roomWidth, 1.85, 0.16), wainscotMat);
  wainscot.position.set(0, 0.925, backZ + 0.08);
  wainscot.receiveShadow = true;
  group.add(wainscot);

  const chairRail = new THREE.Mesh(new THREE.BoxGeometry(roomWidth, 0.08, 0.24), trimGoldMat);
  chairRail.position.set(0, 1.88, backZ + 0.12);
  group.add(chairRail);

  const baseboard = new THREE.Mesh(new THREE.BoxGeometry(roomWidth, 0.34, 0.22), wainscotMat);
  baseboard.position.set(0, 0.17, backZ + 0.11);
  group.add(baseboard);

  // Sculptural warm cove light strip inspired by the ceiling ribbons in photo #4
  const coveMat = new THREE.MeshBasicMaterial({
    color: 0xfff0d1,
    transparent: true,
    opacity: 0.9,
  });
  const waveCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-sideX * 0.85, 8.2, backZ + 0.25),
    new THREE.Vector3(-sideX * 0.35, 9.2, backZ + 0.25),
    new THREE.Vector3(0, 8.0, backZ + 0.25),
    new THREE.Vector3(sideX * 0.38, 9.3, backZ + 0.25),
    new THREE.Vector3(sideX * 0.85, 8.3, backZ + 0.25),
  ]);
  const coveGeo = new THREE.TubeGeometry(waveCurve, 40, 0.09, 8, false);
  group.add(new THREE.Mesh(coveGeo, coveMat));

  // Decorative architectural dark console behind back wall (reminiscent of photo #1)
  const credenza = new THREE.Mesh(
    new THREE.BoxGeometry(Math.min(10, roomWidth * 0.32), 2.1, 1.15),
    wainscotMat
  );
  credenza.position.set(sideX * 0.26, 1.05, backZ + 0.85);
  credenza.castShadow = true;
  credenza.receiveShadow = true;
  group.add(credenza);

  // Subtle brass wall sconce strips
  const sconceGeo = new THREE.BoxGeometry(0.14, 1.5, 0.12);
  const sconceGlowGeo = new THREE.BoxGeometry(0.08, 1.25, 0.05);
  const sconcePositions = [-sideX * 0.55, 0, sideX * 0.55];
  sconcePositions.forEach((sx) => {
    const body = new THREE.Mesh(sconceGeo, trimGoldMat);
    body.position.set(sx, 4.9, backZ + 0.14);
    group.add(body);
    const glow = new THREE.Mesh(sconceGlowGeo, coveMat);
    glow.position.set(sx, 4.9, backZ + 0.21);
    group.add(glow);
  });

  scene.add(group);
  return group;
}

export type RoomCutawayRefs = {
  left: THREE.Group;
  right: THREE.Group;
  back: THREE.Group;
  ceiling: THREE.Group;
  halfWidth: number;
  halfDepth: number;
  wallHeight: number;
};

/** The member booking room recreates the real GT Galaxy Normal hall photos (Images 1 & 2). */
export function buildMemberClubRoom(
  scene: THREE.Scene,
  textures: ProceduralTextureBundle,
  roomWidth: number,
  roomDepth: number,
  frontExtension = 0,
  zone: "VIP" | "NORMAL" = "NORMAL"
) {
  const group = new THREE.Group();
  const halfWidth = roomWidth / 2;
  const halfDepth = roomDepth / 2;
  const extendedDepth = roomDepth + frontExtension;
  const roomCenterZ = frontExtension / 2;
  const wallHeight = 9.6;

  const leftWallGroup = new THREE.Group();
  const rightWallGroup = new THREE.Group();
  const backWallGroup = new THREE.Group();
  const ceilingGroup = new THREE.Group();
  group.add(leftWallGroup, rightWallGroup, backWallGroup, ceilingGroup);
  group.userData.cutaway = {
    left: leftWallGroup,
    right: rightWallGroup,
    back: backWallGroup,
    ceiling: ceilingGroup,
    halfWidth,
    halfDepth,
    wallHeight,
  } satisfies RoomCutawayRefs;

  // Keep the swirling abstract carpet texture at a stable scale as the room extends for portrait cameras.
  textures.carpetColor.repeat.set(
    Math.max(2.6, roomWidth / 11),
    Math.max(2.2, (2.2 * extendedDepth) / Math.max(roomDepth, 1))
  );
  textures.carpetBump.repeat.set(
    textures.carpetColor.repeat.x,
    textures.carpetColor.repeat.y
  );

  const carpet = new THREE.Mesh(
    new THREE.PlaneGeometry(roomWidth, extendedDepth),
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.carpetColor,
      bumpMap: textures.carpetBump,
      bumpScale: 0.024,
      roughness: 0.94,
    })
  );
  carpet.rotation.x = -Math.PI / 2;
  carpet.position.z = roomCenterZ;
  carpet.receiveShadow = true;
  group.add(carpet);

  // Dedicated sculptural sandstone cave-wave VIP lounge recreating the real GT Galaxy VIP room photos
  if (zone === "VIP") {
    const plasterMat = new THREE.MeshStandardMaterial({
      color: 0xd5c4a6,
      bumpMap: textures.wallPlasterBump,
      bumpScale: 0.022,
      roughness: 0.88,
    });
    const ribPlasterMat = new THREE.MeshStandardMaterial({
      color: 0xc2af90,
      bumpMap: textures.wallPlasterBump,
      bumpScale: 0.028,
      roughness: 0.82,
    });
    const coveGlowMat = new THREE.MeshBasicMaterial({
      color: 0xfff6df,
      toneMapped: false,
    });
    const sofaTanMat = new THREE.MeshPhysicalMaterial({
      color: 0x9c6236,
      bumpMap: textures.leatherBump,
      bumpScale: 0.008,
      roughness: 0.5,
      sheen: 0.25,
      sheenColor: new THREE.Color(0xc99361),
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0x3b2a1e,
      map: textures.walnutColor,
      roughness: 0.52,
    });
    const backZ = -halfDepth;

    // Warm sandstone perimeter walls + ceiling
    const backWall = new THREE.Mesh(
      new THREE.PlaneGeometry(roomWidth, wallHeight),
      plasterMat
    );
    backWall.position.set(0, wallHeight / 2, backZ);
    backWall.receiveShadow = true;
    backWallGroup.add(backWall);

    for (const side of [-1, 1]) {
      const targetWall = side < 0 ? leftWallGroup : rightWallGroup;
      const sideWall = new THREE.Mesh(
        new THREE.PlaneGeometry(extendedDepth, wallHeight),
        plasterMat
      );
      sideWall.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
      sideWall.position.set(side * halfWidth, wallHeight / 2, roomCenterZ);
      sideWall.receiveShadow = true;
      targetWall.add(sideWall);

      const baseboard = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.34, extendedDepth),
        trimMat
      );
      baseboard.position.set(side * (halfWidth - 0.09), 0.17, roomCenterZ);
      targetWall.add(baseboard);
    }

    const backBase = new THREE.Mesh(
      new THREE.BoxGeometry(roomWidth, 0.34, 0.18),
      trimMat
    );
    backBase.position.set(0, 0.17, backZ + 0.09);
    backWallGroup.add(backBase);

    const vipCeiling = new THREE.Mesh(
      new THREE.PlaneGeometry(roomWidth, extendedDepth),
      ribPlasterMat
    );
    vipCeiling.rotation.x = Math.PI / 2;
    vipCeiling.position.set(0, wallHeight, roomCenterZ);
    ceilingGroup.add(vipCeiling);

    // Sculptural organic sandstone wave ribs climbing from back-left wall across the ceiling with backlit LED seams
    const ribConfigs: Array<{ pts: Array<[number, number, number]>; r: number }> = [
      { pts: [[-halfWidth + 0.2, 0.6, backZ + 0.45], [-halfWidth + 1.4, 4.2, backZ + 0.7], [-halfWidth * 0.55, 7.6, backZ + 1.3], [-halfWidth * 0.35, wallHeight - 0.35, -roomDepth * 0.1]], r: 0.42 },
      { pts: [[-halfWidth * 0.58, 0.8, backZ + 0.4], [-halfWidth * 0.48, 4.5, backZ + 0.65], [-halfWidth * 0.25, 8.1, backZ + 1.6], [0, wallHeight - 0.3, -roomDepth * 0.02]], r: 0.48 },
      { pts: [[-halfWidth * 0.26, 1.0, backZ + 0.38], [-halfWidth * 0.12, 5.2, backZ + 0.62], [halfWidth * 0.12, 8.4, backZ + 1.8], [halfWidth * 0.28, wallHeight - 0.3, 0.8]], r: 0.45 },
      { pts: [[halfWidth * 0.08, 1.2, backZ + 0.38], [halfWidth * 0.28, 5.0, backZ + 0.68], [halfWidth * 0.52, 8.2, backZ + 1.7], [halfWidth * 0.65, wallHeight - 0.32, 1.2]], r: 0.42 },
      { pts: [[halfWidth * 0.36, 4.6, backZ + 0.42], [halfWidth * 0.58, 6.8, backZ + 0.85], [halfWidth * 0.78, 8.8, backZ + 2.6], [halfWidth - 0.4, wallHeight - 0.35, 3.2]], r: 0.38 },
      { pts: [[-halfWidth + 0.45, 5.2, backZ + 1.8], [-halfWidth + 0.55, 7.6, 0.2], [-halfWidth * 0.5, wallHeight - 0.4, 2.2], [-halfWidth * 0.1, wallHeight - 0.35, 4.6]], r: 0.36 },
    ];

    for (const cfg of ribConfigs) {
      const curve = new THREE.CatmullRomCurve3(
        cfg.pts.map(([x, y, z]) => new THREE.Vector3(x, y, z))
      );
      const ribGeo = new THREE.TubeGeometry(curve, 32, cfg.r, 12, false);
      const rib = new THREE.Mesh(ribGeo, ribPlasterMat);
      ceilingGroup.add(rib);

      // Soft glowing cream-white LED strip nestled behind the sculptural rib seam
      const glowCurve = new THREE.CatmullRomCurve3(
        cfg.pts.map(([x, y, z]) => new THREE.Vector3(x + 0.14, y + 0.08, z - 0.22))
      );
      const glowGeo = new THREE.TubeGeometry(glowCurve, 28, cfg.r * 0.22, 6, false);
      const glow = new THREE.Mesh(glowGeo, coveGlowMat);
      ceilingGroup.add(glow);
    }

    // Subtle cognac leather VIP sofa on the left-back corner (matching Image 1 & 3)
    const sofa = new THREE.Group();
    sofa.position.set(-halfWidth + 2.2, 0, backZ + 2.1);
    sofa.rotation.y = Math.PI * 0.12;
    const sBase = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.78, 1.3), sofaTanMat);
    sBase.position.y = 0.39;
    sBase.castShadow = true;
    const sBack = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.0, 0.32), sofaTanMat);
    sBack.position.set(0, 0.98, -0.5);
    const sArmL = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.88, 1.28), sofaTanMat);
    sArmL.position.set(-1.95, 0.72, 0);
    const sArmR = sArmL.clone();
    sArmR.position.x = 1.95;
    sofa.add(sBase, sBack, sArmL, sArmR);
    group.add(sofa);

    // Subtle illuminated VIP plaque on right wall
    const vipLogo = makeLabelSprite(
      "♠ GT GALAXY · VIP",
      "rgba(59, 42, 30, 0.95)",
      "#F5D47F",
      "rgba(214, 176, 88, 0.82)"
    );
    vipLogo.scale.set(3.4, 0.78, 1);
    vipLogo.position.set(halfWidth - 0.3, 5.4, -1.2);
    rightWallGroup.add(vipLogo);

    // Warm gallery washes accentuating the sculpted ribs & cream plaster
    for (const [lx, ly, lz, intensity] of [
      [-halfWidth * 0.45, 6.2, backZ + 2.6, 22],
      [halfWidth * 0.35, 6.2, backZ + 2.8, 18],
      [0, 7.6, 1.2, 24],
    ] as const) {
      const wash = new THREE.PointLight(0xffecc8, intensity, 18, 1.45);
      wash.position.set(lx, ly, lz);
      group.add(wash);
    }

    scene.add(group);
    return group;
  }

  // Authentic GT Galaxy Normal hall green wall paint from Images 1 & 2
  const greenWall = new THREE.MeshStandardMaterial({
    color: zone === "NORMAL" ? 0x266a25 : 0x1b4735,
    bumpMap: textures.wallPlasterBump,
    bumpScale: 0.01,
    roughness: 0.84,
  });
  const greenMolding = new THREE.MeshStandardMaterial({
    color: zone === "NORMAL" ? 0x1e551e : 0x143829,
    roughness: 0.65,
  });
  const walnutFascia = new THREE.MeshStandardMaterial({
    color: 0x382419,
    map: textures.walnutColor,
    roughness: 0.56,
  });
  const wallpaper = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.wallpaperColor,
    roughness: 0.92,
    side: THREE.FrontSide,
  });
  // Warm chartreuse-gold recessed cove glow matching the frames in Images 1 & 2
  const yellowCoveLed = new THREE.MeshBasicMaterial({
    color: zone === "NORMAL" ? 0xe5df2a : 0xffd64c,
    toneMapped: false,
  });
  // Crisp white ceiling geometric LED strip lights from Images 1 & 2
  const whiteCeilingLed = new THREE.MeshBasicMaterial({
    color: 0xf4f8ff,
    toneMapped: false,
  });
  const starPinMat = new THREE.MeshBasicMaterial({
    color: 0xfff8e2,
    toneMapped: false,
  });
  const ceilingMat = new THREE.MeshStandardMaterial({
    color: 0x1d1f1c,
    roughness: 0.96,
    metalness: 0.02,
  });
  const sofaTanMat = new THREE.MeshPhysicalMaterial({
    color: 0xa46d3d,
    bumpMap: textures.leatherBump,
    bumpScale: 0.008,
    roughness: 0.52,
    sheen: 0.25,
    sheenColor: new THREE.Color(0xc99361),
  });
  const sofaEspressoMat = new THREE.MeshPhysicalMaterial({
    color: 0x452b1f,
    bumpMap: textures.leatherBump,
    bumpScale: 0.008,
    roughness: 0.5,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xeaf0e6,
    transparent: true,
    opacity: 0.22,
    roughness: 0.08,
    metalness: 0.1,
    envMapIntensity: 1.5,
  });

  // Matte charcoal starry ceiling slab spanning the full hall
  const ceiling = new THREE.Mesh(
    new THREE.PlaneGeometry(roomWidth, extendedDepth),
    ceilingMat
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(0, wallHeight, roomCenterZ);
  ceilingGroup.add(ceiling);

  // Back wall: dark walnut upper fascia + glass cage viewing room window + green side flanks
  const backZ = -halfDepth;
  const backWall = new THREE.Mesh(
    new THREE.PlaneGeometry(roomWidth, wallHeight),
    greenWall
  );
  backWall.position.set(0, wallHeight / 2, backZ);
  backWall.receiveShadow = true;
  backWallGroup.add(backWall);

  // Upper walnut fascia band over glass window (exact layout from Image 1)
  const cageWidth = Math.min(roomWidth * 0.56, 17.5);
  const fascia = new THREE.Mesh(
    new THREE.BoxGeometry(cageWidth + 1.2, 2.2, 0.35),
    walnutFascia
  );
  fascia.position.set(0, wallHeight - 1.5, backZ + 0.18);
  backWallGroup.add(fascia);

  // Glowing interior room backdrop behind the glass cage window
  const cageInterior = new THREE.Mesh(
    new THREE.PlaneGeometry(cageWidth, 4.9),
    new THREE.MeshBasicMaterial({ color: 0xe6e0c8 })
  );
  cageInterior.position.set(0, 4.5, backZ + 0.08);
  backWallGroup.add(cageInterior);

  // Thin horizontal ceiling/counter line inside cage room
  const cageCounter = new THREE.Mesh(
    new THREE.BoxGeometry(cageWidth, 0.22, 0.24),
    walnutFascia
  );
  cageCounter.position.set(0, 2.15, backZ + 0.18);
  backWallGroup.add(cageCounter);

  // Architectural glass pane + crisp mullions
  const cageGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(cageWidth, 4.85),
    glassMat
  );
  cageGlass.position.set(0, 4.5, backZ + 0.28);
  backWallGroup.add(cageGlass);

  for (const frac of [-0.5, -0.16, 0.16, 0.5]) {
    const mullion = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 4.9, 0.12),
      walnutFascia
    );
    mullion.position.set(cageWidth * frac, 4.5, backZ + 0.31);
    backWallGroup.add(mullion);
  }

  // Subtle GT Galaxy club plaque on the right green flank of the back wall
  const logo = makeLabelSprite(
    "♠ GT GALAXY",
    "rgba(24, 30, 24, 0.96)",
    "#F5D47F",
    "rgba(229, 223, 42, 0.72)"
  );
  logo.scale.set(3.2, 0.78, 1);
  logo.position.set(cageWidth * 0.5 + Math.max(2.6, (roomWidth - cageWidth) * 0.24), 5.6, backZ + 0.25);
  backWallGroup.add(logo);

  // Warm tan leather lounge sofa tucked below the glass viewing window (Image 1)
  const sofa = new THREE.Group();
  sofa.position.set(0, 0, backZ + 1.45);
  const sofaBase = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.82, 1.35), sofaTanMat);
  sofaBase.position.y = 0.41;
  sofaBase.castShadow = true;
  sofaBase.receiveShadow = true;
  sofa.add(sofaBase);
  const sofaBack = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.05, 0.34), sofaTanMat);
  sofaBack.position.set(0, 1.02, -0.52);
  sofaBack.castShadow = true;
  sofa.add(sofaBack);
  const sofaArmL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.9, 1.3), sofaTanMat);
  sofaArmL.position.set(-2.5, 0.75, 0);
  const sofaArmR = sofaArmL.clone();
  sofaArmR.position.x = 2.5;
  sofa.add(sofaArmL, sofaArmR);
  group.add(sofa);

  // Low dark-chocolate reception divider bench on the far right corner (kept well clear of tables)
  const sideBench = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.05, 0.72), sofaEspressoMat);
  sideBench.position.set(halfWidth - 2.6, 0.525, backZ + 1.45);
  sideBench.castShadow = true;
  group.add(sideBench);

  // Left & Right green paneled walls with 4 Mughal damask wallpaper frames & yellow cove LEDs
  // (attached to leftWallGroup / rightWallGroup so orbiting outside cleanly hides the near wall!)
  const sideWalls = [-1, 1];
  for (const side of sideWalls) {
    const targetWall = side < 0 ? leftWallGroup : rightWallGroup;
    const wall = new THREE.Mesh(
      new THREE.PlaneGeometry(extendedDepth, wallHeight),
      greenWall
    );
    wall.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
    wall.position.set(side * halfWidth, wallHeight / 2, roomCenterZ);
    wall.receiveShadow = true;
    targetWall.add(wall);

    // Baseboard and subtle mid-rail molding
    const baseboard = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.38, extendedDepth),
      greenMolding
    );
    baseboard.position.set(side * (halfWidth - 0.09), 0.19, roomCenterZ);
    targetWall.add(baseboard);

    const lowerRail = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.14, extendedDepth),
      greenMolding
    );
    lowerRail.position.set(side * (halfWidth - 0.08), 1.9, roomCenterZ);
    targetWall.add(lowerRail);

    const upperRail = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.14, extendedDepth),
      greenMolding
    );
    upperRail.position.set(side * (halfWidth - 0.08), 6.9, roomCenterZ);
    targetWall.add(upperRail);

    // 4 evenly spaced recessed floral damask panels lit from all 4 inner edges with warm yellow cove LEDs
    const panelCount = 4;
    const usableSpan = roomDepth * 0.88;
    const step = usableSpan / panelCount;
    const panelW = Math.min(4.0, step * 0.72);
    const panelH = 4.3;

    for (let i = 0; i < panelCount; i += 1) {
      const z = -usableSpan / 2 + step * (i + 0.5);
      const panel = new THREE.Group();
      panel.position.set(side * (halfWidth - 0.1), 4.4, z);
      panel.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;

      const paper = new THREE.Mesh(
        new THREE.PlaneGeometry(panelW, panelH),
        wallpaper
      );
      paper.position.z = 0.03;
      paper.receiveShadow = true;
      panel.add(paper);

      // Glowing yellow inner cove LED perimeter on all 4 sides
      const coveThick = 0.075;
      const topLed = new THREE.Mesh(new THREE.BoxGeometry(panelW + 0.08, coveThick, 0.05), yellowCoveLed);
      topLed.position.set(0, panelH / 2 + 0.02, 0.06);
      const botLed = topLed.clone();
      botLed.position.y = -panelH / 2 - 0.02;
      const leftLed = new THREE.Mesh(new THREE.BoxGeometry(coveThick, panelH + 0.08, 0.05), yellowCoveLed);
      leftLed.position.set(-panelW / 2 - 0.02, 0, 0.06);
      const rightLed = leftLed.clone();
      rightLed.position.x = panelW / 2 + 0.02;
      panel.add(topLed, botLed, leftLed, rightLed);

      // Crisp green outer shadowbox frame molding
      const fw = 0.22;
      const frameTop = new THREE.Mesh(new THREE.BoxGeometry(panelW + fw * 2, fw, 0.18), greenMolding);
      frameTop.position.set(0, panelH / 2 + fw / 2, 0.1);
      const frameBot = frameTop.clone();
      frameBot.position.y = -panelH / 2 - fw / 2;
      const frameL = new THREE.Mesh(new THREE.BoxGeometry(fw, panelH + fw * 2, 0.18), greenMolding);
      frameL.position.set(-panelW / 2 - fw / 2, 0, 0.1);
      const frameR = frameL.clone();
      frameR.position.x = panelW / 2 + fw / 2;
      panel.add(frameTop, frameBot, frameL, frameR);

      targetWall.add(panel);
    }

    // Subtle sleek white split AC unit high on left wall (echoes Image 1!)
    if (side < 0) {
      const ac = new THREE.Mesh(
        new THREE.BoxGeometry(0.42, 0.56, 2.35),
        new THREE.MeshStandardMaterial({ color: 0xf1f3f0, roughness: 0.35 })
      );
      ac.position.set(side * (halfWidth - 0.25), 7.65, halfDepth * 0.28);
      targetWall.add(ac);
    }
  }

  // Iconic GT Galaxy interlocking geometric white LED ceiling strips (attached to ceilingGroup for clean top views!)
  const addCeilStrip = (w: number, d: number, x: number, z: number, rotY = 0) => {
    const strip = new THREE.Mesh(
      new THREE.BoxGeometry(w, 0.045, d),
      whiteCeilingLed
    );
    strip.position.set(x, wallHeight - 0.045, z);
    strip.rotation.y = rotY;
    ceilingGroup.add(strip);
  };

  const addLedRect = (rw: number, rd: number, cx: number, cz: number, thick = 0.095) => {
    addCeilStrip(rw, thick, cx, cz - rd / 2);
    addCeilStrip(rw, thick, cx, cz + rd / 2);
    addCeilStrip(thick, rd, cx - rw / 2, cz);
    addCeilStrip(thick, rd, cx + rw / 2, cz);
  };

  // Nested outer, middle, and inner geometric ceiling frames
  const outerW = roomWidth * 0.84;
  const outerD = roomDepth * 0.78;
  addLedRect(outerW, outerD, 0, -roomDepth * 0.02, 0.11);
  addLedRect(outerW * 0.72, outerD * 0.72, 0, -roomDepth * 0.02, 0.095);
  addLedRect(outerW * 0.44, outerD * 0.46, 0, -roomDepth * 0.02, 0.085);

  // Small overlapping rotated square loops along the geometric corners (signature ceiling motif!)
  const loopCoords = [
    [-outerW * 0.36, -outerD * 0.36],
    [outerW * 0.36, -outerD * 0.36],
    [-outerW * 0.36, outerD * 0.32],
    [outerW * 0.36, outerD * 0.32],
    [-outerW * 0.22, -outerD * 0.24],
    [outerW * 0.22, -outerD * 0.24],
    [-outerW * 0.22, outerD * 0.2],
    [outerW * 0.22, outerD * 0.2],
  ];
  for (const [lx, lz] of loopCoords) {
    const s = 1.45;
    addCeilStrip(s, 0.08, lx, lz - s / 2);
    addCeilStrip(s, 0.08, lx, lz + s / 2);
    addCeilStrip(0.08, s, lx - s / 2, lz);
    addCeilStrip(0.08, s, lx + s / 2, lz);
  }

  // 140 twinkling fiber-optic pin-star lights scattered across the dark matte ceiling
  const starGeo = new THREE.SphereGeometry(0.028, 5, 4);
  const starCount = 140;
  const stars = new THREE.InstancedMesh(starGeo, starPinMat, starCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < starCount; i += 1) {
    const sx = (((i * 37) % 100) / 100 - 0.5) * (roomWidth * 0.94);
    const sz = (((i * 61) % 100) / 100 - 0.5) * (extendedDepth * 0.94) + roomCenterZ;
    const sc = 0.65 + ((i * 17) % 10) * 0.1;
    dummy.position.set(sx, wallHeight - 0.03, sz);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    stars.setMatrixAt(i, dummy.matrix);
  }
  stars.instanceMatrix.needsUpdate = true;
  ceilingGroup.add(stars);

  // Soft warm yellow cove bounces near left & right green walls + clean white ceiling fill
  const bounceCoords = [
    [-halfWidth + 1.2, 4.8, -halfDepth * 0.3],
    [-halfWidth + 1.2, 4.8, halfDepth * 0.3],
    [halfWidth - 1.2, 4.8, -halfDepth * 0.3],
    [halfWidth - 1.2, 4.8, halfDepth * 0.3],
    [0, 5.5, backZ + 1.4],
  ] as const;
  for (const [x, y, z] of bounceCoords) {
    const bounce = new THREE.PointLight(
      z < backZ + 2 ? 0xfff1cc : 0xebe456,
      11,
      12,
      1.65
    );
    bounce.position.set(x, y, z);
    group.add(bounce);
  }

  scene.add(group);
  return group;
}

/** Stadium oval helper with optional recessed flat dealer cutout on top edge (+Y => world -Z). */
function makeStadiumPath(
  halfW: number,
  halfD: number,
  withDealerCutout: boolean,
  cutoutHalfW = 1.05,
  cutoutDepth = 0.32
): THREE.Shape {
  const r = Math.min(halfD, halfW);
  const straight = Math.max(0.05, halfW - r);
  const s = new THREE.Shape();

  // Start at top-left straight shoulder (+Y => world -Z dealer side)
  s.moveTo(-straight, halfD);
  if (withDealerCutout) {
    s.lineTo(-cutoutHalfW, halfD);
    s.quadraticCurveTo(-cutoutHalfW + 0.08, halfD - cutoutDepth, -cutoutHalfW + 0.24, halfD - cutoutDepth);
    s.lineTo(cutoutHalfW - 0.24, halfD - cutoutDepth);
    s.quadraticCurveTo(cutoutHalfW - 0.08, halfD - cutoutDepth, cutoutHalfW, halfD);
  }
  s.lineTo(straight, halfD);
  // Right semicircle
  s.absarc(straight, 0, r, Math.PI / 2, -Math.PI / 2, true);
  // Bottom player straight edge (-Y => world +Z)
  s.lineTo(-straight, -halfD);
  // Left semicircle
  s.absarc(-straight, 0, r, -Math.PI / 2, Math.PI / 2, true);
  s.closePath();
  return s;
}

function makeStadiumRingShape(
  outerW: number,
  outerD: number,
  innerW: number,
  innerD: number,
  withDealerCutout: boolean
): THREE.Shape {
  const outer = makeStadiumPath(outerW, outerD, withDealerCutout, 1.08, 0.34);
  const holeShape = makeStadiumPath(innerW, innerD, withDealerCutout, 1.0, 0.3);
  const holePath = new THREE.Path(holeShape.getPoints(72));
  outer.holes.push(holePath);
  return outer;
}

function normalizeShapeUVs(geo: THREE.BufferGeometry, halfW: number, halfD: number) {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    uv.setXY(i, (x + halfW) / (halfW * 2), (y + halfD) / (halfD * 2));
  }
  uv.needsUpdate = true;
}

export type SharedTableAssets = {
  railGeo: THREE.BufferGeometry;
  innerRingGeo: THREE.BufferGeometry;
  outerGoldEdgeGeo: THREE.BufferGeometry;
  tableBodyGeo: THREE.BufferGeometry;
  feltGeo: THREE.BufferGeometry;
  dealerBadgeGeo: THREE.BufferGeometry;
  dealerTrayGeo: THREE.BufferGeometry;
  pedestalGeo: THREE.BufferGeometry;
  pedestalFootGeo: THREE.BufferGeometry;
  footrestRailGeo: THREE.BufferGeometry;
  cupBowlGeo: THREE.BufferGeometry;
  cupRimGeo: THREE.BufferGeometry;
  shadowGeo: THREE.BufferGeometry;
  railMat: THREE.MeshPhysicalMaterial;
  bettingRingMat: THREE.MeshStandardMaterial;
  goldMat: THREE.MeshPhysicalMaterial;
  steelMat: THREE.MeshPhysicalMaterial;
  cupInteriorMat: THREE.MeshStandardMaterial;
  bronzePedestalMat: THREE.MeshPhysicalMaterial;
  darkWoodMat: THREE.MeshStandardMaterial;
  feltMat: THREE.MeshStandardMaterial;
  dealerBadgeMat: THREE.MeshBasicMaterial;
  shadowMat: THREE.MeshBasicMaterial;
  dispose: () => void;
};

export function createSharedTableAssets(
  textures: ProceduralTextureBundle
): SharedTableAssets {
  // Stadium silhouette with authentic dealer cutout matching the overhead GT Galaxy table photo (Image 3)
  const railShape = makeStadiumRingShape(3.98, 2.42, 3.36, 1.82, true);
  const railGeo = new THREE.ExtrudeGeometry(railShape, {
    depth: 0.19,
    bevelEnabled: true,
    bevelThickness: 0.085,
    bevelSize: 0.06,
    bevelSegments: 4,
    curveSegments: 32,
  });
  railGeo.rotateX(-Math.PI / 2);

  // Sleek flat grey-taupe wood racetrack betting ring inset directly inside the green leather rail
  const ringShape = makeStadiumRingShape(3.38, 1.84, 2.86, 1.38, true);
  const innerRingGeo = new THREE.ExtrudeGeometry(ringShape, {
    depth: 0.045,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 2,
    curveSegments: 32,
  });
  normalizeShapeUVs(innerRingGeo, 3.38, 1.84);
  innerRingGeo.rotateX(-Math.PI / 2);

  // Subtle brass edge trim band hugging outer skirt rim
  const trimShape = makeStadiumRingShape(4.0, 2.44, 3.92, 2.36, true);
  const outerGoldEdgeGeo = new THREE.ExtrudeGeometry(trimShape, {
    depth: 0.045,
    bevelEnabled: false,
    curveSegments: 32,
  });
  outerGoldEdgeGeo.rotateX(-Math.PI / 2);

  // Solid walnut under-rail table body skirt
  const bodyShape = makeStadiumPath(3.92, 2.36, true, 1.08, 0.34);
  const tableBodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
    depth: 0.28,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.02,
    bevelSegments: 2,
    curveSegments: 32,
  });
  tableBodyGeo.rotateX(-Math.PI / 2);

  // Inner champagne-tan GT speed-cloth playing surface
  const feltShape = makeStadiumPath(2.9, 1.42, true, 1.0, 0.3);
  const feltGeo = new THREE.ShapeGeometry(feltShape, 36);
  normalizeShapeUVs(feltGeo, 2.9, 1.42);
  feltGeo.rotateX(-Math.PI / 2);

  // GT Galaxy T-shaped black dealer panel sized cleanly inside the stadium felt
  const dealerBadgeGeo = new THREE.PlaneGeometry(4.05, 2.15);
  // Brushed stainless steel card drop / dealer chip tray plate at dealer notch
  const dealerTrayGeo = new THREE.BoxGeometry(0.92, 0.032, 0.22);

  const pedestalGeo = new THREE.CylinderGeometry(0.92, 1.04, 0.96, 40);
  const pedestalFootGeo = new THREE.CylinderGeometry(1.42, 1.56, 0.12, 48);
  const footrestRailGeo = new THREE.TorusGeometry(1.62, 0.055, 12, 64);

  const cupBowlGeo = new THREE.CylinderGeometry(0.165, 0.135, 0.13, 24, 1, true);
  const cupRimGeo = new THREE.TorusGeometry(0.168, 0.034, 10, 28);
  const shadowGeo = new THREE.PlaneGeometry(8.8, 5.5);

  // Authentic deep hunter/emerald green padded leather armrest rail from Image 3
  const railMat = new THREE.MeshPhysicalMaterial({
    color: 0x2e5e4e,
    bumpMap: textures.leatherBump,
    bumpScale: 0.005,
    roughnessMap: textures.leatherRoughness,
    roughness: 0.48,
    metalness: 0.04,
    sheen: 0.22,
    sheenColor: new THREE.Color(0x528977),
  });

  // Cool grey-taupe linear brushed oak betting racetrack from Image 3
  const bettingRingMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.bettingRingWood,
    roughness: 0.36,
    metalness: 0.06,
  });

  // Gleaming brushed brass/gold cup holders & trim
  const goldMat = new THREE.MeshPhysicalMaterial({
    color: 0xd6b058,
    metalness: 0.92,
    roughness: 0.2,
    envMapIntensity: 1.45,
  });

  const steelMat = new THREE.MeshPhysicalMaterial({
    color: 0xc2c8ce,
    metalness: 0.88,
    roughness: 0.26,
    envMapIntensity: 1.3,
  });

  const cupInteriorMat = new THREE.MeshStandardMaterial({
    color: 0x8d6728,
    metalness: 0.78,
    roughness: 0.32,
  });

  // Dark espresso fluted pedestal from Images 1 & 3
  const bronzePedestalMat = new THREE.MeshPhysicalMaterial({
    color: 0x452d20,
    bumpMap: textures.bronzeFlutedBump,
    bumpScale: 0.05,
    metalness: 0.28,
    roughness: 0.42,
  });

  const darkWoodMat = new THREE.MeshStandardMaterial({
    color: 0x382419,
    map: textures.walnutColor,
    roughness: 0.42,
    metalness: 0.06,
  });

  const feltMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.feltColor,
    bumpMap: textures.feltBump,
    bumpScale: 0.004,
    roughness: 0.9,
  });

  const dealerBadgeMat = new THREE.MeshBasicMaterial({
    map: textures.dealerBadgeMap,
    transparent: true,
    depthWrite: false,
  });

  const shadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadowMap,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
  });

  return {
    railGeo,
    innerRingGeo,
    outerGoldEdgeGeo,
    tableBodyGeo,
    feltGeo,
    dealerBadgeGeo,
    dealerTrayGeo,
    pedestalGeo,
    pedestalFootGeo,
    footrestRailGeo,
    cupBowlGeo,
    cupRimGeo,
    shadowGeo,
    railMat,
    bettingRingMat,
    goldMat,
    steelMat,
    cupInteriorMat,
    bronzePedestalMat,
    darkWoodMat,
    feltMat,
    dealerBadgeMat,
    shadowMat,
    dispose: () => {
      [
        railGeo,
        innerRingGeo,
        outerGoldEdgeGeo,
        tableBodyGeo,
        feltGeo,
        dealerBadgeGeo,
        dealerTrayGeo,
        pedestalGeo,
        pedestalFootGeo,
        footrestRailGeo,
        cupBowlGeo,
        cupRimGeo,
        shadowGeo,
      ].forEach((g) => g.dispose());
      [
        railMat,
        bettingRingMat,
        goldMat,
        steelMat,
        cupInteriorMat,
        bronzePedestalMat,
        darkWoodMat,
        feltMat,
        dealerBadgeMat,
        shadowMat,
      ].forEach((m) => m.dispose());
    },
  };
}

export function buildPokerTableGroup(
  table: FloorTable,
  assets: SharedTableAssets,
  origin: THREE.Vector3
) {
  const group = new THREE.Group();
  group.position.copy(origin);

  // Soft floor contact shadow directly beneath the stadium table
  const tableShadow = new THREE.Mesh(assets.shadowGeo, assets.shadowMat);
  tableShadow.rotation.x = -Math.PI / 2;
  tableShadow.position.y = 0.008;
  group.add(tableShadow);

  // Dark walnut fluted pedestal + plinth + gleaming brass footrest ring
  const footPlinth = new THREE.Mesh(assets.pedestalFootGeo, assets.darkWoodMat);
  footPlinth.scale.set(1.28, 1, 0.72);
  footPlinth.position.y = 0.06;
  footPlinth.castShadow = true;
  footPlinth.receiveShadow = true;
  group.add(footPlinth);

  const footrest = new THREE.Mesh(assets.footrestRailGeo, assets.goldMat);
  footrest.rotation.x = Math.PI / 2;
  footrest.scale.set(1.22, 0.72, 1);
  footrest.position.y = 0.24;
  group.add(footrest);

  if (table.zone === "VIP") {
    // Signature glowing vertical-slatted VIP copper/rose-bronze drum pedestal (Images 1, 2 & 3)
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xfff5dc,
      toneMapped: false,
    });
    const copperMat = new THREE.MeshPhysicalMaterial({
      color: 0xb07556,
      metalness: 0.78,
      roughness: 0.26,
      envMapIntensity: 1.4,
    });
    const glowingCore = new THREE.Mesh(
      new THREE.CylinderGeometry(0.84, 0.92, 0.98, 36),
      coreMat
    );
    glowingCore.scale.set(1.25, 1, 0.71);
    glowingCore.position.y = 0.6;
    group.add(glowingCore);

    // 26 brushed copper vertical slats encircling the glowing core
    const slatGeo = new THREE.BoxGeometry(0.065, 1.0, 0.085);
    const slatCount = 26;
    const slats = new THREE.InstancedMesh(slatGeo, copperMat, slatCount);
    const slatDummy = new THREE.Object3D();
    for (let i = 0; i < slatCount; i += 1) {
      const a = (i / slatCount) * Math.PI * 2;
      const sx = Math.cos(a) * 1.18;
      const sz = Math.sin(a) * 0.73;
      slatDummy.position.set(sx, 0.6, sz);
      slatDummy.rotation.set(0, -a, 0);
      slatDummy.updateMatrix();
      slats.setMatrixAt(i, slatDummy.matrix);
    }
    slats.instanceMatrix.needsUpdate = true;
    group.add(slats);

    // Top & bottom brushed copper trim collars
    const collarGeo = new THREE.TorusGeometry(1.16, 0.055, 10, 48);
    const bottomCollar = new THREE.Mesh(collarGeo, copperMat);
    bottomCollar.rotation.x = Math.PI / 2;
    bottomCollar.scale.set(1.04, 0.64, 1);
    bottomCollar.position.y = 0.14;
    const topCollar = bottomCollar.clone();
    topCollar.position.y = 1.07;
    group.add(bottomCollar, topCollar);

    // Warm under-table floor glow bathing the carpet beneath the VIP pedestal
    const underGlow = new THREE.PointLight(0xffe1b0, 14, 7.5, 1.8);
    underGlow.position.set(0, 0.52, 0);
    group.add(underGlow);
  } else {
    const pedestal = new THREE.Mesh(assets.pedestalGeo, assets.bronzePedestalMat);
    pedestal.scale.set(1.26, 1, 0.72);
    pedestal.position.y = 0.59;
    pedestal.castShadow = true;
    pedestal.receiveShadow = true;
    group.add(pedestal);
  }

  // Solid tabletop base skirt with dealer cutout
  const tabletop = new THREE.Mesh(assets.tableBodyGeo, assets.darkWoodMat);
  tabletop.position.y = 1.08;
  tabletop.castShadow = true;
  tabletop.receiveShadow = true;
  group.add(tabletop);

  // Thin outer brass trim band
  const goldTrim = new THREE.Mesh(assets.outerGoldEdgeGeo, assets.goldMat);
  goldTrim.position.y = 1.32;
  group.add(goldTrim);

  // Deep hunter-green padded leather armrest rail with dealer cutout
  const rail = new THREE.Mesh(assets.railGeo, assets.railMat);
  rail.position.y = 1.37;
  rail.castShadow = true;
  rail.receiveShadow = true;
  group.add(rail);

  // Sleek grey-taupe laminated wood racetrack betting ring
  const bettingRing = new THREE.Mesh(assets.innerRingGeo, assets.bettingRingMat);
  bettingRing.position.y = 1.39;
  bettingRing.receiveShadow = true;
  group.add(bettingRing);

  // Warm champagne-tan GT monogram speed-cloth playing surface
  const felt = new THREE.Mesh(assets.feltGeo, assets.feltMat);
  felt.position.y = 1.448;
  felt.receiveShadow = true;
  group.add(felt);

  // GT Galaxy T-shaped black dealer panel aligned so stem meets the dealer cutout on -Z (Image 3!)
  const dealerBadge = new THREE.Mesh(assets.dealerBadgeGeo, assets.dealerBadgeMat);
  dealerBadge.rotation.set(-Math.PI / 2, 0, Math.PI);
  dealerBadge.position.set(0, 1.454, 0.08);
  group.add(dealerBadge);

  // Brushed stainless steel card drop / dealer chip plate right at the dealer cutout edge
  const dealerTray = new THREE.Mesh(assets.dealerTrayGeo, assets.steelMat);
  dealerTray.position.set(0, 1.46, -1.28);
  group.add(dealerTray);

  // Floating table title badge
  const tableSprite = makeLabelSprite(
    table.name,
    "rgba(24, 59, 44, 0.94)",
    "#FFF8F0",
    "rgba(229, 223, 42, 0.68)"
  );
  tableSprite.scale.set(3.2, 0.62, 1);
  tableSprite.position.set(0, 3.12, 0);
  group.add(tableSprite);

  return group;
}

/**
 * Sample a point along the solid player rail centerline (clockwise from top-right
 * edge flanking the dealer cutout, around right curve, front straight, left curve,
 * to top-left edge) so every brass cup holder rests securely on the green leather
 * rail and never floats over the dealer cutout notch at -Z.
 */
function samplePlayerRailPoint(fraction: number): [number, number] {
  const straight = 1.55;
  const radius = 2.12;
  const stub = 0.28; // top shoulder from |x|=1.27 to |x|=1.55
  const arc = Math.PI * radius;
  const bottom = straight * 2;
  const totalLen = stub + arc + bottom + arc + stub;
  let dist = THREE.MathUtils.clamp(fraction, 0, 1) * totalLen;

  if (dist <= stub) {
    return [1.27 + dist, -radius];
  }
  dist -= stub;
  if (dist <= arc) {
    const angle = -Math.PI / 2 + (dist / arc) * Math.PI;
    return [straight + Math.cos(angle) * radius, Math.sin(angle) * radius];
  }
  dist -= arc;
  if (dist <= bottom) {
    return [straight - dist, radius];
  }
  dist -= bottom;
  if (dist <= arc) {
    const angle = Math.PI / 2 + (dist / arc) * Math.PI;
    return [-straight + Math.cos(angle) * radius, Math.sin(angle) * radius];
  }
  dist -= arc;
  return [-straight + Math.min(dist, stub), -radius];
}

/**
 * Instanced brass/gold recessed cup holders spaced evenly along the solid
 * forest-green padded rail for any seat count (7, 9, 10, up to 12 seats),
 * skipping the recessed dealer cutout notch at -Z.
 */
export function buildInstancedCupHolders(
  tables: FloorTable[],
  tablePositions: Map<string, THREE.Vector3>,
  assets: SharedTableAssets
) {
  const positions: THREE.Vector3[] = [];
  tables.forEach((table) => {
    const origin = tablePositions.get(table.id) ?? new THREE.Vector3();
    const cupCount = Math.min(12, Math.max(table.chairs.length || table.seats, 4));
    for (let cup = 0; cup < cupCount; cup += 1) {
      const fraction = cupCount === 1 ? 0.5 : cup / (cupCount - 1);
      const [ox, oz] = samplePlayerRailPoint(fraction);
      positions.push(new THREE.Vector3(origin.x + ox, 1.63, origin.z + oz));
    }
  });

  const safeCount = Math.max(1, positions.length);
  const bowls = new THREE.InstancedMesh(assets.cupBowlGeo, assets.cupInteriorMat, safeCount);
  const rims = new THREE.InstancedMesh(assets.cupRimGeo, assets.goldMat, safeCount);
  const dummy = new THREE.Object3D();

  positions.forEach((pos, idx) => {
    dummy.position.set(pos.x, pos.y - 0.04, pos.z);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    bowls.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(pos.x, pos.y + 0.028, pos.z);
    dummy.rotation.set(Math.PI / 2, 0, 0);
    dummy.updateMatrix();
    rims.setMatrixAt(idx, dummy.matrix);
  });

  bowls.instanceMatrix.needsUpdate = true;
  rims.instanceMatrix.needsUpdate = true;

  const group = new THREE.Group();
  group.add(bowls, rims);
  return group;
}

export { makeLabelSprite };
