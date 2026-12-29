(() => {
  "use strict";

  const CONFIG = {
    maxDeltaTime: 0.05, // Clamp dt to 50ms to guard against tab switches / frame spikes
    maxDpr: 2, // Cap pixel ratio for crisp rendering without excessive GPU fill cost
    gridSpacing: 64,
    showDebugByDefault: true,
    palette: {
      bgCenter: "#0f192d",
      bgEdge: "#060911",
      gridMajor: "rgba(148, 179, 219, 0.09)",
      gridMinor: "rgba(148, 179, 219, 0.04)",
      axis: "rgba(229, 185, 111, 0.16)",
      gold: "#e5b96f",
      goldSoft: "rgba(229, 185, 111, 0.38)",
      cyan: "#6fd4e5",
      cyanSoft: "rgba(111, 212, 229, 0.25)",
      text: "#e6edf7",
      textMuted: "rgba(180, 198, 224, 0.78)",
      panelBg: "rgba(7, 11, 20, 0.72)",
      panelBorder: "rgba(229, 185, 111, 0.28)",
    },
  };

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

      // Scale drawing coordinates to CSS pixels while keeping crisp HiDPI backing resolution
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
   * Basic 2D rendering system with background, coordinate grid, primitive helpers,
   * placeholder scene calibration visual, and debug overlay.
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

    clear() {
      const { ctx, viewport, palette } = this;
      const radius = Math.max(viewport.width, viewport.height) * 0.7;
      const gradient = ctx.createRadialGradient(
        viewport.centerX,
        viewport.centerY,
        radius * 0.05,
        viewport.centerX,
        viewport.centerY,
        radius
      );
      gradient.addColorStop(0, palette.bgCenter);
      gradient.addColorStop(1, palette.bgEdge);

      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, viewport.width, viewport.height);
    }

    drawGrid(spacing = CONFIG.gridSpacing) {
      const { ctx, viewport, palette } = this;
      const { width, height, centerX, centerY } = viewport;

      ctx.save();
      ctx.lineWidth = 1;

      const offsetX = centerX % spacing;
      const offsetY = centerY % spacing;

      ctx.beginPath();
      for (let x = offsetX; x <= width; x += spacing) {
        const px = Math.round(x) + 0.5;
        ctx.moveTo(px, 0);
        ctx.lineTo(px, height);
      }
      for (let y = offsetY; y <= height; y += spacing) {
        const py = Math.round(y) + 0.5;
        ctx.moveTo(0, py);
        ctx.lineTo(width, py);
      }
      ctx.strokeStyle = palette.gridMinor;
      ctx.stroke();

      // Primary center crosshair axes
      ctx.beginPath();
      ctx.moveTo(Math.round(centerX) + 0.5, 0);
      ctx.lineTo(Math.round(centerX) + 0.5, height);
      ctx.moveTo(0, Math.round(centerY) + 0.5);
      ctx.lineTo(width, Math.round(centerY) + 0.5);
      ctx.strokeStyle = palette.axis;
      ctx.stroke();

      ctx.restore();
    }

    drawRing(x, y, radius, color, lineWidth = 1.5, dash = []) {
      const { ctx } = this;
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      if (dash.length > 0) {
        ctx.setLineDash(dash);
      }
      ctx.stroke();
      ctx.restore();
    }

    drawCircle(x, y, radius, color) {
      const { ctx } = this;
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.restore();
    }

    drawLine(x1, y1, x2, y2, color, lineWidth = 1) {
      const { ctx } = this;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.stroke();
      ctx.restore();
    }

    /**
     * Minimal animated astrolabe calibration scene that validates
     * delta time smoothness, responsive scaling, and pointer coordinates.
     */
    drawCalibrationAstrolabe(state) {
      const { ctx, viewport, palette } = this;
      const { centerX, centerY, minDim } = viewport;
      const baseRadius = Math.max(70, Math.min(minDim * 0.28, 220));
      const pulse = 1 + Math.sin(state.elapsed * 1.6) * 0.015;

      // Outer static & rotating reference rings
      this.drawRing(centerX, centerY, baseRadius * 1.12, palette.gridMajor, 1);
      this.drawRing(centerX, centerY, baseRadius, palette.goldSoft, 1.5);
      this.drawRing(centerX, centerY, baseRadius * 0.68, palette.cyanSoft, 1, [6, 8]);
      this.drawRing(centerX, centerY, baseRadius * 0.28 * pulse, palette.goldSoft, 1.25);

      // Degree tick marks on outer ring
      ctx.save();
      ctx.translate(centerX, centerY);
      ctx.rotate(state.outerAngle);
      ctx.strokeStyle = palette.goldSoft;
      ctx.beginPath();
      const ticks = 36;
      for (let i = 0; i < ticks; i += 1) {
        const angle = (i / ticks) * Math.PI * 2;
        const isMajor = i % 3 === 0;
        const inner = baseRadius - (isMajor ? 10 : 5);
        const outer = baseRadius + (isMajor ? 4 : 0);
        ctx.moveTo(Math.cos(angle) * inner, Math.sin(angle) * inner);
        ctx.lineTo(Math.cos(angle) * outer, Math.sin(angle) * outer);
      }
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Orbiting beacon on outer ring
      const orbX = Math.cos(-Math.PI * 0.5) * baseRadius;
      const orbY = Math.sin(-Math.PI * 0.5) * baseRadius;
      this.drawCircle(orbX, orbY, 4.5, palette.gold);
      ctx.restore();

      // Counter-rotating inner pointer ring
      ctx.save();
      ctx.translate(centerX, centerY);
      ctx.rotate(state.innerAngle);
      this.drawLine(0, -baseRadius * 0.68, 0, -baseRadius * 0.42, palette.cyan, 1.5);
      this.drawLine(0, baseRadius * 0.68, 0, baseRadius * 0.42, palette.cyanSoft, 1.5);
      this.drawCircle(0, -baseRadius * 0.68, 3, palette.cyan);
      ctx.restore();

      // Pointer aim vector & reticle
      if (state.pointer.active) {
        const dx = state.pointer.x - centerX;
        const dy = state.pointer.y - centerY;
        const dist = Math.hypot(dx, dy);
        if (dist > 8) {
          this.drawLine(centerX, centerY, state.pointer.x, state.pointer.y, "rgba(111, 212, 229, 0.22)", 1);
          this.drawRing(state.pointer.x, state.pointer.y, 10, palette.cyanSoft, 1);
          this.drawCircle(state.pointer.x, state.pointer.y, 2, palette.cyan);
        }
      }

      // Center pivot node
      this.drawCircle(centerX, centerY, 4, palette.gold);
      this.drawRing(centerX, centerY, 9, palette.goldSoft, 1);
    }

    drawEntities(entities) {
      for (let i = 0; i < entities.length; i += 1) {
        const entity = entities[i];
        if (typeof entity.render === "function") {
          entity.render(this, this.ctx, this.viewport);
        }
      }
    }

    drawDebugOverlay(metrics, state) {
      const { ctx, viewport, palette } = this;
      const lines = [
        `STATUS  : ${state.paused ? "PAUSED" : "RUNNING"}`,
        `FPS     : ${metrics.fps.toFixed(1)}`,
        `DT      : ${(metrics.dt * 1000).toFixed(2)} ms (raw ${(metrics.rawDt * 1000).toFixed(2)} ms)`,
        `ELAPSED : ${state.elapsed.toFixed(2)} s`,
        `VIEW    : ${viewport.width} x ${viewport.height} CSS px`,
        `BACKING : ${viewport.pixelWidth} x ${viewport.pixelHeight} px (DPR ${viewport.dpr.toFixed(2)})`,
        `POINTER : ${state.pointer.active ? `${Math.round(state.pointer.x)}, ${Math.round(state.pointer.y)}` : "—"}`,
        `RESIZES : ${viewport.resizeCount}`,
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

      ctx.fillStyle = palette.text;
      for (let i = 0; i < lines.length; i += 1) {
        ctx.fillStyle = i === 0 ? palette.gold : palette.textMuted;
        ctx.fillText(lines[i], x + paddingX, y + paddingY + i * lineHeight);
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
      ctx.fillText("Press Space or P to resume", viewport.centerX, viewport.centerY + 14);
      ctx.restore();
    }
  }

  /**
   * Core game engine orchestrating the requestAnimationFrame loop,
   * clamped delta time, input state, entity lifecycle, and rendering pipeline.
   */
  class GameEngine {
    constructor(canvas, container, config = CONFIG) {
      this.config = config;
      this.viewport = new CanvasViewport(canvas, container, { maxDpr: config.maxDpr });
      this.renderer = new Renderer(this.viewport, config.palette);

      this.entities = [];
      this.running = false;
      this.rafId = null;
      this.lastTimestamp = null;

      this.state = {
        paused: false,
        showDebug: config.showDebugByDefault,
        elapsed: 0,
        outerAngle: 0,
        innerAngle: 0,
        pointer: { x: this.viewport.centerX, y: this.viewport.centerY, down: false, active: false },
      };

      this.metrics = {
        dt: 0,
        rawDt: 0,
        fps: 60,
        frameCount: 0,
        fpsAccumulator: 0,
        fpsFrames: 0,
      };

      this._boundTick = (timestamp) => this.tick(timestamp);
      this._boundKeyDown = (e) => this._handleKeyDown(e);
      this._boundPointerMove = (e) => this._handlePointerMove(e);
      this._boundPointerDown = (e) => this._handlePointerDown(e);
      this._boundPointerUp = () => {
        this.state.pointer.down = false;
      };
      this._boundPointerLeave = () => {
        this.state.pointer.active = false;
        this.state.pointer.down = false;
      };
      this._boundVisibilityChange = () => {
        // Reset timestamp on tab return so the next frame starts with a clean dt
        this.lastTimestamp = null;
      };

      this._bindEvents();
    }

    _bindEvents() {
      const canvas = this.viewport.canvas;
      window.addEventListener("keydown", this._boundKeyDown);
      document.addEventListener("visibilitychange", this._boundVisibilityChange);
      canvas.addEventListener("pointermove", this._boundPointerMove);
      canvas.addEventListener("pointerdown", this._boundPointerDown);
      window.addEventListener("pointerup", this._boundPointerUp);
      canvas.addEventListener("pointerleave", this._boundPointerLeave);
    }

    _handleKeyDown(event) {
      if (event.repeat) return;

      const key = event.key.toLowerCase();
      if (key === " " || key === "p") {
        event.preventDefault();
        this.togglePause();
      } else if (key === "d" || event.key === "F3") {
        event.preventDefault();
        this.state.showDebug = !this.state.showDebug;
      }
    }

    _updatePointerCoords(event) {
      const rect = this.viewport.canvas.getBoundingClientRect();
      this.state.pointer.x = event.clientX - rect.left;
      this.state.pointer.y = event.clientY - rect.top;
      this.state.pointer.active = true;
    }

    _handlePointerMove(event) {
      this._updatePointerCoords(event);
    }

    _handlePointerDown(event) {
      this._updatePointerCoords(event);
      this.state.pointer.down = true;
    }

    addEntity(entity) {
      this.entities.push(entity);
      return entity;
    }

    removeEntity(entity) {
      const index = this.entities.indexOf(entity);
      if (index !== -1) {
        this.entities.splice(index, 1);
      }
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
      this.metrics.frameCount += 1;

      if (rawDt > 0) {
        this.metrics.fpsAccumulator += rawDt;
        this.metrics.fpsFrames += 1;
        if (this.metrics.fpsAccumulator >= 0.25) {
          this.metrics.fps = this.metrics.fpsFrames / this.metrics.fpsAccumulator;
          this.metrics.fpsAccumulator = 0;
          this.metrics.fpsFrames = 0;
        }
      }

      if (!this.state.paused) {
        this.update(dt);
      }

      this.render();
      this.rafId = window.requestAnimationFrame(this._boundTick);
    }

    update(dt) {
      this.state.elapsed += dt;
      this.state.outerAngle = (this.state.outerAngle + dt * 0.22) % (Math.PI * 2);
      this.state.innerAngle = (this.state.innerAngle - dt * 0.55) % (Math.PI * 2);

      for (let i = 0; i < this.entities.length; i += 1) {
        const entity = this.entities[i];
        if (typeof entity.update === "function") {
          entity.update(dt, this.viewport, this.state);
        }
      }
    }

    render() {
      const { renderer } = this;
      renderer.beginFrame();
      renderer.clear();
      renderer.drawGrid(this.config.gridSpacing);
      renderer.drawCalibrationAstrolabe(this.state);
      renderer.drawEntities(this.entities);

      if (this.state.paused) {
        renderer.drawPausedBanner();
      }

      if (this.state.showDebug) {
        renderer.drawDebugOverlay(this.metrics, this.state);
      }

      renderer.endFrame();
    }

    destroy() {
      this.stop();
      const canvas = this.viewport.canvas;
      window.removeEventListener("keydown", this._boundKeyDown);
      document.removeEventListener("visibilitychange", this._boundVisibilityChange);
      canvas.removeEventListener("pointermove", this._boundPointerMove);
      canvas.removeEventListener("pointerdown", this._boundPointerDown);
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
