// End-to-end smoke against the REAL local app. Provider calls are explicitly mocked.
// No real API key or external image-generation request is used.
import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
const root=path.resolve(import.meta.dirname,'..');
await mkdir(path.join(root,'test-results'),{recursive:true});
const browser=await chromium.launch({channel:'msedge',headless:true});
const page=await browser.newPage({viewport:{width:1440,height:1120},colorScheme:'light'});
const errors=[];page.on('pageerror',error=>errors.push(error.message));
// Safe offline pass: do not load or execute any CDN code or contact a provider.
// This intentionally tests the documented 2D fallback, not the third-party 3D renderer.
await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
try{
  await page.goto('http://127.0.0.1:4173/',{waitUntil:'networkidle'});
  await page.waitForFunction(()=>document.querySelector('#source-badge').textContent==='待创作' && document.querySelector('.preset-card'));
  assert.equal(await page.locator('.preset-card').count(),6);
  const assertEmpty=async()=>{
    assert.equal(await page.locator('#preview-empty').isVisible(),true);
    assert.equal(await page.locator('.preset-card[aria-pressed="true"]').count(),0);
    assert.equal(await page.locator('#uv-image').getAttribute('src'),null);
    assert.equal(await page.locator('#continue-edit').isChecked(),false);
    for(const id of ['download-skin','export-project','continue-edit','edit-character','apply-recolor','mark-reviewed','source-color','target-color','rotate-button','walk-button','outer-layer']) assert.equal(await page.locator(`#${id}`).isDisabled(),true,`${id} must be unavailable without a skin`);
  };
  await assertEmpty();
  assert.equal(await page.locator('#collection-count').textContent(),'0');
  assert.equal(await page.locator('.history-card').count(),0);
  await page.locator('#empty-create').click();assert.equal(await page.locator('#prompt-input').evaluate(el=>el===document.activeElement),true);
  await page.locator('.quick-prompts button').first().click();assert.doesNotMatch(await page.locator('#prompt-input').inputValue(),/保留角色特征/);
  const renderState=await page.evaluate(()=>({canvas:document.querySelector('#skin-canvas').hidden,fallback:document.querySelector('#viewer-fallback').hidden,library:!!window.skinview3d,overflow:document.documentElement.scrollWidth>innerWidth}));
  assert.equal(renderState.overflow,false);assert.equal(renderState.library,false,'External scripts are blocked in this offline pass');assert.equal(renderState.canvas,true);assert.equal(renderState.fallback,true,'No fallback skin may be displayed in the empty workspace');
  await page.screenshot({path:path.join(root,'test-results/desktop.png'),fullPage:true});
  await page.locator('[data-id="silver_hair_hoodie"]').click();
  await page.getByRole('heading',{name:'银发休息日',exact:true}).waitFor();
  assert.equal(await page.locator('#preview-empty').isVisible(),false);
  assert.equal(await page.locator('#continue-edit').isChecked(),true);
  assert.equal(await page.locator('#collection-count').textContent(),'1');
  assert.equal(await page.locator('#viewer-fallback').isVisible(),true);
  await page.locator('[data-view="flat"]').click();assert.equal(await page.locator('#flat-view canvas').count(),2);
  await page.locator('[data-view="uv"]').click();assert.equal(await page.locator('#uv-image').isVisible(),true);
  await page.locator('[data-view="3d"]').click();
  assert.equal(await page.locator('#walk-button').isDisabled(),true,'3D controls must be disabled in fallback');
  const downloadPromise=page.waitForEvent('download');await page.locator('#download-skin').click();const download=await downloadPromise;assert.match(download.suggestedFilename(),/_alex_64\.png$/);
  await download.saveAs(path.join(root,'test-results/downloaded-skin.png'));
  const exportPromise=page.waitForEvent('download');await page.locator('#export-project').click();const project=await exportPromise;const projectPath=path.join(root,'test-results/exported.skin.json');await project.saveAs(projectPath);
  await page.locator('#new-character').click();await assertEmpty();
  assert.equal(await page.locator('#collection-count').textContent(),'1','Starting fresh must retain prior versions');
  const chooserPromise=page.waitForEvent('filechooser');await page.locator('#empty-import').click();await (await chooserPromise).setFiles(projectPath);
  await page.waitForFunction(()=>document.querySelector('#source-badge').textContent==='导入作品');
  const sheet=await page.evaluate(async()=>{const {loadImage,createFaceSheet}=await import('./skin-engine.js');return createFaceSheet(await loadImage(document.querySelector('#uv-image').src),'alex').toDataURL().split(',')[1];});
  const editedSheet=await page.evaluate(async()=>{const {loadImage,createFaceSheet}=await import('./skin-engine.js');const canvas=createFaceSheet(await loadImage(document.querySelector('#uv-image').src),'alex');const cell=canvas.width/6;const context=canvas.getContext('2d');context.fillStyle='#B65337';context.fillRect(0,cell,cell*6,cell);return canvas.toDataURL().split(',')[1];});
  const calls=[];let responseMode='success';
  await page.route('https://mock.images.test/**',async route=>{
    const request=route.request(); if(request.method()==='OPTIONS'){await route.fulfill({status:204,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'authorization, content-type'}});return;}
    calls.push({url:request.url(),body:request.postData(),headers:request.headers()});
    if(responseMode==='slow'){await new Promise(resolve=>setTimeout(resolve,900));}
    await route.fulfill({status:responseMode==='error'?401:200,contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'},body:JSON.stringify(responseMode==='error'?{error:{message:'provider failure'}}:{data:[{b64_json:responseMode==='edit'?editedSheet:sheet}]})});
  });
  await page.locator('#api-button').click();assert.equal(await page.locator('#api-engine').inputValue(),'images');assert.equal(await page.locator('#planner-fields').isVisible(),false);await page.locator('#api-base').fill('https://mock.images.test/v1');await page.locator('#api-key').fill('test-only-not-a-real-key');await page.locator('#api-model').fill('mock-image');await page.locator('#remember-config').check();await page.locator('#settings-form button[type="submit"]').click();
  assert.equal(await page.evaluate(()=>JSON.stringify({...localStorage})).then(v=>v.includes('test-only-not-a-real-key')),false,'Key must never enter browser storage');
  assert.equal(await page.locator('#api-key').inputValue(),'','Closed modal must clear key field');
  await page.locator('#new-character').click();await assertEmpty();
  const previousCount=await page.locator('#collection-count').textContent();
  responseMode='error';await page.locator('#prompt-input').fill('模拟测试：独立的新角色');await page.locator('#generate-button').click();await page.locator('.message.error').last().waitFor();await page.locator('#busy-overlay').waitFor({state:'hidden'});await assertEmpty();
  assert.equal(await page.locator('#collection-count').textContent(),previousCount,'A failed request must not add a placeholder');
  responseMode='slow';await page.locator('#generate-button').click();await page.locator('#cancel-generation').click();await page.locator('#busy-overlay').waitFor({state:'hidden'});await assertEmpty();
  responseMode='success';await page.locator('#prompt-input').fill('模拟测试：绿色外套冒险者');await page.locator('#generate-button').click();await page.locator('#candidate-dialog').waitFor({state:'visible'});
  await assertEmpty();assert.equal(await page.locator('#collection-count').textContent(),previousCount,'Unaccepted candidates must not become works');
  const generationCall=calls.at(-1);assert.match(generationCall.url,/images\/generations$/);assert.match(generationCall.body,/绿色外套/);assert.doesNotMatch(generationCall.body,/银白色短发|靛紫色长发/,'New creation must not inherit an example identity');
  await page.locator('#accept-candidate').click();await page.waitForFunction(()=>document.querySelector('#source-badge').textContent==='AI 创作');await page.locator('#busy-overlay').waitFor({state:'hidden'});
  const firstGenerated=await page.locator('#uv-image').getAttribute('src');
  await page.locator('#continue-edit').check();await page.locator('#reference-input').setInputFiles(path.join(root,'plugin/skills/minecraft-skin-artist/examples/anime_forest_alchemist_64.png'));await page.locator('#reference-preview').waitFor({state:'visible'});
  responseMode='edit';await page.locator('#prompt-input').fill('模拟测试：保留身份，外套改为红棕色');await page.locator('#generate-button').click();await page.locator('#candidate-dialog').waitFor({state:'visible'});await page.locator('#busy-overlay').waitFor({state:'hidden'});
  const editCall=calls.at(-1);assert.match(editCall.url,/images\/edits$/);assert.match(editCall.headers['content-type'],/multipart\/form-data/);assert.match(editCall.body,/image\[\]/);assert.match(editCall.body,/绿色外套冒险者/);
  await page.locator('#discard-candidate').click();assert.equal(await page.locator('#uv-image').getAttribute('src'),firstGenerated);
  assert.match(await page.locator('#validation-text').textContent(),/结构通过/);
  responseMode='error';await page.locator('#prompt-input').fill('模拟错误测试');await page.locator('#generate-button').click();await page.locator('.message.error').last().waitFor();await page.locator('#busy-overlay').waitFor({state:'hidden'});assert.match(await page.locator('.message.error').last().textContent(),/HTTP 401/);assert.equal(await page.locator('#uv-image').getAttribute('src'),firstGenerated);
  responseMode='slow';await page.locator('#generate-button').click();await page.locator('#cancel-generation').click();await page.locator('#busy-overlay').waitFor({state:'hidden'});assert.match(await page.locator('#chat-messages').textContent(),/已取消本地等待/);
  await page.locator('.history-card').last().click();await page.waitForFunction(()=>document.querySelector('#source-badge').textContent==='选用示例');
  await page.setViewportSize({width:390,height:844});await page.emulateMedia({colorScheme:'dark'});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'Mobile page must not overflow');
  await page.locator('#new-character').click();await assertEmpty();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));await page.screenshot({path:path.join(root,'test-results/mobile-empty.png'),fullPage:true});
  await page.locator('#api-button').click();assert.equal(await page.locator('#settings-dialog').isVisible(),true);await page.locator('#settings-dialog .close-dialog').click();
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({result:'PASS',checks:['empty initial workspace and zero works','6 opt-in examples','new-creation prompts','offline 2D fallback after selection','flat/UV views','PNG download','start fresh preserves history','project import from empty workspace','no stored API key','failure and cancel never fill placeholders','new generation has no example identity','candidate review before saving','mock edits with prior image and reference','401 keeps prior result','version restore','390px dark empty layout and modal'],realProviderCalled:false,screenshots:['test-results/desktop.png','test-results/mobile-empty.png']},null,2));
}finally{await browser.close();}
