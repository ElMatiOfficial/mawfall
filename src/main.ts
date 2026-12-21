import './styles.css';
import { DT } from './sim/constants';
import { SimWorld } from './sim/world';
import { GameRenderer } from './render/app';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const uiRoot = document.getElementById('ui-root') as HTMLDivElement;

const params = new URLSearchParams(window.location.search);
const seed = Number.parseInt(params.get('seed') ?? '1337', 10) || 1337;

const world = new SimWorld(seed);
world.initStressScene(seed, 10_000, 400);

const renderer = new GameRenderer(canvas);
renderer.onPlanetLoaded(world);
renderer.camera.focusOn(1600, 1280, 0.55);

const overlay = document.createElement('div');
overlay.className = 'f3-overlay';
uiRoot.appendChild(overlay);

const keys = new Set<string>();
window.addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (e.code === 'F3') {
    e.preventDefault();
    overlay.style.display = overlay.style.display === 'none' ? 'block' : 'none';
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    renderer.camera.zoomByWheel(e.deltaY, e.clientX, e.clientY);
  },
  { passive: false }
);

let lastTime = performance.now();
let accumulator = 0;
let fps = 60;

function frame(now: number): void {
  const dt = Math.min(0.1, (now - lastTime) / 1000);
  lastTime = now;
  if (dt > 0) fps = fps * 0.9 + (1 / dt) * 0.1;

  const panX = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
  const panY = (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) - (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0);
  renderer.camera.setPanInput(panX, panY);

  accumulator += dt;
  let steps = 0;
  while (accumulator >= DT && steps < 4) {
    world.step();
    accumulator -= DT;
    steps++;
  }

  renderer.render(world, accumulator / DT, dt);

  const t = world.getTelemetry();
  overlay.innerHTML = [
    `<b>MAWFALL M0 STRESS</b>`,
    `FPS: ${fps.toFixed(1)} | Sim: ${t.lastSimMs.toFixed(2)} ms | Render: ${renderer.lastRenderMs.toFixed(2)} ms`,
    `Hive: ${t.hiveCount.toLocaleString()} | Defenders: ${t.defUnitCount} | Structs: ${t.defStructCount}`,
    `Flow Cache: ${t.flowCacheHits} hits / ${t.flowCacheMisses} misses | Zoom: ${renderer.camera.zoom.toFixed(2)}x`,
  ].join('<br/>');

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
