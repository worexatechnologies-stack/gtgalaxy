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

/** The member booking room is modelled around the supplied GT Galaxy venue photos. */
export function buildMemberClubRoom(
  scene: THREE.Scene,
  textures: ProceduralTextureBundle,
  roomWidth: number,
  roomDepth: number,
  frontExtension = 0
) {
  const group = new THREE.Group();
  const halfWidth = roomWidth / 2;
  const halfDepth = roomDepth / 2;
  const extendedDepth = roomDepth + frontExtension;
  const roomCenterZ = frontExtension / 2;
  const wallHeight = 10.4;

  // Keep the floor texture at a stable scale as the room extends to fit portrait cameras.
  textures.carpetColor.repeat.set(2.6, (2.2 * extendedDepth) / roomDepth);
  textures.carpetBump.repeat.set(2.6, (2.2 * extendedDepth) / roomDepth);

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

  const greenWall = new THREE.MeshStandardMaterial({
    color: 0x176a35,
    bumpMap: textures.wallPlasterBump,
    bumpScale: 0.012,
    roughness: 0.86,
  });
  const featureWall = new THREE.MeshStandardMaterial({
    color: 0x211916,
    map: textures.walnutColor,
    bumpMap: textures.wallPlasterBump,
    bumpScale: 0.018,
    roughness: 0.78,
  });
  const darkFluting = new THREE.MeshStandardMaterial({
    color: 0x100e0d,
    roughness: 0.74,
  });
  const walnutTrim = new THREE.MeshStandardMaterial({
    color: 0x684631,
    map: textures.walnutColor,
    roughness: 0.48,
  });
  const wallpaper = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.wallpaperColor,
    roughness: 0.92,
    side: THREE.DoubleSide,
  });
  const goldTrim = new THREE.MeshPhysicalMaterial({
    color: 0xd5aa5a,
    metalness: 0.78,
    roughness: 0.28,
  });
  const led = new THREE.MeshBasicMaterial({
    color: 0xffd64c,
    toneMapped: false,
  });
  const warmLed = new THREE.MeshBasicMaterial({
    color: 0xffe8ae,
    toneMapped: false,
  });

  const backZ = -halfDepth;
  const back = new THREE.Mesh(
    new THREE.PlaneGeometry(roomWidth, wallHeight),
    featureWall
  );
  back.position.set(0, wallHeight / 2, backZ);
  back.receiveShadow = true;
  group.add(back);

  const sideWalls = [-1, 1];
  for (const side of sideWalls) {
    const wall = new THREE.Mesh(
      new THREE.PlaneGeometry(extendedDepth, wallHeight),
      greenWall
    );
    wall.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
    wall.position.set(side * halfWidth, wallHeight / 2, roomCenterZ);
    wall.receiveShadow = true;
    group.add(wall);

    // Deep green panels with warm timber rails match the real room's wall rhythm.
    for (const y of [0.62, 1.95, 3.18, 7.62, 9.28]) {
      const rail = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, y === 0.62 ? 0.26 : 0.105, extendedDepth),
        walnutTrim
      );
      rail.position.set(side * (halfWidth - 0.075), y, roomCenterZ);
      rail.castShadow = true;
      group.add(rail);
    }

    const panelCenters = [-halfDepth * 0.5, 0, halfDepth * 0.5];
    for (const z of panelCenters) {
      const panel = new THREE.Group();
      panel.position.set(side * (halfWidth - 0.115), 5.35, z);
      panel.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;

      const paper = new THREE.Mesh(new THREE.PlaneGeometry(3.12, 3.55), wallpaper);
      paper.position.z = 0.045;
      paper.receiveShadow = true;
      panel.add(paper);

      const framePieces = [
        { x: -1.66, y: 0, w: 0.13, h: 3.86 },
        { x: 1.66, y: 0, w: 0.13, h: 3.86 },
        { x: 0, y: -1.86, w: 3.45, h: 0.15 },
        { x: 0, y: 1.86, w: 3.45, h: 0.15 },
      ];
      for (const part of framePieces) {
        const frame = new THREE.Mesh(
          new THREE.BoxGeometry(part.w, part.h, 0.12),
          walnutTrim
        );
        frame.position.set(part.x, part.y, 0.1);
        frame.castShadow = true;
        panel.add(frame);
      }

      // Fine brass inner pinstripe catches the warm wall wash.
      for (const x of [-1.5, 1.5]) {
        const strip = new THREE.Mesh(
          new THREE.BoxGeometry(0.025, 3.42, 0.025),
          goldTrim
        );
        strip.position.set(x, 0, 0.17);
        panel.add(strip);
      }
      group.add(panel);
    }

    // Tall warm LED reveals between wallpaper panels, as in the venue photos.
    for (const z of [-halfDepth * 0.75, -halfDepth * 0.25, halfDepth * 0.25, halfDepth * 0.75]) {
      const reveal = new THREE.Mesh(
        new THREE.BoxGeometry(0.065, 5.9, 0.045),
        led
      );
      reveal.position.set(side * (halfWidth - 0.19), 5.25, z);
      group.add(reveal);
    }
  }

  // Dark ribbed feature wall and a small illuminated GT Galaxy plaque.
  const featureWidth = Math.min(roomWidth * 0.76, 15.5);
  const featurePanel = new THREE.Mesh(
    new THREE.BoxGeometry(featureWidth, 7.2, 0.12),
    darkFluting
  );
  featurePanel.position.set(0, 5.3, backZ + 0.08);
  group.add(featurePanel);
  const ribCount = Math.floor(featureWidth / 0.22);
  for (let index = 0; index < ribCount; index += 1) {
    const x = -featureWidth / 2 + 0.12 + index * 0.22;
    const rib = new THREE.Mesh(
      new THREE.BoxGeometry(0.035, 7.15, 0.045),
      featureWall
    );
    rib.position.set(x, 5.3, backZ + 0.16);
    group.add(rib);
  }

  const plaque = new THREE.Mesh(
    new THREE.BoxGeometry(3.2, 2.35, 0.11),
    new THREE.MeshStandardMaterial({
      color: 0x30231b,
      emissive: 0x21160d,
      emissiveIntensity: 0.5,
      roughness: 0.55,
    })
  );
  plaque.position.set(-featureWidth * 0.3, 3.75, backZ + 0.22);
  group.add(plaque);
  const logo = makeLabelSprite(
    "♠ GT GALAXY",
    "rgba(31, 22, 17, 0.96)",
    "#F5D47F",
    "rgba(255, 201, 93, 0.96)"
  );
  logo.scale.set(2.75, 0.72, 1);
  logo.position.set(-featureWidth * 0.3, 3.8, backZ + 0.31);
  group.add(logo);

  // Gold reveal lines and soft white ceiling-light geometry complete the club look.
  const ceilingStrip = (width: number, depth: number, x: number, z: number) => {
    const strip = new THREE.Mesh(
      new THREE.BoxGeometry(width, 0.035, depth),
      warmLed
    );
    strip.position.set(x, wallHeight - 0.07, z);
    group.add(strip);
  };
  ceilingStrip(roomWidth * 0.82, 0.08, 0, -roomDepth * 0.27);
  ceilingStrip(roomWidth * 0.66, 0.08, 0, roomDepth * 0.12);
  ceilingStrip(0.08, roomDepth * 0.58, -roomWidth * 0.28, -roomDepth * 0.06);
  ceilingStrip(0.08, roomDepth * 0.58, roomWidth * 0.28, -roomDepth * 0.06);
  ceilingStrip(4.8, 0.07, 0, -roomDepth * 0.04);
  ceilingStrip(0.07, 2.2, 0, -roomDepth * 0.04);

  const pinGeometry = new THREE.SphereGeometry(0.035, 6, 5);
  const pinLights = new THREE.InstancedMesh(pinGeometry, warmLed, 40);
  const pinDummy = new THREE.Object3D();
  for (let index = 0; index < 40; index += 1) {
    const x = ((index * 7) % 19 - 9) * (roomWidth / 20);
    const z = ((index * 11) % 17 - 8) * (roomDepth / 18);
    pinDummy.position.set(x, wallHeight - 0.055, z);
    pinDummy.updateMatrix();
    pinLights.setMatrixAt(index, pinDummy.matrix);
  }
  pinLights.instanceMatrix.needsUpdate = true;
  group.add(pinLights);

  const glowPositions = [
    [-halfWidth + 0.7, 5.4, 0],
    [halfWidth - 0.7, 5.4, 0],
    [0, 6.6, backZ + 0.6],
  ] as const;
  for (const [x, y, z] of glowPositions) {
    const glow = new THREE.PointLight(0xffd879, 12, 11, 1.7);
    glow.position.set(x, y, z);
    group.add(glow);
  }

  scene.add(group);
  return group;
}

export type SharedTableAssets = {
  railGeo: THREE.BufferGeometry;
  innerRingGeo: THREE.BufferGeometry;
  outerGoldEdgeGeo: THREE.BufferGeometry;
  tableBodyGeo: THREE.BufferGeometry;
  feltGeo: THREE.BufferGeometry;
  dealerBadgeGeo: THREE.BufferGeometry;
  pedestalGeo: THREE.BufferGeometry;
  pedestalFootGeo: THREE.BufferGeometry;
  footrestRailGeo: THREE.BufferGeometry;
  cupBowlGeo: THREE.BufferGeometry;
  cupRimGeo: THREE.BufferGeometry;
  shadowGeo: THREE.BufferGeometry;
  railMat: THREE.MeshPhysicalMaterial;
  bettingRingMat: THREE.MeshStandardMaterial;
  goldMat: THREE.MeshPhysicalMaterial;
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
  const railGeo = new THREE.TorusGeometry(2.96, 0.31, 20, 96);
  const innerRingGeo = new THREE.TorusGeometry(2.61, 0.17, 14, 96);
  const outerGoldEdgeGeo = new THREE.TorusGeometry(3.26, 0.036, 10, 96);
  const tableBodyGeo = new THREE.CylinderGeometry(3.16, 3.04, 0.38, 72);
  const feltGeo = new THREE.CircleGeometry(1, 72);
  feltGeo.scale(3.32, 1.98, 1);

  const dealerBadgeGeo = new THREE.PlaneGeometry(4.15, 2.55);
  const pedestalGeo = new THREE.CylinderGeometry(0.95, 1.05, 0.96, 40);
  const pedestalFootGeo = new THREE.CylinderGeometry(1.42, 1.56, 0.12, 48);
  const footrestRailGeo = new THREE.TorusGeometry(1.62, 0.055, 12, 64);

  const cupBowlGeo = new THREE.CylinderGeometry(0.185, 0.15, 0.14, 24, 1, true);
  const cupRimGeo = new THREE.TorusGeometry(0.185, 0.038, 10, 28);
  const shadowGeo = new THREE.PlaneGeometry(8.8, 5.6);

  // Authentic forest-green padded leather armrest rail from photos #1 & #3
  const railMat = new THREE.MeshPhysicalMaterial({
    color: 0x3e7869,
    bumpMap: textures.leatherBump,
    bumpScale: 0.005,
    roughnessMap: textures.leatherRoughness,
    roughness: 0.52,
    metalness: 0.04,
    sheen: 0.25,
    sheenColor: new THREE.Color(0x6b9d8d),
  });

  // Light grey-taupe wooden/laminate betting ring from photos #1 & #3
  const bettingRingMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.bettingRingWood,
    roughness: 0.38,
    metalness: 0.06,
  });

  // Polished brass/gold accents (cup holders, footrest ring, edge trim)
  const goldMat = new THREE.MeshPhysicalMaterial({
    color: 0xd4a64e,
    metalness: 0.92,
    roughness: 0.18,
    envMapIntensity: 1.35,
  });

  const cupInteriorMat = new THREE.MeshStandardMaterial({
    color: 0x845d23,
    metalness: 0.72,
    roughness: 0.32,
  });

  // Warm fluted copper/bronze oval pedestal directly inspired by photos #3 & #4
  const bronzePedestalMat = new THREE.MeshPhysicalMaterial({
    color: 0x7b4c39,
    bumpMap: textures.bronzeFlutedBump,
    bumpScale: 0.045,
    metalness: 0.58,
    roughness: 0.34,
  });

  const darkWoodMat = new THREE.MeshStandardMaterial({
    color: 0x3b261d,
    map: textures.walnutColor,
    roughness: 0.42,
    metalness: 0.06,
  });

  const feltMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.feltColor,
    bumpMap: textures.feltBump,
    bumpScale: 0.005,
    roughness: 0.92,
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
    pedestalGeo,
    pedestalFootGeo,
    footrestRailGeo,
    cupBowlGeo,
    cupRimGeo,
    shadowGeo,
    railMat,
    bettingRingMat,
    goldMat,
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

  // Soft floor contact shadow directly beneath the oval table
  const tableShadow = new THREE.Mesh(assets.shadowGeo, assets.shadowMat);
  tableShadow.rotation.x = -Math.PI / 2;
  tableShadow.position.y = 0.008;
  group.add(tableShadow);

  // Fluted warm copper/bronze oval pedestal + base plinth + brass footrest ring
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

  const pedestal = new THREE.Mesh(assets.pedestalGeo, assets.bronzePedestalMat);
  pedestal.scale.set(1.26, 1, 0.72);
  pedestal.position.y = 0.59;
  pedestal.castShadow = true;
  pedestal.receiveShadow = true;
  group.add(pedestal);

  // Solid tabletop base skirt
  const tabletop = new THREE.Mesh(assets.tableBodyGeo, assets.darkWoodMat);
  tabletop.scale.set(1.24, 1, 0.75);
  tabletop.position.y = 1.24;
  tabletop.castShadow = true;
  tabletop.receiveShadow = true;
  group.add(tabletop);

  // Forest green padded leather armrest rail
  const rail = new THREE.Mesh(assets.railGeo, assets.railMat);
  rail.rotation.x = Math.PI / 2;
  rail.scale.set(1.24, 0.75, 1);
  rail.position.y = 1.49;
  rail.castShadow = true;
  rail.receiveShadow = true;
  group.add(rail);

  // Light grey-taupe laminated betting ring (from photos #1 & #3)
  const bettingRing = new THREE.Mesh(assets.innerRingGeo, assets.bettingRingMat);
  bettingRing.rotation.x = Math.PI / 2;
  bettingRing.scale.set(1.26, 0.76, 0.16);
  bettingRing.position.y = 1.46;
  bettingRing.receiveShadow = true;
  group.add(bettingRing);

  // Thin outer brass/gold trim band
  const goldTrim = new THREE.Mesh(assets.outerGoldEdgeGeo, assets.goldMat);
  goldTrim.rotation.x = Math.PI / 2;
  goldTrim.scale.set(1.22, 0.74, 1);
  goldTrim.position.y = 1.46;
  group.add(goldTrim);

  // Warm golden-ochre GT monogram felt surface
  const felt = new THREE.Mesh(assets.feltGeo, assets.feltMat);
  felt.rotation.x = -Math.PI / 2;
  felt.position.y = 1.452;
  felt.receiveShadow = true;
  group.add(felt);

  // GT Galaxy T-shaped black dealer panel with double gold pinstripe
  const dealerBadge = new THREE.Mesh(assets.dealerBadgeGeo, assets.dealerBadgeMat);
  dealerBadge.rotation.x = -Math.PI / 2;
  dealerBadge.position.set(0, 1.462, -0.05);
  group.add(dealerBadge);

  // Floating table title badge
  const tableSprite = makeLabelSprite(
    table.name,
    "rgba(24, 59, 50, 0.94)",
    "#FFF8F0",
    "rgba(212, 166, 78, 0.65)"
  );
  tableSprite.scale.set(3.2, 0.62, 1);
  tableSprite.position.set(0, 3.12, 0);
  group.add(tableSprite);

  return group;
}

/**
 * Instanced brass/gold recessed cup holders across every table in the room.
 */
export function buildInstancedCupHolders(
  tables: FloorTable[],
  tablePositions: Map<string, THREE.Vector3>,
  assets: SharedTableAssets
) {
  const positions: THREE.Vector3[] = [];
  tables.forEach((table) => {
    const origin = tablePositions.get(table.id) ?? new THREE.Vector3();
    const cupCount = Math.max(table.chairs.length, 4);
    for (let cup = 0; cup < cupCount; cup += 1) {
      const angle = (cup / cupCount) * Math.PI * 2 - Math.PI / 2;
      positions.push(
        new THREE.Vector3(
          origin.x + Math.cos(angle) * 3.55,
          1.535,
          origin.z + Math.sin(angle) * 2.13
        )
      );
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

    dummy.position.set(pos.x, pos.y + 0.025, pos.z);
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
