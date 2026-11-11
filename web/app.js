import { loadImage, validatePixels, assembleFaceSheet, createFaceSheet, renderFlat } from './skin-engine.js';
import { normalizeBaseURL, buildPrompt, requestImage } from './api.js';

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const PRESETS = [
  { id:'anime_forest_alchemist', name:'林间炼金术士', en:'FOREST ALCHEMIST', category:'fantasy', colors:['#423254','#45634e','#e2d6ad'], description:'靛紫色长发，青色挑染、青色与淡紫色异色瞳、金色星星发夹。穿苔藓绿炼金术士外套、皮革肩带和棕色靴子。' },
  { id:'anime_neon_hacker', name:'霓虹漫游者', en:'NEON WANDERER', category:'urban', colors:['#353449','#53dfd1','#e9dbbe'], description:'靛紫色头发、青色挑染和异色瞳，奶油色宽松机能外套、斜挎包、工装裤和腕表，赛博街头风格。' },
  { id:'anime_sakura_shrine_maiden', name:'樱落神社', en:'SAKURA SHRINE', category:'fantasy', colors:['#e6cad2','#a8415f','#423254'], description:'靛紫长发、青色挑染、金色星星发夹，樱花主题的白色和红色巫女服，腰带与袖口层次清晰。' },
  { id:'anime_cosmic_pilot', name:'星际领航员', en:'COSMIC PILOT', category:'fantasy', colors:['#456089','#e3e6ed','#e5bd77'], description:'靛紫色头发、青色挑染、异色瞳，蓝白色宇航驾驶服，金色徽章、科技腰带与靴子。' },
  { id:'anime_gothic_duchess', name:'暮夜公爵', en:'MIDNIGHT GOTHIC', category:'fantasy', colors:['#302838','#9d668f','#e2d6ad'], description:'靛紫长发、青色挑染和金色星星发夹，黑紫色哥特服装，浅色花边、束腰和金属饰物。' },
  { id:'silver_hair_hoodie', name:'银发休息日', en:'OFF-DUTY SILVER', category:'urban', colors:['#dce5f1','#20242f','#76b3e6'], description:'银白色短发、蓝色眼睛、深蓝灰色宽松连帽卫衣、深色长裤和运动鞋，干净的像素风。' },
];
const state = { config:{base:'',key:'',model:'gpt-image-1',mode:'edit',responseFormat:'auto'}, versions:[], current:null, image:null, reference:null, viewer:null, view:'3d', busy:false, controller:null, selectToken:0 };
let toastTimer;
function toast(text) { $('#toast').textContent = text; $('#toast').hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('#toast').hidden = true; }, 4500); }
function text(tag, value, className) { const el = document.createElement(tag); el.textContent = value; if (className) el.className = className; return el; }
function showDialog(id) { const dialog = $(id); if (!dialog.open) dialog.showModal(); }
function canvasOf(image) { const canvas = document.createElement('canvas'); canvas.width = image.naturalWidth || image.width; canvas.height = image.naturalHeight || image.height; canvas.getContext('2d').drawImage(image,0,0); return canvas; }
function blobOf(canvas) { return new Promise((resolve,reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('无法导出 PNG。')), 'image/png')); }
function checkAtlas(image, model) { const canvas = canvasOf(image); if (canvas.width !== 64 || canvas.height !== 64) throw new Error('本站的游戏输出必须是原生 64×64 PNG。'); const result = validatePixels(canvas.getContext('2d').getImageData(0,0,64,64).data,64,64,model); if (!result.ok) throw new Error(`皮肤结构不合格：${result.errors.join(' ')}`); return result; }
function download(blob, filename) { const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = filename; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000); }
function currentName() { return (state.current?.name || 'skin').replace(/[<>:"/\\|?*\x00-\x1f]/g,'').slice(0,48); }
function message(role, value, action) {
  const article = text('article','',`message ${role}`);
  const meta = text('div','', 'message-meta');
  if (role !== 'user') meta.append(text('span','✧','avatar'));
  meta.append(document.createTextNode(role === 'user' ? '你' : '方块衣橱'));
  if (role !== 'user') meta.append(text('span', role === 'error' ? '需要处理' : '创作指引'));
  const bubble = text('div',value,'message-bubble');
  if (action) { const button = text('button',action.label,'message-action'); button.type = 'button'; button.addEventListener('click',action.run); bubble.append(button); }
  article.append(meta,bubble); $('#chat-messages').append(article);
  // Keep DOM and in-memory history bounded independently of generated versions.
  while ($('#chat-messages').children.length > 70) $('#chat-messages').firstElementChild.remove();
  $('#chat-messages').scrollTop = $('#chat-messages').scrollHeight;
}

function initializeViewer() {
  if (!globalThis.skinview3d) return;
  try {
    const stage = $('#preview-stage');
    state.viewer = new skinview3d.SkinViewer({ canvas:$('#skin-canvas'), width:stage.clientWidth, height:stage.clientHeight, fov:45, zoom:.82 });
    state.viewer.controls.enablePan = false;
    state.viewer.controls.enableZoom = true;
    state.viewer.controls.minDistance = 35; state.viewer.controls.maxDistance = 100;
    state.viewer.camera.position.set(23, 10, 65);
    state.viewer.controls.update();
    new ResizeObserver(() => { if (stage.clientWidth) state.viewer.setSize(stage.clientWidth,stage.clientHeight); }).observe(stage);
  } catch { state.viewer?.dispose(); state.viewer = null; }
}
async function displayVersion(version, { syncModel=true, token=++state.selectToken } = {}) {
  const image = await loadImage(version.png);
  const validation = checkAtlas(image,version.model);
  if (token !== state.selectToken) return;
  state.current = version; state.image = image;
  $('#skin-title').textContent = version.name;
  $('#skin-subtitle').textContent = version.source === 'preset' ? '插件原生双层皮肤 · 每一面都值得探索' : 'AI 分面装配 · 单层纹理 · 请检查接缝与还原度';
  $('#source-badge').textContent = version.source === 'preset' ? '插件预设' : version.source === 'import' ? '导入作品' : 'AI 创作';
  $('#current-model').textContent = version.model === 'alex' ? 'ALEX · 纤细' : 'STEVE · 经典';
  if (syncModel) $('#model-select').value = version.model;
  $('#uv-image').src = version.png;
  $('#validation-text').textContent = `UV 结构通过 · ${validation.basePixels} 基础像素 · ${validation.outerPixels ? '双层' : '单层'}`;
  $('#validation-strip').firstElementChild.textContent = '✓';
  $('#download-skin').disabled = false; $('#export-project').disabled = false;
  if (state.viewer) {
    try { await state.viewer.loadSkin(image, { model: version.model === 'alex' ? 'slim' : 'default' }); setOuterLayer(); }
    catch { state.viewer.dispose(); state.viewer = null; }
  }
  if (token !== state.selectToken) return;
  renderFlatView(); setView(state.view); renderHistory();
  $$('.preset-card').forEach(card => { const selected = card.dataset.id === version.presetId; card.classList.toggle('selected',selected); card.setAttribute('aria-pressed',String(selected)); card.querySelector('.selected-mark').hidden = !selected; });
}
function setOuterLayer() { if (!state.viewer) return; for (const part of ['head','body','rightArm','leftArm','rightLeg','leftLeg']) state.viewer.playerObject.skin[part].outerLayer.visible = $('#outer-layer').checked; }
function renderFlatView() {
  if (!state.image) return;
  $('#flat-view').replaceChildren();
  for (const side of ['front','back']) { const figure = document.createElement('figure'); figure.className = 'flat-figure'; figure.append(renderFlat(state.image,state.current.model,side,8),text('figcaption',side === 'front' ? '正面 / FRONT' : '背面 / BACK')); $('#flat-view').append(figure); }
}
function setView(view) {
  state.view = view;
  const fallback = view === '3d' && !state.viewer;
  $('#skin-canvas').hidden = view !== '3d' || fallback;
  $('#flat-view').hidden = view !== 'flat' && !fallback;
  $('#uv-view').hidden = view !== 'uv';
  $('#viewer-fallback').hidden = !fallback;
  $('#preview-hint').hidden = view !== '3d' || fallback;
  $$('.view-tabs button').forEach(button => { button.classList.toggle('active',button.dataset.view === view); button.setAttribute('aria-pressed',String(button.dataset.view === view)); });
  for (const id of ['rotate-button','walk-button','reset-view','outer-layer']) $(`#${id}`).disabled = view !== '3d' || !state.viewer;
}
function makeVersion({ name, model, png, source, prompts=[], presetId }) { return { id:crypto.randomUUID(),name,model,png,source,prompts,presetId,created:new Date().toISOString() }; }
function addVersion(version) { state.versions.push(version); if (state.versions.length > 24) { state.versions.shift(); toast('会话最多保留 24 个版本。重要作品请导出保存。'); } }
function renderHistory() {
  $('#history-list').replaceChildren();
  $('#history-total').textContent = String(state.versions.length); $('#collection-count').textContent = String(state.versions.length);
  [...state.versions].reverse().forEach((version,index) => {
    const button = text('button','',`history-card${version.id === state.current?.id ? ' active' : ''}`); button.type = 'button'; button.disabled = state.busy; button.setAttribute('aria-pressed',String(version.id === state.current?.id));
    const img = document.createElement('img'); img.alt = ''; img.src = version.thumb || version.png;
    const label = document.createElement('span'); label.append(text('strong',version.name),text('small',`V${String(state.versions.length-index).padStart(2,'0')} · ${version.model === 'alex' ? 'Slim' : 'Classic'} · ${version.source === 'preset' ? '预设' : version.source === 'import' ? '导入' : 'AI'}`));
    button.append(img,label); button.addEventListener('click',() => { if (state.busy) return; displayVersion(version).then(() => toast('已回到该版本；下一次修改会从这里继续。')).catch(error => toast(error.message)); });
    $('#history-list').append(button);
  });
}
async function choosePreset(preset, announce=true) {
  if (state.busy) return;
  const token = ++state.selectToken;
  let version = state.versions.find(item => item.presetId === preset.id && item.source === 'preset');
  if (!version) {
    const image = await loadImage(`./assets/${preset.id}_64.png`); checkAtlas(image,'alex');
    if (token !== state.selectToken || state.busy) return;
    version = makeVersion({name:preset.name,model:'alex',png:canvasOf(image).toDataURL('image/png'),source:'preset',presetId:preset.id,prompts:[preset.description]});
    version.thumb = renderFlat(image,'alex','front',3).toDataURL(); addVersion(version);
  }
  await displayVersion(version,{token});
  if (token !== state.selectToken) return;
  if (announce) message('assistant',`已换上「${preset.name}」。这是插件的真实双层皮肤，可直接下载。\n想继续定制？描述你要修改的地方；外层细节在 AI 分面重绘后会转为单层。`);
}
async function renderPresets() {
  for (const preset of PRESETS) {
    const button = text('button','','preset-card'); button.dataset.id = preset.id; button.dataset.category = preset.category; button.setAttribute('aria-pressed','false');
    const thumb = text('span','','preset-thumbnail');
    const details = text('span'); details.append(text('span',preset.name,'preset-name'),text('span',preset.en,'preset-category'));
    const swatches = text('span','','swatches'); swatches.setAttribute('aria-hidden','true'); preset.colors.forEach(color => { const dot = document.createElement('i'); dot.style.backgroundColor = color; swatches.append(dot); }); details.append(swatches);
    const mark = text('span','✓','selected-mark'); mark.hidden = true; button.append(thumb,details,mark);
    button.addEventListener('click',() => choosePreset(preset).catch(error => toast(error.message)));
    $('#preset-list').append(button);
    loadImage(`./assets/${preset.id}_64.png`).then(image => thumb.append(renderFlat(image,'alex','front',3))).catch(() => { thumb.textContent = '▧'; });
  }
}
function updateConfigStatus(verified=false) { $('#api-status').textContent = state.config.key ? verified ? 'API 已响应' : 'API 已配置' : '连接生图 API'; $('.status-dot').classList.toggle('connected',!!state.config.key); }
function loadConfig() {
  try { const saved = JSON.parse(localStorage.getItem('skin-foundry-connection') || 'null'); if (saved) { state.config.base = normalizeBaseURL(saved.base); state.config.model = typeof saved.model === 'string' ? saved.model.slice(0,160) : 'gpt-image-1'; state.config.mode = saved.mode === 'generate' ? 'generate' : 'edit'; state.config.responseFormat = saved.responseFormat === 'b64_json' ? 'b64_json' : 'auto'; $('#remember-config').checked = true; } } catch { /* Storage can be absent or denied; memory-only works. */ }
}
function openSettings() { for (const field of ['base','key','model','mode']) $(`#api-${field}`).value = state.config[field]; $('#api-format').value = state.config.responseFormat; $('#settings-error').hidden = true; showDialog('#settings-dialog'); }
function saveConfig(event) {
  event.preventDefault();
  try {
    const base = normalizeBaseURL($('#api-base').value);
    state.config = {base,key:$('#api-key').value.trim(),model:$('#api-model').value.trim(),mode:$('#api-mode').value,responseFormat:$('#api-format').value};
    if (!state.config.key || !state.config.model) throw new Error('Key 和模型名称不能为空。');
    const {key,...safe} = state.config;
    try { if ($('#remember-config').checked) localStorage.setItem('skin-foundry-connection',JSON.stringify(safe)); else localStorage.removeItem('skin-foundry-connection'); } catch { toast('浏览器不允许保存偏好；设置仍在本次页面内有效。'); }
    $('#settings-dialog').close(); $('#api-key').value = ''; updateConfigStatus();
    toast('设置已保存，尚未发起请求。点击生成时才会调用 API。');
  } catch (error) { $('#settings-error').textContent = error.message; $('#settings-error').hidden = false; }
}
function setBusy(busy) {
  state.busy = busy; $('#busy-overlay').hidden = !busy;
  for (const selector of ['#generate-button','#prompt-input','#reference-input','#remove-reference','#model-select','#continue-edit','#api-button','#import-project','.preset-card','.history-card','.quick-prompts button']) $$(selector).forEach(el => { el.disabled = busy; });
  $('#generate-button').firstChild.textContent = busy ? '绘制中 ' : '生成 ';
}
async function generate(event) {
  event?.preventDefault(); if (state.busy) return;
  const description = $('#prompt-input').value.trim();
  if (!description) { $('#prompt-input').focus(); toast('先描述你的角色，或点选一个修改建议。'); return; }
  if (!state.config.key) { openSettings(); return; }
  if (state.reference && state.config.mode === 'generate') { message('error','参考图需要图片编辑接口。请在 API 设置中启用「文生图 + 图片编辑」，或先移除参考图。',{label:'打开 API 设置',run:openSettings}); return; }
  state.selectToken++; // Invalidate an older preset load before snapshotting this branch.
  const current = $('#continue-edit').checked ? state.current : null;
  const previous = current?.prompts || [];
  const model = $('#model-select').value;
  const hasReference = !!state.reference;
  const controller = new AbortController(); state.controller = controller;
  let timedOut = false;
  const timeout = setTimeout(() => { timedOut=true; controller.abort(); },180000);
  setBusy(true); $('#busy-label').textContent = '正在绘制分面纹理…';
  message('user',description + (hasReference ? '\n[已附角色参考图]' : ''));
  try {
    const images = [];
    if (current && state.config.mode === 'edit') images.push(await blobOf(createFaceSheet(state.image,current.model)));
    if (state.reference) images.push(state.reference.blob);
    const prompt = buildPrompt({description,model,history:previous,hasReference,editing:!!current && images.length>0});
    const result = await requestImage({config:{...state.config},prompt,images,signal:controller.signal});
    controller.signal.throwIfAborted(); updateConfigStatus(true);
    $('#busy-label').textContent = '正在装配 UV 并校验透明度…';
    const image = await loadImage(result); controller.signal.throwIfAborted();
    const {canvas,validation} = assembleFaceSheet(image,model);
    if (!validation.ok) throw new Error('UV 校验失败，本次结果不会作为可用皮肤交付。');
    const version = makeVersion({name:description.replace(/\s+/g,' ').slice(0,18),model,png:canvas.toDataURL('image/png'),source:'ai',prompts:[...previous,description].slice(-12)});
    version.thumb = renderFlat(canvas,model,'front',3).toDataURL(); addVersion(version);
    await displayVersion(version,{syncModel:false});
    $('#prompt-input').value = ''; updatePromptCount();
    message('assistant',`新版本已完成，已装配为 64×64 ${model === 'alex' ? 'Alex / Slim' : 'Steve / Classic'} 皮肤。\n✓ UV、基础面不透明、空白区透明已通过结构校验。\n请旋转检查五官、正背面和接缝；分面布局与还原度仍可能需要修改。${current && state.config.mode === 'generate' ? '\n本次使用纯文生图：保留文字上下文，但没有发送旧纹理，细节可能变化。' : ''}\n可以继续说「保持发色，把外套改成…」，或下载当前 PNG。`);
  } catch (error) {
    if (controller.signal.aborted) message('assistant',timedOut ? '等待超过 3 分钟，已停止等待。服务商可能仍在处理并计费，请先检查服务商记录后再决定是否重试。' : '已取消本地等待，保留原有皮肤。服务商可能仍在处理并计费。');
    else { const safe = error instanceof TypeError && /fetch|network/i.test(error.message) ? '无法连接 API 或下载图片。请检查网络、HTTPS 和服务商 CORS；返回 URL 的图片地址也必须允许跨域。可尝试 b64_json。' : String(error.message || '生成失败。').replaceAll(state.config.key,'[密钥已隐藏]'); message('error',safe+'\n原有皮肤没有被覆盖。',{label:'填回这条描述',run:() => { $('#prompt-input').value=description; updatePromptCount(); $('#prompt-input').focus(); }}); }
  } finally { clearTimeout(timeout); state.controller=null; setBusy(false); }
}
function updatePromptCount() { $('#prompt-count').textContent = `${$('#prompt-input').value.length} / 1800`; }
let referenceToken = 0;
async function attachReference(file) {
  const token = ++referenceToken;
  if (!file || state.busy) return;
  if (!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size > 8 * 1024 * 1024) throw new Error('请选择不超过 8 MB 的 PNG、JPEG 或 WebP 图片。');
  const image = await loadImage(file); const ratio = Math.min(1,1024/Math.max(image.naturalWidth,image.naturalHeight));
  const canvas = document.createElement('canvas'); canvas.width = Math.round(image.naturalWidth*ratio); canvas.height = Math.round(image.naturalHeight*ratio); canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
  const blob = await blobOf(canvas); if (token !== referenceToken || state.busy) return;
  state.reference = {blob,name:file.name}; $('#reference-thumb').src=canvas.toDataURL(); $('#reference-name').textContent=file.name; $('#reference-preview').hidden=false;
  toast('参考图已在本地准备；只有点击生成才会发送。');
}
async function exportProject() {
  if (!state.current) return;
  const {name,model,png,prompts,created} = state.current;
  const project = {format:'skin-foundry-project',version:1,name,model,png,prompts,created};
  download(new Blob([JSON.stringify(project,null,2)],{type:'application/json'}),`${currentName()}.skin.json`);
}
async function importProject(file) {
  if (!file || state.busy) return;
  if (file.size > 2 * 1024 * 1024) throw new Error('作品文件不能超过 2 MB。');
  const project = JSON.parse(await file.text());
  if (project.format !== 'skin-foundry-project' || project.version !== 1 || !['alex','steve'].includes(project.model) || typeof project.png !== 'string' || !/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(project.png)) throw new Error('不是支持的方块衣橱作品文件。');
  const image = await loadImage(project.png); checkAtlas(image,project.model);
  if (state.busy) return;
  const prompts = Array.isArray(project.prompts) ? project.prompts.filter(item=>typeof item==='string').slice(-12).map(item=>item.slice(0,1800)) : [];
  const version = makeVersion({name:typeof project.name === 'string' ? project.name.slice(0,80) : '导入的角色',model:project.model,png:canvasOf(image).toDataURL(),source:'import',prompts});
  version.thumb=renderFlat(image,version.model,'front',3).toDataURL(); addVersion(version); await displayVersion(version); toast('作品已导入，UV 校验通过。');
}

function bindEvents() {
  $('#api-button').addEventListener('click',openSettings); $('#settings-form').addEventListener('submit',saveConfig);
  $('#clear-config').addEventListener('click',() => { state.config={base:'',key:'',model:'gpt-image-1',mode:'edit',responseFormat:'auto'}; try { localStorage.removeItem('skin-foundry-connection'); } catch {} $('#remember-config').checked=false; updateConfigStatus(); openSettings(); toast('密钥和已保存的连接偏好已清除。'); });
  $$('.close-dialog').forEach(button=>button.addEventListener('click',()=>button.closest('dialog').close()));
  $('#settings-dialog').addEventListener('close',()=>{ $('#api-key').value=''; });
  for (const id of ['help-button','validation-details','import-help']) $(`#${id}`).addEventListener('click',()=>showDialog('#help-dialog'));
  $('#open-collection').addEventListener('click',()=>$('#collection').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'}));
  $$('.filter').forEach(button=>button.addEventListener('click',()=>{ $$('.filter').forEach(item=>{item.classList.toggle('active',item===button);item.setAttribute('aria-pressed',String(item===button));}); $$('.preset-card').forEach(card=>{card.hidden=button.dataset.filter!=='all' && card.dataset.category!==button.dataset.filter;}); }));
  $$('.view-tabs button').forEach(button=>button.addEventListener('click',()=>setView(button.dataset.view)));
  $('#outer-layer').addEventListener('change',setOuterLayer);
  $('#rotate-button').addEventListener('click',()=>{if(state.viewer){state.viewer.autoRotate=!state.viewer.autoRotate;$('#rotate-button').setAttribute('aria-pressed',String(state.viewer.autoRotate));}});
  $('#walk-button').addEventListener('click',()=>{if(state.viewer){const walking=$('#walk-button').getAttribute('aria-pressed')!=='true';state.viewer.animation=walking?new skinview3d.WalkingAnimation():null;$('#walk-button').setAttribute('aria-pressed',String(walking));}});
  $('#reset-view').addEventListener('click',()=>{if(state.viewer){state.viewer.autoRotate=false;state.viewer.animation=null;state.viewer.playerObject.rotation.y=0;state.viewer.camera.position.set(23,10,65);state.viewer.zoom=.82;state.viewer.controls.update();$('#rotate-button').setAttribute('aria-pressed','false');$('#walk-button').setAttribute('aria-pressed','false');}});
  $('#generate-form').addEventListener('submit',generate); $('#prompt-input').addEventListener('input',updatePromptCount);
  $('#prompt-input').addEventListener('keydown',event=>{if((event.ctrlKey||event.metaKey)&&event.key==='Enter'){event.preventDefault();$('#generate-form').requestSubmit();}});
  $$('.quick-prompts button').forEach(button=>button.addEventListener('click',()=>{$('#prompt-input').value=button.dataset.prompt;updatePromptCount();$('#prompt-input').focus();}));
  $('#cancel-generation').addEventListener('click',()=>state.controller?.abort());
  $('#reference-input').addEventListener('change',event=>{attachReference(event.target.files[0]).catch(error=>toast(error.message));event.target.value='';});
  $('#remove-reference').addEventListener('click',()=>{referenceToken++;state.reference=null;$('#reference-preview').hidden=true;$('#reference-thumb').removeAttribute('src');});
  $('#download-skin').addEventListener('click',async()=>{if(state.image)try{checkAtlas(state.image,state.current.model);download(await blobOf(canvasOf(state.image)),`${currentName()}_${state.current.model}_64.png`);}catch(error){toast(error.message);}});
  $('#export-project').addEventListener('click',()=>exportProject().catch(error=>toast(error.message)));
  $('#import-project').addEventListener('change',event=>{importProject(event.target.files[0]).catch(error=>toast(error instanceof SyntaxError?'作品 JSON 无法解析。':error.message));event.target.value='';});
  document.addEventListener('visibilitychange',()=>{if(state.viewer)state.viewer.renderPaused=document.hidden;});
  window.addEventListener('pagehide',()=>{state.controller?.abort();state.config.key='';});
}
async function start() {
  bindEvents();loadConfig();initializeViewer();await renderPresets();
  try { await choosePreset(PRESETS[0],false); } catch(error) { message('error',`预设加载失败：${error.message}。请通过 npm run dev 或 HTTP 静态服务器打开网页，不要直接双击 HTML。`); }
}
start().catch(()=>toast('页面初始化失败，请刷新或检查静态文件是否完整。'));
