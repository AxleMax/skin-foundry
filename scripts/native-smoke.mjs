import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {chromium} from '@playwright/test';
import {getUV} from '../web/skin-engine.js';
import {decodeSkinPNG, encodeSkinPNG, pngBytes} from '../web/skin-png.js';

const skill = new URL('../plugin/skills/minecraft-skin-artist/', import.meta.url);
const base = process.env.SKIN_TEST_URL || 'http://127.0.0.1:4173/';
const browser = await chromium.launch({channel:'msedge'});
try {
  const page = await browser.newPage();
  const errors=[];
  const calls=[];
  let design, imageData, failText = false;
  let sourceCount = 0;
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => new URL(route.request().url()).origin === new URL(base).origin ? route.continue() : route.abort());
  await page.route('https://design.test/v1/models', async route => {
    assert.equal(route.request().method(), 'GET');
    assert.equal(route.request().headers().authorization, 'Bearer text-test');
    await route.fulfill({json:{data:[{id:'gpt-image-2'}, {id:'fixture-planner',supported_endpoint_types:['openai']}] }});
  });
  await page.route('https://design.test/v1/chat/completions', async route => {
    calls.push('text');
    const request=route.request().postDataJSON();
    assert.equal(route.request().headers().authorization,'Bearer text-test');
    assert.equal(request.model,'fixture-planner');
    assert.equal(typeof request.messages[1].content,'string');
    assert.match(request.messages[0].content,/modern_jp_anime_chibi/);
    if (failText) {
      const {context} = JSON.parse(request.messages[1].content);
      assert.equal(context.character.name,'恢复后的角色');
      assert.equal(context.design.appearance,design.appearance);
      assert.deepEqual(context.design.palette,design.palette);
      return route.fulfill({status:401, json:{error:{message:'mock denied'}}});
    }
    await route.fulfill({json:{choices:[{message:{content:JSON.stringify(design)}}]}});
  });
  await page.route('https://paint.test/v1/images/*', async route => {
    assert.equal(route.request().headers().authorization,'Bearer image-test');
    const edit = route.request().url().endsWith('/edits');
    assert.equal(edit,sourceCount > 0);
    calls.push(edit ? 'edit' : 'image');
    let prompt;
    if (edit) {
      const headers = {'content-type':route.request().headers()['content-type']};
      const form = await new Response(route.request().postDataBuffer(),{headers}).formData();
      const files = form.getAll(sourceCount > 1 ? 'image[]' : 'image');
      assert.equal(files.length,sourceCount);
      assert.equal(Buffer.from(await files[0].arrayBuffer()).readUInt32BE(16),768);
      if (sourceCount > 1) assert.equal(Buffer.from(await files[1].arrayBuffer()).readUInt32BE(16),64);
      assert.equal(form.get('model'),'fixture-image');
      prompt = form.get('prompt');
      assert.match(prompt,/image 1 as the Skill face-sheet layout/);
      if (sourceCount > 1) assert.match(prompt,/Image 2 is the uploaded character appearance reference/);
    } else {
      const body = route.request().postDataJSON();
      assert.equal(body.model,'fixture-image');
      prompt = body.prompt;
    }
    assert.match(prompt, /SIX columns/);
    assert.ok(prompt.includes(design.appearance));
    assert.ok(prompt.includes(design.palette.hair));
    await route.fulfill({json:{data:[{b64_json:imageData}]}});
  });

  await page.goto(base);
  await page.locator('.preset-card').first().waitFor();
  await page.locator('#api-button').click();
  assert.equal(await page.locator('#api-engine').inputValue(), 'images');
  assert.equal(await page.locator('#planner-fields').isVisible(), false);
  await page.locator('#api-base').fill('https://paint.test/v1');
  await page.locator('#api-key').fill('image-test');
  await page.locator('#api-model').fill('fixture-image');
  await page.locator('#api-engine').selectOption('skill');
  await page.locator('#api-text-base').fill('https://design.test/v1');
  await page.locator('#api-text-key').fill('text-test');
  await page.locator('#api-planner').fill('gpt-image-2');
  await page.locator('#settings-form button[type=submit]').click();
  assert.match(await page.locator('#settings-error').innerText(), /对话模型/);
  await page.locator('#load-models').click();
  await page.locator('#api-model-list').waitFor();
  assert.equal(await page.locator('#api-planner').inputValue(), 'fixture-planner');
  await page.locator('#remember-config').check();
  await page.locator('#settings-form button[type=submit]').click();
  const saved = JSON.parse(await page.evaluate(()=>localStorage.getItem('skin-foundry-connection')));
  assert.equal(saved.text.base, 'https://design.test/v1');
  assert.equal(saved.base, 'https://paint.test/v1');
  assert.equal(Object.hasOwn(saved,'key'),false);
  assert.equal(Object.hasOwn(saved.text,'key'),false);

  const imageColor = [59, 211, 113, 255];
  const hairpinColor = [251, 201, 55, 255];
  imageData = await page.evaluate(({imageColor,hairpinColor})=>{
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=192;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='rgb('+imageColor.slice(0,3).join(',')+')';
    ctx.fillRect(0,0,192,192);
    ctx.fillStyle='rgb('+hairpinColor.slice(0,3).join(',')+')';
    ctx.fillRect(8,4,4,4);
    return canvas.toDataURL('image/png').split(',')[1];
  }, {imageColor,hairpinColor});

  for (const [file,model] of [['anime_cosmic_pilot','alex'],['anime_gothic_duchess','steve'],['silver_hair_hoodie','alex']]) {
    design=JSON.parse(await readFile(new URL('examples/'+file+'.json',skill),'utf8'));
    Object.assign(design,{model,size:64,layer_mode:'double',appearance:'Color detail for '+file});
    design.palette.hair='#283F69';
    await page.locator('#new-character').click();
    await page.locator('#model-select').selectOption(model);
    const reference = model === 'steve';
    sourceCount = reference ? 2 : 1;
    if (file === 'silver_hair_hoodie') {
      await page.locator('#api-button').click();
      await page.locator('#api-mode').selectOption('generate');
      await page.locator('#settings-form button[type=submit]').click();
      sourceCount = 0;
    }
    if (reference) {
      await page.locator('#reference-input').setInputFiles(fileURLToPath(new URL('examples/anime_cosmic_pilot_64.png',skill)));
      await page.locator('#reference-preview').waitFor();
    }
    await page.locator('#prompt-input').fill('Render '+file);
    const offset = calls.length;
    await page.locator('#generate-button').click();
    await page.locator('#candidate-dialog[open], .message.error').first().waitFor({timeout:120000});
    assert.deepEqual(await page.locator('.message.error').allTextContents(),[]);
    assert.deepEqual(calls.slice(offset),['text',sourceCount?'edit':'image']);
    assert.equal(await page.locator('#candidate-before-title').innerText(),'Skill 底稿');
    assert.equal(await page.locator('#candidate-before canvas').count(),2);
    await page.locator('#accept-candidate').click();
    await page.locator('#download-skin:not([disabled])').waitFor();
    const png = await page.locator('#uv-image').getAttribute('src');
    const data = decodeSkinPNG(pngBytes(png));
    const ref=spawnSync('python',['-c',"import sys,json,base64;sys.path.insert(0,'plugin/skills/minecraft-skin-artist/scripts');from skin_generator import build_skin; print(base64.b64encode(build_skin(json.load(sys.stdin))[0].tobytes()).decode())"],{input:JSON.stringify(design),encoding:'utf8'});
    assert.equal(ref.status,0,ref.stderr);
    const skillPixels = Buffer.from(ref.stdout.trim(),'base64');
    const expected = Buffer.from(skillPixels);
    const skinUV = getUV(model);
    for (const uv of Object.values(skinUV)) {
      for (const [x,y,w,h] of Object.values(uv.base.faces)) {
        for (let row=y;row<y+h;row++) for (let col=x;col<x+w;col++) expected.set(imageColor,(row*64+col)*4);
      }
    }
    const [faceX,faceY] = skinUV.head.base.faces.front;
    expected.set(hairpinColor,((faceY+1)*64+faceX+2)*4);
    const [outerX,outerY,outerWidth,outerHeight] = skinUV.head.outer.faces.front;
    for (let row=outerY;row<outerY+outerHeight;row++) expected.fill(0,(row*64+outerX)*4,(row*64+outerX+outerWidth)*4);
    assert.equal(Buffer.from(data).equals(expected),true);
    assert.match(await page.locator('#validation-text').innerText(), /双层/);
    if (reference) await page.locator('#remove-reference').click();
    console.log(file,model,'preserved the image-model hairpin and retained the other Skill outer faces');
  }
  async function exportWork() {
    const wait = page.waitForEvent('download');
    await page.locator('#export-project').click();
    return JSON.parse(await readFile(await (await wait).path(),'utf8'));
  }
  async function importWork(work) {
    await page.locator('#new-character').click();
    await page.locator('#import-project').setInputFiles({name:'test.skin.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(work))});
    await page.waitForFunction(()=>document.querySelector('#source-badge').textContent==='导入作品');
  }
  const legacy = await exportWork();
  assert.equal(legacy.design.appearance,design.appearance);
  // Inject two low-alpha pixels into an old v2 export with the former canvas digest.
  const uv = getUV('alex');
  const index = ([x,y]) => (y*64+x)*4;
  const editable = index(uv.body.outer.faces.front);
  const locked = index(uv.head.outer.faces.front);
  const testPixels = decodeSkinPNG(pngBytes(legacy.png));
  testPixels.set([255,255,0,1],editable);
  testPixels.set([255,255,0,1],locked);
  legacy.png = encodeSkinPNG(testPixels);
  legacy.revision.operation.design = legacy.design;
  delete legacy.design;
  delete legacy.integrity.encoding;
  legacy.integrity.pixels = await page.evaluate(async png=>{
    const image = new Image();
    image.src = png;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const context = canvas.getContext('2d');
    context.drawImage(image,0,0);
    const digest = await crypto.subtle.digest('SHA-256',context.getImageData(0,0,64,64).data);
    return [...new Uint8Array(digest)].map(byte=>byte.toString(16).padStart(2,'0')).join('');
  },legacy.png);
  await importWork(legacy);
  await page.locator('#edit-character').click();
  await page.locator('#profile-name').fill('恢复后的角色');
  await page.locator('#preserve-outer').uncheck();
  await page.locator('#character-form button[type=submit]').click();
  await page.locator('#character-dialog').waitFor({state:'hidden'});
  await page.locator('#source-color').selectOption('#FFFF00');
  await page.locator('#target-color').fill('#ff8000');
  await page.locator('#apply-recolor').click();
  await page.waitForFunction(()=>document.querySelector('#source-badge').textContent==='本地编辑' && !document.querySelector('#export-project').disabled);
  const downloaded = page.waitForEvent('download');
  await page.locator('#download-skin').click();
  const actualPixels = decodeSkinPNG(await readFile(await (await downloaded).path()));
  testPixels.set([255,128,0,1],editable);
  assert.deepEqual(actualPixels,testPixels);
  const restored = await exportWork();
  assert.equal(restored.integrity.encoding,'raw-rgba');
  assert.equal(restored.design.appearance,design.appearance);
  await importWork(restored);
  failText = true;
  const last = await page.locator('#uv-image').getAttribute('src');
  const offset = calls.length;
  await page.locator('#prompt-input').fill('This design request is denied');
  await page.locator('#generate-button').click();
  await page.locator('.message.error').waitFor();
  assert.match(await page.locator('.message.error').innerText(), /文本 API 返回 HTTP 401/);
  assert.deepEqual(calls.slice(offset), ['text']);
  assert.equal(await page.locator('#uv-image').getAttribute('src'),last);
  assert.deepEqual(errors,[]);
} finally {await browser.close();}
