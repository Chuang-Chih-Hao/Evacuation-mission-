import { makeCpuScene } from './cpu-scene.js';

const presets = {
  cpu: '最低（僅需 CPU）',
  low: '省電 3D',
  standard: '標準 3D',
};
export function readQuality(role) {
  const saved = localStorage.getItem('evac.quality.' + role);
  return Object.hasOwn(presets, saved) ? saved : 'cpu';
}
export function saveQuality(role, preset) {
  if (Object.hasOwn(presets, preset))
    localStorage.setItem('evac.quality.' + role, preset);
}
export function qualitySelect(role) {
  const current = readQuality(role);
  return (
    '<label>畫質<select data-quality>' +
    Object.entries(presets)
      .map(
        ([key, name]) =>
          '<option value="' +
          key +
          '"' +
          (current === key ? ' selected' : '') +
          '>' +
          name +
          '</option>',
      )
      .join('') +
    '</select></label>'
  );
}

// Each renderer needs its own canvas context type. Keep the current scene running
// while loading WebGL and carry its camera, player and destination into the new view.
export function createDisplay(
  canvas,
  { role, motion, reduced = false, onFallback },
) {
  let scene,
    latest,
    requested,
    revision = 0;
  function recover() {
    saveQuality(role, 'cpu');
    change('cpu');
    onFallback?.();
  }
  function lost(event) {
    event.preventDefault();
    recover();
  }
  async function change(preset) {
    requested = preset;
    const revisionAtStart = ++revision;
    try {
      const make =
        preset === 'cpu'
          ? makeCpuScene
          : (await import('./scene.js')).makeScene;
      if (revisionAtStart !== revision) return;
      const next = canvas.cloneNode(false);
      const fresh = make(next, {
        low: preset === 'low',
        reduced,
        motion,
        pose: scene?.pose,
      });
      if (latest) fresh.set(...latest);
      canvas.removeEventListener('webglcontextlost', lost);
      canvas.replaceWith(next);
      scene?.destroy();
      canvas = next;
      scene = fresh;
      canvas.dataset.renderer = preset;
      if (preset !== 'cpu') canvas.addEventListener('webglcontextlost', lost);
    } catch (error) {
      if (revisionAtStart !== revision) return;
      if (preset !== 'cpu') recover();
      else throw error;
    }
  }
  change(readQuality(role));
  return {
    get yaw() {
      return scene?.yaw ?? 0.45;
    },
    set(...args) {
      latest = args;
      scene?.set(...args);
    },
    drag(dx, dy) {
      scene?.drag(dx, dy);
    },
    quality(preset, quiet = reduced) {
      reduced = quiet;
      if (preset !== requested) change(preset);
      else scene?.quality(preset === 'low', reduced);
    },
    destroy() {
      revision++;
      canvas.removeEventListener('webglcontextlost', lost);
      scene?.destroy();
    },
  };
}
