import { WORLD_H, WORLD_W } from '../sim/constants';

export const MIN_ZOOM = 0.25;
export const MAX_ZOOM = 2.0;
export const DEFAULT_ZOOM = 1.0;

export interface Vec2 {
  x: number;
  y: number;
}

export interface CameraUniformParams {
  camX: number;
  camY: number;
  zoom: number;
  viewW: number;
  viewH: number;
}

export interface CameraBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export class Camera {
  x: number = WORLD_W * 0.5;
  y: number = WORLD_H * 0.5;
  zoom: number = DEFAULT_ZOOM;

  viewportW = 1280;
  viewportH = 720;

  shakeIntensity = 0;
  reduceMotion = false;

  // Smooth inertia pan velocity (world px/sec)
  private velX = 0;
  private velY = 0;
  private panInputX = 0;
  private panInputY = 0;

  // Smooth cursor-anchored zoom
  private targetZoom: number = DEFAULT_ZOOM;
  private hasZoomAnchor = false;
  private zoomAnchorScreenX = 0;
  private zoomAnchorScreenY = 0;
  private zoomAnchorWorldX = 0;
  private zoomAnchorWorldY = 0;

  // Smooth cinematic focus / pull-back target
  private hasCinematic = false;
  private cinematicX = WORLD_W * 0.5;
  private cinematicY = WORLD_H * 0.5;
  private cinematicZoom = DEFAULT_ZOOM;
  private cinematicSpeed = 3.2;

  // Impulse offset (e.g. subtle camera push on wave release)
  private impulseX = 0;
  private impulseY = 0;

  // Shake state
  private shakeTime = 0;
  private shakeOffsetX = 0;
  private shakeOffsetY = 0;

  // Preallocated outputs to avoid per-frame GC allocations
  private readonly viewProj = new Float32Array(9);
  private readonly uniformParams: CameraUniformParams = {
    camX: WORLD_W * 0.5,
    camY: WORLD_H * 0.5,
    zoom: DEFAULT_ZOOM,
    viewW: 1280,
    viewH: 720,
  };
  private readonly visibleBounds: CameraBounds = {
    minX: 0,
    minY: 0,
    maxX: WORLD_W,
    maxY: WORLD_H,
  };

  constructor(viewportW = 1280, viewportH = 720) {
    this.viewportW = Math.max(1, viewportW);
    this.viewportH = Math.max(1, viewportH);
    this.rebuildMatrices();
  }

  setViewport(width: number, height: number): void {
    this.viewportW = Math.max(1, width);
    this.viewportH = Math.max(1, height);
    this.clampToWorld();
    this.rebuildMatrices();
  }

  /** Continuous directional pan input in [-1..1] (WASD / arrows / screen-edge). */
  setPanInput(ix: number, iy: number): void {
    this.panInputX = clamp(ix, -1, 1);
    this.panInputY = clamp(iy, -1, 1);
    if (ix !== 0 || iy !== 0) {
      this.hasCinematic = false;
      this.hasZoomAnchor = false;
    }
  }

  /** Add inertial pan delta in screen CSS pixels (e.g. middle-mouse drag). */
  panByScreen(dxScreen: number, dyScreen: number): void {
    const invZoom = 1 / this.zoom;
    this.x -= dxScreen * invZoom;
    this.y -= dyScreen * invZoom;
    this.velX = 0;
    this.velY = 0;
    this.hasCinematic = false;
    this.hasZoomAnchor = false;
    this.clampToWorld();
    this.rebuildMatrices();
  }

  /** Apply an inertial world-space velocity kick (px/s). */
  addPanVelocity(vx: number, vy: number): void {
    this.velX += vx;
    this.velY += vy;
    this.hasCinematic = false;
    this.hasZoomAnchor = false;
  }

  /** Cursor-anchored wheel zoom. Positive wheelDeltaY zooms out; negative zooms in. */
  zoomByWheel(wheelDeltaY: number, screenX: number, screenY: number): void {
    const clampedDelta = clamp(wheelDeltaY, -240, 240);
    const factor = Math.exp(-clampedDelta * 0.0014);
    this.zoomAtScreen(factor, screenX, screenY);
  }

  /** Cursor-anchored multiplicative zoom around a screen coordinate. */
  zoomAtScreen(factor: number, screenX: number, screenY: number): void {
    this.hasCinematic = false;
    const prevTarget = this.targetZoom;
    this.targetZoom = clamp(prevTarget * factor, MIN_ZOOM, MAX_ZOOM);

    // Record the exact world point currently under the cursor
    this.zoomAnchorScreenX = screenX;
    this.zoomAnchorScreenY = screenY;
    this.zoomAnchorWorldX = this.x + (screenX - this.viewportW * 0.5) / this.zoom;
    this.zoomAnchorWorldY = this.y + (screenY - this.viewportH * 0.5) / this.zoom;
    this.hasZoomAnchor = true;
  }

  /** Immediately or smoothly focus camera on world coordinates. */
  focusOn(wx: number, wy: number, zoom?: number, immediate = false): void {
    const targetZ = zoom !== undefined ? clamp(zoom, MIN_ZOOM, MAX_ZOOM) : this.targetZoom;
    this.velX = 0;
    this.velY = 0;
    this.hasZoomAnchor = false;

    if (immediate) {
      this.hasCinematic = false;
      this.x = wx;
      this.y = wy;
      this.zoom = targetZ;
      this.targetZoom = targetZ;
      this.clampToWorld();
      this.rebuildMatrices();
    } else {
      this.setCinematicTarget(wx, wy, targetZ, 7.5);
    }
  }

  /** Smooth cinematic glide used for Landing descent & Silence planet pull-back. */
  setCinematicTarget(wx: number, wy: number, zoom: number, speed = 2.6): void {
    this.hasCinematic = true;
    this.hasZoomAnchor = false;
    this.velX = 0;
    this.velY = 0;
    this.cinematicZoom = clamp(zoom, MIN_ZOOM, MAX_ZOOM);
    this.targetZoom = this.cinematicZoom;
    // Clamp cinematic target to the same bounds clampToWorld() uses so it always converges
    const halfW = (this.viewportW * 0.5) / this.cinematicZoom;
    const halfH = (this.viewportH * 0.5) / this.cinematicZoom;
    const margin = 96;
    const minX = halfW - margin;
    const maxX = WORLD_W - halfW + margin;
    const minY = halfH - margin;
    const maxY = WORLD_H - halfH + margin;
    this.cinematicX = minX >= maxX ? WORLD_W * 0.5 : clamp(wx, minX, maxX);
    this.cinematicY = minY >= maxY ? WORLD_H * 0.5 : clamp(wy, minY, maxY);
    this.cinematicSpeed = Math.max(0.5, speed);
  }

  clearCinematicTarget(): void {
    this.hasCinematic = false;
  }

  addShake(amount: number): void {
    if (this.reduceMotion || amount <= 0) return;
    this.shakeIntensity = Math.min(28, Math.max(this.shakeIntensity, amount) + amount * 0.35);
  }

  /** Slight directional camera nudge (e.g. wave release push). */
  addImpulse(dxWorld: number, dyWorld: number): void {
    if (this.reduceMotion) return;
    this.impulseX = clamp(this.impulseX + dxWorld, -40, 40);
    this.impulseY = clamp(this.impulseY + dyWorld, -40, 40);
  }

  screenToWorld(sx: number, sy: number, out?: Vec2): Vec2 {
    const wx = this.x + (sx - this.viewportW * 0.5) / this.zoom;
    const wy = this.y + (sy - this.viewportH * 0.5) / this.zoom;
    if (out) {
      out.x = wx;
      out.y = wy;
      return out;
    }
    return { x: wx, y: wy };
  }

  worldToScreen(wx: number, wy: number, out?: Vec2): Vec2 {
    const sx = (wx - this.x) * this.zoom + this.viewportW * 0.5;
    const sy = (wy - this.y) * this.zoom + this.viewportH * 0.5;
    if (out) {
      out.x = sx;
      out.y = sy;
      return out;
    }
    return { x: sx, y: sy };
  }

  clampToWorld(): void {
    const halfViewW = (this.viewportW * 0.5) / this.zoom;
    const halfViewH = (this.viewportH * 0.5) / this.zoom;

    // Allow subtle margin so HUD bars never obscure map edges; center map when zoomed past full extent
    const margin = 96;
    const minX = halfViewW - margin;
    const maxX = WORLD_W - halfViewW + margin;
    if (minX >= maxX) {
      this.x = WORLD_W * 0.5;
    } else {
      this.x = clamp(this.x, minX, maxX);
    }

    const minY = halfViewH - margin;
    const maxY = WORLD_H - halfViewH + margin;
    if (minY >= maxY) {
      this.y = WORLD_H * 0.5;
    } else {
      this.y = clamp(this.y, minY, maxY);
    }
  }

  update(dt: number): void {
    const safeDt = clamp(dt, 0, 0.1);

    if (this.hasCinematic) {
      const t = 1 - Math.exp(-this.cinematicSpeed * safeDt);
      this.x += (this.cinematicX - this.x) * t;
      this.y += (this.cinematicY - this.y) * t;
      this.zoom += (this.cinematicZoom - this.zoom) * t;
      this.targetZoom = this.cinematicZoom;

      if (
        Math.abs(this.cinematicX - this.x) < 0.5 &&
        Math.abs(this.cinematicY - this.y) < 0.5 &&
        Math.abs(this.cinematicZoom - this.zoom) < 0.001
      ) {
        this.x = this.cinematicX;
        this.y = this.cinematicY;
        this.zoom = this.cinematicZoom;
        this.hasCinematic = false;
      }
    } else {
      // Smooth cursor-anchored zoom
      if (Math.abs(this.targetZoom - this.zoom) > 1e-4) {
        const zt = 1 - Math.exp(-16 * safeDt);
        this.zoom += (this.targetZoom - this.zoom) * zt;
        if (this.hasZoomAnchor) {
          this.x = this.zoomAnchorWorldX - (this.zoomAnchorScreenX - this.viewportW * 0.5) / this.zoom;
          this.y = this.zoomAnchorWorldY - (this.zoomAnchorScreenY - this.viewportH * 0.5) / this.zoom;
        }
      } else {
        this.zoom = this.targetZoom;
        this.hasZoomAnchor = false;
      }

      // Smooth inertia pan (scales with inverse zoom so panning feels uniform at every zoom)
      const basePanSpeed = 760 / Math.max(0.35, this.zoom);
      let ix = this.panInputX;
      let iy = this.panInputY;
      const lenSq = ix * ix + iy * iy;
      if (lenSq > 1) {
        const inv = 1 / Math.sqrt(lenSq);
        ix *= inv;
        iy *= inv;
      }

      const targetVx = ix * basePanSpeed;
      const targetVy = iy * basePanSpeed;
      const accel = lenSq > 0.001 ? 14 : 11;
      const pt = 1 - Math.exp(-accel * safeDt);
      this.velX += (targetVx - this.velX) * pt;
      this.velY += (targetVy - this.velY) * pt;

      if (Math.abs(this.velX) < 0.5 && ix === 0) this.velX = 0;
      if (Math.abs(this.velY) < 0.5 && iy === 0) this.velY = 0;

      this.x += this.velX * safeDt;
      this.y += this.velY * safeDt;
    }

    // Decay release impulse
    const impDecay = Math.exp(-9 * safeDt);
    this.impulseX *= impDecay;
    this.impulseY *= impDecay;
    if (Math.abs(this.impulseX) < 0.05) this.impulseX = 0;
    if (Math.abs(this.impulseY) < 0.05) this.impulseY = 0;

    // Update shake
    if (this.reduceMotion) {
      this.shakeIntensity = 0;
      this.shakeOffsetX = 0;
      this.shakeOffsetY = 0;
    } else if (this.shakeIntensity > 0.05) {
      this.shakeTime += safeDt;
      const amp = this.shakeIntensity / Math.max(0.5, this.zoom);
      this.shakeOffsetX =
        (Math.sin(this.shakeTime * 53.1) * 0.65 + Math.cos(this.shakeTime * 97.3) * 0.35) * amp;
      this.shakeOffsetY =
        (Math.cos(this.shakeTime * 61.7) * 0.65 + Math.sin(this.shakeTime * 89.9) * 0.35) * amp;
      this.shakeIntensity *= Math.exp(-7.5 * safeDt);
    } else {
      this.shakeIntensity = 0;
      this.shakeOffsetX = 0;
      this.shakeOffsetY = 0;
    }

    this.clampToWorld();
    this.rebuildMatrices();
  }

  private rebuildMatrices(): void {
    const camX = this.x + this.shakeOffsetX + this.impulseX;
    const camY = this.y + this.shakeOffsetY + this.impulseY;
    const zoom = this.zoom;
    const viewW = this.viewportW;
    const viewH = this.viewportH;

    this.uniformParams.camX = camX;
    this.uniformParams.camY = camY;
    this.uniformParams.zoom = zoom;
    this.uniformParams.viewW = viewW;
    this.uniformParams.viewH = viewH;

    // Column-major 3x3 orthographic world -> WebGL NDC matrix
    const sx = (2 * zoom) / viewW;
    const sy = (-2 * zoom) / viewH;
    const tx = -camX * sx;
    const ty = -camY * sy;

    const m = this.viewProj;
    m[0] = sx;
    m[1] = 0;
    m[2] = 0;
    m[3] = 0;
    m[4] = sy;
    m[5] = 0;
    m[6] = tx;
    m[7] = ty;
    m[8] = 1;

    const halfW = (viewW * 0.5) / zoom;
    const halfH = (viewH * 0.5) / zoom;
    this.visibleBounds.minX = camX - halfW;
    this.visibleBounds.maxX = camX + halfW;
    this.visibleBounds.minY = camY - halfH;
    this.visibleBounds.maxY = camY + halfH;
  }

  /** Reusable column-major 3x3 world-to-NDC matrix (do not mutate). */
  getViewProjectionMatrix(): Float32Array {
    return this.viewProj;
  }

  /** Reusable uniform parameter block (camX, camY, zoom, viewW, viewH) including shake. */
  getUniformParams(): CameraUniformParams {
    return this.uniformParams;
  }

  /** Reusable visible world-space AABB for fast frustum culling. */
  getVisibleBounds(): CameraBounds {
    return this.visibleBounds;
  }
}
