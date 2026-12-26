"use client";

import * as React from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { gsap } from "gsap";
import Link from "next/link";
import Image from "next/image";
import { Armchair, Eye, RotateCcw, UserRound, X } from "lucide-react";
import { useAuthStore } from "@/store";

export type FloorChair = {
  id: string;
  chairNumber: number;
  label: string;
  status: "AVAILABLE" | "BOOKED";
  bookedByMe?: boolean;
  bookedByUserId?: string | null;
  bookedByName?: string | null;
  bookedByPhotoUrl?: string | null;
  bookedByPhone?: string | null;
};

export type FloorTable = {
  id: string;
  number: string;
  name: string;
  zone: "VIP" | "NORMAL";
  game: string;
  stakes: string;
  seats: number;
  active: boolean;
  chairs: FloorChair[];
};

interface Poker3DSeatSelectorProps {
  zone: "VIP" | "NORMAL";
  tables: FloorTable[];
  selectedChairIds: string[];
  bookingLocked?: boolean;
  readOnlyLabel?: string;
  onToggleChair: (table: FloorTable, chair: FloorChair) => void;
}

type ChairMeshRecord = {
  chair: FloorChair;
  table: FloorTable;
  group: THREE.Group;
  seatMesh: THREE.Mesh;
  backMesh: THREE.Mesh;
  ringMesh: THREE.Mesh;
  visualState: string;
  ringPulse: gsap.core.Tween | null;
};

function makeLabelSprite(text: string, bg: string, fg: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.roundRect(6, 6, 244, 52, 16);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.22)";
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = fg;
    ctx.font = "bold 24px ui-sans-serif, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, 128, 33);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true });
  const sprite = new THREE.Sprite(material);
  return sprite;
}

function makeRoomCarpetTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = "#171b1a";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const ribbons = [
    { color: "#ae874d", width: 30, phase: 0 },
    { color: "#70303a", width: 22, phase: 0.9 },
    { color: "#52604b", width: 44, phase: 1.7 },
    { color: "#bca57e", width: 12, phase: 2.4 },
    { color: "#252d2b", width: 18, phase: 3.2 },
  ];
  for (let row = -2; row < 15; row += 1) {
    for (const ribbon of ribbons) {
      ctx.beginPath();
      const y = row * 86 + ribbon.phase * 24;
      ctx.moveTo(-80, y);
      for (let x = 0; x <= 1120; x += 80) {
        const wave = Math.sin(x / 88 + ribbon.phase + row * 0.22) * 34;
        ctx.lineTo(x, y + wave);
      }
      ctx.strokeStyle = ribbon.color;
      ctx.lineWidth = ribbon.width;
      ctx.lineCap = "round";
      ctx.globalAlpha = 0.84;
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(1.8, 1.35);
  texture.anisotropy = 4;
  return texture;
}

function makeFeltTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = "#d6a65d";
  ctx.fillRect(0, 0, 512, 512);
  ctx.fillStyle = "rgba(255,235,185,0.18)";
  ctx.font = "bold 18px Georgia, serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let y = 24; y < 540; y += 76) {
    for (let x = 24; x < 540; x += 76) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(-0.22);
      ctx.fillText("GT", 0, 0);
      ctx.restore();
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

function makeBrandTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 768;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = "#edc875";
  ctx.fillStyle = "#edc875";
  ctx.lineWidth = 8;
  ctx.font = "bold 150px Georgia, serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("GT", 384, 102);
  ctx.beginPath();
  ctx.moveTo(180, 178);
  ctx.lineTo(588, 178);
  ctx.stroke();
  ctx.font = "bold 38px Georgia, serif";
  ctx.fillText("GALAXY", 384, 220);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function makeEllipseTopGeometry(radiusX: number, radiusZ: number) {
  const geometry = new THREE.CircleGeometry(1, 96);
  geometry.scale(radiusX, radiusZ, 1);
  return geometry;
}

function makeTBadgeGeometry(inset = 0) {
  const halfWidth = 2.0 + inset;
  const barTop = 1.08 + inset;
  const barBottom = 0.34 - inset;
  const stemHalfWidth = 0.72 + inset;
  const stemBottom = -1.18 - inset;
  const shape = new THREE.Shape();
  shape.moveTo(-halfWidth, barTop);
  shape.lineTo(halfWidth, barTop);
  shape.lineTo(halfWidth, barBottom);
  shape.lineTo(stemHalfWidth, barBottom);
  shape.lineTo(stemHalfWidth, stemBottom);
  shape.lineTo(-stemHalfWidth, stemBottom);
  shape.lineTo(-stemHalfWidth, barBottom);
  shape.lineTo(-halfWidth, barBottom);
  shape.closePath();
  return new THREE.ShapeGeometry(shape, 1);
}

export function Poker3DSeatSelector({
  zone,
  tables,
  selectedChairIds,
  bookingLocked = false,
  readOnlyLabel,
  onToggleChair,
}: Poker3DSeatSelectorProps) {
  const mountRef = React.useRef<HTMLDivElement | null>(null);
  const [focusedTableId, setFocusedTableId] = React.useState<string>("ALL");
  const [show3DMobile, setShow3DMobile] = React.useState<boolean>(true);
  const [sceneReady, setSceneReady] = React.useState(false);
  const [webglError, setWebglError] = React.useState<string | null>(null);
  const [hoveredInfo, setHoveredInfo] = React.useState<{
    label: string;
    tableName: string;
    status: "AVAILABLE" | "BOOKED" | "SELECTED" | "MINE" | "LOCKED";
    bookedByUserId: string | null;
    bookedByName: string | null;
    bookedByPhotoUrl: string | null;
    bookedByPhone: string | null;
  } | null>(null);
  const [memberProfile, setMemberProfile] = React.useState<{
    userId: string;
    name: string;
    photoUrl: string | null;
    phone: string | null;
    chairLabel: string;
    tableName: string;
  } | null>(null);
  const user = useAuthStore((state) => state.user);
  const canViewFullProfile = ["SUPER_ADMIN", "ADMIN", "RECEPTIONIST"].includes(user?.role ?? "");

  const tablesRef = React.useRef(tables);
  const selectedRef = React.useRef(selectedChairIds);
  const bookingLockedRef = React.useRef(bookingLocked);
  const onToggleRef = React.useRef(onToggleChair);
  const chairRecordsRef = React.useRef<ChairMeshRecord[]>([]);
  const hoveredInfoKeyRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    tablesRef.current = tables;
    selectedRef.current = selectedChairIds;
    bookingLockedRef.current = bookingLocked;
    onToggleRef.current = onToggleChair;
  }, [tables, selectedChairIds, bookingLocked, onToggleChair]);

  const getChairVisualState = React.useCallback(
    (chair: FloorChair): "AVAILABLE" | "BOOKED" | "SELECTED" => {
      if (chair.status === "BOOKED") return "BOOKED";
      if (selectedRef.current.includes(chair.id)) return "SELECTED";
      return "AVAILABLE";
    },
    []
  );

  // Build / rebuild 3D scene when zone or table list structure changes
  const structureKey = `${zone}:${tables.map((t) => `${t.id}:${t.chairs.length}`).join("|")}`;

  React.useEffect(() => {
    const container = mountRef.current;
    if (!container || tables.length === 0) return;

    const width = container.clientWidth || 720;
    const height = container.clientHeight || 360;
    const initialAspect = width / height;
    const aspectScale =
      initialAspect < 1.15 ? Math.min(1.65, 1.18 / Math.max(initialAspect, 0.72)) : 1;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: "default",
      });
    } catch (error) {
      console.error("Could not initialize Three.js WebGL renderer.", error);
      void Promise.resolve().then(() =>
        setWebglError("3D view is temporarily unavailable on this device. Use Quick Chair Tap below.")
      );
      return;
    }

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xd5cec2);
    scene.fog = new THREE.FogExp2(0xd5cec2, tables.length > 1 ? 0.004 : 0.008);

    const camera = new THREE.PerspectiveCamera(42, initialAspect, 0.1, 120);
    const isSingleTable = tables.length === 1;
    const allCameraPosition = isSingleTable
      ? new THREE.Vector3(0, 8.2, 11.4)
      : new THREE.Vector3(0, 21, 27);
    camera.position.copy(allCameraPosition.clone().multiplyScalar(aspectScale));

    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const handleContextLost = (event: Event) => {
      event.preventDefault();
      setWebglError("3D context was interrupted. Use Quick Chair Tap below or tap Reset.");
    };
    const handleContextRestored = () => {
      setWebglError(null);
      setSceneReady(true);
    };
    renderer.domElement.addEventListener("webglcontextlost", handleContextLost, false);
    renderer.domElement.addEventListener("webglcontextrestored", handleContextRestored, false);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = true;
    controls.minDistance = 3.5;
    controls.maxDistance = tables.length > 1 ? 58 : 22;
    controls.maxPolarAngle = Math.PI / 2.15;
    controls.minPolarAngle = 0.25;
    controls.target.set(0, 1, 0);
    controls.update();

    // Lighting
    scene.add(new THREE.HemisphereLight(0xfff2dc, 0x353633, 2.0));
    const dirLight = new THREE.DirectionalLight(0xffe9c9, 3.1);
    dirLight.position.set(10, 18, 10);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.set(1536, 1536);
    dirLight.shadow.camera.left = -28;
    dirLight.shadow.camera.right = 28;
    dirLight.shadow.camera.top = 25;
    dirLight.shadow.camera.bottom = -25;
    dirLight.shadow.bias = -0.00015;
    scene.add(dirLight);

    const softFill = new THREE.PointLight(0xe8d8bb, 65, 48, 2);
    softFill.position.set(-13, 12, 9);
    scene.add(softFill);
    const rimLight = new THREE.PointLight(0xf4cf84, 38, 36, 2);
    rimLight.position.set(5, 8, -10);
    scene.add(rimLight);

    // Warm club room with a patterned carpet inspired by the supplied venue photos.
    const carpetTexture = makeRoomCarpetTexture();
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: carpetTexture ?? undefined,
      roughness: 0.96,
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(44, 36), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.08;
    floor.receiveShadow = true;
    scene.add(floor);

    const wallMaterial = new THREE.MeshStandardMaterial({ color: 0xd8cbb9, roughness: 0.88 });
    const lowerWallMaterial = new THREE.MeshStandardMaterial({ color: 0x9b8066, roughness: 0.72 });
    const backWall = new THREE.Mesh(new THREE.PlaneGeometry(44, 12), wallMaterial);
    backWall.position.set(0, 5.9, -18.1);
    backWall.receiveShadow = true;
    scene.add(backWall);
    const leftWall = new THREE.Mesh(new THREE.PlaneGeometry(36, 12), wallMaterial);
    leftWall.rotation.y = Math.PI / 2;
    leftWall.position.set(-22, 5.9, 0);
    leftWall.receiveShadow = true;
    scene.add(leftWall);
    const rightWall = leftWall.clone();
    rightWall.rotation.y = -Math.PI / 2;
    rightWall.position.x = 22;
    scene.add(rightWall);
    const wallTrimGeometry = new THREE.BoxGeometry(44, 0.16, 0.18);
    const wallTrim = new THREE.Mesh(wallTrimGeometry, lowerWallMaterial);
    wallTrim.position.set(0, 1.15, -17.98);
    scene.add(wallTrim);
    const wallBase = new THREE.Mesh(new THREE.BoxGeometry(44, 0.62, 0.22), lowerWallMaterial);
    wallBase.position.set(0, 0.31, -17.98);
    scene.add(wallBase);

    const records: ChairMeshRecord[] = [];
    const clickableMeshes: THREE.Object3D[] = [];
    const tablePositions = new Map<string, THREE.Vector3>();
    const tableColumns = Math.min(3, Math.ceil(Math.sqrt(tables.length)));
    const tableRows = Math.ceil(tables.length / tableColumns);
    const chairGeometries = {
      backShell: new RoundedBoxGeometry(1, 1, 1, 8, 0.12),
      backCushion: new RoundedBoxGeometry(1, 1, 1, 8, 0.12),
      seatShell: new RoundedBoxGeometry(1, 1, 1, 8, 0.13),
      seatCushion: new RoundedBoxGeometry(1, 1, 1, 8, 0.14),
      armPad: new RoundedBoxGeometry(1, 1, 1, 6, 0.12),
      metalSpoke: new THREE.CylinderGeometry(0.045, 0.065, 0.82, 12),
      metalColumn: new THREE.CylinderGeometry(0.115, 0.16, 0.62, 24),
      armSupport: new THREE.CylinderGeometry(0.055, 0.065, 0.34, 12),
      hub: new THREE.SphereGeometry(0.2, 16, 10),
      ring: new THREE.RingGeometry(0.62, 0.72, 48),
      wheel: new THREE.SphereGeometry(0.12, 14, 10),
    };
    const chromeMaterial = new THREE.MeshStandardMaterial({ color: 0xc5c6c1, metalness: 0.92, roughness: 0.2 });
    const chromeHighlightMaterial = new THREE.MeshStandardMaterial({ color: 0xe1e1dc, metalness: 0.88, roughness: 0.16 });
    const darkLeatherMaterial = new THREE.MeshStandardMaterial({ color: 0x392923, roughness: 0.38 });
    const shellMaterial = new THREE.MeshStandardMaterial({ color: 0xbfc1bd, roughness: 0.38, metalness: 0.12 });
    const armSupportMaterial = new THREE.MeshStandardMaterial({ color: 0x655044, roughness: 0.38, metalness: 0.22 });
    const woodMaterial = new THREE.MeshStandardMaterial({ color: 0x38261e, roughness: 0.42 });
    const railMaterial = new THREE.MeshStandardMaterial({ color: 0x173b32, roughness: 0.56 });
    const railStitchMaterial = new THREE.MeshStandardMaterial({ color: 0x25483d, roughness: 0.68 });
    const goldMaterial = new THREE.MeshStandardMaterial({ color: 0xc99a4c, metalness: 0.82, roughness: 0.24 });
    const cupInteriorMaterial = new THREE.MeshStandardMaterial({ color: 0x755224, metalness: 0.62, roughness: 0.34 });
    const feltTexture = makeFeltTexture();
    const feltMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, map: feltTexture ?? undefined, roughness: 0.94 });
    const brandTexture = makeBrandTexture();
    const brandMaterial = new THREE.MeshBasicMaterial({ map: brandTexture ?? undefined, transparent: true, depthWrite: false });
    const statusMaterial = new THREE.MeshBasicMaterial({ color: 0xd7a850, side: THREE.DoubleSide, transparent: true, opacity: 0.58 });
    const tableRailGeometry = new THREE.TorusGeometry(2.92, 0.31, 20, 112);
    const tableTrimGeometry = new THREE.TorusGeometry(2.69, 0.085, 14, 112);
    const tableEdgeGeometry = new THREE.TorusGeometry(3.22, 0.045, 10, 112);
    const tableTopGeometry = new THREE.CylinderGeometry(3.18, 3.05, 0.42, 96);
    const tableLogoBorderGeometry = makeTBadgeGeometry(0.13);
    const tableLogoGeometry = makeTBadgeGeometry();
    const tableBrandGeometry = new THREE.PlaneGeometry(2.1, 0.7);
    const cupBowlGeometry = new THREE.CylinderGeometry(0.19, 0.155, 0.13, 32, 1, true);
    const cupRimGeometry = new THREE.TorusGeometry(0.19, 0.045, 12, 36);
    const centerSupportGeometry = new THREE.CylinderGeometry(0.48, 0.8, 0.84, 32);
    const supportFootGeometry = new THREE.CylinderGeometry(1.0, 1.16, 0.22, 40);

    tables.forEach((table, idx) => {
      const column = idx % tableColumns;
      const row = Math.floor(idx / tableColumns);
      const origin = new THREE.Vector3(
        (column - (tableColumns - 1) / 2) * 12.2,
        0,
        (row - (tableRows - 1) / 2) * 10.8
      );
      tablePositions.set(table.id, origin);

      const tableGroup = new THREE.Group();
      tableGroup.position.copy(origin);

      const supportFoot = new THREE.Mesh(supportFootGeometry, woodMaterial);
      supportFoot.scale.set(1.15, 1, 0.72);
      supportFoot.position.y = 0.39;
      supportFoot.castShadow = true;
      tableGroup.add(supportFoot);
      const centerSupport = new THREE.Mesh(centerSupportGeometry, woodMaterial);
      centerSupport.position.y = 0.83;
      centerSupport.castShadow = true;
      tableGroup.add(centerSupport);
      const tabletop = new THREE.Mesh(tableTopGeometry, woodMaterial);
      tabletop.scale.set(1.23, 1, 0.74);
      tabletop.position.y = 1.17;
      tabletop.castShadow = true;
      tabletop.receiveShadow = true;
      tableGroup.add(tabletop);

      const addHorizontalRing = (geometry: THREE.BufferGeometry, material: THREE.Material, y: number, scaleX: number, scaleZ: number) => {
        const ring = new THREE.Mesh(geometry, material);
        ring.rotation.x = Math.PI / 2;
        ring.scale.set(scaleX, scaleZ, 1);
        ring.position.y = y;
        ring.castShadow = true;
        ring.receiveShadow = true;
        tableGroup.add(ring);
        return ring;
      };
      addHorizontalRing(tableRailGeometry, railMaterial, 1.43, 1.24, 0.75);
      addHorizontalRing(tableTrimGeometry, railStitchMaterial, 1.47, 1.26, 0.75);
      addHorizontalRing(tableEdgeGeometry, goldMaterial, 1.44, 1.22, 0.75);

      const felt = new THREE.Mesh(makeEllipseTopGeometry(3.3, 1.95), feltMaterial);
      felt.rotation.x = -Math.PI / 2;
      felt.position.y = 1.385;
      felt.receiveShadow = true;
      tableGroup.add(felt);

      // Gold-edged black GT badge and lettering are real 3D tabletop details.
      const logoBorder = new THREE.Mesh(tableLogoBorderGeometry, goldMaterial);
      logoBorder.rotation.x = -Math.PI / 2;
      logoBorder.position.set(0, 1.405, 0);
      tableGroup.add(logoBorder);
      const logoPanel = new THREE.Mesh(tableLogoGeometry, darkLeatherMaterial);
      logoPanel.rotation.x = -Math.PI / 2;
      logoPanel.position.set(0, 1.44, 0);
      tableGroup.add(logoPanel);
      const tableBrand = new THREE.Mesh(tableBrandGeometry, brandMaterial);
      tableBrand.rotation.x = -Math.PI / 2;
      tableBrand.position.set(0, 1.48, 0.64);
      tableGroup.add(tableBrand);

      // Brass-lined cup holders follow the table's actual configured seat count.
      const cupCount = Math.max(table.chairs.length, 4);
      for (let cup = 0; cup < cupCount; cup += 1) {
        const angle = (cup / cupCount) * Math.PI * 2 - Math.PI / 2;
        const x = Math.cos(angle) * 3.45;
        const z = Math.sin(angle) * 2.06;
        const bowl = new THREE.Mesh(cupBowlGeometry, cupInteriorMaterial);
        bowl.position.set(x, 1.47, z);
        tableGroup.add(bowl);
        const rim = new THREE.Mesh(cupRimGeometry, goldMaterial);
        rim.rotation.x = Math.PI / 2;
        rim.position.set(x, 1.53, z);
        tableGroup.add(rim);
      }

      // Floating table title sprite
      const tableSprite = makeLabelSprite(
        table.name,
        "#183b32",
        "#FFF8F0"
      );
      tableSprite.scale.set(3.4, 0.66, 1);
      tableSprite.position.set(0, 3.05, 0);
      tableGroup.add(tableSprite);

      const count = table.chairs.length || table.seats;
      table.chairs.forEach((chair, cIdx) => {
        const angle = (cIdx / count) * Math.PI * 2 - Math.PI / 2;
        const rx = 5.12;
        const rz = 3.25;
        const cx = Math.cos(angle) * rx;
        const cz = Math.sin(angle) * rz;

        const chairGroup = new THREE.Group();
        chairGroup.position.set(cx, 0, cz);
        chairGroup.lookAt(0, 0, 0);

        const ringMesh = new THREE.Mesh(chairGeometries.ring, statusMaterial.clone());
        ringMesh.rotation.x = -Math.PI / 2;
        ringMesh.position.y = 0.03;
        chairGroup.add(ringMesh);

        // Padded chrome swivel base with five spokes and small casters.
        const column = new THREE.Mesh(chairGeometries.metalColumn, chromeMaterial);
        column.position.y = 0.49;
        column.castShadow = true;
        chairGroup.add(column);
        const hub = new THREE.Mesh(chairGeometries.hub, chromeHighlightMaterial);
        hub.scale.set(1, 0.55, 1);
        hub.position.y = 0.18;
        chairGroup.add(hub);
        for (let spoke = 0; spoke < 5; spoke += 1) {
          const spokeAngle = (spoke / 5) * Math.PI * 2;
          const direction = new THREE.Vector3(Math.cos(spokeAngle), 0, Math.sin(spokeAngle));
          const spokeMesh = new THREE.Mesh(chairGeometries.metalSpoke, chromeMaterial);
          spokeMesh.position.set(direction.x * 0.33, 0.17, direction.z * 0.33);
          spokeMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction);
          spokeMesh.castShadow = true;
          chairGroup.add(spokeMesh);
          const wheel = new THREE.Mesh(chairGeometries.wheel, darkLeatherMaterial);
          wheel.scale.set(0.8, 0.82, 1.25);
          wheel.position.set(direction.x * 0.72, 0.13, direction.z * 0.72);
          chairGroup.add(wheel);
        }

        // Light-gray outer shell, tall cocoa upholstery, and a thick brown seat cushion.
        const seatMat = new THREE.MeshStandardMaterial({ color: 0x754d3c, roughness: 0.72 });
        const backMat = new THREE.MeshStandardMaterial({ color: 0x674638, roughness: 0.74 });
        const seatShell = new THREE.Mesh(chairGeometries.seatShell, shellMaterial);
        seatShell.scale.set(1.08, 0.29, 0.96);
        seatShell.position.set(0, 0.89, 0.03);
        seatShell.castShadow = true;
        chairGroup.add(seatShell);
        const seatMesh = new THREE.Mesh(chairGeometries.seatCushion, seatMat);
        seatMesh.scale.set(0.9, 0.2, 0.78);
        seatMesh.position.set(0, 1.0, 0.03);
        seatMesh.castShadow = true;
        chairGroup.add(seatMesh);

        const backShell = new THREE.Mesh(chairGeometries.backShell, shellMaterial);
        backShell.scale.set(1.14, 1.62, 0.32);
        backShell.position.set(0, 1.76, -0.24);
        backShell.rotation.x = -0.075;
        backShell.castShadow = true;
        chairGroup.add(backShell);
        const backMesh = new THREE.Mesh(chairGeometries.backCushion, backMat);
        backMesh.scale.set(0.92, 1.34, 0.12);
        backMesh.position.set(0, 1.77, -0.035);
        backMesh.rotation.x = -0.075;
        backMesh.castShadow = true;
        chairGroup.add(backMesh);
        const backPadRear = new THREE.Mesh(chairGeometries.backCushion, backMat);
        backPadRear.scale.set(0.92, 1.34, 0.12);
        backPadRear.position.set(0, 1.77, -0.445);
        backPadRear.rotation.x = -0.075;
        backPadRear.castShadow = true;
        chairGroup.add(backPadRear);

        for (const side of [-1, 1]) {
          const armSupport = new THREE.Mesh(chairGeometries.armSupport, armSupportMaterial);
          armSupport.position.set(side * 0.57, 1.14, 0.02);
          armSupport.castShadow = true;
          chairGroup.add(armSupport);
          const armPad = new THREE.Mesh(chairGeometries.armPad, darkLeatherMaterial);
          armPad.scale.set(0.24, 0.14, 0.76);
          armPad.position.set(side * 0.58, 1.31, -0.02);
          armPad.castShadow = true;
          chairGroup.add(armPad);
        }

        // Chair label sprite
        const chairSprite = makeLabelSprite(
          `C${chair.chairNumber}`,
          "#49363A",
          "#FFF8F0"
        );
        chairSprite.scale.set(0.82, 0.23, 1);
        chairSprite.position.set(0, 2.68, -0.1);
        chairGroup.add(chairSprite);

        seatMesh.userData = { chairId: chair.id };
        backMesh.userData = { chairId: chair.id };
        clickableMeshes.push(seatMesh, backMesh);

        records.push({
          chair,
          table,
          group: chairGroup,
          seatMesh,
          backMesh,
          ringMesh,
          visualState: "AVAILABLE",
          ringPulse: null,
        });

        tableGroup.add(chairGroup);
      });

      scene.add(tableGroup);
    });

    chairRecordsRef.current = records;

    // Store table positions for focus buttons
    const getAspectScale = () => {
      const w = container.clientWidth || 720;
      const h = container.clientHeight || 360;
      const ratio = w / h;
      return ratio < 1.15 ? Math.min(1.65, 1.18 / Math.max(ratio, 0.72)) : 1;
    };

    const glideCamera = (position: THREE.Vector3, lookAt: THREE.Vector3) => {
      gsap.killTweensOf(camera.position);
      gsap.killTweensOf(controls.target);
      gsap.to(camera.position, {
        x: position.x,
        y: position.y,
        z: position.z,
        duration: 0.9,
        ease: "power3.inOut",
      });
      gsap.to(controls.target, {
        x: lookAt.x,
        y: lookAt.y,
        z: lookAt.z,
        duration: 0.9,
        ease: "power3.inOut",
      });
    };

    const focusHandler = (event: Event) => {
      const targetId = (event as CustomEvent<string>).detail;
      const scale = getAspectScale();
      if (targetId === "ALL") {
        glideCamera(allCameraPosition.clone().multiplyScalar(scale), new THREE.Vector3(0, 1, 0));
        return;
      }
      const origin = tablePositions.get(targetId);
      if (origin) {
        glideCamera(
          new THREE.Vector3(origin.x, 8.2 * scale, origin.z + 11.5 * scale),
          new THREE.Vector3(origin.x, 1.05, origin.z)
        );
      }
    };
    window.addEventListener("poker3d:focus", focusHandler);

    // Raycasting for hover and click
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let hoveredChairId: string | null = null;
    let pointerDownPos = { x: 0, y: 0 };

    const updatePointer = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return false;
      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      return true;
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (!updatePointer(e.clientX, e.clientY)) return;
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
          const state = getChairVisualState(liveChair);
          const displayStatus = liveChair.bookedByMe
            ? "MINE"
            : bookingLockedRef.current && state === "AVAILABLE"
              ? "LOCKED"
              : state;
          const hoverInfoKey = [
            liveChair.id,
            displayStatus,
            liveChair.bookedByUserId ?? "",
            liveChair.bookedByName ?? "",
            liveChair.bookedByPhotoUrl ?? "",
            liveChair.bookedByPhone ?? "",
          ].join(":");
          renderer.domElement.style.cursor =
            displayStatus === "AVAILABLE" || displayStatus === "SELECTED"
              ? "pointer"
              : "not-allowed";
          if (hoveredInfoKeyRef.current !== hoverInfoKey) {
            hoveredInfoKeyRef.current = hoverInfoKey;
            setHoveredInfo({
              label: liveChair.label,
              tableName: liveTable.name,
              status: displayStatus,
              bookedByUserId: liveChair.bookedByUserId ?? null,
              bookedByName: liveChair.bookedByName ?? null,
              bookedByPhotoUrl: liveChair.bookedByPhotoUrl ?? null,
              bookedByPhone: liveChair.bookedByPhone ?? null,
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
      if (moved > 6) return; // Ignore orbit drag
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
        return;
      }
      onToggleRef.current(liveTable, liveChair);
      if (liveChair.status === "AVAILABLE" && !bookingLockedRef.current) {
        const tableOrigin = tablePositions.get(liveTable.id) ?? new THREE.Vector3();
        const chairWorldPosition = rec.group.getWorldPosition(new THREE.Vector3());
        const outward = chairWorldPosition.clone().sub(tableOrigin);
        outward.y = 0;
        outward.normalize();
        const lookAt = chairWorldPosition.clone().add(new THREE.Vector3(0, 1.1, 0));
        const closePosition = lookAt.clone().add(outward.multiplyScalar(4.2)).add(new THREE.Vector3(0, 2.4, 0));
        glideCamera(closePosition, lookAt);
      }
    };

    const handlePointerLeave = (event: PointerEvent) => {
      hoveredChairId = null;
      const nextTarget = event.relatedTarget;
      if (nextTarget instanceof Node && container.parentElement?.contains(nextTarget)) return;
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

      // Keep upholstery true to the venue and use a lit floor ring for selection state.
      for (const rec of chairRecordsRef.current) {
        const liveTable =
          tablesRef.current.find((t) => t.id === rec.table.id) ?? rec.table;
        const liveChair =
          liveTable.chairs.find((c) => c.id === rec.chair.id) ?? rec.chair;
        const isBooked = liveChair.status === "BOOKED";
        const isSelected = !isBooked && selectedRef.current.includes(liveChair.id);
        const isHovered = !isBooked && hoveredChairId === liveChair.id;
        const visualState = liveChair.bookedByMe
          ? "MINE"
          : isBooked
            ? "BOOKED"
            : isSelected
              ? "SELECTED"
              : isHovered
                ? "HOVERED"
                : bookingLockedRef.current
                  ? "LOCKED"
                  : "AVAILABLE";

        const seatMat = rec.seatMesh.material as THREE.MeshStandardMaterial;
        const backMat = rec.backMesh.material as THREE.MeshStandardMaterial;
        const ringMat = rec.ringMesh.material as THREE.MeshBasicMaterial;

        if (rec.visualState !== visualState) {
          rec.visualState = visualState;
          rec.ringPulse?.kill();
          rec.ringPulse = null;
          gsap.killTweensOf(rec.group.position);
          gsap.killTweensOf(ringMat);

          const booked = visualState === "BOOKED" || visualState === "MINE";
          seatMat.color.setHex(booked ? 0xc73543 : 0x754d3c);
          backMat.color.setHex(booked ? 0x8d2631 : 0x674638);
          ringMat.color.setHex(
            visualState === "SELECTED"
              ? 0xf2c96d
              : visualState === "BOOKED" || visualState === "MINE"
                ? 0xef3340
                : visualState === "LOCKED"
                  ? 0x8d8c86
                  : 0xc99a4c
          );
          const lift = visualState === "SELECTED" || visualState === "MINE" ? 0.11 : visualState === "HOVERED" ? 0.055 : 0;
          gsap.to(rec.group.position, { y: lift, duration: 0.28, ease: "power2.out" });
          gsap.to(ringMat, {
            opacity: visualState === "BOOKED" || visualState === "LOCKED" ? 0.32 : visualState === "HOVERED" ? 0.95 : 0.68,
            duration: 0.24,
            ease: "power2.out",
          });
          if (visualState === "SELECTED" || visualState === "MINE") {
            rec.ringPulse = gsap.to(ringMat, {
              opacity: 1,
              duration: 0.58,
              repeat: -1,
              yoyo: true,
              ease: "sine.inOut",
            });
          }
        }
      }

      controls.update();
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
      gsap.killTweensOf(camera.position);
      gsap.killTweensOf(controls.target);
      hoveredChairId = null;
      window.removeEventListener("poker3d:focus", focusHandler);
      renderer.domElement.removeEventListener("pointermove", handlePointerMove);
      renderer.domElement.removeEventListener("pointerdown", handlePointerDown);
      renderer.domElement.removeEventListener("pointerup", handlePointerUp);
      renderer.domElement.removeEventListener("pointerleave", handlePointerLeave);
      renderer.domElement.removeEventListener("pointercancel", handlePointerLeave);
      renderer.domElement.removeEventListener("webglcontextlost", handleContextLost);
      renderer.domElement.removeEventListener("webglcontextrestored", handleContextRestored);
      resizeObserver.disconnect();
      controls.dispose();
      records.forEach((record) => {
        record.ringPulse?.kill();
        gsap.killTweensOf(record.group.position);
        gsap.killTweensOf(record.ringMesh.material);
      });
      chairRecordsRef.current = [];

      // Dispose all geometries, materials, and canvas sprite textures to prevent WebGL leaks
      const disposedGeometries = new Set<THREE.BufferGeometry>();
      const disposedMaterials = new Set<THREE.Material>();
      const disposedTextures = new Set<THREE.Texture>();
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          if (!disposedGeometries.has(obj.geometry)) {
            obj.geometry.dispose();
            disposedGeometries.add(obj.geometry);
          }
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((mat) => {
            const texture = (mat as THREE.MeshBasicMaterial | THREE.MeshStandardMaterial).map;
            if (texture && !disposedTextures.has(texture)) {
              texture.dispose();
              disposedTextures.add(texture);
            }
            if (!disposedMaterials.has(mat)) {
              mat.dispose();
              disposedMaterials.add(mat);
            }
          });
        } else if (obj instanceof THREE.Sprite) {
          obj.material.map?.dispose();
          obj.material.dispose();
        }
      });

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
    window.dispatchEvent(new CustomEvent("poker3d:focus", { detail: tableId }));
  };

  return (
    <div className="space-y-3">
      {/* Camera Focus Controls + RedBus Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E8D5CF] bg-[#FFF8F0] px-2.5 py-2 sm:px-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {tables.length > 1 && (
            <button
              type="button"
              onClick={() => focusCamera("ALL")}
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition cursor-pointer sm:px-2.5 sm:text-xs ${
                focusedTableId === "ALL"
                  ? "border-[#B76E79] bg-[#B76E79] text-white"
                  : "border-[#E8D5CF] bg-[#FFFCF8] text-[#49363A] hover:bg-[#F5EBDD]"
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
                focusedTableId === t.id
                  ? "border-[#B76E79] bg-[#B76E79] text-white"
                  : "border-[#E8D5CF] bg-[#FFFCF8] text-[#49363A] hover:bg-[#F5EBDD]"
              }`}
            >
              {t.number}
            </button>
          ))}
          <button
            type="button"
            onClick={() => focusCamera("ALL")}
            title="Reset 3D camera"
            className="inline-flex items-center gap-1 rounded-lg border border-[#E8D5CF] bg-[#FFFCF8] px-2 py-1 text-xs text-[#806C6D] hover:bg-[#F5EBDD] cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => setShow3DMobile((prev) => !prev)}
            className="inline-flex items-center rounded-lg border border-[#E8D5CF] bg-[#FFFCF8] px-2 py-1 text-[11px] font-semibold text-[#92505B] hover:bg-[#F5EBDD] sm:hidden cursor-pointer"
          >
            {show3DMobile ? "Hide 3D" : "Show 3D"}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-[11px] font-medium text-[#806C6D] sm:gap-3">
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full border border-[#B76E79] bg-white" />
            Open
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-[#B76E79]" />
            {readOnlyLabel ?? "Selected"}
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-[#806C6D]" />
            Booked
          </span>
        </div>
      </div>

      {/* 3D WebGL Viewport */}
      <div
        className={`relative overflow-hidden rounded-2xl border border-[#D9A0A8] bg-[#F5EBDD] shadow-[0_10px_28px_-8px_rgba(146,80,91,0.16)] ${
          show3DMobile ? "block" : "hidden sm:block"
        }`}
        onPointerLeave={() => {
          hoveredInfoKeyRef.current = null;
          setHoveredInfo(null);
        }}
      >
        <div
          ref={mountRef}
          className="h-[280px] w-full sm:h-[380px] lg:h-[440px]"
        />

        {!sceneReady && !webglError && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#252b28]/70 text-sm font-medium text-[#fff7e8] backdrop-blur-[2px]">
            Building the live table view…
          </div>
        )}

        {webglError && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#F5EBDD]/95 px-6 text-center text-[#49363A]">
            <p className="text-xs font-medium">{webglError}</p>
            <button
              type="button"
              onClick={() => setWebglError(null)}
              className="rounded-lg border border-[#D9A0A8] bg-[#B76E79] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#92505B] cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        <div className="pointer-events-none absolute left-2.5 top-2.5 rounded-lg border border-[#E8D5CF] bg-[#FFFCF8]/92 px-2.5 py-1 text-[10px] text-[#49363A] shadow-2xs backdrop-blur-xs sm:left-3 sm:top-3 sm:px-3 sm:text-[11px]">
          {bookingLocked
            ? `Drag to orbit · scroll or pinch to zoom · highlighted chair is ${(readOnlyLabel ?? "your seat").toLowerCase()}`
            : "Drag to orbit · scroll or pinch to zoom · click an open chair"}
        </div>

        {hoveredInfo && (
          <div className="pointer-events-auto absolute right-2.5 top-12 min-w-48 rounded-2xl border border-[#d8b66f] bg-[#fffaf0]/97 p-3 text-xs text-[#283b34] shadow-[0_12px_35px_-12px_rgba(18,37,30,0.45)] backdrop-blur-md sm:right-3 sm:top-14 sm:p-3.5">
            <div className="mb-2 flex items-center justify-between gap-3 border-b border-[#e8dcc5] pb-2">
              <p className="font-mono text-[11px] font-bold tracking-wide text-[#806431]">
                {hoveredInfo.label}
              </p>
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${hoveredInfo.status === "BOOKED" || hoveredInfo.status === "MINE" ? "bg-[#c73543] text-white" : hoveredInfo.status === "SELECTED" ? "bg-[#c99a4c] text-[#33291a]" : "bg-[#e9efe8] text-[#42624e]"}`}>
                {hoveredInfo.status === "MINE" ? "YOUR SEAT" : hoveredInfo.status}
              </span>
            </div>
            {hoveredInfo.status === "BOOKED" || hoveredInfo.status === "MINE" ? (
              <button
                type="button"
                disabled={!hoveredInfo.bookedByUserId}
                onClick={() => {
                  if (!hoveredInfo.bookedByUserId) return;
                  setMemberProfile({
                    userId: hoveredInfo.bookedByUserId,
                    name: hoveredInfo.bookedByName || "Club member",
                    photoUrl: hoveredInfo.bookedByPhotoUrl,
                    phone: hoveredInfo.bookedByPhone,
                    chairLabel: hoveredInfo.label,
                    tableName: hoveredInfo.tableName,
                  });
                }}
                className="flex w-full items-center gap-2.5 rounded-xl text-left transition hover:bg-[#edf1e9] disabled:cursor-default"
              >
                {hoveredInfo.bookedByPhotoUrl ? (
                  <Image src={hoveredInfo.bookedByPhotoUrl} alt="" width={42} height={42} unoptimized className="h-10 w-10 shrink-0 rounded-full border-2 border-[#d8b66f] object-cover" />
                ) : (
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full border-2 border-[#d8b66f] bg-[#e9efe8] text-[#42624e]"><UserRound className="h-5 w-5" /></span>
                )}
                <span className="min-w-0">
                  <span className="block text-[9px] font-bold uppercase tracking-[0.15em] text-[#8c7040]">Booked by</span>
                  <span className="block max-w-40 truncate text-sm font-bold text-[#244a3a] underline decoration-[#c99a4c] decoration-2 underline-offset-2">{hoveredInfo.bookedByName || "Club member"}</span>
                  <span className="block truncate text-[10px] text-[#776d5d]">Click to view member</span>
                </span>
              </button>
            ) : (
              <>
                <p className="font-semibold text-[#244a3a]">{hoveredInfo.tableName}</p>
                <p className="mt-0.5 text-[11px] text-[#6c7169]">
                  {hoveredInfo.status === "LOCKED" ? "Release your active booking first" : hoveredInfo.status === "SELECTED" ? "Selected · click to remove" : "Available · click to select"}
                </p>
                <p className="mt-1.5 text-[10px] font-medium text-[#806431]">Seat fee · Free</p>
              </>
            )}
          </div>
        )}
      </div>

      {memberProfile && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-[#15241f]/55 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label={`${memberProfile.name} member profile`} onClick={() => setMemberProfile(null)}>
          <div className="relative w-full max-w-sm overflow-hidden rounded-3xl border border-[#d8b66f] bg-[#fffaf0] shadow-[0_28px_90px_-25px_rgba(11,27,21,0.7)]" onClick={(event) => event.stopPropagation()}>
            <div className="h-24 bg-gradient-to-br from-[#183b32] via-[#285542] to-[#bd9148]" />
            <button type="button" aria-label="Close member profile" onClick={() => setMemberProfile(null)} className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-full bg-[#fffaf0]/90 text-[#244a3a] shadow-md transition hover:rotate-90 hover:bg-white"><X className="h-4 w-4" /></button>
            <div className="px-6 pb-6">
              <div className="-mt-12 flex items-end justify-between">
                {memberProfile.photoUrl ? (
                  <Image src={memberProfile.photoUrl} alt={`${memberProfile.name} profile`} width={88} height={88} unoptimized className="h-[88px] w-[88px] rounded-full border-4 border-[#fffaf0] object-cover shadow-lg" />
                ) : (
                  <div className="grid h-[88px] w-[88px] place-items-center rounded-full border-4 border-[#fffaf0] bg-[#e8eee5] text-[#42624e] shadow-lg"><UserRound className="h-10 w-10" /></div>
                )}
                <span className="mb-2 rounded-full bg-[#c73543] px-3 py-1 text-[10px] font-extrabold tracking-wider text-white">SEAT BOOKED</span>
              </div>
              <p className="mt-4 text-[10px] font-bold uppercase tracking-[0.2em] text-[#96733c]">GT Galaxy member</p>
              <h2 className="mt-1 text-2xl font-bold tracking-tight text-[#244a3a]">{memberProfile.name}</h2>
              <div className="mt-5 grid grid-cols-2 gap-2 rounded-2xl border border-[#e8dcc5] bg-white/75 p-3 text-sm">
                <span className="text-[#817766]">Table</span><span className="text-right font-semibold text-[#244a3a]">{memberProfile.tableName}</span>
                <span className="border-t border-[#eee5d5] pt-2 text-[#817766]">Seat</span><span className="border-t border-[#eee5d5] pt-2 text-right font-semibold text-[#244a3a]">{memberProfile.chairLabel}</span>
                <span className="border-t border-[#eee5d5] pt-2 text-[#817766]">Phone</span><span className="border-t border-[#eee5d5] pt-2 text-right font-semibold text-[#244a3a]">{memberProfile.phone ? <a href={`tel:+91${memberProfile.phone}`} className="hover:underline">+91 {memberProfile.phone}</a> : "Not provided"}</span>
              </div>
              {canViewFullProfile && (
                <Link href={`/players/${encodeURIComponent(memberProfile.userId)}`} className="mt-4 inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-[#244a3a] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#183b32] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c99a4c]">
                  View full profile
                </Link>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Synced Quick Chair Grid (one-tap on any screen ratio) */}
      <div className="space-y-2.5 rounded-xl border border-[#E8D5CF] bg-[#FFF8F0] p-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-[#49363A]">
            Quick Chair Tap ({tables.length} table{tables.length === 1 ? "" : "s"} · {tables.reduce((sum, table) => sum + table.seats, 0)} seats)
          </p>
          <span className="text-[11px] text-[#806C6D]">Synced with 3D</span>
        </div>
        <div
          className={`grid gap-2.5 ${
            tables.length === 1
              ? "grid-cols-1"
              : "grid-cols-1 sm:grid-cols-2 2xl:grid-cols-3"
          }`}
        >
          {tables.map((t) => {
            const openCount = t.chairs.filter((c) => c.status === "AVAILABLE").length;
            const hasSelected = t.chairs.some((c) =>
              selectedChairIds.includes(c.id)
            );
            return (
              <div
                key={t.id}
                className={`rounded-xl border p-3 transition ${
                  hasSelected
                    ? "border-[#B76E79] bg-[#F5EBDD]/55"
                    : "border-[#E8D5CF] bg-[#FFFCF8]"
                }`}
              >
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => focusCamera(t.id)}
                    className="min-w-0 text-left hover:underline cursor-pointer"
                  >
                    <p className="truncate text-xs font-bold text-[#244a3a] decoration-[#c99a4c] decoration-2 underline-offset-2">
                      {t.number} · {t.name}
                    </p>
                    <p className="truncate text-[11px] text-[#806C6D]">
                      {t.game} · {t.stakes}
                    </p>
                  </button>
                  <span className="shrink-0 rounded-full border border-[#D9A0A8] bg-[#F5EBDD] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#92505B]">
                    {openCount}/{t.seats}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-7">
                  {t.chairs.map((chair) => {
                    const isMine = Boolean(chair.bookedByMe);
                    const booked = chair.status === "BOOKED";
                    const selected = !booked && selectedChairIds.includes(chair.id);
                    const isDisabled = booked || bookingLocked;
                    return (
                      <button
                        key={chair.id}
                        type="button"
                        disabled={isDisabled}
                        onClick={() => onToggleChair(t, chair)}
                        title={
                          isMine
                            ? `${chair.label} (Your booked seat)`
                            : booked
                              ? `${chair.label} (Booked)`
                              : bookingLocked
                                ? "Release your active booking first to change seats"
                                : `Select ${chair.label}`
                        }
                        className={`flex flex-col items-center justify-center rounded-lg border py-1.5 text-[10px] font-bold transition ${
                          isMine
                            ? "cursor-default border-[#8d2631] bg-[#c73543] text-white shadow-[0_2px_10px_-3px_rgba(199,53,67,0.8)]"
                            : booked
                              ? "cursor-not-allowed border-[#8d2631] bg-[#c73543] text-white shadow-[0_2px_10px_-3px_rgba(199,53,67,0.8)]"
                              : bookingLocked
                                ? "cursor-not-allowed border-[#E8D5CF] bg-[#FFF8F0] text-[#A18B8C]"
                                : selected
                                  ? "cursor-pointer border-[#92505B] bg-[#B76E79] text-white shadow-2xs"
                                  : "cursor-pointer border-[#B76E79] bg-white text-[#92505B] hover:bg-[#F5EBDD]"
                        }`}
                      >
                        <Armchair className="h-3 w-3" />
                        <span>{isMine ? `★C${chair.chairNumber}` : `C${chair.chairNumber}`}</span>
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
