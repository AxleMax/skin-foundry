import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { getUV, validatePixels, assembleFaceSheet, createFaceSheet, renderFlat, loadImage } from '../web/skin-engine.js';

const PARTS = ['head', 'body', 'right_arm', 'left_arm', 'right_leg', 'left_leg'];
const FACES = ['front', 'back', 'left', 'right', 'top', 'bottom'];

function paintRect(data, size, [x, y, w, h], color) {
  for (let yy = y; yy < y + h; yy++) {
    for (let xx = x; xx < x + w; xx++) data.set(color, (yy * size + xx) * 4);
  }
}

function pixels(model, size = 64, outerAlpha = 0) {
  const data = new Uint8ClampedArray(size * size * 4);
  for (const part of Object.values(getUV(model))) {
    for (const layer of ['base', 'outer']) {
      for (const rect of Object.values(part[layer].faces)) {
        paintRect(data, size, rect.map(n => n * size / 64), [30, 70, 110, layer === 'base' ? 255 : outerAlpha]);
      }
    }
  }
  return data;
}

for (const [model, count] of [['alex', 1568], ['steve', 1632]]) {
  test(`${model}: canonical parts deeply equal the plugin JSON`, async () => {
    const path = new URL(`../plugin/skills/minecraft-skin-artist/assets/uv_${model}_64.json`, import.meta.url);
    const canonical = JSON.parse(await readFile(path, 'utf8'));
    assert.deepEqual(getUV(model), canonical.parts);
  });

  test(`${model}: all 72 UV rectangles are in bounds and disjoint; masks have canonical counts`, () => {
    const mask = new Uint8Array(4096);
    const counts = { base: 0, outer: 0 };
    let rectangles = 0;
    for (const part of Object.values(getUV(model))) {
      for (const layer of ['base', 'outer']) {
        for (const [x, y, w, h] of Object.values(part[layer].faces)) {
          rectangles++;
          assert.ok(x >= 0 && y >= 0 && x + w <= 64 && y + h <= 64);
          assert.ok(w > 0 && h > 0);
          for (let yy = y; yy < y + h; yy++) {
            for (let xx = x; xx < x + w; xx++) {
              const i = yy * 64 + xx;
              assert.equal(mask[i], 0, `overlap at ${xx},${yy}`);
              mask[i] = layer === 'base' ? 1 : 2;
              counts[layer]++;
            }
          }
        }
      }
    }
    assert.equal(rectangles, 72);
    assert.deepEqual(counts, { base: count, outer: count });
    assert.equal(mask.filter(n => !n).length, 4096 - 2 * count);
  });

  test(`${model}: valid native and HD pixel counts, partial outer alpha, compatibility warnings`, () => {
    for (const size of [64, 128, 256, 512, 1024]) {
      const result = validatePixels(pixels(model, size, 91), size, size, model);
      assert.equal(result.ok, true, result.errors.join('\n'));
      assert.equal(result.basePixels, count * (size / 64) ** 2);
      assert.equal(result.outerPixels, count * (size / 64) ** 2);
      assert.equal(result.warnings.length, size === 64 ? 0 : 1);
    }
    const single = validatePixels(pixels(model), 64, 64, model);
    assert.equal(single.ok, true);
    assert.equal(single.outerPixels, 0);
    assert.match(single.warnings[0], /empty/i);
  });

  test(`${model}: reports transparent base and opaque unused pixels`, () => {
    const data = pixels(model);
    data[8 * 4 + 3] = 254; // head top is base in both models
    data[3] = 255; // (0,0) is unused
    const result = validatePixels(data, 64, 64, model);
    assert.equal(result.ok, false);
    assert.equal(result.basePixels, count - 1);
    assert.deepEqual(result.errors, [
      '1 base-layer pixels are not fully opaque.',
      '1 unused-area pixels are not transparent.',
    ]);
  });
}

test('UV defaults to Alex, normalizes case, rejects unknown models and is mutation-safe', () => {
  assert.deepEqual(getUV(), getUV('ALEX'));
  const uv = getUV();
  uv.head.base.faces.front[0] = 999;
  uv.head.dimensions[0] = 999;
  assert.equal(getUV().head.base.faces.front[0], 8);
  assert.equal(getUV().head.dimensions[0], 8);
  for (const model of ['slim', '', null, {}, '__proto__']) assert.throws(() => getUV(model), /model/i);
});

test('invalid data, dimensions and models fail without throwing or canvas access', () => {
  for (const [data, w, h, model] of [
    [null, 64, 64, 'alex'], [[], 64, 64, 'alex'],
    [new Float32Array(64 * 64 * 4), 64, 64, 'alex'],
    [new Int8Array(64 * 64 * 4), 64, 64, 'alex'],
    [new Uint8Array(3), 64, 64, 'alex'],
    [pixels('alex'), 64, 32, 'alex'], [pixels('alex'), 64, 64, 'unknown'],
    [new Uint8Array(192 * 192 * 4), 192, 192, 'alex'],
    [new Uint8Array(4), 0, 0, 'alex'], [null, NaN, Infinity, 'alex'],
    [null, 64.5, 64.5, 'alex'], [null, 4096, 4096, 'alex'],
  ]) {
    const result = validatePixels(data, w, h, model);
    assert.equal(result.ok, false);
    assert.ok(result.errors.length);
    assert.equal(result.basePixels, 0);
    assert.equal(result.outerPixels, 0);
  }
  assert.equal(validatePixels(new Uint8Array(pixels('alex')), 64, 64).ok, true);
});

// Small test double for only the canvas operations this module uses. This verifies
// pixel routing/composition in Node, not browser decoding or canvas implementation.
class RasterCanvas {
  constructor(width = 0, height = 0, data) {
    this.width = width;
    this.height = height;
    this.data = data;
    this.calls = [];
  }
  getContext(kind) {
    assert.equal(kind, '2d');
    this.data ??= new Uint8ClampedArray(this.width * this.height * 4);
    if (this.context) return this.context;
    const canvas = this;
    this.context = {
      imageSmoothingEnabled: true,
      drawImage(image, sx, sy, sw, sh, dx, dy, dw, dh) {
        assert.equal(this.imageSmoothingEnabled, false);
        canvas.calls.push({ image, sx, sy, sw, sh, dx, dy, dw, dh });
        for (let y = 0; y < dh; y++) for (let x = 0; x < dw; x++) {
          const sourceX = Math.min(image.width - 1, Math.floor(sx + (x + 0.5) * sw / dw));
          const sourceY = Math.min(image.height - 1, Math.floor(sy + (y + 0.5) * sh / dh));
          const src = (sourceY * image.width + sourceX) * 4;
          const dst = ((dy + y) * canvas.width + dx + x) * 4;
          const a = image.data[src + 3] / 255;
          const b = canvas.data[dst + 3] / 255;
          const alpha = a + b * (1 - a);
          for (let c = 0; c < 3; c++) {
            canvas.data[dst + c] = alpha ? Math.round((image.data[src + c] * a + canvas.data[dst + c] * b * (1 - a)) / alpha) : 0;
          }
          canvas.data[dst + 3] = Math.round(alpha * 255);
        }
      },
      getImageData() { return { data: canvas.data.slice(), width: canvas.width, height: canvas.height }; },
      putImageData(image) { canvas.data.set(image.data); },
    };
    return this.context;
  }
}

function setGlobal(t, name, value) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, name);
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else delete globalThis[name];
  });
}

function useCanvas(t) {
  setGlobal(t, 'document', { createElement(name) { assert.equal(name, 'canvas'); return new RasterCanvas(); } });
}

function rgba(canvas, x, y) {
  return [...canvas.data.slice((y * canvas.width + x) * 4, (y * canvas.width + x) * 4 + 4)];
}

function sheet(size = 192) {
  const image = new RasterCanvas(size, size, new Uint8ClampedArray(size * size * 4));
  for (let row = 0; row < 6; row++) for (let col = 0; col < 6; col++) {
    paintRect(image.data, size, [col * size / 6, row * size / 6, size / 6, size / 6], [row * 35, col * 35, 90, 255]);
  }
  return image;
}

for (const model of ['alex', 'steve']) {
  test(`${model}: assemble all 36 cells, preserve low-color RGB, opaque base and empty outer`, t => {
    useCanvas(t);
    const result = assembleFaceSheet(sheet(), model);
    assert.equal(result.canvas.width, 64);
    assert.equal(result.canvas.height, 64);
    assert.equal(result.validation.ok, true);
    assert.equal(result.validation.outerPixels, 0);
    const uv = getUV(model);
    PARTS.forEach((part, row) => FACES.forEach((face, col) => {
      const [x, y, w, h] = uv[part].base.faces[face];
      for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) {
        assert.deepEqual(rgba(result.canvas, xx, yy), [row * 35, col * 35, 90, 255]);
      }
      const [ox, oy] = uv[part].outer.faces[face];
      assert.deepEqual(rgba(result.canvas, ox, oy), [0, 0, 0, 0]);
    }));
    assert.deepEqual(rgba(result.canvas, 0, 0), [0, 0, 0, 0]);
  });

  test(`${model}: editing sheet expands only actual base faces; nearest round-trip`, t => {
    useCanvas(t);
    const atlas = assembleFaceSheet(sheet(), model).canvas;
    // An opaque, different outer face must not enter the editing sheet.
    paintRect(atlas.data, 64, getUV(model).head.outer.faces.front, [255, 255, 255, 255]);
    const edit = createFaceSheet(atlas, model);
    assert.equal(edit.width, 768);
    assert.equal(edit.height, 768);
    PARTS.forEach((part, row) => FACES.forEach((face, col) => {
      assert.deepEqual(rgba(edit, col * 128, row * 128), [row * 35, col * 35, 90, 255]);
      assert.deepEqual(rgba(edit, col * 128 + 127, row * 128 + 127), [row * 35, col * 35, 90, 255]);
    }));
    const again = assembleFaceSheet(edit, model);
    paintRect(atlas.data, 64, getUV(model).head.outer.faces.front, [0, 0, 0, 0]);
    assert.deepEqual(again.canvas.data, atlas.data);
  });
}

test('source limits, decoded natural dimensions and non-multiple-of-six grids', t => {
  useCanvas(t);
  for (const [width, height] of [[191, 191], [4097, 4097], [192, 193], [0, 0]]) {
    assert.throws(() => assembleFaceSheet({ width, height }), /square|decoded/i);
  }
  assert.throws(() => assembleFaceSheet({ width: 192, height: 192, naturalWidth: 0, naturalHeight: 0 }), /decoded/i);
  // Record sampling boundaries without allocating or processing a 4096² source.
  setGlobal(t, 'document', { createElement() {
    const canvas = new RasterCanvas();
    const getContext = canvas.getContext.bind(canvas);
    canvas.getContext = kind => {
      const context = getContext(kind);
      context.drawImage = (...args) => canvas.calls.push(args);
      return context;
    };
    return canvas;
  } });
  for (const size of [193, 4096]) {
    const { canvas, validation } = assembleFaceSheet({ width: size, height: size });
    assert.equal(validation.ok, true);
    assert.equal(canvas.calls.length, 36);
    assert.equal(canvas.calls[0][1], 0);
    assert.equal(canvas.calls[0][2], 0);
    const last = canvas.calls.at(-1);
    assert.ok(Math.abs(last[1] + last[3] - size) < 1e-9);
    assert.ok(Math.abs(last[2] + last[4] - size) < 1e-9);
  }
});

test('assembly forces alpha and quantizes deterministically to at most 48 RGB colors', t => {
  useCanvas(t);
  const image = sheet();
  for (let i = 0; i < image.data.length; i += 4) {
    const p = i / 4;
    image.data.set([p % 256, (p * 19) % 256, Math.floor(p / 192) % 256, p % 11 ? 255 : 0], i);
  }
  const first = assembleFaceSheet(image);
  const second = assembleFaceSheet(image);
  assert.equal(first.validation.ok, true);
  assert.deepEqual(first.canvas.data, second.canvas.data);
  const colors = new Set();
  for (let p = 0; p < first.canvas.data.length; p += 4) {
    if (first.canvas.data[p + 3]) colors.add([...first.canvas.data.slice(p, p + 3)].join(','));
  }
  assert.ok(colors.size > 1 && colors.size <= 48);
});

test('flat front/back preview swaps limbs, uses real back faces and composites outer alpha', t => {
  useCanvas(t);
  for (const model of ['alex', 'steve']) {
    const uv = getUV(model);
    const image = new RasterCanvas(64, 64, pixels(model));
    PARTS.forEach((part, i) => {
      paintRect(image.data, 64, uv[part].base.faces.front, [i * 30, 0, 0, 255]);
      paintRect(image.data, 64, uv[part].base.faces.back, [0, i * 30, 0, 255]);
    });
    paintRect(image.data, 64, uv.head.outer.faces.front, [255, 255, 255, 128]);
    const front = renderFlat(image, model, 'front', 2);
    const back = renderFlat(image, model, 'back', 2);
    const arm = uv.right_arm.dimensions[0];
    assert.equal(front.width, (arm * 2 + 8) * 2);
    assert.equal(front.height, 64);
    assert.deepEqual(rgba(front, arm * 2, 0), [128, 128, 128, 255]);
    assert.deepEqual(rgba(front, 0, 16), [60, 0, 0, 255]);
    assert.deepEqual(rgba(back, 0, 16), [0, 90, 0, 255]);
    assert.deepEqual(rgba(front, arm * 2, 40), [120, 0, 0, 255]);
    assert.deepEqual(rgba(back, arm * 2, 40), [0, 150, 0, 255]);
    assert.deepEqual(rgba(front, 0, 0), [0, 0, 0, 0]);
  }
});

test('HD atlas extraction scales UV source rectangles, not preview dimensions', t => {
  useCanvas(t);
  const atlas = new RasterCanvas(128, 128, pixels('alex', 128));
  paintRect(atlas.data, 128, getUV().head.base.faces.front.map(n => n * 2), [9, 19, 29, 255]);
  const edit = createFaceSheet(atlas);
  assert.deepEqual(rgba(edit, 64, 64), [9, 19, 29, 255]);
  const preview = renderFlat(atlas);
  assert.equal(preview.width, 112);
  assert.equal(preview.height, 256);
  assert.deepEqual(rgba(preview, 3 * 8, 0), [9, 19, 29, 255]);
});

test('drawing rejects bad atlas, preview options and unreadable pixels', t => {
  useCanvas(t);
  for (const image of [{ width: 64, height: 32 }, { width: 192, height: 192 }]) {
    assert.throws(() => createFaceSheet(image), /atlas/i);
    assert.throws(() => renderFlat(image), /atlas/i);
  }
  const atlas = new RasterCanvas(64, 64, pixels('alex'));
  assert.throws(() => renderFlat(atlas, 'alex', 'left'), /side/i);
  for (const scale of [0, -1, 1.5, 65, Infinity]) assert.throws(() => renderFlat(atlas, 'alex', 'front', scale), /scale/i);
  setGlobal(t, 'document', { createElement() {
    return { getContext() {
      return { drawImage() {}, getImageData() { throw new Error('tainted'); } };
    } };
  } });
  assert.throws(() => assembleFaceSheet(sheet()), /CORS/i);
});

test('safe image decoding uses anonymous CORS and handles bad URLs/decode errors', async t => {
  let current;
  class TestImage {
    constructor() { current = this; this.naturalWidth = 64; this.naturalHeight = 64; }
    set src(value) {
      this.value = value;
      if (value) queueMicrotask(() => {
        if (value.includes('bad.png')) this.onerror?.();
        else if (value.includes('oversize.png')) { this.naturalWidth = 4097; this.onload?.(); }
        else this.onload?.();
      });
    }
    async decode() { if (this.value.includes('decode-error.png')) throw new Error('bad decode'); }
  }
  setGlobal(t, 'Image', TestImage);
  const image = await loadImage('https://example.invalid/skin.png');
  assert.equal(image, current);
  assert.equal(image.crossOrigin, 'anonymous');
  assert.equal(image.referrerPolicy, 'no-referrer');
  assert.equal(image.onload, null);
  for (const src of ['javascript:alert(1)', 'file:///skin.png', 'data:text/html,test', '', null]) {
    await assert.rejects(loadImage(src), /scheme|image|URL/i);
  }
  await assert.rejects(loadImage('https://example.invalid/bad.png'), /decoded/i);
  await assert.rejects(loadImage('https://example.invalid/decode-error.png'), /decoded/i);
  await assert.rejects(loadImage('https://example.invalid/oversize.png'), /4096/i);
  assert.equal(current.value, '');
});

test('Blob image URLs are revoked after both successful and failed decoding', async t => {
  let fail = false;
  const revoked = [];
  class TestImage {
    constructor() { this.naturalWidth = 64; this.naturalHeight = 64; }
    set src(value) { if (value) queueMicrotask(() => fail ? this.onerror?.() : this.onload?.()); }
  }
  setGlobal(t, 'Image', TestImage);
  t.mock.method(URL, 'createObjectURL', () => 'blob:test-image');
  t.mock.method(URL, 'revokeObjectURL', value => revoked.push(value));
  await loadImage(new Blob(['image'], { type: 'image/png' }));
  fail = true;
  await assert.rejects(loadImage(new Blob(['invalid'], { type: 'image/png' })), /decoded/i);
  assert.deepEqual(revoked, ['blob:test-image', 'blob:test-image']);
  await assert.rejects(loadImage(new Blob(['not image'], { type: 'text/plain' })), /MIME/i);
});
