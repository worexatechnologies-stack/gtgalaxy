import * as THREE from "three";

export type ProceduralTextureBundle = {
  leatherBump: THREE.CanvasTexture;
  leatherRoughness: THREE.CanvasTexture;
  backrestStitchMap: THREE.CanvasTexture;
  carpetColor: THREE.CanvasTexture;
  carpetBump: THREE.CanvasTexture;
  wallpaperColor: THREE.CanvasTexture;
  feltColor: THREE.CanvasTexture;
  feltBump: THREE.CanvasTexture;
  bettingRingWood: THREE.CanvasTexture;
  dealerBadgeMap: THREE.CanvasTexture;
  walnutColor: THREE.CanvasTexture;
  bronzeFlutedBump: THREE.CanvasTexture;
  wallPlasterBump: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  dispose: () => void;
};

function seededRandom(seed: number) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function makeCanvas(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return { canvas, ctx: canvas.getContext("2d") };
}

function configureTexture(
  canvas: HTMLCanvasElement,
  options: {
    srgb?: boolean;
    repeatX?: number;
    repeatY?: number;
    wrap?: THREE.Wrapping;
    anisotropy?: number;
  } = {}
) {
  const texture = new THREE.CanvasTexture(canvas);
  if (options.srgb) {
    texture.colorSpace = THREE.SRGBColorSpace;
  }
  const wrap = options.wrap ?? THREE.RepeatWrapping;
  texture.wrapS = wrap;
  texture.wrapT = wrap;
  texture.repeat.set(options.repeatX ?? 1, options.repeatY ?? 1);
  texture.anisotropy = options.anisotropy ?? 4;
  texture.needsUpdate = true;
  return texture;
}

function buildLeatherMaps() {
  const size = 256;
  const bump = makeCanvas(size, size);
  const rough = makeCanvas(size, size);
  const rand = seededRandom(42);

  if (bump.ctx && rough.ctx) {
    bump.ctx.fillStyle = "#808080";
    bump.ctx.fillRect(0, 0, size, size);
    rough.ctx.fillStyle = "#a8a8a8";
    rough.ctx.fillRect(0, 0, size, size);

    // Subtle organic leather pebble grain
    for (let i = 0; i < 4200; i += 1) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 0.8 + rand() * 1.9;
      const shade = Math.floor(110 + rand() * 48);
      bump.ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
      bump.ctx.beginPath();
      bump.ctx.arc(x, y, r, 0, Math.PI * 2);
      bump.ctx.fill();

      const rShade = Math.floor(142 + rand() * 42);
      rough.ctx.fillStyle = `rgb(${rShade},${rShade},${rShade})`;
      rough.ctx.beginPath();
      rough.ctx.arc(x, y, r * 1.1, 0, Math.PI * 2);
      rough.ctx.fill();
    }

    // Soft natural creases
    bump.ctx.strokeStyle = "rgba(75,75,75,0.22)";
    bump.ctx.lineWidth = 1.2;
    for (let i = 0; i < 24; i += 1) {
      const y = rand() * size;
      bump.ctx.beginPath();
      bump.ctx.moveTo(0, y);
      bump.ctx.bezierCurveTo(
        size * 0.33,
        y + (rand() - 0.5) * 20,
        size * 0.66,
        y + (rand() - 0.5) * 20,
        size,
        y + (rand() - 0.5) * 14
      );
      bump.ctx.stroke();
    }
  }

  return {
    leatherBump: configureTexture(bump.canvas, { repeatX: 2.2, repeatY: 2.2 }),
    leatherRoughness: configureTexture(rough.canvas, {
      repeatX: 2.2,
      repeatY: 2.2,
    }),
  };
}

function buildBackrestStitchMap() {
  const { canvas, ctx } = makeCanvas(256, 512);
  if (ctx) {
    // Neutral shading base multiplied by material color
    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, "#ededed");
    grad.addColorStop(0.24, "#fbfbfb");
    grad.addColorStop(0.27, "#c9c9c9");
    grad.addColorStop(0.3, "#ffffff");
    grad.addColorStop(0.75, "#f5f5f5");
    grad.addColorStop(1, "#dfdfdf");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 512);

    // Subtle horizontal headrest seam inspired by reference front photo
    ctx.strokeStyle = "rgba(60, 38, 28, 0.38)";
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(0, 140);
    ctx.quadraticCurveTo(128, 150, 256, 140);
    ctx.stroke();

    // Fine stitched dashes right above & below seam
    ctx.strokeStyle = "rgba(255, 240, 224, 0.28)";
    ctx.setLineDash([5, 6]);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(6, 134);
    ctx.quadraticCurveTo(128, 144, 250, 134);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(6, 146);
    ctx.quadraticCurveTo(128, 156, 250, 146);
    ctx.stroke();
    ctx.setLineDash([]);

    // Soft edge vignette so seams look naturally padded
    const hGrad = ctx.createLinearGradient(0, 0, 256, 0);
    hGrad.addColorStop(0, "rgba(0,0,0,0.18)");
    hGrad.addColorStop(0.14, "rgba(0,0,0,0)");
    hGrad.addColorStop(0.86, "rgba(0,0,0,0)");
    hGrad.addColorStop(1, "rgba(0,0,0,0.18)");
    ctx.fillStyle = hGrad;
    ctx.fillRect(0, 0, 256, 512);
  }
  return configureTexture(canvas, {
    srgb: true,
    wrap: THREE.ClampToEdgeWrapping,
    repeatX: 1,
    repeatY: 1,
  });
}

function buildCarpetMaps(isMobile: boolean) {
  const size = isMobile ? 512 : 1024;
  const color = makeCanvas(size, size);
  const bump = makeCanvas(size, size);
  const scale = size / 1024;

  if (color.ctx && bump.ctx) {
    color.ctx.fillStyle = "#1c2940";
    color.ctx.fillRect(0, 0, size, size);
    bump.ctx.fillStyle = "#787878";
    bump.ctx.fillRect(0, 0, size, size);

    // Rich wavy luxury ribbons inspired directly by the attached venue photos
    const ribbons = [
      { c: "#c29b53", w: 34, phase: 0.0, amp: 40 },
      { c: "#253e68", w: 31, phase: 0.42, amp: 43 },
      { c: "#7a2c36", w: 26, phase: 0.85, amp: 36 },
      { c: "#e6dbc5", w: 17, phase: 1.5, amp: 38 },
      { c: "#4e6248", w: 46, phase: 2.05, amp: 44 },
      { c: "#232522", w: 24, phase: 2.8, amp: 32 },
      { c: "#b89056", w: 16, phase: 3.6, amp: 42 },
      { c: "#58222a", w: 22, phase: 4.3, amp: 36 },
      { c: "#263b5a", w: 24, phase: 5.1, amp: 35 },
    ];

    color.ctx.lineCap = "round";
    bump.ctx.lineCap = "round";
    for (let row = -2; row < 14; row += 1) {
      for (const r of ribbons) {
        const y0 = (row * 90 + r.phase * 22) * scale;
        color.ctx.beginPath();
        bump.ctx.beginPath();
        color.ctx.moveTo(-60 * scale, y0);
        bump.ctx.moveTo(-60 * scale, y0);
        for (let x = 0; x <= 1100; x += 60) {
          const wave = Math.sin(x / 92 + r.phase + row * 0.25) * r.amp * scale;
          color.ctx.lineTo(x * scale, y0 + wave);
          bump.ctx.lineTo(x * scale, y0 + wave);
        }
        color.ctx.strokeStyle = r.c;
        color.ctx.lineWidth = r.w * scale;
        color.ctx.globalAlpha = 0.82;
        color.ctx.stroke();

        bump.ctx.strokeStyle = "#9d9d9d";
        bump.ctx.lineWidth = r.w * 0.65 * scale;
        bump.ctx.globalAlpha = 0.4;
        bump.ctx.stroke();
      }
    }
    color.ctx.globalAlpha = 1;
    bump.ctx.globalAlpha = 1;

    // Fine carpet weave speckles
    const rand = seededRandom(101);
    const speckCount = isMobile ? 2200 : 5000;
    for (let i = 0; i < speckCount; i += 1) {
      const x = rand() * size;
      const y = rand() * size;
      color.ctx.fillStyle =
        rand() > 0.5 ? "rgba(255,245,220,0.06)" : "rgba(0,0,0,0.12)";
      color.ctx.fillRect(x, y, 2, 2);

      const s = Math.floor(95 + rand() * 70);
      bump.ctx.fillStyle = `rgb(${s},${s},${s})`;
      bump.ctx.fillRect(x, y, 2, 2);
    }
  }

  return {
    carpetColor: configureTexture(color.canvas, {
      srgb: true,
      repeatX: 2.6,
      repeatY: 2.2,
    }),
    carpetBump: configureTexture(bump.canvas, {
      repeatX: 2.6,
      repeatY: 2.2,
    }),
  };
}

function buildWallpaperMap() {
  const size = 512;
  const { canvas, ctx } = makeCanvas(size, size);
  if (ctx) {
    ctx.fillStyle = "#e9e2d3";
    ctx.fillRect(0, 0, size, size);

    // Fine, muted botanical damask like the framed wall panels in the club.
    // Keep the contrast low so it reads as wallpaper instead of a loud print.
    const drawMotif = (cx: number, cy: number) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.strokeStyle = "rgba(115, 105, 83, 0.53)";
      ctx.fillStyle = "rgba(151, 130, 95, 0.28)";
      ctx.lineWidth = 1.65;
      ctx.beginPath();
      ctx.moveTo(0, 24);
      ctx.bezierCurveTo(-4, 5, -3, -10, 0, -24);
      ctx.stroke();

      for (const direction of [-1, 1]) {
        for (const step of [-14, 0, 14]) {
          const y = step;
          ctx.beginPath();
          ctx.moveTo(0, y + 7);
          ctx.bezierCurveTo(direction * 8, y + 4, direction * 8, y - 5, direction * 16, y - 8);
          ctx.bezierCurveTo(direction * 15, y + 2, direction * 10, y + 8, 0, y + 7);
          ctx.fill();
          ctx.stroke();
        }
      }

      ctx.beginPath();
      ctx.ellipse(0, -26, 5, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    };

    ctx.strokeStyle = "rgba(143, 124, 91, 0.3)";
    ctx.lineWidth = 1;
    for (let y = 0; y <= size; y += 82) {
      for (let x = 0; x <= size; x += 72) {
        drawMotif(x + (Math.floor(y / 82) % 2) * 36, y + 40);
      }
    }
    ctx.strokeStyle = "rgba(255, 251, 241, 0.32)";
    ctx.strokeRect(4, 4, size - 8, size - 8);
  }
  return configureTexture(canvas, {
    srgb: true,
    wrap: THREE.RepeatWrapping,
    repeatX: 2,
    repeatY: 2,
  });
}

function buildFeltMaps() {
  const size = 512;
  const color = makeCanvas(size, size);
  const bump = makeCanvas(size, size);
  const rand = seededRandom(77);

  if (color.ctx && bump.ctx) {
    // Warm golden-ochre felt directly from reference table photos
    color.ctx.fillStyle = "#e0b36c";
    color.ctx.fillRect(0, 0, size, size);
    bump.ctx.fillStyle = "#808080";
    bump.ctx.fillRect(0, 0, size, size);

    // Repeating subtle GT spade monogram watermark
    color.ctx.save();
    color.ctx.fillStyle = "rgba(255, 240, 200, 0.23)";
    color.ctx.strokeStyle = "rgba(255, 240, 200, 0.23)";
    color.ctx.font = "bold 20px Georgia, serif";
    color.ctx.textAlign = "center";
    color.ctx.textBaseline = "middle";
    for (let y = 24; y < size + 64; y += 64) {
      for (let x = 24; x < size + 64; x += 64) {
        color.ctx.save();
        color.ctx.translate(x + (Math.floor(y / 64) % 2) * 32, y);
        color.ctx.rotate(-0.22);
        color.ctx.fillText("GT", 0, 0);
        color.ctx.restore();
      }
    }
    color.ctx.restore();

    // Subtle micro felt texture
    for (let i = 0; i < 4800; i += 1) {
      const x = rand() * size;
      const y = rand() * size;
      color.ctx.fillStyle =
        rand() > 0.5 ? "rgba(255,244,214,0.06)" : "rgba(120,82,30,0.05)";
      color.ctx.fillRect(x, y, 1.5, 1.5);
      const b = Math.floor(110 + rand() * 36);
      bump.ctx.fillStyle = `rgb(${b},${b},${b})`;
      bump.ctx.fillRect(x, y, 2, 2);
    }
  }

  return {
    feltColor: configureTexture(color.canvas, {
      srgb: true,
      repeatX: 1.8,
      repeatY: 1.2,
    }),
    feltBump: configureTexture(bump.canvas, { repeatX: 3.5, repeatY: 2.5 }),
  };
}

function buildBettingRingWoodMap() {
  const { canvas, ctx } = makeCanvas(512, 256);
  const rand = seededRandom(55);
  if (ctx) {
    // Light grey-taupe wood grain inner betting ring from photos #1 and #3
    ctx.fillStyle = "#b5aca5";
    ctx.fillRect(0, 0, 512, 256);
    for (let y = 0; y < 256; y += 2) {
      const alpha = 0.04 + rand() * 0.09;
      ctx.fillStyle =
        rand() > 0.45 ? `rgba(115,102,94,${alpha})` : `rgba(220,213,205,${alpha})`;
      ctx.fillRect(0, y, 512, 1 + rand() * 2);
    }
  }
  return configureTexture(canvas, { srgb: true, repeatX: 2.2, repeatY: 2.2 });
}

function buildDealerBadgeMap() {
  const { canvas, ctx } = makeCanvas(1024, 640);
  if (ctx) {
    ctx.clearRect(0, 0, 1024, 640);

    // Draw the crisp GT Galaxy T-shaped black dealer panel with double gold pinstripe
    const drawTPath = (offset: number) => {
      const cx = 512;
      const topY = 128 - offset;
      const barBottom = 312 + offset;
      const barHalf = 365 + offset;
      const stemHalf = 118 + offset;
      const stemBottom = 550 + offset;
      const capR = 92 + offset;

      ctx.beginPath();
      ctx.moveTo(cx - barHalf + capR, topY);
      ctx.lineTo(cx + barHalf - capR, topY);
      ctx.arcTo(cx + barHalf, topY, cx + barHalf, topY + capR, capR);
      ctx.lineTo(cx + barHalf, barBottom - capR);
      ctx.arcTo(cx + barHalf, barBottom, cx + barHalf - capR, barBottom, capR);
      ctx.lineTo(cx + stemHalf, barBottom);
      ctx.lineTo(cx + stemHalf, stemBottom);
      ctx.lineTo(cx - stemHalf, stemBottom);
      ctx.lineTo(cx - stemHalf, barBottom);
      ctx.lineTo(cx - barHalf + capR, barBottom);
      ctx.arcTo(cx - barHalf, barBottom, cx - barHalf, barBottom - capR, capR);
      ctx.lineTo(cx - barHalf, topY + capR);
      ctx.arcTo(cx - barHalf, topY, cx - barHalf + capR, topY, capR);
      ctx.closePath();
    };

    // Outer gold border
    drawTPath(14);
    ctx.fillStyle = "#edc978";
    ctx.fill();

    // Inner thin black separation
    drawTPath(6);
    ctx.fillStyle = "#141414";
    ctx.fill();

    // Gold inner pinstripe
    drawTPath(1);
    ctx.strokeStyle = "#f2d282";
    ctx.lineWidth = 4;
    ctx.stroke();

    // Black felt fill
    drawTPath(-3);
    ctx.fillStyle = "#121212";
    ctx.fill();

    // Draw "GT GALAXY" spade marks on left and right arms
    const drawEmblem = (x: number, y: number, rotation: number) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rotation);
      ctx.fillStyle = "#efd080";
      ctx.strokeStyle = "#efd080";
      ctx.lineWidth = 4;

      // Spade outline emblem
      ctx.beginPath();
      ctx.moveTo(0, -48);
      ctx.bezierCurveTo(38, -14, 42, 18, 0, 12);
      ctx.bezierCurveTo(-42, 18, -38, -14, 0, -48);
      ctx.stroke();

      ctx.font = "bold 46px Georgia, serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("GT", 0, -6);

      ctx.font = "bold 20px Georgia, serif";
      ctx.fillText("GALAXY", 0, 42);
      ctx.restore();
    };

    drawEmblem(276, 222, -Math.PI / 2);
    drawEmblem(748, 222, Math.PI / 2);
  }
  return configureTexture(canvas, {
    srgb: true,
    wrap: THREE.ClampToEdgeWrapping,
    repeatX: 1,
    repeatY: 1,
  });
}

function buildWalnutMap() {
  const { canvas, ctx } = makeCanvas(512, 256);
  const rand = seededRandom(88);
  if (ctx) {
    ctx.fillStyle = "#3c261c";
    ctx.fillRect(0, 0, 512, 256);
    for (let y = 0; y < 256; y += 2) {
      const shade = rand();
      ctx.fillStyle =
        shade > 0.55
          ? `rgba(88,58,40,${0.12 + rand() * 0.16})`
          : `rgba(28,16,10,${0.15 + rand() * 0.18})`;
      ctx.fillRect(0, y, 512, 1 + rand() * 2.5);
    }
  }
  return configureTexture(canvas, { srgb: true, repeatX: 2, repeatY: 1 });
}

function buildBronzeFlutedBump() {
  const { canvas, ctx } = makeCanvas(256, 64);
  if (ctx) {
    for (let x = 0; x < 256; x += 1) {
      const wave = 0.5 + 0.5 * Math.sin((x / 256) * Math.PI * 2 * 16);
      const val = Math.floor(85 + wave * 130);
      ctx.fillStyle = `rgb(${val},${val},${val})`;
      ctx.fillRect(x, 0, 1, 64);
    }
  }
  return configureTexture(canvas, { repeatX: 3, repeatY: 1 });
}

function buildWallPlasterBump() {
  const { canvas, ctx } = makeCanvas(256, 256);
  const rand = seededRandom(99);
  if (ctx) {
    ctx.fillStyle = "#808080";
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2400; i += 1) {
      const shade = Math.floor(110 + rand() * 38);
      ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
      ctx.fillRect(rand() * 256, rand() * 256, 2 + rand() * 4, 2 + rand() * 4);
    }
  }
  return configureTexture(canvas, { repeatX: 4, repeatY: 2 });
}

function buildContactShadowMap() {
  const { canvas, ctx } = makeCanvas(128, 128);
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
    grad.addColorStop(0, "rgba(10, 8, 6, 0.52)");
    grad.addColorStop(0.5, "rgba(10, 8, 6, 0.24)");
    grad.addColorStop(1, "rgba(10, 8, 6, 0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
  }
  return configureTexture(canvas, {
    wrap: THREE.ClampToEdgeWrapping,
    repeatX: 1,
    repeatY: 1,
  });
}

export function createProceduralTextures(
  isMobile: boolean
): ProceduralTextureBundle {
  const { leatherBump, leatherRoughness } = buildLeatherMaps();
  const backrestStitchMap = buildBackrestStitchMap();
  const { carpetColor, carpetBump } = buildCarpetMaps(isMobile);
  const wallpaperColor = buildWallpaperMap();
  const { feltColor, feltBump } = buildFeltMaps();
  const bettingRingWood = buildBettingRingWoodMap();
  const dealerBadgeMap = buildDealerBadgeMap();
  const walnutColor = buildWalnutMap();
  const bronzeFlutedBump = buildBronzeFlutedBump();
  const wallPlasterBump = buildWallPlasterBump();
  const contactShadowMap = buildContactShadowMap();

  const all: THREE.Texture[] = [
    leatherBump,
    leatherRoughness,
    backrestStitchMap,
    carpetColor,
    carpetBump,
    wallpaperColor,
    feltColor,
    feltBump,
    bettingRingWood,
    dealerBadgeMap,
    walnutColor,
    bronzeFlutedBump,
    wallPlasterBump,
    contactShadowMap,
  ];

  return {
    leatherBump,
    leatherRoughness,
    backrestStitchMap,
    carpetColor,
    carpetBump,
    wallpaperColor,
    feltColor,
    feltBump,
    bettingRingWood,
    dealerBadgeMap,
    walnutColor,
    bronzeFlutedBump,
    wallPlasterBump,
    contactShadowMap,
    dispose: () => {
      all.forEach((tex) => tex.dispose());
    },
  };
}
