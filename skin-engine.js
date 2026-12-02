/** Browser-only drawing, dependency-free UV/validation utilities (safe to import in Node).
 * Canonical coordinates match plugin/skills/minecraft-skin-artist/assets/uv_*_64.json.
 * Rectangles are [x, y, width, height], with exclusive ends; no face mirroring.
 */
const PARTS = ['head', 'body', 'right_arm', 'left_arm', 'right_leg', 'left_leg'];
const FACES = ['front', 'back', 'left', 'right', 'top', 'bottom'];
const ATLAS_SIZES = [64, 128, 256, 512, 1024];
const PALETTE_SIZE = 48;

/** Return a fresh canonical parts object, including dimensions, origins and faces. */
export function getUV(model = 'alex') {
  if (typeof model !== 'string' || !['alex', 'steve'].includes(model.toLowerCase())) {
    throw new RangeError('Model must be alex or steve.');
  }
  const arm = model.toLowerCase() === 'alex' ? 3 : 4;
  const definitions = [
    [[8, 8, 8], [0, 0], [32, 0]],
    [[8, 12, 4], [16, 16], [16, 32]],
    [[arm, 12, 4], [40, 16], [40, 32]],
    [[arm, 12, 4], [32, 48], [48, 48]],
    [[4, 12, 4], [0, 16], [0, 32]],
    [[4, 12, 4], [16, 48], [0, 48]],
  ];
  return Object.fromEntries(PARTS.map((name, i) => {
    const [dimensions, base, outer] = definitions[i];
    const [w, h, d] = dimensions;
    const layer = ([u, v]) => ({
      origin: [u, v],
      faces: {
        top: [u + d, v, w, d],
        bottom: [u + d + w, v, w, d],
        left: [u, v + d, d, h],
        front: [u + d, v + d, w, h],
        right: [u + d + w, v + d, d, h],
        back: [u + 2 * d + w, v + d, w, h],
      },
    });
    return [name, { dimensions, base: layer(base), outer: layer(outer) }];
  }));
}

function makeMask(parts, size) {
  const mask = new Uint8Array(size * size);
  const factor = size / 64;
  for (const part of Object.values(parts)) {
    for (const [layer, value] of [['base', 1], ['outer', 2]]) {
      for (const rect of Object.values(part[layer].faces)) {
        const [x, y, w, h] = rect.map(n => n * factor);
        for (let row = y; row < y + h; row++) {
          mask.fill(value, row * size + x, row * size + x + w);
        }
      }
    }
  }
  return mask;
}

/** Validate an RGBA byte array against the plugin's modern square atlas rules.
 * basePixels counts fully opaque base texels; outerPixels counts nontransparent
 * outer texels. Invalid dimensions/data/model return errors rather than throw.
 * Native atlas sizes are 64, 128, 256, 512, 1024 (not face-sheet input sizes).
 */
export function validatePixels(data, width, height, model = 'alex') {
  const result = { ok: false, errors: [], warnings: [], basePixels: 0, outerPixels: 0 };
  let parts;
  try { parts = getUV(model); } catch (error) { result.errors.push(error.message); }
  if (!Number.isInteger(width) || !Number.isInteger(height) || width !== height) {
    result.errors.push('Atlas must be square with integer dimensions.');
  }
  if (!ATLAS_SIZES.includes(width) || !ATLAS_SIZES.includes(height)) {
    result.errors.push('Atlas size must be one of 64, 128, 256, 512, 1024.');
  }
  const isBytes = ArrayBuffer.isView(data) && data.BYTES_PER_ELEMENT === 1
    && !(data instanceof Int8Array);
  if (!isBytes || data.length !== width * height * 4) {
    result.errors.push('Pixel data must be an RGBA byte array with exactly width × height × 4 entries.');
  }
  if (result.errors.length) return result;
  const mask = makeMask(parts, width);
  let missing = 0;
  let unused = 0;
  for (let i = 0; i < mask.length; i++) {
    const alpha = data[i * 4 + 3];
    if (mask[i] === 1) {
      if (alpha === 255) result.basePixels++;
      else missing++;
    } else if (mask[i] === 2) {
      if (alpha > 0) result.outerPixels++;
    } else if (alpha !== 0) unused++;
  }
  if (missing) result.errors.push(`${missing} base-layer pixels are not fully opaque.`);
  if (unused) result.errors.push(`${unused} unused-area pixels are not transparent.`);
  if (!result.outerPixels) result.warnings.push('Outer layer is empty (valid for single-layer mode).');
  if (width === 128) result.warnings.push('128×128 needs a compatible Bedrock/import path; Java vanilla expects 64×64.');
  if (width >= 256) result.warnings.push('HD skins are not natively uploadable to vanilla Java; use a 64×64 fallback.');
  result.ok = result.errors.length === 0;
  return result;
}

function dimensions(image) {
  const width = image?.naturalWidth ?? image?.videoWidth ?? image?.width;
  const height = image?.naturalHeight ?? image?.videoHeight ?? image?.height;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new TypeError('Image must be decoded and have positive integer dimensions.');
  }
  return [width, height];
}

function atlasFactor(image) {
  const [width, height] = dimensions(image);
  if (width !== height || !ATLAS_SIZES.includes(width)) {
    throw new RangeError('Atlas must be square and sized 64, 128, 256, 512, or 1024.');
  }
  return width / 64;
}

function makeCanvas(width, height) {
  if (typeof document === 'undefined') throw new Error('Canvas operations require a browser document.');
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('A 2D canvas context is unavailable.');
  context.imageSmoothingEnabled = false;
  return { canvas, context };
}

// Deterministic weighted median-cut, followed by nearest RGB palette lookup.
// Operates on at most 1,632 native base texels, not on the large source image.
function quantize(data, mask) {
  const histogram = new Map();
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] !== 1) continue;
    const p = i * 4;
    const key = (data[p] << 16) | (data[p + 1] << 8) | data[p + 2];
    histogram.set(key, (histogram.get(key) || 0) + 1);
  }
  if (histogram.size <= PALETTE_SIZE) return;
  const colors = [...histogram].sort((a, b) => a[0] - b[0]).map(([key, weight]) => ({
    rgb: [key >> 16, (key >> 8) & 255, key & 255], weight, key,
  }));
  function box(points) {
    const min = [255, 255, 255];
    const max = [0, 0, 0];
    let weight = 0;
    for (const point of points) {
      weight += point.weight;
      for (let c = 0; c < 3; c++) {
        min[c] = Math.min(min[c], point.rgb[c]);
        max[c] = Math.max(max[c], point.rgb[c]);
      }
    }
    const ranges = max.map((n, c) => n - min[c]);
    const channel = ranges.indexOf(Math.max(...ranges));
    return { points, weight, channel, score: ranges[channel] * weight };
  }
  const boxes = [box(colors)];
  while (boxes.length < PALETTE_SIZE) {
    let selected = -1;
    for (let i = 0; i < boxes.length; i++) {
      if (boxes[i].points.length > 1 && (selected < 0 || boxes[i].score > boxes[selected].score)) selected = i;
    }
    if (selected < 0) break;
    const chosen = boxes[selected];
    const points = chosen.points.slice().sort((a, b) => a.rgb[chosen.channel] - b.rgb[chosen.channel] || a.key - b.key);
    let weight = 0;
    let split = 1;
    for (let i = 0; i < points.length - 1; i++) {
      weight += points[i].weight;
      split = i + 1;
      if (weight >= chosen.weight / 2) break;
    }
    boxes.splice(selected, 1, box(points.slice(0, split)), box(points.slice(split)));
  }
  const palette = boxes.map(({ points, weight }) => [0, 1, 2].map(c =>
    Math.round(points.reduce((sum, p) => sum + p.rgb[c] * p.weight, 0) / weight)));
  const replacements = new Map();
  for (const { key, rgb } of colors) {
    let nearest = palette[0];
    let distance = Infinity;
    for (const color of palette) {
      const d = (rgb[0] - color[0]) ** 2 + (rgb[1] - color[1]) ** 2 + (rgb[2] - color[2]) ** 2;
      if (d < distance) { distance = d; nearest = color; }
    }
    replacements.set(key, nearest);
  }
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] !== 1) continue;
    const p = i * 4;
    const rgb = replacements.get((data[p] << 16) | (data[p + 1] << 8) | data[p + 2]);
    data[p] = rgb[0]; data[p + 1] = rgb[1]; data[p + 2] = rgb[2];
  }
}

/** Convert an unlabelled full-image 6×6 face sheet to a 64×64 native atlas.
 * Rows: head/body/right_arm/left_arm/right_leg/left_leg.
 * Columns: front/back/left/right/top/bottom. All cells fill their UV face.
 * Input must be square, 192–4096 px inclusive; multiples of six are not required.
 * Base alpha is forced opaque, palette is at most 48 colors, outer/unused are clear.
 * Throws on invalid input or unreadable (cross-origin/tainted) canvas pixels.
 */
export function assembleFaceSheet(image, model = 'alex') {
  const parts = getUV(model);
  const [width, height] = dimensions(image);
  if (width !== height || width < 192 || width > 4096) {
    throw new RangeError('Face sheet must be square and between 192 and 4096 pixels.');
  }
  const { canvas, context } = makeCanvas(64, 64);
  const cell = width / 6;
  PARTS.forEach((part, row) => FACES.forEach((face, column) => {
    context.drawImage(image, column * cell, row * cell, cell, cell, ...parts[part].base.faces[face]);
  }));
  let pixels;
  try { pixels = context.getImageData(0, 0, 64, 64); }
  catch { throw new Error('Cannot read image pixels. Use a local file or a CORS-enabled image.'); }
  const mask = makeMask(parts, 64);
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] === 1) pixels.data[i * 4 + 3] = 255;
    else pixels.data.fill(0, i * 4, i * 4 + 4);
  }
  quantize(pixels.data, mask);
  context.putImageData(pixels, 0, 0);
  return { canvas, validation: validatePixels(pixels.data, 64, 64, model) };
}

/** Expand the actual atlas's base faces into a 768×768 editing face sheet.
 * Each rectangular UV face fills a 128×128 square. The Skill guide can show the
 * front head overlay so the image model sees the visible face on the template.
 */
export function createFaceSheet(image, model = 'alex', {compositeHeadFront = false} = {}) {
  const parts = getUV(model);
  const factor = atlasFactor(image);
  const { canvas, context } = makeCanvas(768, 768);
  PARTS.forEach((part, row) => FACES.forEach((face, column) => {
    const destination = [column * 128, row * 128, 128, 128];
    context.drawImage(image, ...parts[part].base.faces[face].map(n => n * factor), ...destination);
    if (compositeHeadFront && part === 'head' && face === 'front') {
      context.drawImage(image, ...parts.head.outer.faces.front.map(n => n * factor), ...destination);
    }
  }));
  return canvas;
}

/** Diagnostic 2D preview (not 3D): actual base + alpha-composited outer faces.
 * Scale is an integer 1–64 pixels per native texel; height is always 32 × scale.
 * Width is 14 × scale for Alex or 16 × scale for Steve, with a transparent background.
 */
export function renderFlat(image, model = 'alex', side = 'front', scale = 8) {
  const parts = getUV(model);
  const factor = atlasFactor(image);
  if (side !== 'front' && side !== 'back') throw new RangeError('Side must be front or back.');
  if (!Number.isInteger(scale) || scale < 1 || scale > 64) throw new RangeError('Scale must be an integer from 1 to 64.');
  const arm = parts.right_arm.dimensions[0];
  const { canvas, context } = makeCanvas((8 + arm * 2) * scale, 32 * scale);
  const placements = [
    ['head', arm, 0], ['body', arm, 8],
    [side === 'front' ? 'right_arm' : 'left_arm', 0, 8],
    [side === 'front' ? 'left_arm' : 'right_arm', arm + 8, 8],
    [side === 'front' ? 'right_leg' : 'left_leg', arm, 20],
    [side === 'front' ? 'left_leg' : 'right_leg', arm + 4, 20],
  ];
  for (const [name, x, y] of placements) {
    for (const layer of ['base', 'outer']) {
      const rect = parts[name][layer].faces[side];
      context.drawImage(image, ...rect.map(n => n * factor), x * scale, y * scale, rect[2] * scale, rect[3] * scale);
    }
  }
  return canvas;
}

/** Decode a URL/data URL/blob URL or Blob/File without injecting markup.
 * HTTP(S) requests use anonymous CORS. Blob URLs we create are always revoked.
 * Images up to 4096 px on either axis are accepted here, including 64 px atlases;
 * face-sheet/atlas shape constraints are enforced by the corresponding operation.
 * Resolves to an HTMLImageElement; rejects bad schemes, decode errors and timeouts.
 */
export async function loadImage(src) {
  if (typeof Image === 'undefined') throw new Error('Image decoding requires a browser.');
  let url;
  let owned = false;
  if (typeof Blob !== 'undefined' && src instanceof Blob) {
    if (src.size > 32 * 1024 * 1024) throw new RangeError('Image file must be no larger than 32 MiB.');
    if (src.type && !src.type.startsWith('image/')) throw new TypeError('File must have an image MIME type.');
    url = URL.createObjectURL(src);
    owned = true;
  } else if (typeof src === 'string' && src.trim()) {
    if (src.length > 48 * 1024 * 1024) throw new RangeError('Image URL is too large.');
    const parsed = new URL(src, globalThis.location?.href ?? 'http://localhost/');
    if (!['http:', 'https:', 'blob:', 'data:'].includes(parsed.protocol)) throw new TypeError('Unsupported image URL scheme.');
    if (parsed.protocol === 'data:' && !/^data:image\//i.test(src)) throw new TypeError('Data URL must contain an image.');
    url = parsed.href;
  } else throw new TypeError('Provide an image URL or Blob/File.');
  try {
    const image = new Image();
    image.decoding = 'async';
    image.crossOrigin = 'anonymous';
    image.referrerPolicy = 'no-referrer';
    await new Promise((resolve, reject) => {
      let settled = false;
      const finish = error => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        image.onload = null;
        image.onerror = null;
        if (error) { image.src = ''; reject(error); }
        else resolve();
      };
      const timer = setTimeout(() => finish(new Error('Image decoding timed out.')), 30000);
      image.onerror = () => finish(new Error('Image could not be decoded. Check its format and CORS access.'));
      image.onload = () => {
        try {
          const [width, height] = dimensions(image);
          if (width > 4096 || height > 4096) throw new RangeError('Image dimensions must not exceed 4096 pixels.');
        } catch (error) { finish(error); return; }
        if (typeof image.decode === 'function') image.decode().then(() => finish(), () => finish(new Error('Image could not be decoded.')));
        else finish();
      };
      image.src = url;
    });
    return image;
  } finally {
    if (owned) URL.revokeObjectURL(url);
  }
}
