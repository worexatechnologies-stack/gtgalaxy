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
    // Bold modern swirling ribbons matching the GT Galaxy Normal room carpet
    color.ctx.fillStyle = "#181a22";
    color.ctx.fillRect(0, 0, size, size);
    bump.ctx.fillStyle = "#787878";
    bump.ctx.fillRect(0, 0, size, size);

    const ribbons = [
      { c: "#6e1f2a", w: 38, phase: 0.0, amp: 52 },
      { c: "#1f3761", w: 34, phase: 0.48, amp: 48 },
      { c: "#c99b42", w: 22, phase: 0.92, amp: 56 },
      { c: "#e6dac2", w: 18, phase: 1.48, amp: 44 },
      { c: "#285848", w: 46, phase: 2.02, amp: 50 },
      { c: "#1d1d1c", w: 30, phase: 2.75, amp: 38 },
      { c: "#b8893e", w: 18, phase: 3.45, amp: 52 },
      { c: "#541c24", w: 26, phase: 4.18, amp: 46 },
      { c: "#263f6b", w: 26, phase: 4.95, amp: 42 },
      { c: "#d8ccb2", w: 11, phase: 5.5, amp: 46 },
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
    // Warm ivory damask ground matching the recessed green wall panels
    ctx.fillStyle = "#e8e2ce";
    ctx.fillRect(0, 0, size, size);

    // Repeating stylized Mughal flowering tree motif from the real GT Galaxy wall panels
    const drawTreeMotif = (cx: number, cy: number) => {
      ctx.save();
      ctx.translate(cx, cy);

      // Subtle diamond trellis vine frame
      ctx.strokeStyle = "rgba(130, 118, 92, 0.26)";
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(0, -48);
      ctx.quadraticCurveTo(34, -22, 34, 0);
      ctx.quadraticCurveTo(34, 24, 0, 48);
      ctx.quadraticCurveTo(-34, 24, -34, 0);
      ctx.quadraticCurveTo(-34, -22, 0, -48);
      ctx.stroke();

      // Slender trunk & root mound
      ctx.fillStyle = "rgba(128, 108, 82, 0.48)";
      ctx.beginPath();
      ctx.moveTo(-10, 32);
      ctx.quadraticCurveTo(0, 22, 10, 32);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = "rgba(108, 92, 68, 0.62)";
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      ctx.moveTo(0, 29);
      ctx.lineTo(0, -8);
      ctx.stroke();

      // Scalloped canopy silhouette
      ctx.fillStyle = "rgba(132, 128, 96, 0.34)";
      ctx.beginPath();
      ctx.arc(0, -14, 15, 0, Math.PI * 2);
      ctx.arc(-11, -6, 10, 0, Math.PI * 2);
      ctx.arc(11, -6, 10, 0, Math.PI * 2);
      ctx.fill();

      // Delicate branches & tiny olive/taupe blossom clusters
      ctx.fillStyle = "rgba(155, 116, 78, 0.56)";
      const blooms = [
        [0, -22], [-9, -14], [9, -14], [-14, -4], [14, -4],
        [0, -10], [-6, -2], [6, -2], [-22, 16], [22, 16],
      ];
      for (const [bx, by] of blooms) {
        ctx.beginPath();
        ctx.arc(bx, by, 2.3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = "rgba(244, 238, 222, 0.72)";
      for (const [bx, by] of [[0, -17], [-8, -9], [8, -9]]) {
        ctx.beginPath();
        ctx.arc(bx, by, 1.3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    };

    for (let row = 0; row < 6; row += 1) {
      const y = row * 96 + 48;
      const offset = row % 2 === 0 ? 0 : 48;
      for (let col = -1; col < 6; col += 1) {
        drawTreeMotif(col * 96 + offset, y);
      }
    }
  }
  return configureTexture(canvas, {
    srgb: true,
    wrap: THREE.RepeatWrapping,
    repeatX: 1.5,
    repeatY: 1.5,
  });
}

function buildFeltMaps() {
  const size = 512;
  const color = makeCanvas(size, size);
  const bump = makeCanvas(size, size);
  const rand = seededRandom(77);

  if (color.ctx && bump.ctx) {
    // Warm champagne-tan / peach felt matching the overhead GT Galaxy table photo
    color.ctx.fillStyle = "#d9aa78";
    color.ctx.fillRect(0, 0, size, size);
    bump.ctx.fillStyle = "#808080";
    bump.ctx.fillRect(0, 0, size, size);

    // Repeating subtle diagonal GT-in-spade monogram watermark from the real felt
    const drawWatermark = (x: number, y: number) => {
      if (!color.ctx) return;
      color.ctx.save();
      color.ctx.translate(x, y);
      color.ctx.rotate(-0.28);
      color.ctx.strokeStyle = "rgba(255, 245, 224, 0.3)";
      color.ctx.fillStyle = "rgba(255, 245, 224, 0.28)";
      color.ctx.lineWidth = 1.6;
      color.ctx.beginPath();
      color.ctx.moveTo(0, -16);
      color.ctx.bezierCurveTo(15, -5, 16, 8, 0, 7);
      color.ctx.bezierCurveTo(-16, 8, -15, -5, 0, -16);
      color.ctx.stroke();
      color.ctx.font = "bold 14px Georgia, serif";
      color.ctx.textAlign = "center";
      color.ctx.textBaseline = "middle";
      color.ctx.fillText("GT", 0, 0);
      color.ctx.restore();
    };

    for (let y = 24; y < size + 56; y += 64) {
      for (let x = 24; x < size + 56; x += 64) {
        drawWatermark(x + (Math.floor(y / 64) % 2) * 32, y);
      }
    }

    // Subtle micro speed-cloth weave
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
      repeatX: 2.0,
      repeatY: 1.35,
    }),
    feltBump: configureTexture(bump.canvas, { repeatX: 3.5, repeatY: 2.5 }),
  };
}

function buildBettingRingWoodMap() {
  const { canvas, ctx } = makeCanvas(512, 256);
  const rand = seededRandom(55);
  if (ctx) {
    // Sleek muted grey-taupe linear brushed oak racetrack from the overhead table photo
    ctx.fillStyle = "#9d958b";
    ctx.fillRect(0, 0, 512, 256);
    for (let y = 0; y < 256; y += 1) {
      const wave = Math.sin(y * 0.14) * 0.03;
      const alpha = Math.max(0.02, 0.05 + wave + rand() * 0.09);
      ctx.fillStyle =
        rand() > 0.45 ? `rgba(92,82,74,${alpha})` : `rgba(216,208,198,${alpha})`;
      ctx.fillRect(0, y, 512, 1 + rand() * 1.5);
    }
  }
  return configureTexture(canvas, { srgb: true, repeatX: 2.4, repeatY: 2.4 });
}

function buildDealerBadgeMap() {
  const { canvas, ctx } = makeCanvas(1024, 640);
  if (ctx) {
    ctx.clearRect(0, 0, 1024, 640);

    // Crisp jet-black GT Galaxy T-shaped dealer mat with double gold pinstripe matching Image 3
    const drawTPath = (offset: number) => {
      const cx = 512;
      const topY = 122 - offset;
      const barBottom = 322 + offset;
      const barHalf = 378 + offset;
      const stemHalf = 124 + offset;
      const stemBottom = 562 + offset;
      const capR = 98 + offset;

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
    drawTPath(13);
    ctx.fillStyle = "#e6c36a";
    ctx.fill();

    // Inner thin black separation
    drawTPath(5);
    ctx.fillStyle = "#111214";
    ctx.fill();

    // Fine gold inner pinstripe
    drawTPath(0);
    ctx.strokeStyle = "#f0cf7b";
    ctx.lineWidth = 3.5;
    ctx.stroke();

    // Deep jet-black felt fill
    drawTPath(-4);
    ctx.fillStyle = "#111214";
    ctx.fill();

    // Draw "GT GALAXY" spade logo + tiny suit strip on both rounded arms
    const drawEmblem = (x: number, y: number, rotation: number) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rotation);
      ctx.fillStyle = "#eed07c";
      ctx.strokeStyle = "#eed07c";
      ctx.lineWidth = 4;

      // Spade outline
      ctx.beginPath();
      ctx.moveTo(0, -54);
      ctx.bezierCurveTo(42, -16, 46, 18, 0, 12);
      ctx.bezierCurveTo(-46, 18, -42, -16, 0, -54);
      ctx.stroke();

      // Tiny inner spade pip above GT
      ctx.beginPath();
      ctx.moveTo(0, -39);
      ctx.bezierCurveTo(7, -30, 8, -24, 0, -25);
      ctx.bezierCurveTo(-8, -24, -7, -30, 0, -39);
      ctx.fill();

      ctx.font = "bold 44px Georgia, serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("GT", 0, -4);

      ctx.font = "bold 20px Georgia, serif";
      ctx.fillText("GALAXY", 0, 36);

      ctx.font = "14px Georgia, serif";
      ctx.fillText("— ♠ ♥ ♦ ♣ —", 0, 56);
      ctx.restore();
    };

    drawEmblem(270, 222, -Math.PI / 2);
    drawEmblem(754, 222, Math.PI / 2);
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
