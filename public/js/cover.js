import { makeScene } from './scene.js';
const c = document.querySelector('#island');
try {
  makeScene(c, {
    overview: true,
    low: true,
    reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
  });
} catch {
  c.parentElement.classList.add('offlinePreview');
  c.setAttribute('aria-label', '此瀏覽器無法預覽 3D 場景');
}
