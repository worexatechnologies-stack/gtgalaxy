"use client";

import * as React from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { gsap } from "gsap";
import Link from "next/link";
import {
  Armchair,
  Clock,
  Eye,
  RotateCcw,
  X,
} from "lucide-react";
import { ViewProfilePhotoButton } from "@/components/ui";
import { useAuthStore } from "@/store";
import { formatINR } from "@/utils";
import {
  CHAIR_STATUS_LABELS,
  type ChairVisualState,
  type FloorChair,
  type FloorTable,
  type HoveredChairInfo,
  type MemberProfileModalData,
} from "./scene/types";
import { createProceduralTextures } from "./scene/textures";
import {
  ChairHardwareInstances,
  createChairSharedAssets,
  getPaletteKeyForState,
  getRingVisuals,
} from "./scene/chairGeometry";
import {
  buildInstancedCupHolders,
  buildMemberClubRoom,
  buildLuxuryPokerRoom,
  buildPokerTableGroup,
  createSharedTableAssets,
  makeLabelSprite,
} from "./scene/tableAndRoom";

export type {
  ChairStatus,
  ChairVisualState,
  FloorChair,
  FloorTable,
} from "./scene/types";

interface Poker3DSeatSelectorProps {
  zone: "VIP" | "NORMAL";
  tables: FloorTable[];
  selectedChairIds: string[];
  bookingLocked?: boolean;
  immersiveMemberRoom?: boolean;
  readOnlyLabel?: string;
  maxSelectable?: number;
  confirmationPulseIds?: string[];
  onToggleChair: (table: FloorTable, chair: FloorChair) => void;
  onInspectChair?: (table: FloorTable, chair: FloorChair | null) => void;
}

type ChairMeshRecord = {
  index: number;
  chair: FloorChair;
  table: FloorTable;
  group: THREE.Group;
  seatMesh: THREE.Mesh;
  backFrontMesh: THREE.Mesh;
  backRearMesh: THREE.Mesh;
  backShellMesh: THREE.Mesh;
  lowerShellMesh: THREE.Mesh;
  armPadLeft: THREE.Mesh;
  armPadRight: THREE.Mesh;
  armFrameLeft: THREE.Mesh;
  armFrameRight: THREE.Mesh;
  ringMesh: THREE.Mesh;
  haloMesh: THREE.Mesh;
  visualState: ChairVisualState;
  liftState: { y: number };
  lastLiftY: number;
  ringPulse: gsap.core.Tween | null;
  haloPulse: gsap.core.Tween | null;
};

function formatSeatPrice(price: number | undefined): string {
  if (!price || price <= 0) return "Free";
  return formatINR(price);
}

function formatHoldRemaining(expiresAt: string | null): string | null {
  if (!expiresAt) return null;
  const ms = Date.parse(expiresAt) - Date.now();
  if (!Number.isFinite(ms) || ms <= 0) return null;
  const totalSec = Math.ceil(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function Poker3DSeatSelector({
  zone,
  tables,
  selectedChairIds,
  bookingLocked = false,
  immersiveMemberRoom = false,
  readOnlyLabel,
  confirmationPulseIds,
  onToggleChair,
  onInspectChair,
}: Poker3DSeatSelectorProps) {
  const viewportRef = React.useRef<HTMLDivElement | null>(null);
  const mountRef = React.useRef<HTMLDivElement | null>(null);
  const [focusedTableId, setFocusedTableId] = React.useState<string>("ALL");
  const [focusedChairId, setFocusedChairId] = React.useState<string | null>(null);
  const [show3DMobile, setShow3DMobile] = React.useState<boolean>(true);
  const [sceneReady, setSceneReady] = React.useState(false);
  const [webglError, setWebglError] = React.useState<string | null>(null);
  const [hoveredInfo, setHoveredInfo] = React.useState<HoveredChairInfo | null>(
    null
  );
  const [memberProfile, setMemberProfile] =
    React.useState<MemberProfileModalData | null>(null);
  const user = useAuthStore((state) => state.user);
  const canViewFullProfile = ["SUPER_ADMIN", "ADMIN", "RECEPTIONIST"].includes(
    user?.role ?? ""
  );

  const tablesRef = React.useRef(tables);
  const selectedRef = React.useRef(selectedChairIds);
  const bookingLockedRef = React.useRef(bookingLocked);
  const onToggleRef = React.useRef(onToggleChair);
  const onInspectRef = React.useRef(onInspectChair);
  const chairRecordsRef = React.useRef<ChairMeshRecord[]>([]);
  const hoveredInfoKeyRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    tablesRef.current = tables;
    selectedRef.current = selectedChairIds;
    bookingLockedRef.current = bookingLocked;
    onToggleRef.current = onToggleChair;
    onInspectRef.current = onInspectChair;
  }, [tables, selectedChairIds, bookingLocked, onToggleChair, onInspectChair]);

  const computeVisualState = React.useCallback(
    (chair: FloorChair, isHovered: boolean): ChairVisualState => {
      if (chair.bookedByMe) {
        return chair.bookedCheckedIn ? "MINE" : "MINE_PENDING";
      }
      if (chair.status === "BOOKED") {
        return chair.bookedCheckedIn ? "BOOKED" : "BOOKED_PENDING";
      }
      if (chair.status === "UNAVAILABLE") return "UNAVAILABLE";
      if (chair.status === "RESERVED") return "RESERVED";
      if (selectedRef.current.includes(chair.id)) {
        return "SELECTED";
      }
      if (chair.heldByMe) return "HELD_BY_ME";
      if (bookingLockedRef.current) return "LOCKED";
      if (isHovered) return "HOVERED";
      return "AVAILABLE";
    },
    []
  );

  // Trigger celebratory bounce animation on confirmed chairs
  React.useEffect(() => {
    if (!confirmationPulseIds || confirmationPulseIds.length === 0) return;
    confirmationPulseIds.forEach((chairId) => {
      const rec = chairRecordsRef.current.find((r) => r.chair.id === chairId);
      if (!rec) return;
      gsap.fromTo(
        rec.liftState,
        { y: 0 },
        {
          y: 0.22,
          duration: 0.28,
          yoyo: true,
          repeat: 3,
          ease: "power2.out",
        }
      );
      gsap.fromTo(
        rec.haloMesh.scale,
        { x: 1, y: 1, z: 1 },
        {
          x: 1.38,
          y: 1.38,
          z: 1,
          duration: 0.55,
          yoyo: true,
          repeat: 1,
          ease: "power2.out",
        }
      );
    });
  }, [confirmationPulseIds]);

  const structureKey = `${zone}:${immersiveMemberRoom ? "member-room" : "standard-room"}:${tables
    .map((t) => `${t.id}:${t.chairs.length}:${t.active ? 1 : 0}`)
    .join("|")}`;

  React.useEffect(() => {
    const container = mountRef.current;
    if (!container || tables.length === 0) return;

    const width = container.clientWidth || 720;
    const height = container.clientHeight || 400;
    const initialAspect = width / height;
    const isMobile = width < 640 || window.matchMedia("(pointer: coarse)").matches;
    const tableColumns = Math.min(3, Math.ceil(Math.sqrt(tables.length)));
    const tableRows = Math.ceil(tables.length / tableColumns);
    const maxSeatsAtTable = Math.max(
      0,
      ...tables.map((t) => Math.max(t.seats, t.chairs.length))
    );
    const isDenseLayout = maxSeatsAtTable >= 9;
    const tableSpacingX = isDenseLayout ? 13.6 : 12.6;
    const tableSpacingZ = isDenseLayout ? 11.6 : 11.2;
    const chairOrbitRx = isDenseLayout ? 5.28 : 5.18;
    const chairOrbitRz = isDenseLayout ? 3.56 : 3.36;
    const defaultTarget = new THREE.Vector3(0, 1.05, 0);
    const cameraElevation = THREE.MathUtils.degToRad(39);
    const verticalFovTangent = Math.tan(THREE.MathUtils.degToRad(20));
    const layoutWidth =
      (tableColumns - 1) * tableSpacingX + (isDenseLayout ? 12.4 : 11.2);
    const layoutDepth =
      (tableRows - 1) * tableSpacingZ + (isDenseLayout ? 8.2 : 7.2);
    const horizontalFit =
      layoutWidth / (2 * verticalFovTangent * initialAspect * 0.8);
    const verticalFit =
      (layoutDepth * Math.sin(cameraElevation) + 3.6) /
      (2 * verticalFovTangent * 0.8);
    const cameraDistance = Math.max(14, horizontalFit, verticalFit);
    const allCameraPosition = defaultTarget
      .clone()
      .add(
        new THREE.Vector3(
          0,
          Math.sin(cameraElevation) * cameraDistance,
          Math.cos(cameraElevation) * cameraDistance
        )
      );

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: isMobile ? "default" : "high-performance",
      });
    } catch (error) {
      console.error("Could not initialize Three.js WebGL renderer.", error);
      void Promise.resolve().then(() =>
        setWebglError(
          "3D view is unavailable on this browser/device. You can still select seats below."
        )
      );
      return;
    }

    renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2)
    );
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const handleContextLost = (event: Event) => {
      event.preventDefault();
      setWebglError(
        "3D view was paused to free graphics memory. Use Quick Chair Tap below or tap Retry."
      );
    };
    const handleContextRestored = () => {
      setWebglError(null);
      setSceneReady(true);
    };
    renderer.domElement.addEventListener(
      "webglcontextlost",
      handleContextLost,
      false
    );
    renderer.domElement.addEventListener(
      "webglcontextrestored",
      handleContextRestored,
      false
    );

    const scene = new THREE.Scene();
    const sceneBackground = new THREE.Color(
      immersiveMemberRoom ? (zone === "NORMAL" ? 0x162218 : 0x1b3027) : 0xcec2b2
    );
    scene.background = sceneBackground;
    scene.fog = new THREE.FogExp2(
      sceneBackground,
      immersiveMemberRoom ? 0.0022 : tables.length > 1 ? 0.0052 : 0.0082
    );

    // Realistic PBR environment reflections for chrome pedestals, brass cup holders & leather sheen
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;

    const camera = new THREE.PerspectiveCamera(
      40,
      initialAspect,
      0.1,
      Math.max(140, cameraDistance * 4)
    );
    camera.position.copy(allCameraPosition);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.075;
    controls.enablePan = true;
    controls.screenSpacePanning = false;
    controls.minDistance = 2.9;
    controls.maxDistance = Math.max(
      tables.length > 1 ? 56 : 22,
      cameraDistance * 1.65
    );
    controls.maxPolarAngle = Math.PI / 2.08;
    controls.minPolarAngle = 0.22;
    controls.target.copy(defaultTarget);
    controls.update();

    // Stop camera glide immediately when the user grabs the scene manually
    const cancelCameraTween = () => {
      gsap.killTweensOf(camera.position);
      gsap.killTweensOf(controls.target);
    };
    controls.addEventListener("start", cancelCameraTween);

    // Balanced bright architectural LED + warm club lighting (matches white ceiling LEDs & yellow coves)
    scene.add(new THREE.HemisphereLight(zone === "NORMAL" ? 0xf6f8f4 : 0xfff4e0, 0x363029, zone === "NORMAL" ? 1.55 : 1.35));

    const keyLight = new THREE.DirectionalLight(zone === "NORMAL" ? 0xfbf8f2 : 0xffe9c7, 2.35);
    keyLight.position.set(11, 20, 12);
    keyLight.castShadow = true;
    const shadowSize = isMobile ? 1024 : 2048;
    keyLight.shadow.mapSize.set(shadowSize, shadowSize);
    keyLight.shadow.camera.left = -28;
    keyLight.shadow.camera.right = 28;
    keyLight.shadow.camera.top = 24;
    keyLight.shadow.camera.bottom = -24;
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 65;
    keyLight.shadow.bias = -0.0002;
    keyLight.shadow.normalBias = 0.03;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xdbe4f0, 0.85);
    rimLight.position.set(-14, 11, -12);
    scene.add(rimLight);

    const warmPool = new THREE.PointLight(0xffcf87, 42, 42, 1.8);
    warmPool.position.set(0, 8.2, 2);
    scene.add(warmPool);

    // Procedural PBR textures, room architecture & shared table/chair assets
    const textures = createProceduralTextures(isMobile);
    const roomWidth = immersiveMemberRoom
      ? Math.max(22, tableColumns * tableSpacingX + 10)
      : Math.max(32, tableColumns * (tableSpacingX + 0.9) + 14);
    const roomDepth = immersiveMemberRoom
      ? Math.max(20, tableRows * tableSpacingZ + 8)
      : Math.max(26, tableRows * (tableSpacingZ + 0.8) + 12);
    const roomFrontExtension = immersiveMemberRoom
      ? Math.max(18, allCameraPosition.z + 10 - roomDepth / 2)
      : 0;

    const roomGroup = immersiveMemberRoom
      ? buildMemberClubRoom(
          scene,
          textures,
          roomWidth,
          roomDepth,
          roomFrontExtension,
          zone
        )
      : buildLuxuryPokerRoom(scene, textures, roomWidth, roomDepth);
    const roomCutaway = roomGroup.userData.cutaway as
      | {
          left: THREE.Group;
          right: THREE.Group;
          back: THREE.Group;
          ceiling: THREE.Group;
          halfWidth: number;
          halfDepth: number;
          wallHeight: number;
        }
      | undefined;
    const tableAssets = createSharedTableAssets(textures);
    const chairAssets = createChairSharedAssets(textures);

    const totalChairCount = tables.reduce((sum, t) => sum + t.chairs.length, 0);
    const hardwareInstances = new ChairHardwareInstances(
      chairAssets,
      totalChairCount,
      !isMobile
    );
    scene.add(hardwareInstances.group);

    const tablePositions = new Map<string, THREE.Vector3>();
    const chairRecords: ChairMeshRecord[] = [];
    const clickableMeshes: THREE.Object3D[] = [];
    const spriteResources: Array<{
      material: THREE.SpriteMaterial;
      map: THREE.Texture | null;
    }> = [];

    let chairIdx = 0;

    tables.forEach((table, tIdx) => {
      const column = tIdx % tableColumns;
      const row = Math.floor(tIdx / tableColumns);
      const origin = new THREE.Vector3(
        (column - (tableColumns - 1) / 2) * tableSpacingX,
        0,
        (row - (tableRows - 1) / 2) * tableSpacingZ
      );
      tablePositions.set(table.id, origin);

      const tableGroup = buildPokerTableGroup(table, tableAssets, origin);
      scene.add(tableGroup);

      const count = Math.max(1, table.chairs.length || table.seats);
      table.chairs.forEach((chair, cIdx) => {
        const angle = (cIdx / count) * Math.PI * 2 - Math.PI / 2;
        const worldPos = new THREE.Vector3(
          origin.x + Math.cos(angle) * chairOrbitRx,
          0,
          origin.z + Math.sin(angle) * chairOrbitRz
        );
        // Chair faces toward table center
        const yaw = Math.atan2(origin.x - worldPos.x, origin.z - worldPos.z);

        hardwareInstances.registerChair(chairIdx, worldPos, yaw);

        const chairGroup = new THREE.Group();
        chairGroup.position.copy(worldPos);
        chairGroup.rotation.y = yaw;

        // Soft floor contact shadow decal (stays on floor when chair lifts)
        const floorEffectsGroup = new THREE.Group();
        floorEffectsGroup.position.copy(worldPos);

        const shadowDecal = new THREE.Mesh(
          chairAssets.geometries.shadowDecal,
          chairAssets.materials.shadowDecal
        );
        shadowDecal.rotation.x = -Math.PI / 2;
        shadowDecal.position.y = 0.008;
        floorEffectsGroup.add(shadowDecal);

        const initialState = computeVisualState(chair, false);
        const initialRing = getRingVisuals(initialState);

        const ringMat = new THREE.MeshBasicMaterial({
          color: initialRing.color,
          transparent: true,
          opacity: initialRing.opacity,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const ringMesh = new THREE.Mesh(chairAssets.geometries.ring, ringMat);
        ringMesh.rotation.x = -Math.PI / 2;
        ringMesh.position.y = 0.018;
        floorEffectsGroup.add(ringMesh);

        const haloMat = new THREE.MeshBasicMaterial({
          color: initialRing.haloColor,
          transparent: true,
          opacity: initialRing.haloOpacity,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const haloMesh = new THREE.Mesh(chairAssets.geometries.haloRing, haloMat);
        haloMesh.rotation.x = -Math.PI / 2;
        haloMesh.position.y = 0.014;
        floorEffectsGroup.add(haloMesh);

        scene.add(floorEffectsGroup);

        // Under-seat tilt control box & adjustment lever (shared geometries/materials)
        const tiltBox = new THREE.Mesh(
          chairAssets.geometries.tiltBox,
          chairAssets.materials.darkMetal
        );
        tiltBox.position.set(0, 0.74, -0.02);
        chairGroup.add(tiltBox);

        const lever = new THREE.Mesh(
          chairAssets.geometries.lever,
          chairAssets.materials.darkMetal
        );
        lever.position.set(0.27, 0.71, 0.04);
        chairGroup.add(lever);

        const palette =
          chairAssets.materials.states[getPaletteKeyForState(initialState)];

        // Light grey sculpted outer lower cradle shell
        const lowerShellMesh = new THREE.Mesh(
          chairAssets.geometries.lowerShell,
          palette.shell
        );
        lowerShellMesh.position.set(0, 0.85, 0.03);
        lowerShellMesh.castShadow = true;
        lowerShellMesh.receiveShadow = true;
        chairGroup.add(lowerShellMesh);

        // Contoured ergonomic brown seat cushion
        const seatMesh = new THREE.Mesh(
          chairAssets.geometries.seatCushion,
          palette.seat
        );
        seatMesh.position.set(0, 0.96, 0.05);
        seatMesh.castShadow = true;
        seatMesh.receiveShadow = true;
        chairGroup.add(seatMesh);

        // Sculpted light grey outer backrest frame
        const backShellMesh = new THREE.Mesh(
          chairAssets.geometries.backShell,
          palette.shell
        );
        backShellMesh.castShadow = true;
        backShellMesh.receiveShadow = true;
        chairGroup.add(backShellMesh);

        // Mocha-taupe upholstered rear panel inset inside light greige-cream frame (exact GT Galaxy chair back)
        const backRearMesh = new THREE.Mesh(
          chairAssets.geometries.backRearInset,
          palette.rearPanel
        );
        backRearMesh.castShadow = true;
        backRearMesh.receiveShadow = true;
        chairGroup.add(backRearMesh);

        // Front ergonomic greige-cream upholstered backrest with headrest stitch seam
        const backFrontMesh = new THREE.Mesh(
          chairAssets.geometries.backFrontCushion,
          palette.back
        );
        backFrontMesh.castShadow = true;
        backFrontMesh.receiveShadow = true;
        chairGroup.add(backFrontMesh);

        // Swept armrests: sleek matching leather arm frame + polished chrome outer spine + pad
        const armFrameLeft = new THREE.Mesh(
          chairAssets.geometries.armFrameLeft,
          palette.armPad
        );
        armFrameLeft.castShadow = true;
        chairGroup.add(armFrameLeft);

        const armFrameRight = new THREE.Mesh(
          chairAssets.geometries.armFrameRight,
          palette.armPad
        );
        armFrameRight.castShadow = true;
        chairGroup.add(armFrameRight);

        const armChromeLeft = new THREE.Mesh(
          chairAssets.geometries.armChromeLeft,
          chairAssets.materials.chrome
        );
        chairGroup.add(armChromeLeft);

        const armChromeRight = new THREE.Mesh(
          chairAssets.geometries.armChromeRight,
          chairAssets.materials.chrome
        );
        chairGroup.add(armChromeRight);

        const armPadLeft = new THREE.Mesh(
          chairAssets.geometries.armPad,
          palette.armPad
        );
        armPadLeft.position.set(-0.56, 1.24, 0.11);
        armPadLeft.castShadow = true;
        chairGroup.add(armPadLeft);

        const armPadRight = new THREE.Mesh(
          chairAssets.geometries.armPad,
          palette.armPad
        );
        armPadRight.position.set(0.56, 1.24, 0.11);
        armPadRight.castShadow = true;
        chairGroup.add(armPadRight);

        // Floating crisp seat number badge
        const chairSprite = makeLabelSprite(
          `C${chair.chairNumber}`,
          "rgba(58, 41, 45, 0.92)",
          "#F8FAFC",
          "rgba(232, 198, 190, 0.48)"
        );
        chairSprite.scale.set(0.76, 0.21, 1);
        chairSprite.position.set(0, 2.74, -0.34);
        chairGroup.add(chairSprite);
        spriteResources.push({
          material: chairSprite.material,
          map: chairSprite.material.map,
        });

        const interactiveMeshes = [
          seatMesh,
          backFrontMesh,
          backRearMesh,
          backShellMesh,
          lowerShellMesh,
        ];
        interactiveMeshes.forEach((mesh) => {
          mesh.userData = { chairId: chair.id };
          clickableMeshes.push(mesh);
        });

        chairRecords.push({
          index: chairIdx,
          chair,
          table,
          group: chairGroup,
          seatMesh,
          backFrontMesh,
          backRearMesh,
          backShellMesh,
          lowerShellMesh,
          armPadLeft,
          armPadRight,
          armFrameLeft,
          armFrameRight,
          ringMesh,
          haloMesh,
          visualState: initialState,
          liftState: { y: 0 },
          lastLiftY: 0,
          ringPulse: null,
          haloPulse: null,
        });

        scene.add(chairGroup);
        chairIdx += 1;
      });
    });

    // Instanced brass/gold recessed cup holders across all tables
    const cupHolders = buildInstancedCupHolders(tables, tablePositions, tableAssets);
    scene.add(cupHolders);

    chairRecordsRef.current = chairRecords;

    const getAspectScale = () => {
      const w = container.clientWidth || 720;
      const h = container.clientHeight || 400;
      const ratio = w / h;
      return ratio < 1.15 ? Math.min(1.5, 1.04 / Math.max(ratio, 0.7)) : 1;
    };

    const glideCamera = (
      position: THREE.Vector3,
      lookAt: THREE.Vector3,
      duration = 0.85
    ) => {
      cancelCameraTween();
      gsap.to(camera.position, {
        x: position.x,
        y: position.y,
        z: position.z,
        duration,
        ease: "power3.inOut",
      });
      gsap.to(controls.target, {
        x: lookAt.x,
        y: lookAt.y,
        z: lookAt.z,
        duration,
        ease: "power3.inOut",
      });
    };

    const focusChairByRecord = (rec: ChairMeshRecord) => {
      const tableOrigin =
        tablePositions.get(rec.table.id) ?? new THREE.Vector3();
      const chairPos = new THREE.Vector3(
        rec.group.position.x,
        0,
        rec.group.position.z
      );
      const outward = chairPos.clone().sub(tableOrigin);
      outward.y = 0;
      outward.normalize();
      // Slight 3/4 side offset so the user sees both the curved brown backrest AND the front/armrests
      const side = new THREE.Vector3(-outward.z, 0, outward.x);
      const lookAt = chairPos.clone().add(new THREE.Vector3(0, 1.18, 0));
      const closePos = lookAt
        .clone()
        .add(outward.multiplyScalar(3.9))
        .add(side.multiplyScalar(1.95))
        .add(new THREE.Vector3(0, 2.0, 0));
      glideCamera(closePos, lookAt, 0.9);
      setFocusedChairId(rec.chair.id);
    };

    const focusHandler = (event: Event) => {
      const targetId = (event as CustomEvent<string>).detail;
      const scale = getAspectScale();
      setFocusedChairId(null);
      if (targetId === "ALL") {
        glideCamera(allCameraPosition.clone(), defaultTarget.clone());
        return;
      }
      const origin = tablePositions.get(targetId);
      if (origin) {
        glideCamera(
          new THREE.Vector3(origin.x, 7.2 * scale, origin.z + 10.6 * scale),
          new THREE.Vector3(origin.x, 1.05, origin.z)
        );
      }
    };

    const focusChairHandler = (event: Event) => {
      const chairId = (event as CustomEvent<string>).detail;
      const rec = chairRecordsRef.current.find((r) => r.chair.id === chairId);
      if (rec) focusChairByRecord(rec);
    };

    window.addEventListener("poker3d:focus", focusHandler);
    window.addEventListener("poker3d:focusChair", focusChairHandler);

    // Raycasting for smooth hover tooltip & selection
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let hoveredChairId: string | null = null;
    let pointerDownPos = { x: 0, y: 0 };

    const updatePointer = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return null;
      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      return {
        localX: clientX - rect.left,
        localY: clientY - rect.top,
      };
    };

    const handlePointerMove = (e: PointerEvent) => {
      const local = updatePointer(e.clientX, e.clientY);
      if (!local) return;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(clickableMeshes, false);
      const hitId = (hits[0]?.object.userData?.chairId as string) || null;
      hoveredChairId = hitId;

      if (hitId) {
        const rec = chairRecordsRef.current.find((r) => r.chair.id === hitId);
        if (rec) {
          const liveTable =
            tablesRef.current.find((t) => t.id === rec.table.id) ?? rec.table;
          const liveChair =
            liveTable.chairs.find((c) => c.id === rec.chair.id) ?? rec.chair;
          const state = computeVisualState(liveChair, true);
          const canClick =
            state === "AVAILABLE" ||
            state === "HOVERED" ||
            state === "SELECTED" ||
            state === "HELD_BY_ME" ||
            ((state === "BOOKED" ||
              state === "MINE" ||
              state === "BOOKED_PENDING" ||
              state === "MINE_PENDING") &&
              Boolean(liveChair.bookedByUserId));

          renderer.domElement.style.cursor = canClick
            ? "pointer"
            : "not-allowed";

          const price = liveChair.price ?? liveTable.seatPrice ?? 0;
          const key = [
            liveChair.id,
            state,
            price,
            liveChair.holdExpiresAt ?? "",
            Math.round(local.localX / 8),
            Math.round(local.localY / 8),
          ].join(":");

          const tooltipW = 224;
          const tooltipH = 136;
          const rect = renderer.domElement.getBoundingClientRect();
          const tooltipLeft = Math.min(
            Math.max(12, local.localX + 16),
            Math.max(12, rect.width - tooltipW - 12)
          );
          const tooltipTop = Math.min(
            Math.max(48, local.localY - 12),
            Math.max(48, rect.height - tooltipH - 12)
          );

          if (hoveredInfoKeyRef.current !== key) {
            hoveredInfoKeyRef.current = key;
            setHoveredInfo({
              chairId: liveChair.id,
              label: liveChair.label,
              chairNumber: liveChair.chairNumber,
              tableId: liveTable.id,
              tableName: liveTable.name,
              zone: liveTable.zone,
              price,
              status: state,
              holdExpiresAt: liveChair.holdExpiresAt ?? null,
              bookedByUserId: liveChair.bookedByUserId ?? null,
              bookedByName: liveChair.bookedByName ?? null,
              bookedByPhotoUrl: liveChair.bookedByPhotoUrl ?? null,
              bookedByPhone: liveChair.bookedByPhone ?? null,
              screenX: local.localX,
              screenY: local.localY,
              tooltipLeft,
              tooltipTop,
            });
          }
          return;
        }
      }
      renderer.domElement.style.cursor = "grab";
      if (hoveredInfoKeyRef.current !== null) {
        hoveredInfoKeyRef.current = null;
        setHoveredInfo(null);
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const handlePointerUp = (e: PointerEvent) => {
      const moved = Math.hypot(
        e.clientX - pointerDownPos.x,
        e.clientY - pointerDownPos.y
      );
      if (moved > 6) return;
      if (!updatePointer(e.clientX, e.clientY)) return;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(clickableMeshes, false);
      const hitId = (hits[0]?.object.userData?.chairId as string) || null;
      if (!hitId) return;
      const rec = chairRecordsRef.current.find((r) => r.chair.id === hitId);
      if (!rec) return;
      const liveTable =
        tablesRef.current.find((t) => t.id === rec.table.id) ?? rec.table;
      const liveChair =
        liveTable.chairs.find((c) => c.id === rec.chair.id) ?? rec.chair;

      if (liveChair.status === "BOOKED" && liveChair.bookedByUserId) {
        setMemberProfile({
          userId: liveChair.bookedByUserId,
          name: liveChair.bookedByName || "Club member",
          photoUrl: liveChair.bookedByPhotoUrl ?? null,
          phone: liveChair.bookedByPhone ?? null,
          chairLabel: liveChair.label,
          tableName: liveTable.name,
        });
        focusChairByRecord(rec);
        return;
      }

      if (
        liveChair.status === "UNAVAILABLE" ||
        liveChair.status === "RESERVED" ||
        bookingLockedRef.current
      ) {
        // Gentle horizontal shake feedback on non-selectable seat
        gsap.fromTo(
          rec.group.rotation,
          { z: 0 },
          {
            z: 0.055,
            duration: 0.06,
            repeat: 3,
            yoyo: true,
            ease: "sine.inOut",
            onComplete: () => {
              rec.group.rotation.z = 0;
            },
          }
        );
        onToggleRef.current(liveTable, liveChair);
        return;
      }

      const wasSelected = selectedRef.current.includes(liveChair.id);
      onToggleRef.current(liveTable, liveChair);
      onInspectRef.current?.(liveTable, wasSelected ? null : liveChair);

      if (!wasSelected) {
        focusChairByRecord(rec);
      } else {
        // Smooth subtle pull-back on deselection
        setFocusedChairId(null);
      }
    };

    const handlePointerLeave = (event: PointerEvent) => {
      hoveredChairId = null;
      const nextTarget = event.relatedTarget;
      if (
        nextTarget instanceof Node &&
        viewportRef.current?.contains(nextTarget)
      ) {
        return;
      }
      hoveredInfoKeyRef.current = null;
      setHoveredInfo(null);
    };

    renderer.domElement.addEventListener("pointermove", handlePointerMove);
    renderer.domElement.addEventListener("pointerdown", handlePointerDown);
    renderer.domElement.addEventListener("pointerup", handlePointerUp);
    renderer.domElement.addEventListener("pointerleave", handlePointerLeave);
    renderer.domElement.addEventListener("pointercancel", handlePointerLeave);

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w === 0 || h === 0) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    let frame = 0;
    let readyFrame = 0;
    let firstFrame = true;

    const animate = () => {
      frame = requestAnimationFrame(animate);

      for (const rec of chairRecordsRef.current) {
        const liveTable =
          tablesRef.current.find((t) => t.id === rec.table.id) ?? rec.table;
        const liveChair =
          liveTable.chairs.find((c) => c.id === rec.chair.id) ?? rec.chair;
        const isHovered = hoveredChairId === liveChair.id;
        const nextState = computeVisualState(liveChair, isHovered);

        if (rec.visualState !== nextState) {
          rec.visualState = nextState;
          rec.ringPulse?.kill();
          rec.haloPulse?.kill();
          rec.ringPulse = null;
          rec.haloPulse = null;
          gsap.killTweensOf(rec.liftState);
          gsap.killTweensOf(rec.haloMesh.scale);

          const palette =
            chairAssets.materials.states[getPaletteKeyForState(nextState)];
          rec.seatMesh.material = palette.seat;
          rec.backFrontMesh.material = palette.back;
          rec.backRearMesh.material = palette.rearPanel;
          rec.backShellMesh.material = palette.shell;
          rec.lowerShellMesh.material = palette.shell;
          rec.armPadLeft.material = palette.armPad;
          rec.armPadRight.material = palette.armPad;
          rec.armFrameLeft.material = palette.armPad;
          rec.armFrameRight.material = palette.armPad;

          const ringMat = rec.ringMesh.material as THREE.MeshBasicMaterial;
          const haloMat = rec.haloMesh.material as THREE.MeshBasicMaterial;
          const rv = getRingVisuals(nextState);
          ringMat.color.setHex(rv.color);
          haloMat.color.setHex(rv.haloColor);

          gsap.to(ringMat, {
            opacity: rv.opacity,
            duration: 0.28,
            ease: "power2.out",
          });
          gsap.to(haloMat, {
            opacity: rv.haloOpacity,
            duration: 0.28,
            ease: "power2.out",
          });

          const targetLift =
            nextState === "SELECTED" ||
            nextState === "MINE" ||
            nextState === "MINE_PENDING"
              ? 0.115
              : nextState === "HELD_BY_ME"
                ? 0.085
                : nextState === "HOVERED"
                  ? 0.055
                  : 0;

          gsap.to(rec.liftState, {
            y: targetLift,
            duration: 0.36,
            ease: "back.out(1.4)",
          });

          if (
            nextState === "SELECTED" ||
            nextState === "MINE" ||
            nextState === "MINE_PENDING" ||
            nextState === "BOOKED_PENDING" ||
            nextState === "RESERVED" ||
            nextState === "HELD_BY_ME"
          ) {
            rec.ringPulse = gsap.to(ringMat, {
              opacity: 1,
              duration: nextState === "RESERVED" ? 0.95 : 0.62,
              repeat: -1,
              yoyo: true,
              ease: "sine.inOut",
            });
            rec.haloPulse = gsap.to(rec.haloMesh.scale, {
              x: 1.12,
              y: 1.12,
              z: 1,
              duration: nextState === "RESERVED" ? 0.95 : 0.62,
              repeat: -1,
              yoyo: true,
              ease: "sine.inOut",
            });
          } else {
            gsap.to(rec.haloMesh.scale, {
              x: 1,
              y: 1,
              z: 1,
              duration: 0.24,
              ease: "power2.out",
            });
          }
        }

        // Sync chair group AND its instanced chrome pedestal/spokes/wheels cleanly
        if (Math.abs(rec.liftState.y - rec.lastLiftY) > 0.0004) {
          rec.lastLiftY = rec.liftState.y;
          rec.group.position.y = rec.liftState.y;
          hardwareInstances.updateChairLift(rec.index, rec.liftState.y);
        }
      }

      controls.update();
      // Hide walls/ceiling (including green panel frames & white LED strips) whenever camera orbits behind or above them
      if (roomCutaway) {
        roomCutaway.left.visible = camera.position.x > -roomCutaway.halfWidth + 0.6;
        roomCutaway.right.visible = camera.position.x < roomCutaway.halfWidth - 0.6;
        roomCutaway.back.visible = camera.position.z > -roomCutaway.halfDepth + 0.6;
        roomCutaway.ceiling.visible = camera.position.y < roomCutaway.wallHeight - 0.6;
      }
      renderer.render(scene, camera);
      if (firstFrame) {
        firstFrame = false;
        readyFrame = requestAnimationFrame(() => {
          setWebglError(null);
          setSceneReady(true);
        });
      }
    };
    animate();

    return () => {
      cancelAnimationFrame(frame);
      cancelAnimationFrame(readyFrame);
      cancelCameraTween();
      hoveredChairId = null;
      controls.removeEventListener("start", cancelCameraTween);
      window.removeEventListener("poker3d:focus", focusHandler);
      window.removeEventListener("poker3d:focusChair", focusChairHandler);
      renderer.domElement.removeEventListener("pointermove", handlePointerMove);
      renderer.domElement.removeEventListener("pointerdown", handlePointerDown);
      renderer.domElement.removeEventListener("pointerup", handlePointerUp);
      renderer.domElement.removeEventListener("pointerleave", handlePointerLeave);
      renderer.domElement.removeEventListener("pointercancel", handlePointerLeave);
      renderer.domElement.removeEventListener(
        "webglcontextlost",
        handleContextLost
      );
      renderer.domElement.removeEventListener(
        "webglcontextrestored",
        handleContextRestored
      );
      resizeObserver.disconnect();
      controls.dispose();

      chairRecords.forEach((rec) => {
        rec.ringPulse?.kill();
        rec.haloPulse?.kill();
        gsap.killTweensOf(rec.liftState);
        gsap.killTweensOf(rec.group.rotation);
        gsap.killTweensOf(rec.ringMesh.material);
        gsap.killTweensOf(rec.haloMesh.material);
        gsap.killTweensOf(rec.haloMesh.scale);
        (rec.ringMesh.material as THREE.Material).dispose();
        (rec.haloMesh.material as THREE.Material).dispose();
      });
      chairRecordsRef.current = [];

      spriteResources.forEach(({ material, map }) => {
        map?.dispose();
        material.dispose();
      });

      hardwareInstances.dispose();
      chairAssets.dispose();
      tableAssets.dispose();
      textures.dispose();

      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          // Dispose scene-local room/floor/table-sprite geometries & materials
          if (obj.parent && obj.parent !== hardwareInstances.group) {
            obj.geometry?.dispose();
            const mats = Array.isArray(obj.material)
              ? obj.material
              : [obj.material];
            mats.forEach((m) => m?.dispose());
          }
        } else if (obj instanceof THREE.Sprite) {
          obj.material.map?.dispose();
          obj.material.dispose();
        }
      });

      envTarget.dispose();
      roomEnv.dispose();
      pmremGenerator.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [structureKey]);

  const focusCamera = (tableId: string) => {
    setFocusedTableId(tableId);
    setFocusedChairId(null);
    window.dispatchEvent(new CustomEvent("poker3d:focus", { detail: tableId }));
  };

  const tooltipStyle = React.useMemo<React.CSSProperties | undefined>(() => {
    if (!hoveredInfo) return undefined;
    return {
      left: hoveredInfo.tooltipLeft,
      top: hoveredInfo.tooltipTop,
    };
  }, [hoveredInfo]);

  const statusBadgeClass = (status: ChairVisualState) => {
    switch (status) {
      case "BOOKED":
      case "MINE":
        return "bg-[#dc2626] text-white";
      case "BOOKED_PENDING":
      case "MINE_PENDING":
      case "RESERVED":
      case "HELD_BY_ME":
        return "bg-[#eab308] text-[#3a2800]";
      case "SELECTED":
        return "bg-[#C9687A] text-white";
      case "UNAVAILABLE":
        return "bg-[#44403c] text-[#e7e5e4]";
      default:
        return "bg-[#16a34a] text-white";
    }
  };

  return (
    <div className="space-y-3">
      {/* Camera Focus Controls + 5-State Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-2.5 py-2 sm:px-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {tables.length > 1 && (
            <button
              type="button"
              onClick={() => focusCamera("ALL")}
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition cursor-pointer sm:px-2.5 sm:text-xs ${
                focusedTableId === "ALL" && !focusedChairId
                  ? "border-[#C9687A] bg-[#C9687A] text-white"
                  : "border-[#E5E7EB] bg-white text-[#111827] hover:bg-[#FDF2F4]"
              }`}
            >
              <Eye className="h-3 w-3" />
              All {tables.length} Tables
            </button>
          )}
          {tables.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => focusCamera(t.id)}
              className={`rounded-lg border px-2 py-1 text-[11px] font-semibold transition cursor-pointer sm:px-2.5 sm:text-xs ${
                focusedTableId === t.id && !focusedChairId
                  ? "border-[#C9687A] bg-[#C9687A] text-white"
                  : "border-[#E5E7EB] bg-white text-[#111827] hover:bg-[#FDF2F4]"
              }`}
            >
              {t.number}
            </button>
          ))}
          <button
            type="button"
            onClick={() => focusCamera("ALL")}
            title="Reset 3D camera view"
            className="inline-flex items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2 py-1 text-[11px] font-semibold text-[#6e5658] hover:bg-[#FDF2F4] cursor-pointer sm:text-xs"
          >
            <RotateCcw className="h-3 w-3" />
            <span className="hidden sm:inline">
              {focusedChairId ? "Exit Seat View" : "Reset"}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setShow3DMobile((prev) => !prev)}
            className="inline-flex items-center rounded-lg border border-[#E5E7EB] bg-white px-2 py-1 text-[11px] font-semibold text-[#A84D5F] hover:bg-[#FDF2F4] sm:hidden cursor-pointer"
          >
            {show3DMobile ? "Hide 3D" : "Show 3D"}
          </button>
        </div>

        {/* Clear Green / Yellow / Red status legend */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-medium text-[#6f5b5d]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#16a34a]" />
            Empty
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#eab308]" />
            Booked (Not Checked-In)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#dc2626]" />
            Checked-In
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#C9687A] ring-2 ring-[#F6D8DD]" />
            {readOnlyLabel ?? "Selected"}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#44403c]" />
            Unavailable
          </span>
        </div>
      </div>

      {/* 3D WebGL Viewport */}
      <div
        ref={viewportRef}
        className={`relative overflow-hidden rounded-2xl border border-[#F0B8C2] bg-[#cec2b2] shadow-[0_14px_34px_-12px_rgba(73,54,58,0.28)] ${
          show3DMobile ? "block" : "hidden sm:block"
        }`}
        onPointerLeave={() => {
          hoveredInfoKeyRef.current = null;
          setHoveredInfo(null);
        }}
      >
        <div
          ref={mountRef}
          className="h-[310px] w-full sm:h-[420px] lg:h-[500px]"
        />

        {!sceneReady && !webglError && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-[#2a231f]/75 text-sm font-medium text-[#fff7e8] backdrop-blur-xs">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#e6b95a]/30 border-t-[#e6b95a]" />
            <span>Rendering interactive 3D seating room…</span>
          </div>
        )}

        {webglError && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-[#FDF2F4]/95 px-6 text-center text-[#111827]">
            <Armchair className="h-8 w-8 text-[#A84D5F]" />
            <p className="max-w-sm text-xs font-medium">{webglError}</p>
            <button
              type="button"
              onClick={() => setWebglError(null)}
              className="rounded-lg border border-[#F0B8C2] bg-[#C9687A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#A84D5F] cursor-pointer"
            >
              Retry 3D View
            </button>
          </div>
        )}

        <div className="pointer-events-none absolute left-2.5 top-2.5 flex items-center gap-2 rounded-lg border border-[#E5E7EB]/80 bg-white/92 px-2.5 py-1 text-[10px] text-[#111827] shadow-2xs backdrop-blur-xs sm:left-3 sm:top-3 sm:px-3 sm:text-[11px]">
          <span className="sm:hidden">
            {bookingLocked
              ? `Drag to rotate · pinch to zoom · ${(readOnlyLabel ?? "your seat").toLowerCase()} highlighted`
              : "Drag to rotate · pinch to zoom · tap a chair to select"}
          </span>
          <span className="hidden sm:inline">
            {bookingLocked
              ? `Drag to orbit · scroll to zoom · right-drag to pan · highlighted seat is ${(readOnlyLabel ?? "your seat").toLowerCase()}`
              : "Drag to orbit · scroll to zoom · right-drag to pan · click a chair to inspect & select"}
          </span>
        </div>

        {/* Dynamic Hover Tooltip: Seat Number, Status, Price */}
        {hoveredInfo && (
          <div
            style={tooltipStyle}
            className="pointer-events-none absolute z-20 w-56 rounded-2xl border border-[#d8b66f] bg-[#fffaf0]/97 p-3 text-xs text-[#283b34] shadow-[0_14px_38px_-12px_rgba(18,37,30,0.48)] backdrop-blur-md transition-[left,top] duration-75"
          >
            <div className="flex items-center justify-between gap-2 border-b border-[#e8dcc5] pb-1.5">
              <div className="min-w-0">
                <p className="truncate font-semibold text-[#A84D5F]">
                  Seat {hoveredInfo.chairNumber}
                </p>
                <p className="truncate font-mono text-[10px] text-[#806431]">
                  {hoveredInfo.label} · {hoveredInfo.tableName}
                </p>
              </div>
              <span
                className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${statusBadgeClass(
                  hoveredInfo.status
                )}`}
              >
                {CHAIR_STATUS_LABELS[hoveredInfo.status]}
              </span>
            </div>

            <div className="mt-2 flex items-center justify-between text-[11px]">
              <span className="text-[#786a59]">Seat Price</span>
              <span className="font-mono font-bold text-[#A84D5F]">
                {formatSeatPrice(hoveredInfo.price)}
              </span>
            </div>

            {(hoveredInfo.status === "RESERVED" ||
              hoveredInfo.status === "HELD_BY_ME") &&
              formatHoldRemaining(hoveredInfo.holdExpiresAt) && (
                <div className="mt-1.5 flex items-center gap-1 rounded-md bg-amber-50 px-2 py-1 text-[10px] font-semibold text-amber-800">
                  <Clock className="h-3 w-3" />
                  Hold expires in {formatHoldRemaining(hoveredInfo.holdExpiresAt)}
                </div>
              )}

            {(hoveredInfo.status === "BOOKED" ||
              hoveredInfo.status === "MINE" ||
              hoveredInfo.status === "BOOKED_PENDING" ||
              hoveredInfo.status === "MINE_PENDING") && (
              hoveredInfo.bookedByName ? (
                <div className="mt-2 flex items-center gap-2 border-t border-[#E5E7EB] pt-2">
                  <ViewProfilePhotoButton src={hoveredInfo.bookedByPhotoUrl} name={hoveredInfo.bookedByName} size="sm" rounded="full" className="h-7 w-7 border border-[#F0B8C2]" />
                  <div className="min-w-0">
                    <p className="truncate text-[11px] font-bold text-[#A84D5F]">
                      {hoveredInfo.bookedByName}
                    </p>
                    <p className="truncate text-[10px] text-[#6B7280]">
                      {canViewFullProfile ? "Click to view details" : "Your booked seat"}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="mt-2 border-t border-[#E5E7EB] pt-2">
                  <p className="text-[11px] font-semibold text-[#4B5563]">
                    Seat Occupied
                  </p>
                  <p className="text-[10px] text-[#6B7280]">
                    Reserved by another player
                  </p>
                </div>
              )
            )}
          </div>
        )}
      </div>

      {/* Member Profile Modal for Booked Chairs */}
      {memberProfile && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-[#111827]/50 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={`${memberProfile.name} member profile`}
          onClick={() => setMemberProfile(null)}
        >
          <div
            className="relative w-full max-w-sm overflow-hidden rounded-3xl border border-[#F6D8DD] bg-white shadow-[0_28px_90px_-25px_rgba(15,23,42,0.55)]"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="h-24 bg-gradient-to-br from-[#C9687A] via-[#A84D5F] to-[#8F3D4E]" />
            <button
              type="button"
              aria-label="Close member profile"
              onClick={() => setMemberProfile(null)}
              className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-full bg-white/95 text-[#A84D5F] shadow-md transition hover:rotate-90 hover:bg-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
            <div className="px-6 pb-6">
              <div className="-mt-12 flex items-end justify-between">
                <ViewProfilePhotoButton src={memberProfile.photoUrl} name={memberProfile.name} size="xl" rounded="full" className="h-[88px] w-[88px] border-4 border-white shadow-lg" />
                <span className="mb-2 rounded-full bg-[#dc2626] px-3 py-1 text-[10px] font-extrabold tracking-wider text-white">
                  SEAT BOOKED
                </span>
              </div>
              <p className="mt-4 text-[10px] font-bold uppercase tracking-[0.2em] text-[#A84D5F]">
                GT Galaxy Member
              </p>
              <h2 className="mt-1 text-2xl font-bold tracking-tight text-[#111827]">
                {memberProfile.name}
              </h2>
              {canViewFullProfile ? (
                <>
                  <div className="mt-5 grid grid-cols-2 gap-2 rounded-2xl border border-[#E5E7EB] bg-[#F8FAFC] p-3 text-sm">
                    <span className="text-[#4B5563]">Table</span>
                    <span className="text-right font-semibold text-[#111827]">
                      {memberProfile.tableName}
                    </span>
                    <span className="border-t border-[#E5E7EB] pt-2 text-[#4B5563]">
                      Seat
                    </span>
                    <span className="border-t border-[#E5E7EB] pt-2 text-right font-semibold text-[#111827]">
                      {memberProfile.chairLabel}
                    </span>
                    <span className="border-t border-[#E5E7EB] pt-2 text-[#4B5563]">
                      Phone
                    </span>
                    <span className="border-t border-[#E5E7EB] pt-2 text-right font-semibold text-[#A84D5F]">
                      {memberProfile.phone ? (
                        <a
                          href={`tel:+91${memberProfile.phone}`}
                          className="hover:underline"
                        >
                          +91 {memberProfile.phone}
                        </a>
                      ) : (
                        "Not provided"
                      )}
                    </span>
                  </div>
                  <Link
                    href={`/players/${encodeURIComponent(memberProfile.userId)}`}
                    className="mt-4 inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-[#C9687A] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#A84D5F]"
                  >
                    View full profile
                  </Link>
                </>
              ) : (
                <p className="mt-3 text-xs font-medium text-[#6B7280]">
                  {memberProfile.tableName} · {memberProfile.chairLabel}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Synced Quick Chair Tap Grid (accessible & responsive on all screens) */}
      <div className="space-y-2.5 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-[#111827]">
            Quick Seat Picker ({tables.length} table
            {tables.length === 1 ? "" : "s"} ·{" "}
            {tables.reduce((sum, table) => sum + table.seats, 0)} seats)
          </p>
          <span className="text-[11px] text-[#4B5563]">Synced with 3D</span>
        </div>
        <div
          className={`grid gap-2.5 ${
            tables.length === 1
              ? "grid-cols-1"
              : "grid-cols-1 sm:grid-cols-2 2xl:grid-cols-3"
          }`}
        >
          {tables.map((t) => {
            const openCount = t.chairs.filter(
              (c) => c.status === "AVAILABLE"
            ).length;
            const hasSelected = t.chairs.some((c) =>
              selectedChairIds.includes(c.id)
            );
            return (
              <div
                key={t.id}
                className={`rounded-xl border p-3 transition ${
                  hasSelected
                    ? "border-[#c99a4c] bg-[#FDF2F4]/70"
                    : "border-[#E5E7EB] bg-white"
                }`}
              >
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => focusCamera(t.id)}
                    className="min-w-0 text-left hover:underline cursor-pointer"
                  >
                    <p className="truncate text-xs font-bold text-[#A84D5F] decoration-[#c99a4c] decoration-2 underline-offset-2">
                      {t.number} · {t.name}
                    </p>
                    <p className="truncate text-[11px] text-[#4B5563]">
                      {t.game} · {t.stakes}
                      {t.seatPrice ? ` · ${formatINR(t.seatPrice)}/seat` : ""}
                    </p>
                  </button>
                  <span className="shrink-0 rounded-full border border-[#F0B8C2] bg-[#FDF2F4] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#A84D5F]">
                    {openCount}/{t.seats} open
                  </span>
                </div>
                <div
                  className={`grid gap-1.5 ${
                    t.chairs.length === 10
                      ? "grid-cols-5 sm:grid-cols-10"
                      : t.chairs.length === 9
                        ? "grid-cols-3 sm:grid-cols-9"
                        : "grid-cols-4 sm:grid-cols-7"
                  }`}
                >
                  {t.chairs.map((chair) => {
                    const isMine = Boolean(chair.bookedByMe);
                    const isBooked = chair.status === "BOOKED";
                    const isCheckedIn = isBooked && Boolean(chair.bookedCheckedIn);
                    const isBookedPending = isBooked && !isCheckedIn;
                    const isReserved = chair.status === "RESERVED";
                    const isUnavailable = chair.status === "UNAVAILABLE";
                    const selected =
                      !isBooked &&
                      !isReserved &&
                      !isUnavailable &&
                      selectedChairIds.includes(chair.id);
                    const isDisabled =
                      isBooked || isReserved || isUnavailable || bookingLocked;

                    return (
                      <button
                        key={chair.id}
                        type="button"
                        disabled={isDisabled}
                        onClick={() => {
                          onToggleChair(t, chair);
                          if (!selected && !isDisabled) {
                            window.dispatchEvent(
                              new CustomEvent("poker3d:focusChair", {
                                detail: chair.id,
                              })
                            );
                          }
                        }}
                        title={
                          isMine
                            ? isCheckedIn
                              ? `${chair.label} (Your seat · Checked-In)`
                              : `${chair.label} (Your seat · Booked, Not Checked-In)`
                            : isCheckedIn
                              ? `${chair.label} (Checked-In)`
                              : isBookedPending
                                ? `${chair.label} (Booked · Not Checked-In)`
                                : isReserved
                                  ? `${chair.label} (Temporarily held)`
                                  : isUnavailable
                                    ? `${chair.label} (Unavailable)`
                                    : bookingLocked
                                      ? "Release your active booking first"
                                      : `${chair.label} · Empty · ${formatSeatPrice(chair.price ?? t.seatPrice)}`
                        }
                        className={`flex flex-col items-center justify-center rounded-lg border py-1.5 text-[10px] font-bold transition ${
                          isCheckedIn
                            ? "cursor-default border-[#991b1b] bg-[#dc2626] text-white shadow-[0_2px_10px_-3px_rgba(220,38,38,0.85)]"
                            : isBookedPending
                              ? "cursor-default border-[#ca8a04] bg-[#eab308] text-[#3a2800] shadow-[0_2px_10px_-3px_rgba(234,179,8,0.75)]"
                              : isReserved
                                ? "cursor-not-allowed border-[#ca8a04] bg-[#eab308] text-[#3a2800]"
                                : isUnavailable
                                  ? "cursor-not-allowed border-[#44403c] bg-[#57534e] text-[#e7e5e4]"
                                  : selected
                                    ? "cursor-pointer border-[#A84D5F] bg-[#C9687A] text-white shadow-xs ring-2 ring-[#F6D8DD]"
                                    : bookingLocked
                                      ? "cursor-not-allowed border-[#15803d]/60 bg-[#16a34a]/80 text-white/95"
                                      : "cursor-pointer border-[#15803d] bg-[#16a34a] text-white hover:bg-[#15803d]"
                        }`}
                      >
                        <Armchair className="h-3 w-3" />
                        <span>
                          {isMine ? `★C${chair.chairNumber}` : `C${chair.chairNumber}`}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
