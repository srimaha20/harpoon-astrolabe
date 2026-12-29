(() => {
  "use strict";

  const CONFIG = {
    maxDeltaTime: 0.05, // Clamp dt to 50ms to guard against tab switches / frame spikes
    maxDpr: 2, // Cap pixel ratio for crisp rendering without excessive GPU fill cost
    showDebugByDefault: false,
    autoScrollSpeed: 18, // Gentle ambient parallax drift (px/sec)
    manualScrollSpeed: 220, // Keyboard pan speed (px/sec)
    palette: {
      skyTop: "#060b1a",
      skyUpper: "#112242",
      skyMid: "#26365c",
      skyWarm: "#5e4c63",
      skyHorizon: "#c99268",
      gold: "#f2c679",
      goldSoft: "rgba(242, 198, 121, 0.38)",
      lanternGlow: "rgba(255, 204, 118, 0.55)",
      cyan: "#7be0ef",
      cyanSoft: "rgba(123, 224, 239, 0.28)",
      text: "#eef3fb",
      textMuted: "rgba(205, 218, 238, 0.82)",
      panelBg: "rgba(7, 11, 22, 0.72)",
      panelBorder: "rgba(242, 198, 121, 0.3)",
    },
  };

  /**
   * Deterministic pseudo-random helper so the sky world looks consistent on every load.
   */
  function createRng(seed = 1337) {
    let s = seed >>> 0;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  /**
   * Positive modulo helper for seamless horizontal parallax wrapping.
   */
  function wrap(value, span) {
    return ((value % span) + span) % span;
  }

  /**
   * Manages responsive canvas dimensions, devicePixelRatio scaling, and viewport events.
   */
  class CanvasViewport {
    constructor(canvas, container, { maxDpr = 2 } = {}) {
      this.canvas = canvas;
      this.container = container;
      this.ctx = canvas.getContext("2d", { alpha: false });
      this.maxDpr = maxDpr;

      this.width = 0;
      this.height = 0;
      this.centerX = 0;
      this.centerY = 0;
      this.minDim = 0;
      this.dpr = 1;
      this.pixelWidth = 0;
      this.pixelHeight = 0;
      this.resizeCount = 0;

      this.listeners = new Set();
      this._boundResize = () => this.resize();
      this._resizeObserver = null;

      this.resize();
      this._attachObservers();
    }

    _attachObservers() {
      window.addEventListener("resize", this._boundResize, { passive: true });
      window.addEventListener("orientationchange", this._boundResize, { passive: true });

      if (typeof ResizeObserver === "function" && this.container) {
        this._resizeObserver = new ResizeObserver(this._boundResize);
        this._resizeObserver.observe(this.container);
      }
    }

    onResize(callback) {
      this.listeners.add(callback);
      return () => this.listeners.delete(callback);
    }

    resize() {
      const rect = this.container
        ? this.container.getBoundingClientRect()
        : { width: window.innerWidth, height: window.innerHeight };

      const width = Math.max(1, Math.floor(rect.width));
      const height = Math.max(1, Math.floor(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, this.maxDpr);
      const pixelWidth = Math.max(1, Math.floor(width * dpr));
      const pixelHeight = Math.max(1, Math.floor(height * dpr));

      if (
        width === this.width &&
        height === this.height &&
        dpr === this.dpr &&
        pixelWidth === this.pixelWidth &&
        pixelHeight === this.pixelHeight
      ) {
        return;
      }

      this.width = width;
      this.height = height;
      this.centerX = width * 0.5;
      this.centerY = height * 0.5;
      this.minDim = Math.min(width, height);
      this.dpr = dpr;
      this.pixelWidth = pixelWidth;
      this.pixelHeight = pixelHeight;
      this.resizeCount += 1;

      this.canvas.width = pixelWidth;
      this.canvas.height = pixelHeight;
      this.canvas.style.width = `${width}px`;
      this.canvas.style.height = `${height}px`;

      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      for (const listener of this.listeners) {
        listener(this);
      }
    }

    destroy() {
      window.removeEventListener("resize", this._boundResize);
      window.removeEventListener("orientationchange", this._boundResize);
      if (this._resizeObserver) {
        this._resizeObserver.disconnect();
        this._resizeObserver = null;
      }
      this.listeners.clear();
    }
  }

  /**
   * Procedural data generator for the Sky-Whale Cloud Dock parallax world.
   */
  class SkyWorld {
    constructor() {
      const rng = createRng(4207);

      // Layer 1: Distant stars (0.03x parallax)
      this.stars = Array.from({ length: 160 }, () => {
        const tintRoll = rng();
        let color = "#f4f8ff";
        if (tintRoll < 0.25) color = "#bfe4ff";
        else if (tintRoll > 0.8) color = "#ffe3b0";

        return {
          nx: rng(), // Normalized [0..1] for seamless wrapping at any width
          ny: rng() * 0.62,
          radius: rng() < 0.08 ? 1.8 + rng() * 1.1 : 0.6 + rng() * 1.1,
          phase: rng() * Math.PI * 2,
          speed: 0.7 + rng() * 1.8,
          isCross: rng() < 0.07,
          color,
        };
      });

      // Layer 2: Distant cloud banks (0.12x parallax)
      this.farClouds = Array.from({ length: 14 }, (_, i) => ({
        x: (i / 14) * 2200 + (rng() - 0.5) * 140,
        ny: 0.44 + rng() * 0.34,
        scale: 0.7 + rng() * 0.85,
        speed: 4 + rng() * 8,
        puffs: this._makeCloudPuffs(rng, 5 + Math.floor(rng() * 3), 58),
      }));

      // Layer 3: Mid-sky cloud sea (0.24x parallax)
      this.midClouds = Array.from({ length: 12 }, (_, i) => ({
        x: (i / 12) * 2400 + (rng() - 0.5) * 160,
        ny: 0.62 + rng() * 0.3,
        scale: 0.9 + rng() * 0.9,
        speed: 8 + rng() * 14,
        puffs: this._makeCloudPuffs(rng, 6 + Math.floor(rng() * 3), 72),
      }));

      // Layer 4: Distant floating spire silhouettes (0.16x parallax)
      this.distantSpires = Array.from({ length: 7 }, (_, i) => ({
        x: i * 340 + rng() * 140,
        ny: 0.56 + rng() * 0.14,
        width: 70 + rng() * 90,
        height: 90 + rng() * 110,
      }));

      // Layer 5: Sky whales (0.28x - 0.42x parallax)
      this.skyWhales = [
        {
          x: 240,
          ny: 0.34,
          scale: 0.62,
          speed: 14,
          parallax: 0.2,
          bobAmp: 12,
          bobSpeed: 0.55,
          phase: 0.4,
          direction: 1,
          alpha: 0.62,
        },
        {
          x: 1120,
          ny: 0.26,
          scale: 0.95,
          speed: 19,
          parallax: 0.32,
          bobAmp: 16,
          bobSpeed: 0.48,
          phase: 2.1,
          direction: 1,
          alpha: 0.92,
        },
        {
          x: 1760,
          ny: 0.42,
          scale: 0.48,
          speed: 11,
          parallax: 0.16,
          bobAmp: 9,
          bobSpeed: 0.65,
          phase: 4.0,
          direction: -1,
          alpha: 0.48,
        },
      ];

      // Level 1: Calm, wide, stable starter sky-dock layout
      this.starterPlatforms = [
        { x: -340, ny: 0.66, width: 250, depth: 86, bobAmp: 2.5, bobSpeed: 0.5, phase: 0.3, kind: "garden", hasLantern: true },
        { x: 0, ny: 0.62, width: 440, depth: 138, bobAmp: 2, bobSpeed: 0.4, phase: 1.5, kind: "dock", hasLantern: true },
        { x: 370, ny: 0.59, width: 240, depth: 94, bobAmp: 2.5, bobSpeed: 0.48, phase: 3.2, kind: "beacon", hasLantern: true },
        { x: 680, ny: 0.62, width: 230, depth: 78, bobAmp: 3, bobSpeed: 0.52, phase: 4.8, kind: "garden", hasLantern: false },
        { x: 980, ny: 0.59, width: 270, depth: 98, bobAmp: 2.5, bobSpeed: 0.45, phase: 2.4, kind: "beacon", hasLantern: true },
      ];

      // Level 2+: Advanced Sky-Whale Cloud Dock with narrow ledges & separated astrolabe nodes
      this.advancedPlatforms = [
        { x: -460, ny: 0.56, width: 130, depth: 72, bobAmp: 8, bobSpeed: 0.85, phase: 0.2, kind: "beacon", hasLantern: true },
        { x: -210, ny: 0.66, width: 110, depth: 62, bobAmp: 10, bobSpeed: 0.95, phase: 1.1, kind: "garden", hasLantern: false },
        { x: 0, ny: 0.62, width: 320, depth: 132, bobAmp: 4, bobSpeed: 0.55, phase: 1.5, kind: "dock", hasLantern: true },
        { x: 300, ny: 0.54, width: 105, depth: 64, bobAmp: 11, bobSpeed: 0.9, phase: 2.7, kind: "garden", hasLantern: true },
        { x: 520, ny: 0.65, width: 120, depth: 68, bobAmp: 9, bobSpeed: 0.8, phase: 3.9, kind: "garden", hasLantern: false },
        { x: 780, ny: 0.52, width: 150, depth: 88, bobAmp: 8, bobSpeed: 0.72, phase: 4.4, kind: "beacon", hasLantern: true },
        { x: 1060, ny: 0.66, width: 105, depth: 60, bobAmp: 12, bobSpeed: 1.05, phase: 5.2, kind: "garden", hasLantern: true },
        { x: 1320, ny: 0.56, width: 165, depth: 92, bobAmp: 7, bobSpeed: 0.68, phase: 0.8, kind: "beacon", hasLantern: true },
        { x: 1580, ny: 0.49, width: 120, depth: 70, bobAmp: 10, bobSpeed: 0.88, phase: 2.1, kind: "garden", hasLantern: true },
      ];

      this.platforms = this.starterPlatforms;

      // Layer 7: Foreground cloud wisps (1.08x parallax)
      this.nearWisps = Array.from({ length: 7 }, (_, i) => ({
        x: (i / 7) * 2600 + rng() * 180,
        ny: 0.8 + rng() * 0.22,
        scale: 1.1 + rng() * 0.8,
        speed: 24 + rng() * 20,
        puffs: this._makeCloudPuffs(rng, 5, 86),
      }));

      // Floating golden dust motes / lantern embers
      this.motes = Array.from({ length: 48 }, () => ({
        nx: rng(),
        ny: rng(),
        radius: 1 + rng() * 2.1,
        vx: (rng() - 0.35) * 14,
        vy: -6 - rng() * 14,
        phase: rng() * Math.PI * 2,
      }));
    }

    _makeCloudPuffs(rng, count, baseRadius) {
      const puffs = [];
      for (let i = 0; i < count; i += 1) {
        const t = count === 1 ? 0 : i / (count - 1) - 0.5;
        const arch = 1 - Math.abs(t) * 1.15;
        puffs.push({
          ox: t * baseRadius * count * 0.52,
          oy: (rng() - 0.65) * baseRadius * 0.28 - arch * baseRadius * 0.22,
          r: baseRadius * (0.48 + arch * 0.42 + rng() * 0.16),
        });
      }
      return puffs;
    }
  }

  /**
   * 2D layered renderer for the Sky-Whale Cloud Dock environment.
   */
  class Renderer {
    constructor(viewport, palette = CONFIG.palette) {
      this.viewport = viewport;
      this.ctx = viewport.ctx;
      this.palette = palette;
    }

    beginFrame() {
      const { ctx, viewport } = this;
      ctx.save();
      ctx.setTransform(viewport.dpr, 0, 0, viewport.dpr, 0, 0);
    }

    endFrame() {
      this.ctx.restore();
    }

    drawAtmosphere(state, cameraX) {
      const { ctx, viewport, palette } = this;
      const { width, height } = viewport;

      // Multi-stop twilight sky gradient
      const skyGrad = ctx.createLinearGradient(0, 0, 0, height);
      skyGrad.addColorStop(0, palette.skyTop);
      skyGrad.addColorStop(0.28, palette.skyUpper);
      skyGrad.addColorStop(0.58, palette.skyMid);
      skyGrad.addColorStop(0.82, palette.skyWarm);
      skyGrad.addColorStop(1, palette.skyHorizon);
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, width, height);

      // Soft celestial moon & astrolabe halo
      const moonX = width * 0.72 - wrap(cameraX * 0.015, width * 0.4) * 0.15;
      const moonY = height * 0.22;
      const moonR = Math.max(26, Math.min(viewport.minDim * 0.075, 58));

      const halo = ctx.createRadialGradient(moonX, moonY, moonR * 0.3, moonX, moonY, moonR * 4.2);
      halo.addColorStop(0, "rgba(255, 232, 184, 0.34)");
      halo.addColorStop(0.35, "rgba(180, 198, 240, 0.12)");
      halo.addColorStop(1, "rgba(180, 198, 240, 0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(moonX, moonY, moonR * 4.2, 0, Math.PI * 2);
      ctx.fill();

      // Delicate astrolabe rings around the moon
      ctx.save();
      ctx.translate(moonX, moonY);
      ctx.rotate(state.elapsed * 0.03);
      ctx.strokeStyle = "rgba(242, 198, 121, 0.16)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(0, 0, moonR * 1.65, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([4, 9]);
      ctx.beginPath();
      ctx.arc(0, 0, moonR * 2.25, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      // Moon disc
      const moonDisc = ctx.createRadialGradient(
        moonX - moonR * 0.25,
        moonY - moonR * 0.25,
        moonR * 0.1,
        moonX,
        moonY,
        moonR
      );
      moonDisc.addColorStop(0, "#fff5dd");
      moonDisc.addColorStop(0.75, "#e8d2a7");
      moonDisc.addColorStop(1, "#c7ab7e");
      ctx.fillStyle = moonDisc;
      ctx.beginPath();
      ctx.arc(moonX, moonY, moonR, 0, Math.PI * 2);
      ctx.fill();

      // Warm horizon glow band
      const horizonGlow = ctx.createLinearGradient(0, height * 0.6, 0, height);
      horizonGlow.addColorStop(0, "rgba(229, 169, 115, 0)");
      horizonGlow.addColorStop(0.7, "rgba(229, 169, 115, 0.18)");
      horizonGlow.addColorStop(1, "rgba(246, 196, 134, 0.34)");
      ctx.fillStyle = horizonGlow;
      ctx.fillRect(0, height * 0.6, width, height * 0.4);
    }

    drawStars(stars, elapsed, cameraX) {
      const { ctx, viewport } = this;
      const { width, height } = viewport;

      ctx.save();
      for (let i = 0; i < stars.length; i += 1) {
        const s = stars[i];
        const x = wrap(s.nx * width - cameraX * 0.03, width);
        const y = s.ny * height;
        const twinkle = 0.45 + 0.55 * Math.sin(elapsed * s.speed + s.phase);

        ctx.globalAlpha = twinkle;
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.arc(x, y, s.radius, 0, Math.PI * 2);
        ctx.fill();

        if (s.isCross) {
          ctx.globalAlpha = twinkle * 0.65;
          const arm = s.radius * 3.4;
          ctx.fillRect(x - arm, y - 0.5, arm * 2, 1);
          ctx.fillRect(x - 0.5, y - arm, 1, arm * 2);
        }
      }
      ctx.restore();
    }

    drawCloudLayer(clouds, elapsed, cameraX, parallax, fillTop, fillBottom, alpha = 1) {
      const { ctx, viewport } = this;
      const span = Math.max(viewport.width + 600, 2200);

      ctx.save();
      ctx.globalAlpha = alpha;

      for (let i = 0; i < clouds.length; i += 1) {
        const c = clouds[i];
        const rawX = c.x + elapsed * c.speed - cameraX * parallax;
        const x = wrap(rawX, span) - 300;
        const y = c.ny * viewport.height;

        ctx.save();
        ctx.translate(x, y);
        ctx.scale(c.scale, c.scale * 0.76);

        // Soft warm sunlit upper rim
        ctx.fillStyle = fillTop;
        ctx.beginPath();
        for (let j = 0; j < c.puffs.length; j += 1) {
          const p = c.puffs[j];
          ctx.moveTo(p.ox + p.r, p.oy - 5);
          ctx.arc(p.ox, p.oy - 5, p.r, 0, Math.PI * 2);
        }
        ctx.fill();

        // Cooler shadowed cloud body
        ctx.fillStyle = fillBottom;
        ctx.beginPath();
        for (let j = 0; j < c.puffs.length; j += 1) {
          const p = c.puffs[j];
          ctx.moveTo(p.ox + p.r * 0.96, p.oy + 4);
          ctx.arc(p.ox, p.oy + 4, p.r * 0.96, 0, Math.PI * 2);
        }
        ctx.fill();

        ctx.restore();
      }
      ctx.restore();
    }

    drawDistantSpires(spires, cameraX) {
      const { ctx, viewport } = this;
      const span = Math.max(viewport.width + 500, 2380);

      ctx.save();
      for (let i = 0; i < spires.length; i += 1) {
        const sp = spires[i];
        const x = wrap(sp.x - cameraX * 0.16, span) - 250;
        const y = sp.ny * viewport.height;
        const hw = sp.width * 0.5;

        const grad = ctx.createLinearGradient(x, y - 16, x, y + sp.height);
        grad.addColorStop(0, "rgba(62, 66, 98, 0.72)");
        grad.addColorStop(0.55, "rgba(38, 42, 72, 0.52)");
        grad.addColorStop(1, "rgba(38, 42, 72, 0)");

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(x - hw, y);
        ctx.lineTo(x + hw, y);
        ctx.lineTo(x + hw * 0.55, y + sp.height * 0.45);
        ctx.lineTo(x + hw * 0.15, y + sp.height);
        ctx.lineTo(x - hw * 0.25, y + sp.height * 0.8);
        ctx.lineTo(x - hw * 0.7, y + sp.height * 0.35);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    drawSkyWhales(whales, elapsed, cameraX) {
      const { ctx, viewport } = this;
      const span = Math.max(viewport.width + 700, 2400);

      for (let i = 0; i < whales.length; i += 1) {
        const w = whales[i];
        const rawX = w.x + elapsed * w.speed * w.direction - cameraX * w.parallax;
        const x = wrap(rawX, span) - 350;
        const y = w.ny * viewport.height + Math.sin(elapsed * w.bobSpeed + w.phase) * w.bobAmp;
        const tailSwing = Math.sin(elapsed * 2.1 + w.phase) * 14;
        const finSwing = Math.sin(elapsed * 1.4 + w.phase) * 8;

        ctx.save();
        ctx.translate(x, y);
        ctx.scale(w.scale * w.direction, w.scale);
        ctx.globalAlpha = w.alpha;

        // Soft bioluminescent aura beneath whale
        const glow = ctx.createRadialGradient(0, 8, 12, 0, 8, 145);
        glow.addColorStop(0, "rgba(123, 224, 239, 0.22)");
        glow.addColorStop(1, "rgba(123, 224, 239, 0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.ellipse(0, 8, 145, 58, 0, 0, Math.PI * 2);
        ctx.fill();

        // Tail fluke
        ctx.fillStyle = "#1b2e4f";
        ctx.beginPath();
        ctx.moveTo(-105, -2);
        ctx.quadraticCurveTo(-150, -30 + tailSwing, -168, -22 + tailSwing);
        ctx.quadraticCurveTo(-144, 0 + tailSwing * 0.6, -168, 22 + tailSwing);
        ctx.quadraticCurveTo(-145, 28 + tailSwing, -102, 8);
        ctx.closePath();
        ctx.fill();

        // Whale body
        const bodyGrad = ctx.createLinearGradient(0, -48, 0, 38);
        bodyGrad.addColorStop(0, "#3d5882");
        bodyGrad.addColorStop(0.5, "#1f3458");
        bodyGrad.addColorStop(1, "#14223d");
        ctx.fillStyle = bodyGrad;
        ctx.beginPath();
        ctx.moveTo(118, 2);
        ctx.bezierCurveTo(106, -42, 22, -52, -48, -26);
        ctx.bezierCurveTo(-88, -12, -108, -4, -120, 2);
        ctx.bezierCurveTo(-100, 14, -76, 18, -32, 26);
        ctx.bezierCurveTo(22, 36, 92, 34, 118, 2);
        ctx.closePath();
        ctx.fill();

        // Warm rim highlight along the back
        ctx.strokeStyle = "rgba(242, 206, 146, 0.45)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(112, -4);
        ctx.bezierCurveTo(96, -39, 20, -49, -46, -24);
        ctx.stroke();

        // Belly pleats
        ctx.strokeStyle = "rgba(170, 202, 232, 0.2)";
        ctx.lineWidth = 1.4;
        for (let p = 0; p < 3; p += 1) {
          ctx.beginPath();
          ctx.moveTo(82 - p * 8, 12 + p * 5);
          ctx.quadraticCurveTo(26, 26 + p * 4, -22, 18 + p * 3);
          ctx.stroke();
        }

        // Pectoral wing fin
        ctx.fillStyle = "#172744";
        ctx.beginPath();
        ctx.moveTo(28, 16);
        ctx.quadraticCurveTo(-8, 48 + finSwing, -44, 58 + finSwing);
        ctx.quadraticCurveTo(-14, 24 + finSwing * 0.4, 8, 10);
        ctx.closePath();
        ctx.fill();

        // Bioluminescent constellation markings
        const dots = [
          [78, -6],
          [54, -12],
          [28, -8],
          [2, -10],
          [-26, -6],
          [-52, -2],
        ];
        ctx.fillStyle = "#7be0ef";
        for (let d = 0; d < dots.length; d += 1) {
          const [dx, dy] = dots[d];
          const pulse = 0.55 + 0.45 * Math.sin(elapsed * 2.2 + w.phase + d * 0.8);
          ctx.globalAlpha = w.alpha * pulse;
          ctx.beginPath();
          ctx.arc(dx, dy, d === 0 ? 3 : 2.1, 0, Math.PI * 2);
          ctx.fill();
        }

        // Faint trailing sky-lantern harness on the hero mid-ground whale
        if (w.scale >= 0.8) {
          ctx.globalAlpha = w.alpha * 0.85;
          ctx.strokeStyle = "rgba(242, 198, 121, 0.45)";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(46, 24);
          ctx.quadraticCurveTo(32, 48, 22, 62);
          ctx.stroke();
          this._drawLantern(22, 64, 0.8, elapsed + w.phase);
        }

        ctx.restore();
      }
    }

    getPlatformTopY(platform, viewportHeight, elapsed) {
      return platform.ny * viewportHeight + Math.sin(elapsed * platform.bobSpeed + platform.phase) * platform.bobAmp;
    }

    drawStarterGuide(elapsed, cameraX, astrolabe, tether) {
      const { ctx, viewport } = this;
      const pulse = 0.8 + 0.2 * Math.sin(elapsed * 2.4);

      const prompts = [
        { x: 0, y: viewport.height * 0.62 - 178, text: "STEP 1 · A/D Move & Space Jump", done: Math.abs(cameraX) > 70 },
        { x: 370, y: viewport.height * 0.58 - 128, text: "STEP 2 · Press F to Tether", done: tether.connected },
        { x: -360, y: viewport.height * 0.68 - 96, text: "SAFE HARBOR · CALM DOCK", done: false },
      ];

      ctx.save();
      ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      for (let i = 0; i < prompts.length; i += 1) {
        const pr = prompts[i];
        const sx = pr.x - cameraX + viewport.centerX;
        if (sx < -140 || sx > viewport.width + 140) continue;

        const w = ctx.measureText(pr.text).width + 18;
        ctx.globalAlpha = pr.done ? 0.45 : 0.88 * pulse;
        ctx.fillStyle = "rgba(8, 12, 24, 0.68)";
        ctx.strokeStyle = pr.done ? "rgba(123, 224, 239, 0.55)" : "rgba(242, 198, 121, 0.42)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(sx - w * 0.5, pr.y - 11, w, 22, 5);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = pr.done ? "#7be0ef" : "#f2c679";
        ctx.fillText(pr.text, sx, pr.y);
      }

      // Friendly step 3 cue right beside the astrolabe dial until first lock
      if (!astrolabe.allAligned && astrolabe.solvedCount === 0) {
        const c = astrolabe.getScreenCenter(viewport);
        ctx.globalAlpha = 0.88 * pulse;
        ctx.textAlign = "right";
        ctx.fillStyle = "rgba(242, 198, 121, 0.9)";
        ctx.fillText("STEP 3 · Align rings (1-3, Q/E or drag)", c.x - astrolabe.outerRadius - 18, c.y);
      }
      ctx.restore();
    }

    drawPlatforms(platforms, elapsed, cameraX) {
      const { ctx, viewport } = this;

      for (let i = 0; i < platforms.length; i += 1) {
        const p = platforms[i];
        const x = p.x - cameraX + viewport.centerX;
        const y = this.getPlatformTopY(p, viewport.height, elapsed);

        // Cull offscreen platforms
        if (x + p.width < -120 || x - p.width > viewport.width + 120) continue;

        ctx.save();
        ctx.translate(x, y);

        this._drawFloatingRockBase(p.width, p.depth, elapsed, p.phase);

        if (p.kind === "dock") {
          this._drawCloudDockSuperstructure(p.width, elapsed, p.phase);
        } else if (p.kind === "beacon") {
          this._drawBeaconPlatform(p.width, elapsed, p.phase);
        } else {
          this._drawGardenPlatform(p.width, elapsed, p.phase, p.hasLantern);
        }

        ctx.restore();
      }
    }

    _drawFloatingRockBase(width, depth, elapsed, phase) {
      const { ctx } = this;
      const hw = width * 0.5;

      // Craggy tapered underside
      const rockGrad = ctx.createLinearGradient(0, 0, 0, depth);
      rockGrad.addColorStop(0, "#4a435a");
      rockGrad.addColorStop(0.45, "#2d2c44");
      rockGrad.addColorStop(1, "#181a2c");

      ctx.fillStyle = rockGrad;
      ctx.beginPath();
      ctx.moveTo(-hw, 2);
      ctx.lineTo(hw, 2);
      ctx.lineTo(hw * 0.82, depth * 0.44);
      ctx.lineTo(hw * 0.42, depth * 0.72);
      ctx.lineTo(hw * 0.08, depth);
      ctx.lineTo(-hw * 0.34, depth * 0.78);
      ctx.lineTo(-hw * 0.76, depth * 0.48);
      ctx.closePath();
      ctx.fill();

      // Lit rock facet edge
      ctx.fillStyle = "rgba(242, 198, 121, 0.12)";
      ctx.beginPath();
      ctx.moveTo(-hw * 0.92, 4);
      ctx.lineTo(-hw * 0.15, 4);
      ctx.lineTo(-hw * 0.32, depth * 0.62);
      ctx.lineTo(-hw * 0.74, depth * 0.44);
      ctx.closePath();
      ctx.fill();

      // Hanging mooring chains / vines
      const sway = Math.sin(elapsed * 1.1 + phase) * 5;
      ctx.strokeStyle = "rgba(26, 36, 54, 0.85)";
      ctx.lineWidth = 2;
      const chainOffsets = [-hw * 0.52, hw * 0.48];
      for (const ox of chainOffsets) {
        ctx.beginPath();
        ctx.moveTo(ox, depth * 0.46);
        ctx.quadraticCurveTo(ox + sway * 0.6, depth * 0.9, ox + sway, depth * 1.25);
        ctx.stroke();
      }
    }

    _drawCloudDockSuperstructure(width, elapsed, phase) {
      const { ctx } = this;
      const hw = width * 0.5;

      // Timber pier deck
      ctx.fillStyle = "#5c3d32";
      ctx.fillRect(-hw - 8, -10, width + 16, 14);
      ctx.fillStyle = "#7a5241";
      ctx.fillRect(-hw - 8, -10, width + 16, 4);

      // Wooden deck posts & brass railing
      ctx.fillStyle = "#3f2a24";
      for (let rx = -hw + 8; rx <= hw - 8; rx += 38) {
        ctx.fillRect(rx - 2, -26, 4, 18);
      }
      ctx.strokeStyle = "rgba(242, 198, 121, 0.55)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-hw + 6, -24);
      ctx.lineTo(hw - 6, -24);
      ctx.stroke();

      // Dockhouse cabin
      ctx.fillStyle = "#2b2a3e";
      ctx.fillRect(-hw * 0.55, -62, 112, 52);
      // Warm arched cabin windows
      ctx.fillStyle = "#f2c679";
      ctx.fillRect(-hw * 0.55 + 16, -46, 20, 18);
      ctx.fillRect(-hw * 0.55 + 52, -46, 20, 18);
      // Roof
      ctx.fillStyle = "#3e4e6e";
      ctx.beginPath();
      ctx.moveTo(-hw * 0.55 - 12, -60);
      ctx.lineTo(-hw * 0.55 + 56, -86);
      ctx.lineTo(-hw * 0.55 + 124, -60);
      ctx.closePath();
      ctx.fill();

      // Tall astrolabe mooring mast & crane boom
      const mastX = hw * 0.34;
      ctx.strokeStyle = "#d9b06b";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(mastX, -10);
      ctx.lineTo(mastX, -138);
      ctx.stroke();

      // Astrolabe ring atop mast
      ctx.save();
      ctx.translate(mastX, -138);
      ctx.rotate(elapsed * 0.35 + phase);
      ctx.strokeStyle = "#f2c679";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(0, 0, 18, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-18, 0);
      ctx.lineTo(18, 0);
      ctx.moveTo(0, -18);
      ctx.lineTo(0, 18);
      ctx.stroke();
      ctx.restore();

      // Diagonal crane arm extending right toward the sky lane
      ctx.strokeStyle = "#c99f5d";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(mastX, -98);
      ctx.lineTo(mastX + 86, -126);
      ctx.stroke();

      // Hanging glowing dock lantern from crane tip
      const sway = Math.sin(elapsed * 1.4 + phase) * 4;
      ctx.strokeStyle = "rgba(242, 198, 121, 0.5)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(mastX + 86, -126);
      ctx.lineTo(mastX + 86 + sway, -96);
      ctx.stroke();
      this._drawLantern(mastX + 86 + sway, -94, 1.15, elapsed + phase);

      // Billowing mooring pennant
      const flutter = Math.sin(elapsed * 3.1 + phase) * 5;
      ctx.fillStyle = "#c76c5b";
      ctx.beginPath();
      ctx.moveTo(mastX, -118);
      ctx.quadraticCurveTo(mastX - 28, -112 + flutter, mastX - 54, -104 - flutter * 0.4);
      ctx.lineTo(mastX - 42, -98 + flutter * 0.2);
      ctx.lineTo(mastX, -104);
      ctx.closePath();
      ctx.fill();

      // Side pier lanterns
      this._drawLantern(-hw + 14, -30, 0.9, elapsed + phase + 1);
      this._drawLantern(hw - 14, -30, 0.9, elapsed + phase + 2);
    }

    _drawBeaconPlatform(width, elapsed, phase) {
      const { ctx } = this;
      const hw = width * 0.5;

      // Mossy cap + timber rim
      ctx.fillStyle = "#487074";
      ctx.beginPath();
      ctx.roundRect(-hw - 4, -8, width + 8, 14, 6);
      ctx.fill();

      // Beacon tower
      ctx.fillStyle = "#31364f";
      ctx.beginPath();
      ctx.moveTo(-22, -8);
      ctx.lineTo(-14, -74);
      ctx.lineTo(14, -74);
      ctx.lineTo(22, -8);
      ctx.closePath();
      ctx.fill();

      // Glowing beacon crystal/lantern at top
      const pulse = 0.85 + 0.15 * Math.sin(elapsed * 2.5 + phase);
      const glow = ctx.createRadialGradient(0, -86, 4, 0, -86, 48 * pulse);
      glow.addColorStop(0, "rgba(123, 224, 239, 0.85)");
      glow.addColorStop(0.45, "rgba(123, 224, 239, 0.24)");
      glow.addColorStop(1, "rgba(123, 224, 239, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, -86, 48 * pulse, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#b8f5ff";
      ctx.beginPath();
      ctx.moveTo(0, -100);
      ctx.lineTo(9, -86);
      ctx.lineTo(0, -72);
      ctx.lineTo(-9, -86);
      ctx.closePath();
      ctx.fill();

      this._drawLantern(hw - 16, -18, 0.85, elapsed + phase);
    }

    _drawGardenPlatform(width, elapsed, phase, hasLantern) {
      const { ctx } = this;
      const hw = width * 0.5;

      // Soft sea-glass grass cap
      ctx.fillStyle = "#4d7d7c";
      ctx.beginPath();
      ctx.roundRect(-hw - 4, -8, width + 8, 15, 7);
      ctx.fill();

      ctx.fillStyle = "#76a89c";
      ctx.beginPath();
      ctx.roundRect(-hw, -8, width, 5, 4);
      ctx.fill();

      // Stylized wind-swept sky tree
      const treeX = -hw * 0.28;
      ctx.strokeStyle = "#402d2a";
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(treeX, -6);
      ctx.quadraticCurveTo(treeX - 6, -34, treeX + 6, -54);
      ctx.stroke();

      const sway = Math.sin(elapsed * 1.2 + phase) * 3;
      ctx.fillStyle = "#2d5b63";
      ctx.beginPath();
      ctx.arc(treeX + 4 + sway, -58, 24, 0, Math.PI * 2);
      ctx.arc(treeX + 20 + sway, -48, 16, 0, Math.PI * 2);
      ctx.arc(treeX - 14 + sway, -50, 15, 0, Math.PI * 2);
      ctx.fill();

      if (hasLantern) {
        const postX = hw * 0.42;
        ctx.strokeStyle = "#5c3d32";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(postX, -6);
        ctx.lineTo(postX, -38);
        ctx.lineTo(postX + 12, -38);
        ctx.stroke();
        this._drawLantern(postX + 12, -32, 0.85, elapsed + phase);
      }
    }

    _drawLantern(x, y, scale, phase) {
      const { ctx } = this;
      const flicker = 0.88 + 0.12 * Math.sin(phase * 3.7);
      const r = 24 * scale * flicker;

      const glow = ctx.createRadialGradient(x, y, 2, x, y, r);
      glow.addColorStop(0, "rgba(255, 224, 148, 0.92)");
      glow.addColorStop(0.35, "rgba(242, 185, 96, 0.34)");
      glow.addColorStop(1, "rgba(242, 185, 96, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#fff1c2";
      ctx.beginPath();
      ctx.arc(x, y, 3.2 * scale, 0, Math.PI * 2);
      ctx.fill();
    }

    drawMotes(motes, elapsed, cameraX) {
      const { ctx, viewport } = this;
      const { width, height } = viewport;

      ctx.save();
      for (let i = 0; i < motes.length; i += 1) {
        const m = motes[i];
        const x = wrap(m.nx * width + elapsed * m.vx - cameraX * 0.85, width);
        const y = wrap(m.ny * height + elapsed * m.vy, height);
        const alpha = 0.25 + 0.45 * Math.sin(elapsed * 1.8 + m.phase);

        ctx.globalAlpha = alpha;
        ctx.fillStyle = i % 3 === 0 ? "#9beeff" : "#ffe1a1";
        ctx.beginPath();
        ctx.arc(x, y, m.radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    drawPlayer(player, cameraX, elapsed) {
      const { ctx, viewport } = this;
      const screenX = player.x - cameraX + viewport.centerX;
      const screenY = player.y;

      ctx.save();
      ctx.translate(screenX + player.width * 0.5, screenY + player.height);

      // Soft grounded contact shadow
      if (player.grounded) {
        ctx.fillStyle = "rgba(10, 14, 26, 0.38)";
        ctx.beginPath();
        ctx.ellipse(0, 1, 13, 3.5, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Subtle landing squash / jump stretch
      const stretchX = player.scaleX;
      const stretchY = player.scaleY;
      ctx.scale(player.facing * stretchX, stretchY);

      const isMoving = Math.abs(player.vx) > 15;
      const stride = player.grounded && isMoving ? Math.sin(player.walkPhase) * 7 : 0;
      const airPose = !player.grounded ? 1 : 0;

      // Fluttering crimson scarf trailing behind the player
      const scarfWave = Math.sin(elapsed * 9) * 3.5;
      ctx.fillStyle = "#d96b52";
      ctx.beginPath();
      ctx.moveTo(-4, -30);
      ctx.quadraticCurveTo(
        -16 - Math.abs(player.vx) * 0.03,
        -29 + scarfWave - player.vy * 0.015,
        -24 - Math.abs(player.vx) * 0.04,
        -21 + scarfWave * 1.2 - player.vy * 0.02
      );
      ctx.lineTo(-19 - Math.abs(player.vx) * 0.03, -17 + scarfWave * 0.8);
      ctx.quadraticCurveTo(-12, -23, -2, -25);
      ctx.closePath();
      ctx.fill();

      // Harpoon / astrolabe brass pack on back
      ctx.fillStyle = "#8a6838";
      ctx.beginPath();
      ctx.roundRect(-13, -28, 7, 15, 2);
      ctx.fill();
      ctx.strokeStyle = "#f2c679";
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Legs / boots
      ctx.strokeStyle = "#262538";
      ctx.lineWidth = 5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(-3, -13);
      ctx.lineTo(-3 - stride + airPose * 3, -2 - airPose * 3);
      ctx.moveTo(3, -13);
      ctx.lineTo(3 + stride - airPose * 2, -2 - airPose * 5);
      ctx.stroke();

      // Aviator coat torso
      ctx.fillStyle = "#d9ccb4";
      ctx.beginPath();
      ctx.roundRect(-8, -30, 16, 19, 4);
      ctx.fill();

      // Brass belt accent
      ctx.fillStyle = "#5c3d32";
      ctx.fillRect(-8, -17, 16, 3);
      ctx.fillStyle = "#f2c679";
      ctx.fillRect(-2, -17.5, 4, 4);

      // Head
      ctx.fillStyle = "#f2d6b6";
      ctx.beginPath();
      ctx.arc(0, -37, 8, 0, Math.PI * 2);
      ctx.fill();

      // Explorer hat brim & dome
      ctx.fillStyle = "#3a4563";
      ctx.beginPath();
      ctx.ellipse(0, -42, 11, 3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, -43, 7, Math.PI, 0);
      ctx.fill();

      // Glowing cyan goggle lens
      ctx.fillStyle = "#7be0ef";
      ctx.beginPath();
      ctx.arc(4.2, -37.5, 2.3, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    drawDebugOverlay(metrics, state, player) {
      const { ctx, palette } = this;
      const lines = [
        `STATUS   : ${state.paused ? "PAUSED" : "RUNNING"}`,
        `FPS      : ${metrics.fps.toFixed(1)}`,
        `DT       : ${(metrics.dt * 1000).toFixed(2)} ms`,
        `PLAYER   : (${Math.round(player.x)}, ${Math.round(player.y)})`,
        `VEL      : (${Math.round(player.vx)}, ${Math.round(player.vy)})`,
        `GROUNDED : ${player.grounded ? "YES" : "NO"}`,
        `CAMERA X : ${state.cameraX.toFixed(1)} px`,
        `VIEW     : ${this.viewport.width} x ${this.viewport.height} (DPR ${this.viewport.dpr.toFixed(2)})`,
      ];

      const paddingX = 12;
      const paddingY = 10;
      const lineHeight = 17;
      const x = 14;
      const y = 14;

      ctx.save();
      ctx.font = '12px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace';
      ctx.textBaseline = "top";

      let maxWidth = 0;
      for (const line of lines) {
        const w = ctx.measureText(line).width;
        if (w > maxWidth) maxWidth = w;
      }

      const boxWidth = Math.ceil(maxWidth + paddingX * 2);
      const boxHeight = Math.ceil(lines.length * lineHeight + paddingY * 2 - 3);

      ctx.fillStyle = palette.panelBg;
      ctx.strokeStyle = palette.panelBorder;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(x, y, boxWidth, boxHeight, 6);
      ctx.fill();
      ctx.stroke();

      for (let i = 0; i < lines.length; i += 1) {
        ctx.fillStyle = i === 0 ? palette.gold : palette.textMuted;
        ctx.fillText(lines[i], x + paddingX, y + paddingY + i * lineHeight);
      }
      ctx.restore();
    }

    drawTether(tether, player, cameraX, elapsed, platforms) {
      const { ctx, viewport } = this;

      // Subtle anchor highlight ring on nearest attachable anchor when untethered
      if (!tether.connected) {
        const nearest = tether.findNearestAnchor(player, platforms, viewport.height, elapsed);
        if (nearest) {
          const ax = nearest.x - cameraX + viewport.centerX;
          const ay = nearest.y;
          const pulse = 0.8 + 0.2 * Math.sin(elapsed * 4);
          ctx.save();
          ctx.strokeStyle = "rgba(123, 224, 239, 0.55)";
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(ax, ay, 14 * pulse, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      }

      // Draw snap sparks
      for (let i = 0; i < tether.sparks.length; i += 1) {
        const sp = tether.sparks[i];
        const sx = sp.x - cameraX + viewport.centerX;
        ctx.save();
        ctx.globalAlpha = Math.max(0, sp.life / sp.maxLife);
        ctx.fillStyle = sp.color;
        ctx.beginPath();
        ctx.arc(sx, sp.y, sp.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      if (!tether.connected || !tether.anchor) return;

      const ax = tether.anchor.x - cameraX + viewport.centerX;
      const ay = tether.anchor.y;
      const px = player.x + player.width * 0.5 - cameraX + viewport.centerX;
      const py = player.y + player.height * 0.48;

      let strokeColor = "rgba(123, 224, 239, 0.78)"; // SLACK
      let lineWidth = 2;
      let glowColor = "rgba(123, 224, 239, 0.22)";

      if (tether.state === "TAUT") {
        strokeColor = "#f2c679";
        lineWidth = 2.6;
        glowColor = "rgba(242, 198, 121, 0.35)";
      } else if (tether.state === "STRAIN") {
        const flash = Math.sin(elapsed * 28) > 0;
        strokeColor = flash ? "#ff6b57" : "#ffaa4c";
        lineWidth = 3.2;
        glowColor = "rgba(255, 107, 87, 0.48)";
      }

      const midX = (ax + px) * 0.5;
      const sag = tether.state === "SLACK" ? Math.max(0, (tether.restLength - tether.currentLength) * 0.38) : 0;
      const jitter = tether.state === "STRAIN" ? (Math.sin(elapsed * 60) * 3.5) : 0;
      const midY = (ay + py) * 0.5 + sag + jitter;

      ctx.save();
      // Soft outer glow stroke
      ctx.strokeStyle = glowColor;
      ctx.lineWidth = lineWidth + 4;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.quadraticCurveTo(midX, midY, px, py);
      ctx.stroke();

      // Core braided cable line
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = lineWidth;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.quadraticCurveTo(midX, midY, px, py);
      ctx.stroke();

      // Anchor clasp glow
      ctx.fillStyle = strokeColor;
      ctx.beginPath();
      ctx.arc(ax, ay, 5, 0, Math.PI * 2);
      ctx.fill();

      // Player harness clasp
      ctx.beginPath();
      ctx.arc(px, py, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    drawTetherMeter(tether, astrolabe) {
      const { ctx, viewport } = this;
      const center = astrolabe.getScreenCenter(viewport);
      const x = center.x;
      const y = center.y + astrolabe.outerRadius + 40;
      const barW = 148;
      const barH = 7;

      const fillRatio = Math.max(0, Math.min(1, tether.tension / tether.snapTension));
      let color = "#7be0ef";
      if (tether.state === "TAUT") color = "#f2c679";
      else if (tether.state === "STRAIN" || tether.state === "SNAPPED") color = "#ff6b57";

      ctx.save();
      ctx.fillStyle = "rgba(8, 12, 24, 0.72)";
      ctx.strokeStyle = "rgba(242, 198, 121, 0.25)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(x - barW * 0.5, y, barW, barH, 4);
      ctx.fill();
      ctx.stroke();

      if (fillRatio > 0) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.roundRect(x - barW * 0.5, y, Math.max(4, barW * fillRatio), barH, 4);
        ctx.fill();
      }

      ctx.font = '600 9.5px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace';
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillStyle = color;
      const lenMeters = (tether.restLength / 28).toFixed(1);
      const label = tether.connected
        ? `CABLE ${tether.state} · ${lenMeters}m`
        : tether.state === "SNAPPED"
          ? "CABLE SNAPPED!"
          : "CABLE IDLE (F)";
      ctx.fillText(label, x, y + 11);
      ctx.restore();
    }

    drawTriangulation(astrolabe, elapsed) {
      const { ctx, viewport } = this;
      const tri = astrolabe.computeTriangulation(viewport);
      if (!tri) return;

      const locked = astrolabe.allAligned && tri.errorPx < 18;
      const rayColor = locked ? "rgba(123, 224, 239, 0.55)" : "rgba(242, 198, 121, 0.24)";

      ctx.save();

      // Cast bearing rays from each target star toward the triangulated intersection
      ctx.setLineDash([5, 7]);
      ctx.lineWidth = locked ? 1.5 : 1;
      ctx.strokeStyle = rayColor;
      for (let i = 0; i < tri.rays.length; i += 1) {
        const r = tri.rays[i];
        ctx.beginPath();
        ctx.moveTo(r.x, r.y);
        ctx.lineTo(r.x + r.dx * 900, r.y + r.dy * 900);
        ctx.stroke();
      }
      ctx.setLineDash([]);

      // Draw error triangle formed by the 3 pairwise ray intersections
      if (tri.points.length === 3) {
        ctx.fillStyle = locked ? "rgba(123, 224, 239, 0.14)" : "rgba(242, 198, 121, 0.08)";
        ctx.strokeStyle = locked ? "rgba(123, 224, 239, 0.72)" : "rgba(242, 198, 121, 0.42)";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(tri.points[0].x, tri.points[0].y);
        ctx.lineTo(tri.points[1].x, tri.points[1].y);
        ctx.lineTo(tri.points[2].x, tri.points[2].y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      // Estimated celestial target reticle at centroid
      const cx = tri.centroid.x;
      const cy = tri.centroid.y;
      if (cx > -80 && cx < viewport.width + 80 && cy > -80 && cy < viewport.height + 80) {
        const pulse = 0.88 + 0.12 * Math.sin(elapsed * 4.2);
        const r = (locked ? 20 : 12) * pulse;

        if (locked) {
          const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, 44 * pulse);
          glow.addColorStop(0, "rgba(123, 224, 239, 0.9)");
          glow.addColorStop(0.45, "rgba(242, 198, 121, 0.25)");
          glow.addColorStop(1, "rgba(123, 224, 239, 0)");
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(cx, cy, 44 * pulse, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.strokeStyle = locked ? "#7be0ef" : "rgba(242, 198, 121, 0.75)";
        ctx.lineWidth = locked ? 2 : 1.3;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();

        // Crosshair ticks
        ctx.beginPath();
        ctx.moveTo(cx - r - 5, cy);
        ctx.lineTo(cx - r + 4, cy);
        ctx.moveTo(cx + r - 4, cy);
        ctx.lineTo(cx + r + 5, cy);
        ctx.moveTo(cx, cy - r - 5);
        ctx.lineTo(cx, cy - r + 4);
        ctx.moveTo(cx, cy + r - 4);
        ctx.lineTo(cx, cy + r + 5);
        ctx.stroke();

        ctx.font = '600 9.5px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace';
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.fillStyle = locked ? "#b8f5ff" : "rgba(242, 198, 121, 0.85)";
        ctx.fillText(
          locked ? "CELESTIAL LOCK" : `EST. FIX · ERR ${Math.round(tri.errorPx)}px`,
          cx,
          cy + r + 7
        );
      }

      ctx.restore();
    }

    drawTargetStars(astrolabe, elapsed) {
      const { ctx, viewport } = this;
      const { width, height } = viewport;

      ctx.save();
      for (let i = 0; i < astrolabe.targetStars.length; i += 1) {
        const star = astrolabe.targetStars[i];
        const ring = astrolabe.rings[i];
        const isAligned = astrolabe.isRingAligned(ring);
        const isSelected = astrolabe.selectedIndex === i;

        const sx = star.nx * width;
        const sy = star.ny * height;
        const pulse = 0.85 + 0.15 * Math.sin(elapsed * 2.8 + i * 1.4);

        // Soft star halo
        const halo = ctx.createRadialGradient(sx, sy, 2, sx, sy, (isAligned ? 28 : 18) * pulse);
        halo.addColorStop(0, isAligned ? "rgba(123, 224, 239, 0.92)" : "rgba(242, 198, 121, 0.72)");
        halo.addColorStop(1, "rgba(123, 224, 239, 0)");
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(sx, sy, (isAligned ? 28 : 18) * pulse, 0, Math.PI * 2);
        ctx.fill();

        // Bearing reticle ring around active/aligned target star
        if (isSelected || isAligned) {
          ctx.strokeStyle = isAligned ? "rgba(123, 224, 239, 0.8)" : "rgba(242, 198, 121, 0.55)";
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(sx, sy, 12 * pulse, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Core star glint
        this._drawStarMarker(sx, sy, isAligned ? 7 : 5, isAligned ? "#b8f5ff" : "#f2c679", isAligned);

        // Tiny sky bearing label
        const brgDeg = Math.round(((star.bearing * 180) / Math.PI + 360) % 360);
        ctx.font = '600 9px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace';
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.fillStyle = isAligned ? "#7be0ef" : "rgba(242, 198, 121, 0.75)";
        ctx.fillText(`${star.name} ${brgDeg}°`, sx, sy + 14);
      }
      ctx.restore();
    }

    drawAstrolabeWinch(astrolabe, elapsed) {
      const { ctx, viewport } = this;
      const center = astrolabe.getScreenCenter(viewport);
      const cx = center.x;
      const cy = center.y;
      const outerR = astrolabe.outerRadius;

      ctx.save();
      ctx.translate(cx, cy);

      // Soft translucent brass-instrument glass backing
      const bgGrad = ctx.createRadialGradient(0, 0, outerR * 0.1, 0, 0, outerR * 1.18);
      bgGrad.addColorStop(0, astrolabe.allAligned ? "rgba(28, 56, 78, 0.72)" : "rgba(10, 16, 30, 0.62)");
      bgGrad.addColorStop(0.75, "rgba(8, 12, 24, 0.76)");
      bgGrad.addColorStop(1, "rgba(8, 12, 24, 0)");
      ctx.fillStyle = bgGrad;
      ctx.beginPath();
      ctx.arc(0, 0, outerR * 1.18, 0, Math.PI * 2);
      ctx.fill();

      // Central alignment glow pulse when fully synchronized
      if (astrolabe.allAligned) {
        const pulse = 0.8 + 0.2 * Math.sin(elapsed * 4.5);
        const lockGlow = ctx.createRadialGradient(0, 0, 6, 0, 0, outerR * 1.12 * pulse);
        lockGlow.addColorStop(0, "rgba(123, 224, 239, 0.42)");
        lockGlow.addColorStop(0.5, "rgba(242, 198, 121, 0.18)");
        lockGlow.addColorStop(1, "rgba(242, 198, 121, 0)");
        ctx.fillStyle = lockGlow;
        ctx.beginPath();
        ctx.arc(0, 0, outerR * 1.12 * pulse, 0, Math.PI * 2);
        ctx.fill();
      }

      // Faint fixed vertical & horizontal central alignment crosshairs
      ctx.strokeStyle = "rgba(242, 198, 121, 0.22)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, -outerR * 1.12);
      ctx.lineTo(0, outerR * 1.12);
      ctx.moveTo(-outerR * 1.12, 0);
      ctx.lineTo(outerR * 1.12, 0);
      ctx.stroke();

      // Multi-node selector strip above the astrolabe dial
      const nodeCount = astrolabe.getActiveNodeCount();
      if (nodeCount > 1) {
        ctx.save();
        ctx.font = '600 9.5px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        for (let n = 0; n < nodeCount; n += 1) {
          const nx = (n - (nodeCount - 1) * 0.5) * 76;
          const ny = -outerR - 28;
          const active = astrolabe.activeNodeIndex === n;
          const locked = astrolabe.isNodeAligned(n);
          const label = `NODE ${n === 0 ? "A" : "B"} ${locked ? "✓" : "○"}`;

          ctx.fillStyle = active ? "rgba(24, 42, 68, 0.9)" : "rgba(8, 12, 24, 0.72)";
          ctx.strokeStyle = locked ? "#7be0ef" : active ? "#f2c679" : "rgba(242, 198, 121, 0.32)";
          ctx.lineWidth = active ? 1.5 : 1;
          ctx.beginPath();
          ctx.roundRect(nx - 34, ny - 10, 68, 20, 4);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = locked ? "#7be0ef" : active ? "#fff5dd" : "rgba(205, 218, 238, 0.72)";
          ctx.fillText(label, nx, ny);
        }
        ctx.restore();
      }

      // Warning cue when cable snaps and must be reconnected before continuing
      if (this.tether && this.tether.state === "SNAPPED") {
        ctx.save();
        ctx.font = '600 9.5px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace';
        ctx.textAlign = "center";
        ctx.textBaseline = "bottom";
        ctx.fillStyle = "#ff6b57";
        ctx.fillText("CABLE SNAPPED · Reconnect (F)", 0, -outerR - 44);
        ctx.restore();
      }

      // Faint dashed bearing sightline for the selected ring's target star
      const selTarget = astrolabe.targetStars[astrolabe.selectedIndex];
      if (selTarget) {
        const ta = selTarget.bearing - Math.PI * 0.5;
        ctx.save();
        ctx.setLineDash([4, 6]);
        ctx.strokeStyle = astrolabe.isRingAligned(astrolabe.rings[astrolabe.selectedIndex])
          ? "rgba(123, 224, 239, 0.55)"
          : "rgba(242, 198, 121, 0.35)";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(ta) * (outerR + 8), Math.sin(ta) * (outerR + 8));
        ctx.stroke();
        ctx.restore();
      }

      // Draw each target star's bearing indicator notch on its ring
      for (let i = 0; i < astrolabe.rings.length; i += 1) {
        const ring = astrolabe.rings[i];
        const star = astrolabe.targetStars[i];
        const isAligned = astrolabe.isRingAligned(ring);
        const ta = star.bearing - Math.PI * 0.5;
        const bx = Math.cos(ta) * ring.radius;
        const by = Math.sin(ta) * ring.radius;

        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(ta + Math.PI * 0.25);
        ctx.strokeStyle = isAligned ? "#7be0ef" : "rgba(242, 198, 121, 0.72)";
        ctx.lineWidth = 1.4;
        ctx.strokeRect(-4, -4, 8, 8);
        ctx.restore();
      }

      // Draw each rotating altitude ring with arc-fill visual guide & alignment feedback
      for (let i = 0; i < astrolabe.rings.length; i += 1) {
        const ring = astrolabe.rings[i];
        const star = astrolabe.targetStars[i];
        const isSelected = astrolabe.selectedIndex === i;
        const isHovered = astrolabe.hoveredIndex === i;
        const errRad = astrolabe.getRingErrorRadians(ring, i);
        const absErr = Math.abs(errRad);
        const isAligned = absErr <= astrolabe.alignTolerance;
        const isClose = !isAligned && absErr <= 0.38; // ~22 deg

        // Directional arc guide on selected ring showing shortest turn to target bearing
        if (isSelected && !isAligned) {
          const startA = ring.angle - Math.PI * 0.5;
          const endA = star.bearing - Math.PI * 0.5;
          ctx.save();
          ctx.strokeStyle = isClose ? "rgba(242, 198, 121, 0.72)" : "rgba(217, 120, 95, 0.58)";
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(0, 0, ring.radius, startA, endA, errRad > 0);
          ctx.stroke();
          ctx.restore();
        }

        ctx.save();
        ctx.rotate(ring.angle);

        // Ring body with clear alignment state color
        ctx.beginPath();
        ctx.arc(0, 0, ring.radius, 0, Math.PI * 2);
        if (isAligned) {
          ctx.strokeStyle = "#7be0ef";
          ctx.lineWidth = isSelected ? 3.5 : 2.8;
        } else if (isSelected || isHovered) {
          ctx.strokeStyle = isClose ? "#f2c679" : "#d9785f";
          ctx.lineWidth = isSelected ? 3 : 2.4;
        } else {
          ctx.strokeStyle = isClose ? "rgba(242, 198, 121, 0.58)" : "rgba(217, 120, 95, 0.38)";
          ctx.lineWidth = 1.8;
        }
        ctx.stroke();

        // Altitude degree ticks
        ctx.strokeStyle = isAligned ? "rgba(123, 224, 239, 0.75)" : "rgba(242, 198, 121, 0.48)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let t = 0; t < ring.ticks; t += 1) {
          const a = (t / ring.ticks) * Math.PI * 2;
          const isMajor = t % ring.majorStep === 0;
          const r0 = ring.radius - (isMajor ? 7 : 3.5);
          const r1 = ring.radius + (isMajor ? 2 : 0);
          ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
          ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
        }
        ctx.stroke();

        // Star marker at the ring's target notch (0 rad = -PI/2 when rotated to top)
        const sx = Math.cos(-Math.PI * 0.5) * ring.radius;
        const sy = Math.sin(-Math.PI * 0.5) * ring.radius;
        this._drawStarMarker(sx, sy, isAligned ? 8.5 : 6.5, isAligned ? "#b8f5ff" : "#f2c679", isAligned);

        ctx.restore();
      }

      // Fixed top central alignment notch (12 o'clock target point)
      ctx.fillStyle = astrolabe.allAligned ? "#7be0ef" : "#f2c679";
      ctx.beginPath();
      ctx.moveTo(0, -outerR - 2);
      ctx.lineTo(-6, -outerR - 14);
      ctx.lineTo(6, -outerR - 14);
      ctx.closePath();
      ctx.fill();

      // Central pivot gem / alignment point
      const centerColor = astrolabe.allAligned ? "#7be0ef" : "#f2c679";
      ctx.fillStyle = centerColor;
      ctx.beginPath();
      ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(255, 255, 255, 0.7)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(0, 0, 10, 0, Math.PI * 2);
      ctx.stroke();

      // Expanding success pulse ring on lock achievement
      if (astrolabe.lockPulse > 0) {
        const t = 1 - astrolabe.lockPulse;
        ctx.save();
        ctx.globalAlpha = astrolabe.lockPulse * 0.85;
        ctx.strokeStyle = "#7be0ef";
        ctx.lineWidth = 3 * astrolabe.lockPulse + 1;
        ctx.beginPath();
        ctx.arc(0, 0, outerR * (0.4 + t * 1.15), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Status, progress pips & per-ring alignment readout beneath the dial
      const alignedCount = astrolabe.getAlignedCount();
      const selRing = astrolabe.rings[astrolabe.selectedIndex];
      const errDeg = Math.round(astrolabe.getRingErrorDegrees(selRing));
      const errText = errDeg === 0 ? "0°" : `${errDeg > 0 ? "+" : ""}${errDeg}°`;
      const turnHint = errDeg === 0 ? "" : errDeg > 0 ? " ⟲Q" : " ⟳E";

      // 3 progress pips (one per altitude ring)
      for (let i = 0; i < astrolabe.rings.length; i += 1) {
        const px = (i - 1) * 18;
        const py = outerR + 14;
        const aligned = astrolabe.isRingAligned(astrolabe.rings[i]);
        const selected = astrolabe.selectedIndex === i;
        ctx.fillStyle = aligned ? "#7be0ef" : "rgba(242, 198, 121, 0.25)";
        ctx.strokeStyle = selected ? "#fff5dd" : aligned ? "#7be0ef" : "rgba(242, 198, 121, 0.55)";
        ctx.lineWidth = selected ? 1.6 : 1;
        ctx.beginPath();
        ctx.arc(px, py, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      ctx.font = '600 9.5px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace';
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillStyle = astrolabe.allAligned ? "#7be0ef" : "rgba(242, 198, 121, 0.92)";
      ctx.fillText(
        astrolabe.allAligned
          ? `LOCKED · FIXES ${astrolabe.solvedCount}`
          : `${selTarget.name} ${errText}${turnHint} · ${alignedCount}/3`,
        0,
        outerR + 24
      );

      ctx.restore();

      // Subtle top-center dawn countdown & puzzle state bar
      ctx.save();
      const barW = 220;
      const barH = 6;
      const bx = viewport.centerX - barW * 0.5;
      const by = 18;
      const ratio = Math.max(0, Math.min(1, astrolabe.timeRemaining / astrolabe.dawnDuration));
      const isUrgent = astrolabe.puzzleState === "PLAYING" && astrolabe.timeRemaining <= 15;
      const barColor = astrolabe.puzzleState === "WIN"
        ? "#7be0ef"
        : astrolabe.puzzleState === "LOSE" || isUrgent
          ? "#ff6b57"
          : "#f2c679";

      ctx.fillStyle = "rgba(8, 12, 24, 0.72)";
      ctx.strokeStyle = "rgba(242, 198, 121, 0.25)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(bx, by, barW, barH, 3);
      ctx.fill();
      ctx.stroke();

      if (ratio > 0) {
        ctx.fillStyle = barColor;
        ctx.beginPath();
        ctx.roundRect(bx, by, Math.max(3, barW * ratio), barH, 3);
        ctx.fill();
      }

      const secs = Math.max(0, Math.ceil(astrolabe.timeRemaining));
      ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace';
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillStyle = barColor;
      const headerText = astrolabe.puzzleState === "WIN"
        ? `STAGE ${astrolabe.stageIndex + 1} LOCKED (${secs}s LEFT) — Press R for Next`
        : astrolabe.puzzleState === "LOSE"
          ? `STAGE ${astrolabe.stageIndex + 1} EXPIRED — Press R to Retry`
          : `STAGE ${astrolabe.stageIndex + 1} · ${astrolabe.getCurrentStage().title} · ${secs}s`;
      ctx.fillText(headerText, viewport.centerX, by + 11);

      if (astrolabe.stageIndex >= 1 && astrolabe.puzzleState === "PLAYING" && this.wind && this.tether) {
        const nodesOk = astrolabe.areAllNodesAligned();
        const tokCount = this.wind.getLockedTokenCount();
        const tetherOk = this.tether.connected && this.tether.state !== "SNAPPED";
        ctx.font = '600 9.5px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace';
        ctx.fillStyle = "rgba(205, 218, 238, 0.8)";
        ctx.fillText(
          `NODES ${nodesOk ? "✓" : "○"} · TOKENS ${tokCount}/3 · TETHER ${tetherOk ? "✓" : "○"}`,
          viewport.centerX,
          by + 27
        );
      }
      ctx.restore();
    }

    _drawStarMarker(x, y, size, color, glowing) {
      const { ctx } = this;
      ctx.save();
      ctx.translate(x, y);

      if (glowing) {
        const g = ctx.createRadialGradient(0, 0, 1, 0, 0, size * 2.4);
        g.addColorStop(0, "rgba(123, 224, 239, 0.9)");
        g.addColorStop(1, "rgba(123, 224, 239, 0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, size * 2.4, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, -size);
      ctx.lineTo(size * 0.3, -size * 0.3);
      ctx.lineTo(size, 0);
      ctx.lineTo(size * 0.3, size * 0.3);
      ctx.lineTo(0, size);
      ctx.lineTo(-size * 0.3, size * 0.3);
      ctx.lineTo(-size, 0);
      ctx.lineTo(-size * 0.3, -size * 0.3);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    drawHudStatus(astrolabe, tether) {
      const { ctx } = this;
      const stage = astrolabe.getCurrentStage();
      const secs = Math.max(0, Math.ceil(astrolabe.timeRemaining));
      const mm = String(Math.floor(secs / 60)).padStart(2, "0");
      const ss = String(secs % 60).padStart(2, "0");
      const aligned = astrolabe.getAlignedCount();
      const lenM = (tether.restLength / 28).toFixed(1);

      const x = 16;
      const y = 16;
      const w = 236;
      const h = 92;

      const isUrgent = astrolabe.puzzleState === "PLAYING" && astrolabe.timeRemaining <= 15;
      const timeColor = astrolabe.puzzleState === "WIN"
        ? "#7be0ef"
        : isUrgent || astrolabe.puzzleState === "LOSE"
          ? "#ff6b57"
          : "#f2c679";

      const winchColor = tether.state === "TAUT"
        ? "#f2c679"
        : tether.state === "STRAIN" || tether.state === "SNAPPED"
          ? "#ff6b57"
          : "#7be0ef";

      ctx.save();
      ctx.fillStyle = "rgba(8, 12, 24, 0.78)";
      ctx.strokeStyle = "rgba(242, 198, 121, 0.34)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 8);
      ctx.fill();
      ctx.stroke();

      ctx.textBaseline = "top";
      ctx.textAlign = "left";

      // Row 1: Objective
      ctx.font = '600 9.5px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace';
      ctx.fillStyle = "rgba(205, 218, 238, 0.7)";
      ctx.fillText(`OBJECTIVE · STAGE ${astrolabe.stageIndex + 1}`, x + 12, y + 10);

      ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace';
      ctx.fillStyle = "#eef3fb";
      ctx.fillText(stage.title, x + 12, y + 23);

      // Row 2: Dawn Countdown
      ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace';
      ctx.fillStyle = timeColor;
      ctx.fillText(`DAWN  ${mm}:${ss}`, x + 12, y + 44);

      // Row 3: Alignment Progress
      ctx.fillStyle = aligned === 3 ? "#7be0ef" : "#f2c679";
      ctx.fillText(`ALIGN ${aligned}/3`, x + 12, y + 60);

      for (let i = 0; i < 3; i += 1) {
        const px = x + 92 + i * 16;
        const py = y + 65;
        const ok = astrolabe.isRingAligned(astrolabe.rings[i]);
        ctx.fillStyle = ok ? "#7be0ef" : "rgba(242, 198, 121, 0.2)";
        ctx.strokeStyle = ok ? "#7be0ef" : "rgba(242, 198, 121, 0.55)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(px, py, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Row 4: Winch Status
      ctx.fillStyle = winchColor;
      const winchText = tether.connected ? `WINCH ${tether.state} (${lenM}m)` : `WINCH ${tether.state}`;
      ctx.fillText(winchText, x + 12, y + 76);

      ctx.restore();
    }

    drawTutorialPanel(tutorial) {
      if (!tutorial.visible) return;
      const { ctx, viewport } = this;
      const step = tutorial.getCurrentStep();
      const doneAll = tutorial.completed;

      const text = doneAll
        ? "TUTORIAL COMPLETE · Safe skies, navigator!"
        : step.instruction;
      const sub = doneAll
        ? "Press R for a new constellation · T to hide"
        : `STEP ${tutorial.currentIndex + 1} / ${tutorial.steps.length} · ${step.title}  (T hide)`;

      ctx.save();
      ctx.font = '600 11.5px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace';
      const w1 = ctx.measureText(text).width;
      ctx.font = '600 9.5px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace';
      const w2 = ctx.measureText(sub).width;

      const boxW = Math.max(w1, w2) + 32;
      const boxH = 48;
      const x = 16;
      const y = viewport.height - boxH - 18;

      ctx.fillStyle = "rgba(8, 12, 24, 0.8)";
      ctx.strokeStyle = doneAll ? "rgba(123, 224, 239, 0.65)" : "rgba(242, 198, 121, 0.48)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(x, y, boxW, boxH, 7);
      ctx.fill();
      ctx.stroke();

      // Progress bar along top edge of tutorial panel
      const pct = doneAll ? 1 : tutorial.currentIndex / tutorial.steps.length;
      if (pct > 0) {
        ctx.fillStyle = doneAll ? "#7be0ef" : "#f2c679";
        ctx.fillRect(x + 2, y + 1, (boxW - 4) * pct, 2.5);
      }

      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.font = '600 9.5px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace';
      ctx.fillStyle = doneAll ? "#7be0ef" : "rgba(242, 198, 121, 0.85)";
      ctx.fillText(sub, x + 14, y + 9);

      ctx.font = '600 11.5px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace';
      ctx.fillStyle = "#eef3fb";
      ctx.fillText(text, x + 14, y + 25);
      ctx.restore();
    }

    drawWindAndTokens(wind, cameraX, elapsed, platforms) {
      const { ctx, viewport } = this;

      // Sweeping translucent wind streak lines
      if (wind.intensity > 0.05) {
        ctx.save();
        ctx.lineCap = "round";
        for (let i = 0; i < wind.streaks.length; i += 1) {
          const s = wind.streaks[i];
          ctx.globalAlpha = s.alpha * wind.intensity;
          ctx.strokeStyle = "#cfe9ff";
          ctx.lineWidth = s.thickness;
          ctx.beginPath();
          ctx.moveTo(s.x, s.y);
          ctx.lineTo(s.x - wind.direction * s.length * (0.6 + wind.intensity * 0.6), s.y);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Lightweight brass/cyan puzzle tokens & target sockets on exposed platforms
      for (let i = 0; i < wind.tokens.length; i += 1) {
        const tok = wind.tokens[i];
        const p = platforms[tok.platformIndex];
        if (!p) continue;
        const topY = this.getPlatformTopY(p, viewport.height, elapsed);
        const halfW = p.width * 0.5;

        // Draw target socket ring on platform surface
        const sockX = p.x + tok.socketX - cameraX + viewport.centerX;
        const locked = !tok.falling && Math.abs(tok.offsetX - tok.socketX) <= 22;
        ctx.save();
        ctx.strokeStyle = locked ? "#7be0ef" : "rgba(242, 198, 121, 0.55)";
        ctx.lineWidth = locked ? 2 : 1.3;
        ctx.beginPath();
        ctx.ellipse(sockX, topY - 2, 12, 4, 0, 0, Math.PI * 2);
        ctx.stroke();

        // Subtle guarded-rail marker on the left side of platform
        const guardX = p.x - halfW + 10 - cameraX + viewport.centerX;
        ctx.strokeStyle = "rgba(123, 224, 239, 0.45)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(guardX, topY - 2);
        ctx.lineTo(guardX, topY - 18);
        ctx.stroke();

        // Token itself
        const sx = p.x + tok.offsetX - cameraX + viewport.centerX;
        const sy = topY - 12 + tok.dropY + Math.sin(elapsed * 3.2 + tok.phase) * 2;
        ctx.translate(sx, sy);

        const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 14);
        glow.addColorStop(0, locked ? "rgba(123, 224, 239, 0.9)" : "rgba(242, 198, 121, 0.65)");
        glow.addColorStop(1, "rgba(123, 224, 239, 0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(0, 0, 14, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalAlpha = tok.falling ? Math.max(0.2, 1 - tok.dropY / 110) : 1;
        ctx.fillStyle = locked ? "#b8f5ff" : "#f2c679";
        ctx.strokeStyle = locked ? "#7be0ef" : "#d9785f";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(0, 0, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.restore();
      }

      // Compact wind & token positioning badge beneath the HUD status card
      const bx = 16;
      const by = 114;
      const arrow = wind.direction > 0 ? "→" : "←";
      const active = wind.intensity > 0.1;
      const lockedCount = wind.getLockedTokenCount();
      const label = active
        ? `WIND ${arrow} ${Math.round(wind.intensity * 100)}% · TOK ${lockedCount}/3`
        : `WIND CALM · TOK ${lockedCount}/3`;

      ctx.save();
      ctx.fillStyle = "rgba(8, 12, 24, 0.72)";
      ctx.strokeStyle = lockedCount === 3
        ? "rgba(123, 224, 239, 0.75)"
        : active
          ? "rgba(123, 224, 239, 0.5)"
          : "rgba(242, 198, 121, 0.25)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(bx, by, 178, 22, 5);
      ctx.fill();
      ctx.stroke();

      ctx.font = '600 9.5px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace';
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = active ? "#7be0ef" : "rgba(205, 218, 238, 0.72)";
      ctx.fillText(label, bx + 10, by + 11);
      ctx.restore();
    }

    drawMainMenu(elapsed) {
      const { ctx, viewport } = this;
      const cx = viewport.centerX;
      const cy = viewport.centerY - 10 + Math.sin(elapsed * 1.4) * 3;

      ctx.save();
      ctx.fillStyle = "rgba(6, 9, 17, 0.36)";
      ctx.fillRect(0, 0, viewport.width, viewport.height);

      const cardW = Math.min(400, viewport.width - 40);
      const cardH = 196;
      ctx.fillStyle = "rgba(10, 16, 30, 0.84)";
      ctx.strokeStyle = "rgba(242, 198, 121, 0.55)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(cx - cardW * 0.5, cy - cardH * 0.5, cardW, cardH, 12);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = '700 22px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace';
      ctx.fillStyle = "#f2c679";
      ctx.fillText("HARPOON ASTROLABE", cx, cy - 52);

      ctx.font = '500 11px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace';
      ctx.fillStyle = "rgba(205, 218, 238, 0.82)";
      ctx.fillText("Sky-Whale Cloud Dock · Celestial Triangulation", cx, cy - 22);

      ctx.font = '600 12px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace';
      ctx.fillStyle = "#b8f5ff";
      ctx.fillText("Press Enter  →  Start Game", cx, cy + 20);

      ctx.fillStyle = "#f2c679";
      ctx.fillText("Press L  →  Level Select", cx, cy + 48);

      ctx.font = '500 10px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace';
      ctx.fillStyle = "rgba(205, 218, 238, 0.6)";
      ctx.fillText("A/D Move · Space Jump · F Tether · Q/E Rotate", cx, cy + 78);
      ctx.restore();
    }

    drawLevelSelect(astrolabe) {
      const { ctx, viewport } = this;
      const cx = viewport.centerX;
      const cy = viewport.centerY - 6;

      ctx.save();
      ctx.fillStyle = "rgba(6, 9, 17, 0.5)";
      ctx.fillRect(0, 0, viewport.width, viewport.height);

      const cardW = Math.min(440, viewport.width - 40);
      const cardH = 224;
      ctx.fillStyle = "rgba(10, 16, 30, 0.9)";
      ctx.strokeStyle = "rgba(242, 198, 121, 0.5)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(cx - cardW * 0.5, cy - cardH * 0.5, cardW, cardH, 12);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = '700 17px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace';
      ctx.fillStyle = "#f2c679";
      ctx.fillText("LEVEL SELECT", cx, cy - 78);

      for (let i = 0; i < astrolabe.stages.length; i += 1) {
        const s = astrolabe.stages[i];
        const rowY = cy - 32 + i * 42;
        ctx.fillStyle = "rgba(24, 38, 62, 0.8)";
        ctx.strokeStyle = "rgba(123, 224, 239, 0.42)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(cx - cardW * 0.42, rowY - 15, cardW * 0.84, 30, 6);
        ctx.fill();
        ctx.stroke();

        ctx.font = '600 11.5px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace';
        ctx.fillStyle = "#eef3fb";
        ctx.fillText(`[${i + 1}]  ${s.title}  ·  ${s.duration}s`, cx, rowY);
      }

      ctx.font = '500 10.5px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace';
      ctx.fillStyle = "rgba(205, 218, 238, 0.75)";
      ctx.fillText("Press 1 / 2 / 3 to launch · Esc to return", cx, cy + 88);
      ctx.restore();
    }

    drawEndOverlay(astrolabe, elapsed) {
      if (astrolabe.puzzleState === "PLAYING") return;
      const { ctx, viewport } = this;
      const isWin = astrolabe.puzzleState === "WIN";
      const secs = Math.max(0, Math.ceil(astrolabe.timeRemaining));
      const levelNum = astrolabe.stageIndex + 1;
      const nextNum = levelNum + 1;

      ctx.save();
      // Subtle dimmed atmospheric veil
      ctx.fillStyle = "rgba(6, 9, 17, 0.46)";
      ctx.fillRect(0, 0, viewport.width, viewport.height);

      // Expanding completion shockwave rings on win
      if (isWin && astrolabe.lockPulse > 0) {
        const t = 1 - astrolabe.lockPulse;
        ctx.globalAlpha = astrolabe.lockPulse * 0.7;
        ctx.strokeStyle = "#7be0ef";
        ctx.lineWidth = 3 * astrolabe.lockPulse + 1;
        ctx.beginPath();
        ctx.arc(viewport.centerX, viewport.centerY, 60 + t * 260, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = "#f2c679";
        ctx.lineWidth = 2 * astrolabe.lockPulse + 0.5;
        ctx.beginPath();
        ctx.arc(viewport.centerX, viewport.centerY, 30 + t * 190, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      // Centered brass-framed result card
      const cardW = Math.min(380, viewport.width - 40);
      const cardH = 148;
      const cx = viewport.centerX;
      const cy = viewport.centerY - 6 + Math.sin(elapsed * 2.2) * 2;

      ctx.fillStyle = "rgba(10, 16, 30, 0.9)";
      ctx.strokeStyle = isWin ? "#7be0ef" : "#ff6b57";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(cx - cardW * 0.5, cy - cardH * 0.5, cardW, cardH, 10);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      ctx.font = '700 18px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace';
      ctx.fillStyle = isWin ? "#b8f5ff" : "#ff6b57";
      ctx.fillText(isWin ? `LEVEL ${levelNum} COMPLETE!` : "DAWN HAS BROKEN", cx, cy - 36);

      ctx.font = '500 11.5px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace';
      ctx.fillStyle = "#eef3fb";
      const msg = isWin
        ? `All star bearings triangulated with ${secs}s to spare.`
        : `Aligned ${astrolabe.getAlignedCount()}/3 rings before dawn expired.`;
      ctx.fillText(msg, cx, cy - 4);

      ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace';
      ctx.fillStyle = isWin ? "#f2c679" : "rgba(242, 198, 121, 0.9)";
      ctx.fillText(
        isWin ? `Press Enter or R  →  Level ${nextNum}` : "Press Enter or R  →  Restart Level",
        cx,
        cy + 28
      );

      if (isWin) {
        ctx.font = '500 10px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace';
        ctx.fillStyle = "rgba(205, 218, 238, 0.72)";
        ctx.fillText("Press Backspace to restart current level", cx, cy + 50);
      }

      ctx.restore();
    }

    drawPausedBanner() {
      const { ctx, viewport, palette } = this;
      ctx.save();
      ctx.fillStyle = "rgba(6, 9, 17, 0.45)";
      ctx.fillRect(0, 0, viewport.width, viewport.height);

      ctx.font = '600 18px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = palette.gold;
      ctx.fillText("PAUSED", viewport.centerX, viewport.centerY - 12);

      ctx.font = '12px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace';
      ctx.fillStyle = palette.textMuted;
      ctx.fillText("Press P to resume", viewport.centerX, viewport.centerY + 14);
      ctx.restore();
    }
  }

  /**
   * Player character with horizontal acceleration/friction, gravity, variable-height jump,
   * coyote time, jump buffering, and one-way floating platform collisions.
   */
  class Player {
    constructor(spawnX = 0, spawnY = 0) {
      this.spawnX = spawnX;
      this.spawnY = spawnY;

      this.width = 24;
      this.height = 44;

      this.x = spawnX;
      this.y = spawnY;
      this.vx = 0;
      this.vy = 0;
      this.facing = 1;

      this.grounded = false;
      this.standingPlatform = null;
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;

      this.walkPhase = 0;
      this.scaleX = 1;
      this.scaleY = 1;

      this.moveSpeed = 260;
      this.groundAccel = 1900;
      this.airAccel = 1250;
      this.friction = 1800;
      this.gravity = 1280;
      this.jumpVelocity = -530;
      this.maxFallSpeed = 760;
      this.coyoteDuration = 0.12;
      this.jumpBufferDuration = 0.12;
    }

    respawn(platforms, viewportHeight, elapsed) {
      const dock = platforms.find((p) => p.kind === "dock") || platforms[0];
      const topY = dock.ny * viewportHeight + Math.sin(elapsed * dock.bobSpeed + dock.phase) * dock.bobAmp;
      this.x = dock.x - this.width * 0.5;
      this.y = topY - this.height;
      this.vx = 0;
      this.vy = 0;
      this.grounded = true;
      this.standingPlatform = dock;
      this.scaleX = 1;
      this.scaleY = 1;
    }

    queueJump() {
      this.jumpBufferTimer = this.jumpBufferDuration;
    }

    releaseJump() {
      if (this.vy < -180) {
        this.vy *= 0.55;
      }
    }

    update(dt, inputX, platforms, viewportHeight, elapsed) {
      // Timers
      if (this.grounded) {
        this.coyoteTimer = this.coyoteDuration;
      } else {
        this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
      }
      this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);

      // Horizontal acceleration & friction
      const accel = this.grounded ? this.groundAccel : this.airAccel;
      if (inputX !== 0) {
        this.facing = inputX > 0 ? 1 : -1;
        this.vx += inputX * accel * dt;
        if (Math.abs(this.vx) > this.moveSpeed) {
          this.vx = Math.sign(this.vx) * this.moveSpeed;
        }
      } else {
        const decel = (this.grounded ? this.friction : this.friction * 0.35) * dt;
        if (Math.abs(this.vx) <= decel) {
          this.vx = 0;
        } else {
          this.vx -= Math.sign(this.vx) * decel;
        }
      }

      // Jump execution (supports coyote time + jump buffering)
      if (this.jumpBufferTimer > 0 && this.coyoteTimer > 0) {
        this.vy = this.jumpVelocity;
        this.grounded = false;
        this.standingPlatform = null;
        this.coyoteTimer = 0;
        this.jumpBufferTimer = 0;
        this.scaleX = 0.84;
        this.scaleY = 1.18;
      }

      const prevBottom = this.y + this.height;
      const wasGrounded = this.grounded;

      // Apply horizontal movement
      this.x += this.vx * dt;

      // Apply gravity & vertical movement
      this.vy = Math.min(this.maxFallSpeed, this.vy + this.gravity * dt);
      this.y += this.vy * dt;

      // Reset grounded state before collision check
      this.grounded = false;
      this.standingPlatform = null;

      const newBottom = this.y + this.height;
      const left = this.x + 2;
      const right = this.x + this.width - 2;

      // One-way top-surface collision check against all floating platforms
      for (let i = 0; i < platforms.length; i += 1) {
        const p = platforms[i];
        const platLeft = p.x - p.width * 0.5;
        const platRight = p.x + p.width * 0.5;
        const platTop = p.ny * viewportHeight + Math.sin(elapsed * p.bobSpeed + p.phase) * p.bobAmp;

        const overlapsX = right > platLeft && left < platRight;
        const crossingTop = this.vy >= 0 && prevBottom <= platTop + 14 && newBottom >= platTop;

        if (overlapsX && crossingTop) {
          this.y = platTop - this.height;
          this.vy = 0;
          this.grounded = true;
          this.standingPlatform = p;
          if (!wasGrounded) {
            this.scaleX = 1.16;
            this.scaleY = 0.86;
          }
          break;
        }
      }

      // Walk animation & smooth squash/stretch recovery
      if (this.grounded && Math.abs(this.vx) > 15) {
        this.walkPhase += dt * (Math.abs(this.vx) * 0.055);
      } else {
        this.walkPhase = 0;
      }

      const recover = 1 - Math.exp(-dt * 14);
      this.scaleX += (1 - this.scaleX) * recover;
      this.scaleY += (1 - this.scaleY) * recover;

      // Soft respawn if player falls below the cloud sea
      if (this.y > viewportHeight + 180) {
        this.respawn(platforms, viewportHeight, elapsed);
      }
    }
  }

  /**
   * Interactive winch-tether astrolabe mechanism with 3 rotating altitude rings,
   * star markers, central alignment point, and keyboard/drag controls.
   */
  class AstrolabeWinch {
    constructor() {
      this.outerRadius = 92;
      this.alignTolerance = 0.1; // Tight accuracy: ~5.7 deg

      // Starter-friendly ring angles (close to targets so beginners can lock quickly)
      this.rings = [
        { name: "OUTER", radius: 86, angle: 0.28, vel: 0, ticks: 36, majorStep: 3, speed: 1.15, maxSpeed: 2.2 },
        { name: "MID", radius: 60, angle: -0.78, vel: 0, ticks: 24, majorStep: 4, speed: 1.45, maxSpeed: 2.6 },
        { name: "INNER", radius: 34, angle: 1.65, vel: 0, ticks: 16, majorStep: 4, speed: 1.75, maxSpeed: 3.0 },
      ];

      this.activeNodeIndex = 0;
      this.nodeStates = [
        [0.28, -0.78, 1.65], // Node A saved angles
        [1.15, -1.25, 0.85], // Node B saved angles
      ];

      this.targetStars = [
        { name: "VEGA-III", nx: 0.22, ny: 0.22, bearing: 0.65 },
        { name: "POLARIS-A", nx: 0.44, ny: 0.14, bearing: -0.9 },
        { name: "ALTAIR-D", nx: 0.62, ny: 0.26, bearing: 1.85 },
      ];

      // Normalized target celestial coordinate where true bearings converge
      this.celestialTarget = { nx: 0.42, ny: 0.36 };
      this.triangulation = null;
      this.lockPulse = 0;
      this.solvedCount = 0;

      // Calm starter dawn countdown & puzzle completion state
      this.stageIndex = 0;
      this.stages = [
        { title: "HARBOR CALIBRATION", duration: 90, activeRings: 1 },
        { title: "DUAL BEARING", duration: 75, activeRings: 2 },
        { title: "TRIANGULATION", duration: 60, activeRings: 3 },
      ];
      this.dawnDuration = 90;
      this.timeRemaining = this.dawnDuration;
      this.puzzleState = "PLAYING"; // PLAYING | WIN | LOSE
      this.loadStage(0);

      this.selectedIndex = 0;
      this.hoveredIndex = -1;
      this.draggingIndex = -1;
      this.dragStartPointerAngle = 0;
      this.dragStartRingAngle = 0;
      this.allAligned = false;
      this.timeRemaining = this.dawnDuration;
      this.puzzleState = "PLAYING";
    }

    getScreenCenter(viewport) {
      return {
        x: Math.max(this.outerRadius + 24, viewport.width - this.outerRadius - 28),
        y: Math.max(this.outerRadius + 38, this.outerRadius + 52),
      };
    }

    _normalizeAngle(angle) {
      let a = angle % (Math.PI * 2);
      if (a > Math.PI) a -= Math.PI * 2;
      if (a < -Math.PI) a += Math.PI * 2;
      return a;
    }

    getRingErrorRadians(ring, index = this.rings.indexOf(ring)) {
      const target = this.targetStars[index];
      const targetBearing = target ? target.bearing : 0;
      return this._normalizeAngle(ring.angle - targetBearing);
    }

    getRingErrorDegrees(ring) {
      return (this.getRingErrorRadians(ring) * 180) / Math.PI;
    }

    isRingAligned(ring) {
      return Math.abs(this.getRingErrorRadians(ring)) <= this.alignTolerance;
    }

    getAlignedCount() {
      let count = 0;
      for (let i = 0; i < this.rings.length; i += 1) {
        if (this.isRingAligned(this.rings[i])) count += 1;
      }
      return count;
    }

    selectRing(index) {
      if (index >= 0 && index < this.rings.length) {
        this.selectedIndex = index;
      }
    }

    _intersectRays(r1, r2) {
      const denom = r1.dx * r2.dy - r1.dy * r2.dx;
      if (Math.abs(denom) < 1e-4) return null;
      const rx = r2.x - r1.x;
      const ry = r2.y - r1.y;
      const t = (rx * r2.dy - ry * r2.dx) / denom;
      return { x: r1.x + r1.dx * t, y: r1.y + r1.dy * t };
    }

    /**
     * Mathematical 2D triangulation using pairwise intersections of the 3 star bearing rays.
     * Each ray rotates away from the true celestial target by its ring's angular error.
     */
    computeTriangulation(viewport) {
      const tx = this.celestialTarget.nx * viewport.width;
      const ty = this.celestialTarget.ny * viewport.height;

      const rays = [];
      for (let i = 0; i < this.targetStars.length; i += 1) {
        const star = this.targetStars[i];
        const sx = star.nx * viewport.width;
        const sy = star.ny * viewport.height;
        const baseAngle = Math.atan2(ty - sy, tx - sx);
        const err = this.getRingErrorRadians(this.rings[i], i);
        const angle = baseAngle + err;
        rays.push({ x: sx, y: sy, dx: Math.cos(angle), dy: Math.sin(angle) });
      }

      const pairs = [
        [0, 1],
        [1, 2],
        [0, 2],
      ];
      const points = [];
      for (let p = 0; p < pairs.length; p += 1) {
        const hit = this._intersectRays(rays[pairs[p][0]], rays[pairs[p][1]]);
        if (hit && Number.isFinite(hit.x) && Number.isFinite(hit.y)) {
          points.push(hit);
        }
      }

      if (points.length === 0) {
        this.triangulation = { rays, points: [], centroid: { x: tx, y: ty }, errorPx: 999 };
        return this.triangulation;
      }

      let sumX = 0;
      let sumY = 0;
      for (let i = 0; i < points.length; i += 1) {
        sumX += points[i].x;
        sumY += points[i].y;
      }
      const centroid = { x: sumX / points.length, y: sumY / points.length };

      let errSum = 0;
      for (let i = 0; i < points.length; i += 1) {
        errSum += Math.hypot(points[i].x - centroid.x, points[i].y - centroid.y);
      }
      const errorPx = errSum / points.length;

      this.triangulation = { rays, points, centroid, errorPx };
      return this.triangulation;
    }

    getActiveNodeCount() {
      return this.stageIndex === 0 ? 1 : 2;
    }

    _saveActiveNodeAngles() {
      const slot = this.nodeStates[this.activeNodeIndex];
      for (let i = 0; i < this.rings.length; i += 1) {
        slot[i] = this.rings[i].angle;
      }
    }

    _loadActiveNodeAngles() {
      const slot = this.nodeStates[this.activeNodeIndex];
      for (let i = 0; i < this.rings.length; i += 1) {
        this.rings[i].angle = slot[i];
        this.rings[i].vel = 0;
      }
    }

    switchNode(index = null) {
      const count = this.getActiveNodeCount();
      if (count <= 1) return;
      this._saveActiveNodeAngles();
      this.activeNodeIndex = index !== null ? index % count : (this.activeNodeIndex + 1) % count;
      this._loadActiveNodeAngles();
    }

    isNodeAligned(nodeIdx) {
      if (nodeIdx === this.activeNodeIndex) {
        return this.getAlignedCount() === this.rings.length;
      }
      const slot = this.nodeStates[nodeIdx];
      for (let i = 0; i < this.rings.length; i += 1) {
        const diff = this._normalizeAngle(slot[i] - this.targetStars[i].bearing);
        if (Math.abs(diff) > this.alignTolerance) return false;
      }
      return true;
    }

    areAllNodesAligned() {
      const count = this.getActiveNodeCount();
      for (let n = 0; n < count; n += 1) {
        if (!this.isNodeAligned(n)) return false;
      }
      return true;
    }

    getCurrentStage() {
      if (this.stageIndex < this.stages.length) {
        return this.stages[this.stageIndex];
      }
      return { title: "DEEP SKY FIX", duration: 55, activeRings: 3 };
    }

    loadStage(index) {
      this.stageIndex = Math.max(0, index);
      const stage = this.getCurrentStage();
      this.dawnDuration = stage.duration;
      this.timeRemaining = stage.duration;
      this.puzzleState = "PLAYING";
      this.allAligned = false;
      this.activeNodeIndex = 0;

      if (this.stageIndex === 0) {
        // Stage 1: Only OUTER ring needs alignment
        this.celestialTarget = { nx: 0.42, ny: 0.36 };
        this.targetStars[0].bearing = 0.65;
        this.targetStars[1].bearing = -0.9;
        this.targetStars[2].bearing = 1.85;
        this.rings[0].angle = 0.2;
        this.rings[1].angle = this.targetStars[1].bearing;
        this.rings[2].angle = this.targetStars[2].bearing;
        this.selectedIndex = 0;
      } else {
        this.celestialTarget = {
          nx: 0.28 + Math.random() * 0.28,
          ny: 0.28 + Math.random() * 0.16,
        };
        for (let i = 0; i < this.rings.length; i += 1) {
          const star = this.targetStars[i];
          star.bearing = this._normalizeAngle((Math.random() - 0.5) * Math.PI * 1.8);
          if (i < stage.activeRings) {
            const offset = (0.55 + Math.random() * 1.15) * (Math.random() < 0.5 ? 1 : -1);
            this.rings[i].angle = star.bearing + offset;
          } else {
            this.rings[i].angle = star.bearing; // Pre-aligned for gradual onboarding
          }
          this.rings[i].vel = 0;
        }
        this.selectedIndex = 0;
      }

      // Sync both node angle slots cleanly for the newly loaded stage
      for (let i = 0; i < this.rings.length; i += 1) {
        this.nodeStates[0][i] = this.rings[i].angle;
        this.nodeStates[1][i] = i < stage.activeRings
          ? this.targetStars[i].bearing + (i % 2 === 0 ? 0.65 : -0.65)
          : this.targetStars[i].bearing;
      }
    }

    scramble() {
      const nextIndex = this.puzzleState === "WIN" ? this.stageIndex + 1 : this.stageIndex;
      this.loadStage(nextIndex);
    }

    _hitTestRing(px, py, viewport) {
      const c = this.getScreenCenter(viewport);
      const dist = Math.hypot(px - c.x, py - c.y);
      let best = -1;
      let bestDiff = 16; // hit tolerance in px

      for (let i = 0; i < this.rings.length; i += 1) {
        const diff = Math.abs(dist - this.rings[i].radius);
        if (diff < bestDiff) {
          bestDiff = diff;
          best = i;
        }
      }
      return best;
    }

    handlePointerDown(px, py, viewport) {
      const hit = this._hitTestRing(px, py, viewport);
      if (hit === -1) return false;

      const c = this.getScreenCenter(viewport);
      this.selectedIndex = hit;
      this.draggingIndex = hit;
      this.dragStartPointerAngle = Math.atan2(py - c.y, px - c.x);
      this.dragStartRingAngle = this.rings[hit].angle;
      return true;
    }

    handlePointerMove(px, py, viewport) {
      if (this.draggingIndex !== -1) {
        const c = this.getScreenCenter(viewport);
        const pointerAngle = Math.atan2(py - c.y, px - c.x);
        this.rings[this.draggingIndex].angle =
          this.dragStartRingAngle + (pointerAngle - this.dragStartPointerAngle);
        return true;
      }
      this.hoveredIndex = this._hitTestRing(px, py, viewport);
      return false;
    }

    handlePointerUp() {
      if (this.draggingIndex === -1) return;
      const ring = this.rings[this.draggingIndex];
      if (this.isRingAligned(ring)) {
        const star = this.targetStars[this.draggingIndex];
        ring.angle = star ? star.bearing : 0; // Gentle snap into target star bearing
      }
      this.draggingIndex = -1;
    }

    handleWheel(deltaY) {
      if (this.hoveredIndex === -1) return false;
      const ring = this.rings[this.hoveredIndex];
      this.selectedIndex = this.hoveredIndex;
      ring.vel = Math.max(-ring.maxSpeed, Math.min(ring.maxSpeed, ring.vel + deltaY * 0.008));
      return true;
    }

    update(dt, rotateDir, fineControl = false, extraReady = true) {
      const speedScale = fineControl ? 0.35 : 1;

      for (let i = 0; i < this.rings.length; i += 1) {
        const ring = this.rings[i];
        if (this.draggingIndex === i) {
          ring.vel = 0;
          continue;
        }

        if (i === this.selectedIndex && rotateDir !== 0) {
          const targetVel = rotateDir * ring.speed * speedScale;
          ring.vel += (targetVel - ring.vel) * Math.min(1, dt * 12);
        } else {
          // Heavy brass damping when input is released
          ring.vel *= Math.exp(-dt * 9);
          if (Math.abs(ring.vel) < 0.005) ring.vel = 0;
        }

        ring.angle += ring.vel * dt;

        // Gentle magnetic snap when very close to target star bearing and nearly stopped
        const diff = this.getRingErrorRadians(ring, i);
        if (Math.abs(diff) < this.alignTolerance * 0.6 && Math.abs(ring.vel) < 0.12 && rotateDir === 0) {
          ring.angle -= diff * Math.min(1, dt * 8);
        }
      }

      const wasAligned = this.allAligned;
      this.allAligned = this.areAllNodesAligned();

      if (this.puzzleState === "PLAYING") {
        this.timeRemaining = Math.max(0, this.timeRemaining - dt);
        const canWin = this.stageIndex === 0 ? this.allAligned : this.allAligned && extraReady;
        if (canWin && !wasAligned) {
          this.lockPulse = 1;
          this.solvedCount += 1;
          this.puzzleState = "WIN";
        } else if (canWin && this.solvedCount < this.stageIndex + 1) {
          this.lockPulse = 1;
          this.solvedCount += 1;
          this.puzzleState = "WIN";
        } else if (this.timeRemaining <= 0) {
          this.puzzleState = "LOSE";
        }
      }

      if (this.lockPulse > 0) {
        this.lockPulse = Math.max(0, this.lockPulse - dt * 1.4);
      }
    }
  }

  /**
   * Winch-tether cable system with attach/release controls, length adjustment,
   * spring-constraint tension physics, snapping behavior, and spark particles.
   */
  class TetherSystem {
    constructor() {
      this.connected = false;
      this.anchorPlatform = null;
      this.anchor = null; // { x, y } in world space

      this.restLength = 220;
      this.minLength = 70;
      this.maxLength = 420;
      this.reelSpeed = 190; // px/sec

      this.currentLength = 0;
      this.tension = 0; // 0 = slack, 1.0 = taut threshold, >= snapTension = snap
      this.strainThreshold = 0.72;
      this.snapTension = 1.28;
      this.snapCooldown = 0;
      this.snapTimer = 0;
      this.state = "IDLE"; // IDLE | SLACK | TAUT | STRAIN | SNAPPED

      this.sparks = [];
    }

    _getAnchorPoint(platform, viewportHeight, elapsed) {
      const topY = platform.ny * viewportHeight + Math.sin(elapsed * platform.bobSpeed + platform.phase) * platform.bobAmp;
      if (platform.kind === "dock") {
        return { x: platform.x + platform.width * 0.17, y: topY - 138 };
      }
      if (platform.kind === "beacon") {
        return { x: platform.x, y: topY - 86 };
      }
      return { x: platform.x + platform.width * 0.21, y: topY - 38 };
    }

    findNearestAnchor(player, platforms, viewportHeight, elapsed, maxRange = 460) {
      const px = player.x + player.width * 0.5;
      const py = player.y + player.height * 0.5;
      let best = null;
      let bestDist = maxRange;

      for (let i = 0; i < platforms.length; i += 1) {
        const p = platforms[i];
        const pt = this._getAnchorPoint(p, viewportHeight, elapsed);
        const d = Math.hypot(pt.x - px, pt.y - py);
        if (d < bestDist) {
          bestDist = d;
          best = { platform: p, x: pt.x, y: pt.y, dist: d };
        }
      }
      return best;
    }

    toggle(player, platforms, viewportHeight, elapsed) {
      if (this.connected) {
        this.release();
        return;
      }
      if (this.snapCooldown > 0) return;

      const nearest = this.findNearestAnchor(player, platforms, viewportHeight, elapsed);
      if (!nearest) return;

      this.connected = true;
      this.anchorPlatform = nearest.platform;
      this.anchor = { x: nearest.x, y: nearest.y };
      this.restLength = Math.max(this.minLength, Math.min(this.maxLength, nearest.dist));
      this.tension = 0;
      this.state = "SLACK";
    }

    adjustLength(deltaPx) {
      this.restLength = Math.max(this.minLength, Math.min(this.maxLength, this.restLength + deltaPx));
    }

    release() {
      this.connected = false;
      this.anchorPlatform = null;
      this.anchor = null;
      this.tension = 0;
      this.snapTimer = 0;
      if (this.state !== "SNAPPED") {
        this.state = "IDLE";
      }
    }

    _spawnSnapSparks(x, y) {
      for (let i = 0; i < 16; i += 1) {
        const a = Math.random() * Math.PI * 2;
        const speed = 70 + Math.random() * 190;
        this.sparks.push({
          x,
          y,
          vx: Math.cos(a) * speed,
          vy: Math.sin(a) * speed - 60,
          radius: 1.5 + Math.random() * 2.5,
          life: 0.45 + Math.random() * 0.35,
          maxLife: 0.8,
          color: i % 2 === 0 ? "#ff6b57" : "#f2c679",
        });
      }
    }

    update(dt, player, reelDir, platforms, viewportHeight, elapsed) {
      // Update spark particles
      for (let i = this.sparks.length - 1; i >= 0; i -= 1) {
        const s = this.sparks[i];
        s.life -= dt;
        if (s.life <= 0) {
          this.sparks.splice(i, 1);
          continue;
        }
        s.vy += 420 * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
      }

      if (this.snapCooldown > 0) {
        this.snapCooldown = Math.max(0, this.snapCooldown - dt);
        if (this.snapCooldown === 0 && !this.connected) {
          this.state = "IDLE";
        }
      }

      if (!this.connected || !this.anchorPlatform) {
        this.tension = Math.max(0, this.tension - dt * 3);
        return;
      }

      // Reel cable in/out
      if (reelDir !== 0) {
        this.adjustLength(reelDir * this.reelSpeed * dt);
      }

      // Keep anchor synced with bobbing platform
      this.anchor = this._getAnchorPoint(this.anchorPlatform, viewportHeight, elapsed);

      const px = player.x + player.width * 0.5;
      const py = player.y + player.height * 0.48;
      const dx = px - this.anchor.x;
      const dy = py - this.anchor.y;
      const dist = Math.hypot(dx, dy);
      this.currentLength = dist;

      if (dist <= this.restLength) {
        this.tension = Math.max(0, this.tension - dt * 4);
        this.snapTimer = 0;
        this.state = "SLACK";
        return;
      }

      // Stretch beyond restLength -> apply spring constraint pull
      const stretch = dist - this.restLength;
      const nx = dx / Math.max(1, dist);
      const ny = dy / Math.max(1, dist);

      const stiffness = 18;
      const pull = stretch * stiffness;
      player.vx -= nx * pull * dt;
      player.vy -= ny * pull * dt;

      // Remove outward radial velocity when cable is taut
      const radialVel = player.vx * nx + player.vy * ny;
      if (radialVel > 0) {
        player.vx -= nx * radialVel * 0.45;
        player.vy -= ny * radialVel * 0.45;
      }

      // Normalized tension metric
      this.tension = Math.min(1.5, stretch / 75);

      if (this.tension >= this.strainThreshold) {
        this.state = "STRAIN";
        this.snapTimer += dt;
        if (this.tension >= this.snapTension || this.snapTimer > 1.15) {
          this._spawnSnapSparks((this.anchor.x + px) * 0.5, (this.anchor.y + py) * 0.5);
          this.connected = false;
          this.anchorPlatform = null;
          this.anchor = null;
          this.snapCooldown = 1.6;
          this.snapTimer = 0;
          this.state = "SNAPPED";
        }
      } else {
        this.snapTimer = 0;
        this.state = "TAUT";
      }
    }
  }

  /**
   * Progressive interactive tutorial introducing movement, winch controls,
   * ring rotation, star bearings, and triangulation one step at a time.
   */
  class TutorialSystem {
    constructor() {
      this.visible = true;
      this.currentIndex = 0;
      this.completed = false;
      this.hasRotatedRing = false;

      this.steps = [
        {
          id: "move",
          title: "MOVEMENT",
          instruction: "Use A/D or ←/→ to walk, and Space to jump across the dock.",
        },
        {
          id: "winch",
          title: "WINCH CONTROLS",
          instruction: "Press F to attach your tether to an anchor. Use Z/X to adjust length.",
        },
        {
          id: "rotate",
          title: "ALTITUDE RINGS",
          instruction: "Select a ring (1–3) and rotate it with Q/E or by dragging on the dial.",
        },
        {
          id: "bearing",
          title: "STAR BEARINGS",
          instruction: "Align a ring's star marker with its hollow diamond bearing notch.",
        },
        {
          id: "triangulate",
          title: "TRIANGULATION",
          instruction: "Align all 3 rings so the bearing rays converge on the celestial target!",
        },
      ];
    }

    getCurrentStep() {
      return this.steps[Math.min(this.currentIndex, this.steps.length - 1)];
    }

    markRingRotated() {
      this.hasRotatedRing = true;
    }

    toggle() {
      this.visible = !this.visible;
    }

    update(player, tether, astrolabe) {
      if (this.completed) return;
      const step = this.getCurrentStep();

      let done = false;
      if (step.id === "move") {
        done = Math.abs(player.x) > 55 || !player.grounded;
      } else if (step.id === "winch") {
        done = tether.connected;
      } else if (step.id === "rotate") {
        done = this.hasRotatedRing || astrolabe.draggingIndex !== -1;
      } else if (step.id === "bearing") {
        done = astrolabe.getAlignedCount() >= 1;
      } else if (step.id === "triangulate") {
        done = astrolabe.allAligned;
      }

      if (done) {
        this.currentIndex += 1;
        if (this.currentIndex >= this.steps.length) {
          this.completed = true;
        }
      }
    }
  }

  /**
   * Periodic wind gust system with direction, smooth intensity envelope,
   * sweeping visual streaks, and lightweight puzzle tokens on platforms.
   */
  class WindSystem {
    constructor(viewportWidth, viewportHeight) {
      this.direction = 1; // +1 east, -1 west
      this.intensity = 0; // 0..1 smooth envelope
      this.isGusting = false;
      this.timer = 4.5; // time until next phase toggle
      this.gustDuration = 4.0;
      this.calmDuration = 5.5;
      this.phaseElapsed = 0;

      this.streaks = Array.from({ length: 24 }, () => ({
        x: Math.random() * Math.max(800, viewportWidth),
        y: Math.random() * Math.max(400, viewportHeight * 0.85),
        length: 45 + Math.random() * 90,
        speed: 320 + Math.random() * 280,
        thickness: 0.8 + Math.random() * 1.4,
        alpha: 0.16 + Math.random() * 0.24,
      }));

      this.tokens = [
        { platformIndex: 0, offsetX: -30, socketX: -48, vx: 0, dropY: 0, falling: false, recoverTimer: 0, phase: 0.4 },
        { platformIndex: 1, offsetX: 60, socketX: 0, vx: 0, dropY: 0, falling: false, recoverTimer: 0, phase: 1.7 },
        { platformIndex: 2, offsetX: -20, socketX: 24, vx: 0, dropY: 0, falling: false, recoverTimer: 0, phase: 2.9 },
      ];
    }

    getLockedTokenCount() {
      let c = 0;
      for (let i = 0; i < this.tokens.length; i += 1) {
        const tok = this.tokens[i];
        if (!tok.falling && Math.abs(tok.offsetX - tok.socketX) <= 22) c += 1;
      }
      return c;
    }

    update(dt, platforms, viewportWidth, viewportHeight, player = null) {
      this.timer -= dt;
      this.phaseElapsed += dt;

      if (this.timer <= 0) {
        this.isGusting = !this.isGusting;
        this.phaseElapsed = 0;
        if (this.isGusting) {
          this.direction = Math.random() < 0.5 ? 1 : -1;
          this.gustDuration = 3.5 + Math.random() * 2.0;
          this.timer = this.gustDuration;
        } else {
          this.calmDuration = 5.0 + Math.random() * 3.0;
          this.timer = this.calmDuration;
        }
      }

      // Smooth ramp-up / ramp-down intensity envelope
      const targetIntensity = this.isGusting
        ? Math.sin((this.phaseElapsed / Math.max(0.1, this.gustDuration)) * Math.PI)
        : 0;
      this.intensity += (Math.max(0, targetIntensity) - this.intensity) * Math.min(1, dt * 4);

      // Move wind streaks
      const w = Math.max(800, viewportWidth);
      const h = Math.max(400, viewportHeight * 0.85);
      for (let i = 0; i < this.streaks.length; i += 1) {
        const s = this.streaks[i];
        s.x += this.direction * s.speed * (0.4 + this.intensity) * dt;
        if (s.x > w + 120) s.x = -120;
        if (s.x < -120) s.x = w + 120;
        if (s.y > h) s.y = Math.random() * h;
      }

      // Push lightweight puzzle tokens across their exposed platforms
      const windAccel = this.direction * this.intensity * 190;
      for (let i = 0; i < this.tokens.length; i += 1) {
        const tok = this.tokens[i];
        const p = platforms[tok.platformIndex];
        if (!p) continue;

        // Recovery state after slipping off an unguarded right edge
        if (tok.falling) {
          tok.dropY += 220 * dt;
          tok.recoverTimer -= dt;
          if (tok.recoverTimer <= 0) {
            tok.falling = false;
            tok.dropY = 0;
            tok.offsetX = tok.socketX;
            tok.vx = 0;
          }
          continue;
        }

        // Player nudge interaction
        if (player) {
          const px = player.x + player.width * 0.5;
          const tokWorldX = p.x + tok.offsetX;
          if (Math.abs(px - tokWorldX) < 20 && player.grounded) {
            tok.vx += player.vx * 2.2 * dt;
          }
        }

        tok.vx += windAccel * dt;
        tok.vx *= Math.exp(-dt * 2.8); // Surface friction
        tok.offsetX += tok.vx * dt;

        // Left edge is GUARDED (bounces safely); right edge is UNGUARDED (token slips & recovers)
        const maxOffset = Math.max(20, p.width * 0.5 - 12);
        if (tok.offsetX < -maxOffset) {
          tok.offsetX = -maxOffset;
          tok.vx = Math.abs(tok.vx) * 0.35;
        } else if (tok.offsetX > maxOffset + 8) {
          tok.falling = true;
          tok.recoverTimer = 1.4;
          tok.vx = 0;
        }
      }
    }
  }

  /**
   * Zero-dependency procedural Web Audio synthesizer for ambient sky music,
   * wind noise, brass UI clicks, ring ticks, cable snap twang, and lock chimes.
   */
  class AudioSystem {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.windGain = null;
      this.windFilter = null;
      this.ambientGain = null;
      this.tickCooldown = 0;
    }

    unlock() {
      if (this.ctx) {
        if (this.ctx.state === "suspended") this.ctx.resume();
        return;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this._initAmbient();
      this._initWind();
    }

    _initAmbient() {
      const ctx = this.ctx;
      const gain = ctx.createGain();
      gain.gain.value = this.muted ? 0 : 0.045;
      gain.connect(ctx.destination);
      this.ambientGain = gain;

      // Warm celestial fifth chord drone (C3 + G3 + D4)
      const freqs = [130.81, 196.0, 293.66];
      for (let i = 0; i < freqs.length; i += 1) {
        const osc = ctx.createOscillator();
        osc.type = i === 0 ? "sine" : "triangle";
        osc.frequency.value = freqs[i];
        const filter = ctx.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.value = 340 + i * 120;
        osc.connect(filter);
        filter.connect(gain);
        osc.start();
      }
    }

    _initWind() {
      const ctx = this.ctx;
      const bufferSize = ctx.sampleRate * 2;
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i += 1) {
        data[i] = Math.random() * 2 - 1;
      }

      const noise = ctx.createBufferSource();
      noise.buffer = buffer;
      noise.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = 320;
      filter.Q.value = 1.4;

      const gain = ctx.createGain();
      gain.gain.value = 0;

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      noise.start();

      this.windFilter = filter;
      this.windGain = gain;
    }

    toggleMute() {
      this.muted = !this.muted;
      if (this.ambientGain && this.ctx) {
        this.ambientGain.gain.setTargetAtTime(this.muted ? 0 : 0.045, this.ctx.currentTime, 0.08);
      }
      if (this.windGain && this.ctx && this.muted) {
        this.windGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
      }
    }

    updateWind(dt, intensity) {
      if (this.tickCooldown > 0) this.tickCooldown = Math.max(0, this.tickCooldown - dt);
      if (!this.ctx || !this.windGain || this.muted) return;
      const now = this.ctx.currentTime;
      this.windGain.gain.setTargetAtTime(intensity * 0.08, now, 0.12);
      this.windFilter.frequency.setTargetAtTime(240 + intensity * 620, now, 0.12);
    }

    playClick(freq = 520) {
      if (!this.ctx || this.muted) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.65, now + 0.06);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.08);
    }

    playRingTick() {
      if (!this.ctx || this.muted || this.tickCooldown > 0) return;
      this.tickCooldown = 0.09;
      this.playClick(380);
    }

    playCableSnap() {
      if (!this.ctx || this.muted) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.exponentialRampToValueAtTime(85, now + 0.24);
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.27);
    }

    playVictory() {
      if (!this.ctx || this.muted) return;
      const notes = [392.0, 493.88, 587.33, 783.99];
      notes.forEach((f, idx) => {
        const now = this.ctx.currentTime + idx * 0.1;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = "triangle";
        osc.frequency.value = f;
        gain.gain.setValueAtTime(0.1, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.58);
      });
    }
  }

  /**
   * Core game engine orchestrating the requestAnimationFrame loop,
   * clamped delta time, parallax camera steering, and layered rendering.
   */
  class GameEngine {
    constructor(canvas, container, config = CONFIG) {
      this.config = config;
      this.viewport = new CanvasViewport(canvas, container, { maxDpr: config.maxDpr });
      this.renderer = new Renderer(this.viewport, config.palette);
      this.world = new SkyWorld();
      this.player = new Player();
      this.player.respawn(this.world.platforms, this.viewport.height, 0);
      this.astrolabe = new AstrolabeWinch();
      this.tether = new TetherSystem();
      this.tutorial = new TutorialSystem();
      this.wind = new WindSystem(this.viewport.width, this.viewport.height);
      this.audio = new AudioSystem();
      this.wasSnapped = false;

      this.running = false;
      this.rafId = null;
      this.lastTimestamp = null;

      this.keys = new Set();

      this.state = {
        mode: "MENU", // MENU | LEVEL_SELECT | PLAYING | PAUSED | VICTORY | GAME_OVER
        paused: false,
        showDebug: config.showDebugByDefault,
        elapsed: 0,
        cameraX: 0,
        pointerOffsetTarget: 0,
        pointerOffset: 0,
      };

      this.metrics = {
        dt: 0,
        rawDt: 0,
        fps: 60,
        fpsAccumulator: 0,
        fpsFrames: 0,
      };

      this._boundTick = (timestamp) => this.tick(timestamp);
      this._boundKeyDown = (e) => this._handleKeyDown(e);
      this._boundKeyUp = (e) => this._handleKeyUp(e);
      this._boundPointerMove = (e) => this._handlePointerMove(e);
      this._boundPointerDown = (e) => this._handlePointerDown(e);
      this._boundPointerUp = () => this._handlePointerUp();
      this._boundWheel = (e) => this._handleWheel(e);
      this._boundPointerLeave = () => {
        this.state.pointerOffsetTarget = 0;
        this.astrolabe.handlePointerUp();
      };
      this._boundVisibilityChange = () => {
        this.lastTimestamp = null;
      };

      this._bindEvents();
    }

    _bindEvents() {
      const canvas = this.viewport.canvas;
      window.addEventListener("keydown", this._boundKeyDown);
      window.addEventListener("keyup", this._boundKeyUp);
      document.addEventListener("visibilitychange", this._boundVisibilityChange);
      canvas.addEventListener("pointermove", this._boundPointerMove);
      canvas.addEventListener("pointerdown", this._boundPointerDown);
      canvas.addEventListener("wheel", this._boundWheel, { passive: false });
      window.addEventListener("pointerup", this._boundPointerUp);
      canvas.addEventListener("pointerleave", this._boundPointerLeave);
    }

    _syncStageEnvironment() {
      const nextPlatforms = this.astrolabe.stageIndex === 0
        ? this.world.starterPlatforms
        : this.world.advancedPlatforms;
      this.tether.snapCooldown = 0;
      this.tether.state = "IDLE";
      this.tether.release();
      if (this.world.platforms !== nextPlatforms) {
        this.world.platforms = nextPlatforms;
        this.player.respawn(this.world.platforms, this.viewport.height, this.state.elapsed);
      }
    }

    _startLevel(index) {
      this.astrolabe.loadStage(index);
      this._syncStageEnvironment();
      this.state.mode = "PLAYING";
      this.state.paused = false;
      this.lastTimestamp = null;
    }

    _handleKeyDown(event) {
      this.audio.unlock();
      const key = event.key.toLowerCase();
      this.keys.add(key);

      if (event.repeat) return;

      if (key === "v") {
        this.audio.toggleMute();
        return;
      }

      // Mode-specific global navigation
      if (this.state.mode === "MENU") {
        if (key === "enter" || key === " ") {
          event.preventDefault();
          this._startLevel(0);
        } else if (key === "l") {
          this.state.mode = "LEVEL_SELECT";
        }
        return;
      }

      if (this.state.mode === "LEVEL_SELECT") {
        if (key === "escape" || key === "m") {
          this.state.mode = "MENU";
        } else if (key === "1" || key === "2" || key === "3") {
          this._startLevel(Number(key) - 1);
        }
        return;
      }

      if (key === "m") {
        this.state.mode = "MENU";
        this.state.paused = false;
        return;
      }

      if (key === "p" || key === "escape") {
        event.preventDefault();
        this.togglePause();
        this.state.mode = this.state.paused ? "PAUSED" : "PLAYING";
      } else if (event.key === "F3") {
        event.preventDefault();
        this.state.showDebug = !this.state.showDebug;
      } else if (key === " " || key === "w" || key === "arrowup") {
        event.preventDefault();
        if (!this.state.paused && this.state.mode === "PLAYING") {
          this.player.queueJump();
        }
      } else if (key === "1" || key === "2" || key === "3") {
        this.astrolabe.selectRing(Number(key) - 1);
        this.audio.playClick(560);
      } else if (key === "r") {
        this.astrolabe.scramble();
        this._syncStageEnvironment();
        this.state.mode = "PLAYING";
        this.state.paused = false;
      } else if (key === "enter" && this.astrolabe.puzzleState !== "PLAYING") {
        event.preventDefault();
        this.astrolabe.scramble();
        this._syncStageEnvironment();
        this.state.mode = "PLAYING";
      } else if (key === "backspace" && this.astrolabe.puzzleState === "WIN") {
        event.preventDefault();
        this._startLevel(this.astrolabe.stageIndex);
      } else if (key === "f") {
        event.preventDefault();
        if (!this.state.paused && this.state.mode === "PLAYING") {
          this.tether.toggle(this.player, this.world.platforms, this.viewport.height, this.state.elapsed);
        }
      } else if (key === "t") {
        this.tutorial.toggle();
      } else if (key === "tab" || key === "n") {
        event.preventDefault();
        this.astrolabe.switchNode();
        this.audio.playClick(680);
      }
    }

    _handleWheel(event) {
      if (this.astrolabe.handleWheel(event.deltaY)) {
        event.preventDefault();
        return;
      }
      if (!this.tether.connected) return;
      event.preventDefault();
      this.tether.adjustLength(event.deltaY * 0.25);
    }

    _handleKeyUp(event) {
      const key = event.key.toLowerCase();
      this.keys.delete(key);
      if (key === " " || key === "w" || key === "arrowup") {
        this.player.releaseJump();
      }
    }

    _handlePointerDown(event) {
      this.audio.unlock();
      if (this.state.mode === "MENU") {
        this.audio.playClick(640);
        this._startLevel(0);
        return;
      }
      if (this.tether.state === "SNAPPED") return;
      const rect = this.viewport.canvas.getBoundingClientRect();
      this.astrolabe.handlePointerDown(event.clientX - rect.left, event.clientY - rect.top, this.viewport);
    }

    _handlePointerMove(event) {
      const rect = this.viewport.canvas.getBoundingClientRect();
      const px = event.clientX - rect.left;
      const py = event.clientY - rect.top;
      const draggingRing = this.astrolabe.handlePointerMove(px, py, this.viewport);
      if (!draggingRing) {
        const normX = px / Math.max(1, this.viewport.width) - 0.5;
        this.state.pointerOffsetTarget = normX * 140;
      }
    }

    _handlePointerUp() {
      this.astrolabe.handlePointerUp();
    }

    togglePause() {
      this.state.paused = !this.state.paused;
      this.lastTimestamp = null;
    }

    start() {
      if (this.running) return;
      this.running = true;
      this.lastTimestamp = null;
      this.rafId = window.requestAnimationFrame(this._boundTick);
    }

    stop() {
      this.running = false;
      if (this.rafId !== null) {
        window.cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      this.lastTimestamp = null;
    }

    tick(timestamp) {
      if (!this.running) return;

      if (this.lastTimestamp === null) {
        this.lastTimestamp = timestamp;
      }

      const rawDt = Math.max(0, (timestamp - this.lastTimestamp) / 1000);
      const dt = Math.min(rawDt, this.config.maxDeltaTime);
      this.lastTimestamp = timestamp;

      this.metrics.rawDt = rawDt;
      this.metrics.dt = dt;

      if (rawDt > 0) {
        this.metrics.fpsAccumulator += rawDt;
        this.metrics.fpsFrames += 1;
        if (this.metrics.fpsAccumulator >= 0.25) {
          this.metrics.fps = this.metrics.fpsFrames / this.metrics.fpsAccumulator;
          this.metrics.fpsAccumulator = 0;
          this.metrics.fpsFrames = 0;
        }
      }

      if (!this.state.paused && this.state.mode === "PLAYING") {
        this.update(dt);
      } else if (this.state.mode === "MENU" || this.state.mode === "LEVEL_SELECT") {
        this.state.elapsed += dt;
        this.state.cameraX += 14 * dt; // Gentle live backdrop drift on menus
      }

      this.render();
      this.rafId = window.requestAnimationFrame(this._boundTick);
    }

    update(dt) {
      this.state.elapsed += dt;

      let inputX = 0;
      if (this.keys.has("arrowleft") || this.keys.has("a")) inputX -= 1;
      if (this.keys.has("arrowright") || this.keys.has("d")) inputX += 1;

      this.player.update(dt, inputX, this.world.platforms, this.viewport.height, this.state.elapsed);

      let rotateDir = 0;
      if (this.tether.state !== "SNAPPED") {
        if (this.keys.has("q")) rotateDir -= 1;
        if (this.keys.has("e")) rotateDir += 1;
      }
      const fineControl = this.keys.has("shift");
      if (rotateDir !== 0) {
        this.tutorial.markRingRotated();
        this.audio.playRingTick();
      }
      const extraReady = this.wind.getLockedTokenCount() === this.wind.tokens.length &&
        this.tether.connected &&
        this.tether.state !== "SNAPPED";
      const prevMode = this.state.mode;
      this.astrolabe.update(dt, rotateDir, fineControl, extraReady);
      if (this.astrolabe.puzzleState === "WIN") {
        this.state.mode = "VICTORY";
        if (prevMode !== "VICTORY") this.audio.playVictory();
      } else if (this.astrolabe.puzzleState === "LOSE") {
        this.state.mode = "GAME_OVER";
      }

      let reelDir = 0;
      if (this.keys.has("z")) reelDir -= 1; // Shorten cable
      if (this.keys.has("x")) reelDir += 1; // Lengthen cable
      this.tether.update(dt, this.player, reelDir, this.world.platforms, this.viewport.height, this.state.elapsed);
      if (this.tether.state === "SNAPPED" && !this.wasSnapped) {
        this.audio.playCableSnap();
      }
      this.wasSnapped = this.tether.state === "SNAPPED";
      this.wind.update(dt, this.world.platforms, this.viewport.width, this.viewport.height, this.player);
      this.audio.updateWind(dt, this.wind.intensity);
      this.tutorial.update(this.player, this.tether, this.astrolabe);

      // Smoothly follow the player horizontally with the camera
      const targetCameraX = this.player.x + this.player.width * 0.5;
      const camLerp = 1 - Math.exp(-dt * 5.5);
      this.state.cameraX += (targetCameraX - this.state.cameraX) * camLerp;

      // Subtle pointer look-ahead parallax
      const lerp = 1 - Math.exp(-dt * 4);
      this.state.pointerOffset += (this.state.pointerOffsetTarget - this.state.pointerOffset) * lerp;
    }

    render() {
      const { renderer, world, state } = this;
      const effectiveCameraX = state.cameraX + state.pointerOffset;

      renderer.beginFrame();

      // Back-to-front layered parallax stack
      renderer.drawAtmosphere(state, effectiveCameraX);
      renderer.drawStars(world.stars, state.elapsed, effectiveCameraX);
      renderer.drawTriangulation(this.astrolabe, state.elapsed);
      renderer.drawTargetStars(this.astrolabe, state.elapsed);
      renderer.drawCloudLayer(
        world.farClouds,
        state.elapsed,
        effectiveCameraX,
        0.12,
        "rgba(232, 196, 168, 0.32)",
        "rgba(64, 72, 108, 0.38)",
        0.85
      );
      renderer.drawDistantSpires(world.distantSpires, effectiveCameraX);
      renderer.drawSkyWhales(world.skyWhales, state.elapsed, effectiveCameraX);
      renderer.drawCloudLayer(
        world.midClouds,
        state.elapsed,
        effectiveCameraX,
        0.26,
        "rgba(244, 206, 166, 0.42)",
        "rgba(48, 56, 88, 0.56)",
        0.92
      );
      renderer.drawPlatforms(world.platforms, state.elapsed, effectiveCameraX);
      renderer.drawWindAndTokens(this.wind, effectiveCameraX, state.elapsed, world.platforms);
      renderer.drawStarterGuide(state.elapsed, effectiveCameraX, this.astrolabe, this.tether);
      renderer.drawTether(this.tether, this.player, effectiveCameraX, state.elapsed, world.platforms);
      renderer.drawPlayer(this.player, effectiveCameraX, state.elapsed);
      renderer.drawMotes(world.motes, state.elapsed, effectiveCameraX);
      renderer.drawCloudLayer(
        world.nearWisps,
        state.elapsed,
        effectiveCameraX,
        1.08,
        "rgba(255, 224, 192, 0.16)",
        "rgba(32, 40, 68, 0.22)",
        0.65
      );
      if (state.mode === "MENU") {
        renderer.drawMainMenu(state.elapsed);
      } else if (state.mode === "LEVEL_SELECT") {
        renderer.drawLevelSelect(this.astrolabe);
      } else {
        renderer.tether = this.tether;
        renderer.wind = this.wind;
        renderer.drawAstrolabeWinch(this.astrolabe, state.elapsed);
        renderer.drawTetherMeter(this.tether, this.astrolabe);
        renderer.drawHudStatus(this.astrolabe, this.tether);
        renderer.drawTutorialPanel(this.tutorial);
        renderer.drawEndOverlay(this.astrolabe, state.elapsed);

        if (state.paused) {
          renderer.drawPausedBanner();
        }
      }

      if (state.showDebug) {
        renderer.drawDebugOverlay(this.metrics, state, this.player);
      }

      renderer.endFrame();
    }

    destroy() {
      this.stop();
      const canvas = this.viewport.canvas;
      window.removeEventListener("keydown", this._boundKeyDown);
      window.removeEventListener("keyup", this._boundKeyUp);
      document.removeEventListener("visibilitychange", this._boundVisibilityChange);
      canvas.removeEventListener("pointermove", this._boundPointerMove);
      canvas.removeEventListener("pointerdown", this._boundPointerDown);
      canvas.removeEventListener("wheel", this._boundWheel);
      window.removeEventListener("pointerup", this._boundPointerUp);
      canvas.removeEventListener("pointerleave", this._boundPointerLeave);
      this.viewport.destroy();
    }
  }

  function bootstrap() {
    const canvas = document.getElementById("game-canvas");
    const container = document.getElementById("game-shell");

    if (!canvas) {
      console.error("Failed to initialize game: #game-canvas element not found.");
      return;
    }

    const engine = new GameEngine(canvas, container, CONFIG);
    window.__game = engine;
    engine.start();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootstrap, { once: true });
  } else {
    bootstrap();
  }
})();
