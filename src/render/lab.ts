/** Dev-only bench for the renderer and the audio engine. Not part of the production build. */
import { buildAtlas } from './art/atlas';

const q = new URLSearchParams(location.search);
const page = q.get('page') ?? 'board';

if (page === 'atlas') {
  const t = performance.now();
  const atlas = buildAtlas(1);
  document.title = `atlas ${(performance.now() - t).toFixed(0)}ms ${atlas.albedo.width}x${atlas.albedo.height}`;
  const c = q.get('emissive') ? atlas.emissive : atlas.albedo;
  c.style.background = q.get('bg') ?? '#4a4a55';
  document.body.append(c);
  document.body.style.overflow = 'auto';
}
(window as unknown as { labReady: boolean }).labReady = true;
