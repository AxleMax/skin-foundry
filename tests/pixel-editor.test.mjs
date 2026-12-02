import test from 'node:test';
import assert from 'node:assert/strict';
import { getUV, validatePixels } from '../web/skin-engine.js';
import { buildEditMask, applyPixelPatch, recolorPixels, extractColors } from '../web/pixel-editor.js';

const PARTS = ['head', 'body', 'right_arm', 'left_arm', 'right_leg', 'left_leg'];
const PIXELS = 4096;
const BYTES = PIXELS * 4;

function layout(model) {
  const result = Array(PIXELS).fill(null);
  for (const [part, uv] of Object.entries(getUV(model))) {
    for (const layer of ['base', 'outer']) {
      for (const [x, y, width, height] of Object.values(uv[layer].faces)) {
        for (let yy = y; yy < y + height; yy++) {
          for (let xx = x; xx < x + width; xx++) result[yy * 64 + xx] = { part, layer };
        }
      }
    }
  }
  return result;
}

function fixture(model, rgb) {
  const regions = layout(model);
  const data = new Uint8ClampedArray(BYTES);
  regions.forEach((region, pixel) => {
    const alpha = !region ? 0 : region.layer === 'base' ? 255 : [0, 1, 127, 255][pixel % 4];
    // Hidden RGB is deliberately nonzero, so exact preservation is observable.
    data.set([...(rgb ?? [pixel % 256, (pixel * 7) % 256, (pixel * 13) % 256]), alpha], pixel * 4);
  });
  assert.equal(validatePixels(data, 64, 64, model).ok, true);
  return data;
}

function isAllowed(region, parts, lockedParts = [], preserveOuter = true) {
  return !!region && parts.includes(region.part) && !lockedParts.includes(region.part)
    && (!preserveOuter || region.layer === 'base');
}

function rgba(data, pixel) {
  return [...data.subarray(pixel * 4, pixel * 4 + 4)];
}

function assertReport(before, after, regions, options, report) {
  const expected = {
    changedPixels: 0, protectedPixels: 0, protectedChanges: 0,
    outerChanges: 0, headChanges: 0, allowedPixels: 0,
  };
  regions.forEach((region, pixel) => {
    const allowed = isAllowed(region, options.parts, options.lockedParts, options.preserveOuter);
    if (allowed) expected.allowedPixels++;
    else {
      expected.protectedPixels++;
      assert.deepEqual(rgba(after, pixel), rgba(before, pixel), `protected RGBA at ${pixel}`);
    }
    if (!rgba(before, pixel).every((channel, c) => channel === after[pixel * 4 + c])) {
      expected.changedPixels++;
      if (!allowed) expected.protectedChanges++;
      if (region?.layer === 'outer') expected.outerChanges++;
      if (region?.part === 'head') expected.headChanges++;
    }
  });
  assert.deepEqual(report, expected);
  assert.equal(report.protectedChanges, 0);
  assert.equal(report.allowedPixels + report.protectedPixels, PIXELS);
}

for (const [model, baseCount, armCount] of [['alex', 1568, 192], ['steve', 1632, 224]]) {
  test(`${model}: masks exactly cover UV faces, not rectangle gaps, in both layers`, () => {
    const regions = layout(model);
    const counts = { head: 384, body: 352, right_arm: armCount, left_arm: armCount, right_leg: 224, left_leg: 224 };
    for (const preserveOuter of [true, false]) {
      for (const parts of [[], ...PARTS.map(part => [part]), PARTS]) {
        const mask = buildEditMask({ model, parts, preserveOuter });
        assert.ok(mask instanceof Uint8Array);
        assert.equal(mask.length, PIXELS);
        assert.equal(mask.reduce((sum, n) => sum + n, 0),
          parts.reduce((sum, part) => sum + counts[part], 0) * (preserveOuter ? 1 : 2));
        regions.forEach((region, pixel) => {
          assert.equal(mask[pixel], Number(isAllowed(region, parts, [], preserveOuter)), `UV texel ${pixel}`);
        });
      }
    }
    assert.equal(buildEditMask({ model, parts: PARTS }).reduce((sum, n) => sum + n, 0), baseCount);
    const mask = buildEditMask({ model, parts: ['head'] });
    mask.fill(0);
    assert.equal(buildEditMask({ model, parts: ['head'] })[8], 1, 'masks must not share storage');
  });

  test(`${model}: locks protect both layers, including locks outside the selection`, () => {
    for (const preserveOuter of [true, false]) {
      const options = { model, parts: ['head', 'body', 'right_arm'], lockedParts: ['head', 'right_arm', 'left_leg'], preserveOuter };
      const mask = buildEditMask(options);
      layout(model).forEach((region, pixel) => {
        assert.equal(mask[pixel], Number(isAllowed(region, options.parts, options.lockedParts, preserveOuter)));
      });
      assert.equal(mask.reduce((sum, n) => sum + n, 0), 352 * (preserveOuter ? 1 : 2));
    }
    assert.ok(buildEditMask({ model, parts: PARTS, lockedParts: PARTS, preserveOuter: false }).every(n => n === 0));
  });

  test(`${model}: patches merge exact RGBA only inside the selection and never mutate inputs`, () => {
    const before = fixture(model);
    const candidate = new Uint8Array(before);
    const regions = layout(model);
    regions.forEach((region, pixel) => {
      for (let channel = 0; channel < 3; channel++) candidate[pixel * 4 + channel] += 17;
      if (region?.layer === 'outer') candidate[pixel * 4 + 3] = 255 - before[pixel * 4 + 3];
    });
    const originalBefore = before.slice();
    const originalCandidate = candidate.slice();
    for (const preserveOuter of [true, false]) {
      for (const parts of [PARTS, ['body', 'right_arm', 'left_leg']]) {
        const options = { model, parts, lockedParts: ['right_arm'], preserveOuter };
        const { data, report } = applyPixelPatch({ before, candidate, ...options });
        assert.ok(data instanceof Uint8ClampedArray);
        assert.notEqual(data.buffer, before.buffer);
        assert.notEqual(data.buffer, candidate.buffer);
        regions.forEach((region, pixel) => {
          assert.deepEqual(rgba(data, pixel), rgba(isAllowed(region, parts, options.lockedParts, preserveOuter) ? candidate : before, pixel));
        });
        assertReport(before, data, regions, options, report);
        assert.equal(report.changedPixels, report.allowedPixels, 'count pixels, not three or four changed channels');
        assert.equal(validatePixels(data, 64, 64, model).ok, true);
      }
    }
    assert.deepEqual(before, originalBefore);
    assert.deepEqual(candidate, originalCandidate);
  });

  test(`${model}: alpha-only changes count once per allowed outer pixel`, () => {
    const before = fixture(model);
    const candidate = before.slice();
    const headOuter = layout(model).findIndex(region => region?.part === 'head' && region.layer === 'outer');
    candidate[headOuter * 4 + 3] = 91;
    const options = { model, parts: ['head'], preserveOuter: false };
    const { data, report } = applyPixelPatch({ before, candidate, ...options });
    assertReport(before, data, layout(model), options, report);
    assert.equal(report.changedPixels, 1);
    assert.equal(report.outerChanges, 1);
    assert.equal(report.headChanges, 1);
  });

  test(`${model}: no-op patches and recolors still return independent exact copies`, () => {
    const before = fixture(model, [17, 34, 51]);
    const candidate = fixture(model, [99, 88, 77]);
    const options = { model, parts: PARTS };
    const results = [
      applyPixelPatch({ before, candidate: before, ...options }),
      applyPixelPatch({ before, candidate, ...options, parts: [] }),
      applyPixelPatch({ before, candidate, ...options, lockedParts: PARTS, preserveOuter: false }),
      recolorPixels({ before, ...options, from: '#112233', to: '#112233' }),
      recolorPixels({ before, ...options, from: '#FFFFFF', to: '#000000' }),
      recolorPixels({ before, ...options, parts: [], from: '#112233', to: '#000000' }),
    ];
    for (const { data, report } of results) {
      assert.deepEqual(data, before);
      assert.notEqual(data.buffer, before.buffer);
      assert.equal(report.changedPixels, 0);
      assert.equal(report.protectedChanges, 0);
      assert.equal(report.outerChanges, 0);
      assert.equal(report.headChanges, 0);
    }
    assert.deepEqual(extractColors({ data: before, ...options, parts: [] }), []);
    assert.deepEqual(extractColors({ data: before, ...options, lockedParts: PARTS }), []);
  });

  test(`${model}: exact recoloring respects locks, alpha, hidden RGB and both layer modes`, () => {
    const before = fixture(model, [17, 34, 51]);
    const regions = layout(model);
    const bodyPixel = regions.findIndex(region => region?.part === 'body' && region.layer === 'base');
    before[bodyPixel * 4 + 2] = 50; // One-channel near matches must not change.
    const original = before.slice();
    for (const preserveOuter of [true, false]) {
      const options = { model, parts: ['head', 'body', 'right_arm'], lockedParts: ['right_arm'], preserveOuter };
      const { data, report } = recolorPixels({ before, ...options, from: '#112233', to: '#aBcDeF' });
      let changed = 0;
      regions.forEach((region, pixel) => {
        const paintedMatch = isAllowed(region, options.parts, options.lockedParts, preserveOuter)
          && before[pixel * 4 + 3] > 0 && pixel !== bodyPixel;
        assert.deepEqual(rgba(data, pixel), paintedMatch ? [171, 205, 239, before[pixel * 4 + 3]] : rgba(before, pixel));
        if (paintedMatch) changed++;
      });
      assertReport(before, data, regions, options, report);
      assert.equal(report.changedPixels, changed);
      assert.equal(validatePixels(data, 64, 64, model).ok, true);
      assert.deepEqual(before, original);
    }
  });

  test(`${model}: five consecutive outfit recolors preserve every head, outer and unused byte`, () => {
    const original = fixture(model, [17, 34, 51]);
    const regions = layout(model);
    const parts = PARTS.filter(part => part !== 'head');
    const colors = ['#112233', '#223344', '#334455', '#445566', '#556677', '#667788'];
    let before = original;
    for (let step = 0; step < 5; step++) {
      const result = recolorPixels({ before, model, parts, lockedParts: ['head'], from: colors[step], to: colors[step + 1] });
      assertReport(before, result.data, regions, { parts, lockedParts: ['head'] }, result.report);
      assert.equal(result.report.changedPixels, baseCount - 384);
      assert.equal(result.report.headChanges, 0);
      assert.equal(result.report.outerChanges, 0);
      regions.forEach((region, pixel) => {
        if (!region || region.part === 'head' || region.layer === 'outer') {
          assert.deepEqual(rgba(result.data, pixel), rgba(original, pixel), `step ${step}, preserved texel ${pixel}`);
        }
      });
      assert.deepEqual(extractColors({ data: result.data, model, parts }), [{ hex: colors[step + 1], count: baseCount - 384 }]);
      before = result.data;
    }
    assert.deepEqual(original, fixture(model, [17, 34, 51]));
  });

  test(`${model}: extraction counts painted RGB, ignores alpha weight, sorts ties by hex`, () => {
    const data = fixture(model, [17, 34, 51]);
    const regions = layout(model);
    const bodyBase = regions.flatMap((region, pixel) => region?.part === 'body' && region.layer === 'base' ? [pixel] : []);
    data.set([170, 187, 204, 255], bodyBase[0] * 4);
    data.set([0, 0, 1, 255], bodyBase[1] * 4);
    const original = data.slice();
    assert.deepEqual(extractColors({ data, model, parts: ['body'] }), [
      { hex: '#112233', count: 350 }, { hex: '#000001', count: 1 }, { hex: '#AABBCC', count: 1 },
    ]);
    const paintedOuter = regions.filter((region, pixel) => region?.part === 'body'
      && region.layer === 'outer' && data[pixel * 4 + 3] > 0).length;
    assert.deepEqual(extractColors({ data, model, parts: ['body', 'head'], lockedParts: ['head'], preserveOuter: false }), [
      { hex: '#112233', count: 350 + paintedOuter }, { hex: '#000001', count: 1 }, { hex: '#AABBCC', count: 1 },
    ]);
    assert.deepEqual(data, original);
  });
}

test('Alex and Steve arm footprints differ at the canonical slim-arm edge', () => {
  const alex = buildEditMask({ model: 'alex', parts: ['right_arm'] });
  const steve = buildEditMask({ model: 'steve', parts: ['right_arm'] });
  assert.equal(alex[20 * 64 + 54], 0);
  assert.equal(steve[20 * 64 + 54], 1);
  assert.deepEqual(buildEditMask({ model: 'ALEX', parts: PARTS }), buildEditMask({ model: 'alex', parts: PARTS }));
});

function operations(options) {
  const before = fixture('alex');
  const args = { model: 'alex', parts: ['body'], ...options };
  return [
    () => buildEditMask(args),
    () => applyPixelPatch({ before, candidate: before, ...args }),
    () => recolorPixels({ before, from: '#112233', to: '#223344', ...args }),
    () => extractColors({ data: before, ...args }),
  ];
}

test('all operations reject missing, unknown, duplicate or wrongly typed options', () => {
  for (const model of [undefined, null, false, 123, {}, [], '', 'slim', ' alex ', '__proto__']) {
    for (const operation of operations({ model })) assert.throws(operation, /model/i);
  }
  for (const key of ['parts', 'lockedParts']) {
    const invalid = [null, 'body', {}, new Set(['body']), new Uint8Array(1), ['invalid'], ['BODY'], ['__proto__'], [1], [null], [[]], Array(1), ['head', 'head']];
    if (key === 'parts') invalid.push(undefined);
    for (const value of invalid) {
      for (const operation of operations({ [key]: value })) assert.throws(operation, /part/i);
    }
  }
  for (const preserveOuter of [null, 0, 1, 'true', 'false', {}, []]) {
    for (const operation of operations({ preserveOuter })) assert.throws(operation, /preserveOuter/i);
  }
  for (const operation of [buildEditMask, applyPixelPatch, recolorPixels, extractColors]) {
    for (const options of [undefined, null, false, 2, 'body', []]) assert.throws(() => operation(options));
  }
});

test('all pixel operations reject malformed RGBA arrays and dimensions, even with an empty mask', () => {
  const before = fixture('alex');
  const malformed = [
    null, undefined, false, BYTES, 'rgba', [], Array.from(before), { ...before, length: BYTES },
    { data: before, width: 64, height: 64 }, new ArrayBuffer(BYTES), new DataView(new ArrayBuffer(BYTES)),
    new Int8Array(BYTES), new Uint16Array(BYTES), new Float32Array(BYTES),
    new Uint8Array(0), new Uint8Array(BYTES - 1), new Uint8Array(BYTES + 1),
    new Uint8Array(64 * 32 * 4), new Uint8Array(128 * 128 * 4),
  ];
  for (const data of malformed) {
    const options = { model: 'alex', parts: [] };
    assert.throws(() => applyPixelPatch({ before: data, candidate: before, ...options }), /before.*RGBA byte array/i);
    assert.throws(() => applyPixelPatch({ before, candidate: data, ...options }), /candidate.*RGBA byte array/i);
    assert.throws(() => recolorPixels({ before: data, ...options, from: '#112233', to: '#223344' }), /before.*RGBA byte array/i);
    assert.throws(() => extractColors({ data, ...options }), /data.*RGBA byte array/i);
  }
});

test('invalid base/unused alpha and model-inconsistent atlases are rejected before merging', () => {
  for (const model of ['alex', 'steve']) {
    const before = fixture(model);
    const badAtlases = [fixture(model === 'alex' ? 'steve' : 'alex')];
    for (const alpha of [0, 1, 254]) {
      const bad = before.slice();
      bad[8 * 4 + 3] = alpha; // Head top: protected by the outfit-only selection.
      badAtlases.push(bad);
    }
    const unusedAlpha = before.slice();
    unusedAlpha[3] = 1;
    badAtlases.push(unusedAlpha);
    for (const invalid of badAtlases) {
      const options = { model, parts: ['body'], lockedParts: ['head'] };
      assert.throws(() => applyPixelPatch({ before: invalid, candidate: before, ...options }), /before:/);
      assert.throws(() => applyPixelPatch({ before, candidate: invalid, ...options }), /candidate:/);
      assert.throws(() => recolorPixels({ before: invalid, ...options, from: '#112233', to: '#223344' }), /before:/);
      assert.throws(() => extractColors({ data: invalid, ...options }), /data:/);
    }
  }
});

test('recolor accepts only strict six-digit hex strings for both colors, including no-op masks', () => {
  const before = fixture('alex');
  const options = { before, model: 'alex', parts: [], from: '#112233', to: '#445566' };
  for (const field of ['from', 'to']) {
    for (const value of [undefined, null, 0x112233, {}, ['#112233'], '#123', '#1234', '#12345678', '112233', ' #112233', '#112233 ', '#112233\n', '#GG2233', 'rgb(1,2,3)']) {
      assert.throws(() => recolorPixels({ ...options, [field]: value }), new RegExp(`${field}.*#RRGGBB`));
    }
  }
  const painted = fixture('alex', [171, 205, 239]);
  const result = recolorPixels({ ...options, before: painted, parts: ['body'], from: '#aBcDeF', to: '#000000' });
  assert.equal(result.report.changedPixels, 352);
});

test('byte subarray inputs honor view offsets without touching surrounding storage', () => {
  const valid = fixture('alex');
  const storage = new Uint8Array(BYTES + 24).fill(207);
  storage.set(valid, 12);
  const before = storage.subarray(12, BYTES + 12);
  const original = storage.slice();
  const result = applyPixelPatch({ before, candidate: before, model: 'alex', parts: PARTS });
  assert.deepEqual([...result.data], [...valid]);
  assert.deepEqual(storage, original);
  assert.equal(result.report.changedPixels, 0);
});
