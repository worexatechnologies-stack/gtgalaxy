"use client";

import * as React from "react";

export function PokerScene() {
  const canvasRef = React.useRef<HTMLCanvasElement>(null);

  React.useEffect(() => {
    let dispose = () => {};
    let cancelled = false;
    void import("three").then((THREE) => {
      const canvas = canvasRef.current;
      if (!canvas || cancelled) return;
      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
      camera.position.set(0, 7, 10);
      camera.lookAt(0, 0, 0);
      const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.setClearColor(0x000000, 0);
      scene.add(new THREE.AmbientLight(0xffe6ad, 2.2));
      const light = new THREE.PointLight(0xf0bc56, 45, 30);
      light.position.set(2, 7, 4);
      scene.add(light);

      const table = new THREE.Mesh(
        new THREE.CylinderGeometry(4.2, 4.2, 0.28, 64),
        new THREE.MeshStandardMaterial({ color: 0x075b48, roughness: 0.58 })
      );
      table.scale.z = 0.66;
      table.position.y = -0.65;
      scene.add(table);
      const rim = new THREE.Mesh(
        new THREE.CylinderGeometry(4.36, 4.36, 0.22, 64),
        new THREE.MeshStandardMaterial({ color: 0x9a7134, metalness: 0.68, roughness: 0.28 })
      );
      rim.scale.z = 0.66;
      rim.position.y = -0.87;
      scene.add(rim);

      const chips: import("three").Mesh[] = [];
      const chipColors = [0xe1b64f, 0xf1eee3, 0x234d7b, 0x9e3e38];
      for (let i = 0; i < 12; i += 1) {
        const chip = new THREE.Mesh(
          new THREE.CylinderGeometry(0.28, 0.28, 0.1, 32),
          new THREE.MeshStandardMaterial({ color: chipColors[i % chipColors.length], metalness: 0.3, roughness: 0.34 })
        );
        const angle = (i / 12) * Math.PI * 2;
        chip.position.set(Math.cos(angle) * 2.7, -0.32 + (i % 3) * 0.13, Math.sin(angle) * 1.7);
        chip.rotation.x = Math.PI / 2;
        scene.add(chip);
        chips.push(chip);
      }
      const cards: import("three").Mesh[] = [];
      for (let i = 0; i < 2; i += 1) {
        const card = new THREE.Mesh(
          new THREE.BoxGeometry(0.72, 0.055, 1.02),
          new THREE.MeshStandardMaterial({ color: i ? 0xf4eee0 : 0xffffff, roughness: 0.4 })
        );
        card.position.set(i * 0.58 - 0.29, -0.35, 0.05);
        card.rotation.y = i ? 0.14 : -0.14;
        scene.add(card);
        cards.push(card);
      }
      const resize = () => {
        const { width, height } = canvas.getBoundingClientRect();
        if (!width || !height) return;
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
      };
      const observer = new ResizeObserver(resize);
      observer.observe(canvas);
      resize();
      let frame = 0;
      const animate = () => {
        frame = requestAnimationFrame(animate);
        const time = performance.now() * 0.00045;
        chips.forEach((chip, i) => {
          chip.position.y = -0.32 + (i % 3) * 0.13 + Math.sin(time * 2 + i) * 0.035;
          chip.rotation.z = Math.sin(time + i) * 0.12;
        });
        cards.forEach((card, i) => {
          card.position.y = -0.35 + Math.sin(time * 1.5 + i) * 0.025;
          card.rotation.z = Math.sin(time + i) * 0.035;
        });
        scene.rotation.y = Math.sin(time * 0.7) * 0.045;
        renderer.render(scene, camera);
      };
      animate();
      dispose = () => {
        cancelAnimationFrame(frame);
        observer.disconnect();
        scene.traverse((object) => {
          if (object instanceof THREE.Mesh) {
            object.geometry.dispose();
            const materials = Array.isArray(object.material) ? object.material : [object.material];
            materials.forEach((material) => material.dispose());
          }
        });
        renderer.dispose();
      };
    });
    return () => {
      cancelled = true;
      dispose();
    };
  }, []);

  return <canvas ref={canvasRef} aria-hidden="true" className="h-full w-full" />;
}
