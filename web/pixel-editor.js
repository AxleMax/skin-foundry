import { getUV, validatePixels } from './skin-engine.js';

const SIZE = 64;
const PIXELS = SIZE * SIZE;
const PARTS = ['head', 'body', 'right_arm', 'left_arm', 'right_leg', 'left_leg'];

function checkParts(parts, name) {
  if (!Array.isArray(parts)) throw new TypeError(`${name} must be an array of part names.`);
  const seen = new Set();
  for (const part of parts) {
    if (!PARTS.includes(part)) throw new RangeError(`${name} contains an unknown part.`);
    if (seen.has(part)) throw new RangeError(`${name} contains a duplicate part: ${part}.`);
    seen.add(part);
  }
  return seen;
}

function editRegions({ model, parts, lockedParts = [], preserveOuter = true }) {
  // Unlike getUV's optional default, every editor operation requires a model.
  if (typeof model !== 'string') throw new TypeError('Model must be alex or steve.');
  const uv = getUV(model);
  const selected = checkParts(parts, 'parts');
  const locked = checkParts(lockedParts, 'lockedParts');
  if (typeof preserveOuter !== 'boolean') throw new TypeError('preserveOuter must be a boolean.');

  const allowed = new Uint8Array(PIXELS);
  const outer = new Uint8Array(PIXELS);
  const head = new Uint8Array(PIXELS);
  for (const part of PARTS) {
    for (const layer of ['base', 'outer']) {
      const eligible = selected.has(part) && !locked.has(part)
        && (layer === 'base' || !preserveOuter);
      for (const [x, y, width, height] of Object.values(uv[part][layer].faces)) {
        for (let row = y; row < y + height; row++) {
          const start = row * SIZE + x;
          const end = start + width;
          if (eligible) allowed.fill(1, start, end);
          if (layer === 'outer') outer.fill(1, start, end);
          if (part === 'head') head.fill(1, start, end);
        }
      }
    }
  }
  return { allowed, outer, head };
}

function checkPixels(data, model, name) {
  const validation = validatePixels(data, SIZE, SIZE, model);
  if (!validation.ok) throw new TypeError(`${name}: ${validation.errors.join(' ')}`);
}

function parseColor(value, name) {
  if (typeof value !== 'string' || value.length !== 7 || !/^#[0-9a-f]{6}$/i.test(value)) {
    throw new TypeError(`${name} must be a color in #RRGGBB format.`);
  }
  return [1, 3, 5].map(offset => Number.parseInt(value.slice(offset, offset + 2), 16));
}

function finishEdit(before, data, { allowed, outer, head }) {
  const report = {
    changedPixels: 0,
    protectedPixels: 0,
    protectedChanges: 0,
    outerChanges: 0,
    headChanges: 0,
    allowedPixels: 0,
  };
  for (let pixel = 0; pixel < PIXELS; pixel++) {
    if (allowed[pixel]) report.allowedPixels++;
    else report.protectedPixels++;
    const offset = pixel * 4;
    if (before[offset] === data[offset] && before[offset + 1] === data[offset + 1]
      && before[offset + 2] === data[offset + 2] && before[offset + 3] === data[offset + 3]) continue;
    report.changedPixels++;
    if (!allowed[pixel]) report.protectedChanges++;
    if (outer[pixel]) report.outerChanges++;
    if (head[pixel]) report.headChanges++;
  }
  return { data, report };
}

/** A fresh 64×64 mask: selected canonical texels only, with locks on both layers.
 * Models follow getUV's case-insensitive alex/steve names; parts are exact names.
 */
export function buildEditMask(options) {
  return editRegions(options).allowed;
}

/** Merge whole RGBA pixels into a fresh Uint8ClampedArray, never mutating inputs.
 * Both full atlases must validate, even when their invalid pixels would be protected.
 * Report counts refer to output changes; protectedPixels includes unused atlas space.
 */
export function applyPixelPatch({ before, candidate, model, parts, lockedParts = [], preserveOuter = true }) {
  const regions = editRegions({ model, parts, lockedParts, preserveOuter });
  checkPixels(before, model, 'before');
  checkPixels(candidate, model, 'candidate');
  const data = new Uint8ClampedArray(before);
  for (let pixel = 0; pixel < PIXELS; pixel++) {
    if (!regions.allowed[pixel]) continue;
    const offset = pixel * 4;
    for (let channel = 0; channel < 4; channel++) data[offset + channel] = candidate[offset + channel];
  }
  return finishEdit(before, data, regions);
}

/** Replace an exact RGB match only on allowed, painted texels, preserving alpha. */
export function recolorPixels({ before, model, parts, lockedParts = [], preserveOuter = true, from, to }) {
  const regions = editRegions({ model, parts, lockedParts, preserveOuter });
  checkPixels(before, model, 'before');
  const source = parseColor(from, 'from');
  const replacement = parseColor(to, 'to');
  const data = new Uint8ClampedArray(before);
  for (let pixel = 0; pixel < PIXELS; pixel++) {
    const offset = pixel * 4;
    if (!regions.allowed[pixel] || before[offset + 3] === 0) continue;
    if (before[offset] !== source[0] || before[offset + 1] !== source[1]
      || before[offset + 2] !== source[2]) continue;
    data.set(replacement, offset);
  }
  return finishEdit(before, data, regions);
}

/** Count allowed painted RGB colors (ignoring alpha magnitude), in uppercase hex.
 * Sort by descending pixel count, then ascending hex, independent of locale.
 */
export function extractColors({ data, model, parts, lockedParts = [], preserveOuter = true }) {
  const { allowed } = editRegions({ model, parts, lockedParts, preserveOuter });
  checkPixels(data, model, 'data');
  const counts = new Map();
  for (let pixel = 0; pixel < PIXELS; pixel++) {
    const offset = pixel * 4;
    if (!allowed[pixel] || data[offset + 3] === 0) continue;
    const color = (data[offset] << 16) | (data[offset + 1] << 8) | data[offset + 2];
    counts.set(color, (counts.get(color) ?? 0) + 1);
  }
  return [...counts].sort(([colorA, countA], [colorB, countB]) => countB - countA || colorA - colorB)
    .map(([color, count]) => ({ hex: `#${color.toString(16).padStart(6, '0').toUpperCase()}`, count }));
}
