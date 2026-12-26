"use client";

import * as React from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { Armchair, Eye, RotateCcw } from "lucide-react";

export type FloorChair = {
  id: string;
  chairNumber: number;
  label: string;
  status: "AVAILABLE" | "BOOKED";
  bookedByMe?: boolean;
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
  baseY: number;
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

const NORMAL_LAYOUT: Array<{ x: number; z: number }> = [
  { x: -11, z: -5.2 },
  { x: 0, z: -5.2 },
  { x: 11, z: -5.2 },
  { x: -5.8, z: 5.5 },
  { x: 5.8, z: 5.5 },
];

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
  const [webglError, setWebglError] = React.useState<string | null>(null);
  const [hoveredInfo, setHoveredInfo] = React.useState<{
    label: string;
    tableName: string;
    status: "AVAILABLE" | "BOOKED" | "SELECTED" | "MINE" | "LOCKED";
  } | null>(null);

  const tablesRef = React.useRef(tables);
  const selectedRef = React.useRef(selectedChairIds);
  const bookingLockedRef = React.useRef(bookingLocked);
  const onToggleRef = React.useRef(onToggleChair);
  const chairRecordsRef = React.useRef<ChairMeshRecord[]>([]);
  const cameraTargetRef = React.useRef<{
    pos: THREE.Vector3;
    lookAt: THREE.Vector3;
  } | null>(null);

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

    cameraTargetRef.current = null;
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
    scene.background = new THREE.Color(zone === "VIP" ? 0xf5ebdd : 0xfff8f0);
    scene.fog = new THREE.FogExp2(zone === "VIP" ? 0xf5ebdd : 0xfff8f0, 0.011);

    const camera = new THREE.PerspectiveCamera(42, initialAspect, 0.1, 120);
    if (zone === "VIP") {
      camera.position.set(0, 7.8 * aspectScale, 9.8 * aspectScale);
    } else {
      camera.position.set(0, 16.5 * aspectScale, 19.5 * aspectScale);
    }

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
    };
    renderer.domElement.addEventListener("webglcontextlost", handleContextLost, false);
    renderer.domElement.addEventListener("webglcontextrestored", handleContextRestored, false);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 5;
    controls.maxDistance = zone === "VIP" ? 18 : 36;
    controls.maxPolarAngle = Math.PI / 2.15;
    controls.minPolarAngle = 0.25;
    controls.target.set(0, 0.5, 0);
    controls.update();

    // Lighting
    scene.add(new THREE.AmbientLight(0xf8fafc, 1.35));
    const dirLight = new THREE.DirectionalLight(0xfffbeb, 1.8);
    dirLight.position.set(8, 18, 12);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.set(1024, 1024);
    scene.add(dirLight);

    const rimLight = new THREE.PointLight(
      zone === "VIP" ? 0xe8c6be : 0xd9a0a8,
      14,
      35
    );
    rimLight.position.set(-6, 7, -6);
    scene.add(rimLight);

    // Floor & subtle grid (warm Cream & Champagne Studio)
    const floorGeo = new THREE.PlaneGeometry(54, 42);
    const floorMat = new THREE.MeshStandardMaterial({
      color: zone === "VIP" ? 0xf5ebdd : 0xfff8f0,
      roughness: 0.92,
      metalness: 0.04,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const grid = new THREE.GridHelper(
      zone === "VIP" ? 20 : 42,
      zone === "VIP" ? 16 : 28,
      0xd9a0a8,
      0xe8d5cf
    );
    grid.position.y = 0.01;
    scene.add(grid);

    const records: ChairMeshRecord[] = [];
    const clickableMeshes: THREE.Object3D[] = [];
    const tablePositions = new Map<string, THREE.Vector3>();

    tables.forEach((table, idx) => {
      const origin =
        zone === "VIP"
          ? new THREE.Vector3(0, 0, 0)
          : new THREE.Vector3(
              NORMAL_LAYOUT[idx]?.x ?? (idx - 2) * 8,
              0,
              NORMAL_LAYOUT[idx]?.z ?? 0
            );
      tablePositions.set(table.id, origin);

      const tableGroup = new THREE.Group();
      tableGroup.position.copy(origin);

      // Pedestal
      const pedestal = new THREE.Mesh(
        new THREE.CylinderGeometry(0.75, 1.05, 0.72, 24),
        new THREE.MeshStandardMaterial({ color: 0x362428, roughness: 0.5 })
      );
      pedestal.position.y = 0.36;
      pedestal.castShadow = true;
      tableGroup.add(pedestal);

      // Outer wood/rose-gold rail
      const rail = new THREE.Mesh(
        new THREE.CylinderGeometry(2.5, 2.5, 0.22, 48),
        new THREE.MeshStandardMaterial({
          color: zone === "VIP" ? 0xb76e79 : 0x92505b,
          roughness: 0.32,
          metalness: 0.45,
        })
      );
      rail.scale.set(1.22, 1, 0.86);
      rail.position.y = 0.78;
      rail.castShadow = true;
      tableGroup.add(rail);

      // Felt top
      const felt = new THREE.Mesh(
        new THREE.CylinderGeometry(2.26, 2.26, 0.24, 48),
        new THREE.MeshStandardMaterial({
          color: zone === "VIP" ? 0x6b3a43 : 0x7a4750,
          roughness: 0.75,
        })
      );
      felt.scale.set(1.2, 1, 0.84);
      felt.position.y = 0.8;
      felt.receiveShadow = true;
      tableGroup.add(felt);

      // Floating table title sprite
      const tableSprite = makeLabelSprite(
        table.name,
        zone === "VIP" ? "#92505B" : "#49363A",
        "#FFF8F0"
      );
      tableSprite.scale.set(3.2, 0.8, 1);
      tableSprite.position.set(0, 2.15, 0);
      tableGroup.add(tableSprite);

      // 7 Chairs arranged around table (front arc + sides)
      const count = table.chairs.length || 7;
      table.chairs.forEach((chair, cIdx) => {
        const angle = (cIdx / count) * Math.PI * 2 - Math.PI / 2;
        const rx = 3.55;
        const rz = 2.68;
        const cx = Math.cos(angle) * rx;
        const cz = Math.sin(angle) * rz;

        const chairGroup = new THREE.Group();
        chairGroup.position.set(cx, 0, cz);
        chairGroup.lookAt(0, 0, 0);

        // Selection / Status ring on floor
        const ringGeo = new THREE.RingGeometry(0.42, 0.54, 24);
        const ringMat = new THREE.MeshBasicMaterial({
          color: 0xd9a0a8,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.75,
        });
        const ringMesh = new THREE.Mesh(ringGeo, ringMat);
        ringMesh.rotation.x = -Math.PI / 2;
        ringMesh.position.y = 0.03;
        chairGroup.add(ringMesh);

        // Chair leg
        const leg = new THREE.Mesh(
          new THREE.CylinderGeometry(0.08, 0.24, 0.42, 16),
          new THREE.MeshStandardMaterial({ color: 0x92505b, metalness: 0.4 })
        );
        leg.position.y = 0.21;
        chairGroup.add(leg);

        // Seat cushion
        const seatMat = new THREE.MeshStandardMaterial({
          color: 0xfffcf8,
          roughness: 0.45,
        });
        const seatMesh = new THREE.Mesh(
          new THREE.BoxGeometry(0.72, 0.14, 0.68),
          seatMat
        );
        seatMesh.position.y = 0.48;
        seatMesh.castShadow = true;
        chairGroup.add(seatMesh);

        // Backrest (on outside of table: -Z in local space because chairGroup looks at (0,0,0))
        const backMat = new THREE.MeshStandardMaterial({
          color: 0xf5ebdd,
          roughness: 0.48,
        });
        const backMesh = new THREE.Mesh(
          new THREE.BoxGeometry(0.72, 0.56, 0.14),
          backMat
        );
        backMesh.position.set(0, 0.8, -0.28);
        backMesh.castShadow = true;
        chairGroup.add(backMesh);

        // Chair label sprite
        const chairSprite = makeLabelSprite(
          `C${chair.chairNumber}`,
          "#49363A",
          "#FFF8F0"
        );
        chairSprite.scale.set(0.95, 0.28, 1);
        chairSprite.position.set(0, 1.45, -0.1);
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
          baseY: 0,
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

    const focusHandler = (event: Event) => {
      const targetId = (event as CustomEvent<string>).detail;
      const scale = getAspectScale();
      if (targetId === "ALL") {
        cameraTargetRef.current = {
          pos:
            zone === "VIP"
              ? new THREE.Vector3(0, 7.8 * scale, 9.8 * scale)
              : new THREE.Vector3(0, 16.5 * scale, 19.5 * scale),
          lookAt: new THREE.Vector3(0, 0.5, 0),
        };
        return;
      }
      const origin = tablePositions.get(targetId);
      if (origin) {
        cameraTargetRef.current = {
          pos: new THREE.Vector3(origin.x, 7.4 * scale, origin.z + 9.0 * scale),
          lookAt: new THREE.Vector3(origin.x, 0.6, origin.z),
        };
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
          renderer.domElement.style.cursor =
            displayStatus === "AVAILABLE" || displayStatus === "SELECTED"
              ? "pointer"
              : "not-allowed";
          setHoveredInfo({
            label: liveChair.label,
            tableName: liveTable.name,
            status: displayStatus,
          });
          return;
        }
      }
      renderer.domElement.style.cursor = "grab";
      setHoveredInfo(null);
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
      onToggleRef.current(liveTable, liveChair);
    };

    const handlePointerLeave = () => {
      hoveredChairId = null;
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
    const animate = () => {
      frame = requestAnimationFrame(animate);

      // Smooth camera glide when clicking table focus
      if (cameraTargetRef.current) {
        camera.position.lerp(cameraTargetRef.current.pos, 0.1);
        controls.target.lerp(cameraTargetRef.current.lookAt, 0.1);
        if (
          camera.position.distanceTo(cameraTargetRef.current.pos) < 0.08 &&
          controls.target.distanceTo(cameraTargetRef.current.lookAt) < 0.08
        ) {
          cameraTargetRef.current = null;
        }
      }

      // Sync real-time RedBus seat colors + hover/selected animations
      const pulse = 0.55 + Math.sin(performance.now() * 0.006) * 0.25;
      for (const rec of chairRecordsRef.current) {
        const liveTable =
          tablesRef.current.find((t) => t.id === rec.table.id) ?? rec.table;
        const liveChair =
          liveTable.chairs.find((c) => c.id === rec.chair.id) ?? rec.chair;
        const isBooked = liveChair.status === "BOOKED";
        const isSelected = !isBooked && selectedRef.current.includes(liveChair.id);
        const isHovered = !isBooked && hoveredChairId === liveChair.id;

        const seatMat = rec.seatMesh.material as THREE.MeshStandardMaterial;
        const backMat = rec.backMesh.material as THREE.MeshStandardMaterial;
        const ringMat = rec.ringMesh.material as THREE.MeshBasicMaterial;

        if (isBooked && liveChair.bookedByMe) {
          seatMat.color.setHex(0xb76e79);
          backMat.color.setHex(0x92505b);
          seatMat.emissive.setHex(0x92505b);
          ringMat.color.setHex(0x92505b);
          ringMat.opacity = 0.9;
          rec.group.position.y = THREE.MathUtils.lerp(rec.group.position.y, 0.1, 0.15);
        } else if (isBooked) {
          seatMat.color.setHex(0x806c6d);
          backMat.color.setHex(0x6d585c);
          seatMat.emissive.setHex(0x000000);
          ringMat.color.setHex(0xa18b8c);
          ringMat.opacity = 0.35;
          rec.group.position.y = THREE.MathUtils.lerp(rec.group.position.y, 0, 0.15);
        } else if (isSelected) {
          seatMat.color.setHex(0xb76e79);
          backMat.color.setHex(0x92505b);
          seatMat.emissive.setHex(0x7a3f49);
          ringMat.color.setHex(0xb76e79);
          ringMat.opacity = pulse;
          rec.group.position.y = THREE.MathUtils.lerp(rec.group.position.y, 0.12, 0.15);
        } else if (isHovered) {
          seatMat.color.setHex(0xe8c6be);
          backMat.color.setHex(0xd9a0a8);
          seatMat.emissive.setHex(0x000000);
          ringMat.color.setHex(0xb76e79);
          ringMat.opacity = 0.95;
          rec.group.position.y = THREE.MathUtils.lerp(rec.group.position.y, 0.08, 0.2);
        } else {
          seatMat.color.setHex(0xfffcf8);
          backMat.color.setHex(0xf5ebdd);
          seatMat.emissive.setHex(0x000000);
          ringMat.color.setHex(0xb76e79);
          ringMat.opacity = 0.65;
          rec.group.position.y = THREE.MathUtils.lerp(rec.group.position.y, 0, 0.15);
        }
      }

      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(frame);
      cameraTargetRef.current = null;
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
      chairRecordsRef.current = [];

      // Dispose all geometries, materials, and canvas sprite textures to prevent WebGL leaks
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((mat) => mat.dispose());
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
          {zone === "NORMAL" && (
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
              All 5 Tables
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
      >
        <div
          ref={mountRef}
          className="h-[215px] w-full sm:h-[300px] lg:h-[350px]"
        />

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
            ? `Drag to orbit · Scroll to zoom · Rose Gold chair is ${(readOnlyLabel ?? "your seat").toLowerCase()}`
            : "Drag to orbit · Scroll to zoom · Click cream chair"}
        </div>

        {hoveredInfo && (
          <div className="pointer-events-none absolute right-2.5 top-2.5 rounded-xl border border-[#D9A0A8] bg-[#FFFCF8]/95 px-3 py-1.5 text-xs text-[#49363A] shadow-md sm:right-3 sm:top-3 sm:px-3.5 sm:py-2">
            <p className="font-mono font-bold text-[#92505B]">
              {hoveredInfo.label}
            </p>
            <p className="text-[11px] text-[#806C6D]">
              {hoveredInfo.tableName} ·{" "}
              <span
                className={
                  hoveredInfo.status === "MINE"
                    ? "text-[#92505B]"
                    : hoveredInfo.status === "BOOKED" ||
                        hoveredInfo.status === "LOCKED"
                      ? "text-[#806C6D]"
                      : hoveredInfo.status === "SELECTED"
                        ? "text-[#92505B]"
                        : "text-[#B76E79]"
                }
              >
                {hoveredInfo.status === "MINE"
                  ? "Your Booked Seat"
                  : hoveredInfo.status === "LOCKED"
                    ? "1 active booking limit"
                    : hoveredInfo.status === "BOOKED"
                      ? "Already Booked"
                      : hoveredInfo.status === "SELECTED"
                        ? "Selected (Click to remove)"
                        : "Available (Click to select)"}
              </span>
            </p>
          </div>
        )}
      </div>

      {/* Synced Quick Chair Grid (one-tap on any screen ratio) */}
      <div className="space-y-2.5 rounded-xl border border-[#E8D5CF] bg-[#FFF8F0] p-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-[#49363A]">
            Quick Chair Tap ({zone === "VIP" ? "1 VIP Table · 7 Chairs" : "5 Tables · 7 Chairs Each"})
          </p>
          <span className="text-[11px] text-[#806C6D]">Synced with 3D</span>
        </div>
        <div
          className={`grid gap-2.5 ${
            zone === "VIP"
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
                    <p className="truncate text-xs font-semibold text-[#49363A]">
                      {t.number} · {t.name}
                    </p>
                    <p className="truncate text-[11px] text-[#806C6D]">
                      {t.game} · {t.stakes}
                    </p>
                  </button>
                  <span className="shrink-0 rounded-full border border-[#D9A0A8] bg-[#F5EBDD] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#92505B]">
                    {openCount}/7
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
                            ? "cursor-default border-[#92505B] bg-[#B76E79] text-white shadow-2xs"
                            : booked
                              ? "cursor-not-allowed border-[#E8D5CF] bg-[#F5EBDD] text-[#A18B8C]"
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
