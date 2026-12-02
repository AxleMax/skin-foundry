import {isImageModelId, listDesignModels, planSkin, renderSkill} from './native-skill.js';
import { getUV, loadImage, validatePixels, assembleFaceSheet, createFaceSheet, renderFlat } from './skin-engine.js';
import { normalizeBaseURL, buildPrompt, requestImage } from './api.js';
import { PART_LABELS, createCharacter, createCharacterContract, scopeDescription } from './character.js';
import { buildEditMask, applyPixelPatch, recolorPixels, extractColors } from './pixel-editor.js';
import { pixelDigest, makeProject, parseProject } from './project.js';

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
function defaultConfig() {
  return {engine:'images',base:'',key:'',model:'',mode:'edit',responseFormat:'auto',text:{base:'',key:'',model:''}};
}
const state = { config:defaultConfig(), versions:[], current:null, image:null, reference:null, viewer:null, view:'3d', busy:false, controller:null, selectToken:0, contract:null, pending:null };
let toastTimer;
function toast(text) { $('#toast').textContent = text; $('#toast').hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('#toast').hidden = true; }, 4500); }
function text(tag, value, className) { const el = document.createElement(tag); el.textContent = value; if (className) el.className = className; return el; }
function showDialog(id) { const dialog = $(id); if (!dialog.open) dialog.showModal(); }
function canvasOf(image) { const canvas = document.createElement('canvas'); canvas.width = image.naturalWidth || image.width; canvas.height = image.naturalHeight || image.height; canvas.getContext('2d').drawImage(image,0,0); return canvas; }
function blobOf(canvas) { return new Promise((resolve,reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('无法导出 PNG。')), 'image/png')); }
function checkAtlas(image, model) { const canvas = canvasOf(image); if (canvas.width !== 64 || canvas.height !== 64) throw new Error('本站的游戏输出必须是原生 64×64 PNG。'); const result = validatePixels(canvas.getContext('2d').getImageData(0,0,64,64).data,64,64,model); if (!result.ok) throw new Error(`皮肤结构不合格：${result.errors.join(' ')}`); return result; }
function download(blob, filename) { const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = filename; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000); }
function pixelsOf(image) { return canvasOf(image).getContext('2d').getImageData(0,0,64,64).data; }
function canvasFromPixels(data) { const canvas=document.createElement('canvas'); canvas.width=canvas.height=64; canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(data),64,64),0,0); return canvas; }
function patchOptions(character, ai=false) { return {model:character.model,parts:[...character.edit.parts],lockedParts:[...character.locks.parts],preserveOuter:ai || character.locks.outerLayer}; }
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
  state.contract.assert(version.character);
  if (version.character.model!==version.model || version.character.name!==version.name) throw new Error('版本与角色档案不一致。');
  const image = await loadImage(version.png);
  const validation = checkAtlas(image,version.model);
  if (token !== state.selectToken) return false;
  if (!state.current) $('#continue-edit').checked = true;
  state.current = version; state.image = image;
  $('#skin-title').textContent = version.name;
  const sourceLabels={preset:'选用示例',import:'导入作品',local:'本地编辑',profile:'档案更新',ai:'AI 创作'};
  $('#skin-subtitle').textContent = `${validation.outerPixels ? '双层纹理' : '单层纹理'} · ${version.operation?.description || '请检查接缝与还原度'}`;
  $('#source-badge').textContent = sourceLabels[version.source] || '作品版本';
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
  renderFlatView(); setView(state.view); renderHistory(); renderConsistency(validation); updateGenerationMode();
  $$('.preset-card').forEach(card => { const selected = card.dataset.id === version.presetId; card.classList.toggle('selected',selected); card.setAttribute('aria-pressed',String(selected)); card.querySelector('.selected-mark').hidden = !selected; });
  return true;
}
function setOuterLayer() { if (!state.viewer) return; for (const part of ['head','body','rightArm','leftArm','rightLeg','leftLeg']) state.viewer.playerObject.skin[part].outerLayer.visible = $('#outer-layer').checked; }
function renderFlatView() {
  if (!state.image) return;
  $('#flat-view').replaceChildren();
  for (const side of ['front','back']) { const figure = document.createElement('figure'); figure.className = 'flat-figure'; figure.append(renderFlat(state.image,state.current.model,side,8),text('figcaption',side === 'front' ? '正面 / FRONT' : '背面 / BACK')); $('#flat-view').append(figure); }
}
function setView(view) {
  state.view = view;
  const empty = !state.image;
  const fallback = !empty && view === '3d' && !state.viewer;
  $('#preview-empty').hidden = !empty;
  $('#skin-canvas').hidden = empty || view !== '3d' || fallback;
  $('#flat-view').hidden = empty || (view !== 'flat' && !fallback);
  $('#uv-view').hidden = empty || view !== 'uv';
  $('#viewer-fallback').hidden = !fallback;
  $('#preview-hint').hidden = empty || view !== '3d' || fallback;
  $$('.view-tabs button').forEach(button => { button.disabled = empty; button.classList.toggle('active',!empty && button.dataset.view === view); button.setAttribute('aria-pressed',String(!empty && button.dataset.view === view)); });
  for (const id of ['rotate-button','walk-button','reset-view','outer-layer']) $(`#${id}`).disabled = empty || view !== '3d' || !state.viewer;
}
function startNewCharacter() {
  if (state.busy || state.pending) return;
  state.selectToken++;
  state.current = null; state.image = null;
  if (state.viewer) { state.viewer.autoRotate = false; state.viewer.animation = null; }
  $('#rotate-button').setAttribute('aria-pressed','false');
  $('#walk-button').setAttribute('aria-pressed','false');
  $('#uv-image').removeAttribute('src'); $('#flat-view').replaceChildren();
  $('#continue-edit').checked = false;
  $('#skin-title').textContent = '还没有当前皮肤';
  $('#skin-subtitle').textContent = '描述新角色、导入作品，或主动选用左侧示例。';
  $('#source-badge').textContent = '待创作';
  $('#current-model').textContent = '尚未选择皮肤';
  $('#validation-text').textContent = '有皮肤后再进行 UV 校验';
  $('#validation-strip').firstElementChild.textContent = '○';
  $('#download-skin').disabled = true; $('#export-project').disabled = true;
  $('#local-edit-feedback').textContent = '有当前皮肤后，选择原色即可进行本地精确改色。';
  $$('.preset-card').forEach(card => { card.classList.remove('selected'); card.setAttribute('aria-pressed','false'); card.querySelector('.selected-mark').hidden = true; });
  setView('3d'); renderHistory(); renderConsistency(); updateGenerationMode();
}
function makeVersion({ name, model, png, source, prompts=[], presetId, character, parentId=null, operation, preservation=null, visual='pending' }) {
  character=state.contract.assert(character || createCharacter({name,model,brief:prompts[0] || ''}));
  return { id:crypto.randomUUID(),name:character.name,model:character.model,png,source,prompts:[...prompts],presetId,created:new Date().toISOString(),character,parentId,operation:structuredClone(operation || {kind:source,description:''}),verification:{preservation:preservation?structuredClone(preservation):null,visual} };
}
async function commitVersion(version) {
  const image=await loadImage(version.png); checkAtlas(image,version.model); state.contract.assert(version.character);
  version.thumb=renderFlat(image,version.model,'front',3).toDataURL();
  addVersion(version); await displayVersion(version);
}
function addVersion(version) { state.versions.push(version); if (state.versions.length > 24) { state.versions.shift(); toast('会话最多保留 24 个版本。重要作品请导出保存。'); } }
function renderHistory() {
  $('#history-list').replaceChildren();
  $('#history-total').textContent = String(state.versions.length); $('#collection-count').textContent = String(state.versions.length);
  if (!state.versions.length) $('#history-list').append(text('div','还没有作品。选用示例、导入作品或采用生成结果后，版本才会出现在这里。','history-empty'));
  [...state.versions].reverse().forEach((version,index) => {
    const button = text('button','',`history-card${version.id === state.current?.id ? ' active' : ''}`); button.type = 'button'; button.disabled = state.busy; button.setAttribute('aria-pressed',String(version.id === state.current?.id));
    const img = document.createElement('img'); img.alt = ''; img.src = version.thumb || version.png;
    const label = document.createElement('span'); label.append(text('strong',version.name),text('small',`V${String(state.versions.length-index).padStart(2,'0')} · ${version.model === 'alex' ? 'Slim' : 'Classic'} · ${({preset:'示例',import:'导入',local:'改色',profile:'档案',ai:'AI'})[version.source] || '版本'}`));
    if(version.parentId) label.append(text('span',`↳ ${version.operation.kind === 'recolor' ? '局部改色' : version.operation.kind === 'profile' ? '档案与约束' : '沿用角色档案'}`,'version-operation'));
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
    const character=createCharacter({name:preset.name,model:'alex',brief:preset.description,identity:preset.id==='silver_hair_hoodie'?'银白色短发、蓝色眼睛。':'靛紫色长发、青色挑染、青色与淡紫色异色瞳、金色星星发夹。',outfit:preset.description,provenance:'preset'});
    version = makeVersion({name:preset.name,model:'alex',png:canvasOf(image).toDataURL('image/png'),source:'preset',presetId:preset.id,prompts:[preset.description],character,operation:{kind:'preset',description:'自研双层示例皮肤'}});
    version.thumb = renderFlat(image,'alex','front',3).toDataURL(); addVersion(version);
  }
  await displayVersion(version,{token});
  if (token !== state.selectToken) return;
  if (announce) message('assistant',`已选用示例「${preset.name}」，并加入本次会话。档案、头部双层锁定和外层保留已就绪。\n默认只改躯干与双臂基础层。可以先免费本地改色，或在「档案与范围」中选择部位后用 AI 修改。锁定头部不包含画在躯干上的长发。`);
}
async function renderPresets() {
  for (const preset of PRESETS) {
    const button = text('button','','preset-card'); button.type = 'button'; button.dataset.id = preset.id; button.dataset.category = preset.category; button.setAttribute('aria-pressed','false'); button.setAttribute('aria-label',`选用示例：${preset.name}`); button.title = '选用后加入本次会话，可继续编辑或下载';
    const thumb = text('span','','preset-thumbnail');
    const details = text('span'); details.append(text('span',preset.name,'preset-name'),text('span','选用示例','preset-category'));
    const swatches = text('span','','swatches'); swatches.setAttribute('aria-hidden','true'); preset.colors.forEach(color => { const dot = document.createElement('i'); dot.style.backgroundColor = color; swatches.append(dot); }); details.append(swatches);
    const mark = text('span','✓','selected-mark'); mark.hidden = true; button.append(thumb,details,mark);
    button.addEventListener('click',() => choosePreset(preset).catch(error => toast(error.message)));
    $('#preset-list').append(button);
    loadImage(`./assets/${preset.id}_64.png`).then(image => thumb.append(renderFlat(image,'alex','front',3))).catch(() => { thumb.textContent = '▧'; });
  }
}
function updateGenerationMode() {
  const editing=$('#continue-edit').checked && !!state.current;
  $('#continue-edit').disabled=state.busy || !state.current;
  $('#model-select').disabled=state.busy || editing;
  if(editing) $('#model-select').value=state.current.model;
  $('#edit-scope-summary').textContent=editing
    ? `AI 接纳范围：${scopeDescription({...state.current.character,locks:{...state.current.character.locks,outerLayer:true}})}。其余像素直接保留，不依赖模型遵守。`
    : '新建角色，使用所选手臂模型和当前描述。';
}
function renderConsistency(validation) {
  if (!state.current) {
    $('#character-name').textContent='等待创建角色';
    $('#character-lock-summary').textContent='选用或导入皮肤后，可设置档案与编辑范围';
    $('#local-scope').textContent='有当前皮肤后即可本地改色。';
    $('#check-structure').textContent='等待皮肤'; $('#check-protection').textContent='尚未开始编辑';
    $('#check-outer').textContent='等待皮肤'; $('#check-visual').textContent='有皮肤后再检查';
    $('#source-color').replaceChildren(text('option','请先选用、导入或生成皮肤'));
    for (const id of ['edit-character','local-edit-scope','source-color','target-color','apply-recolor','mark-reviewed']) $(`#${id}`).disabled=true;
    return;
  }
  validation ||= checkAtlas(state.image,state.current.model);
  const version=state.current, character=version.character, report=version.verification.preservation;
  $('#character-name').textContent=character.name;
  $('#character-lock-summary').textContent=`锁定：${character.locks.parts.map(part=>PART_LABELS[part]).join('、') || '无'} · ${character.locks.outerLayer?'外层保留':'本地可改外层'}`;
  $('#local-scope').textContent=`当前范围：${scopeDescription(character)}`;
  $('#check-structure').textContent=`通过 · 64×64 ${version.model==='alex'?'Slim':'Classic'}`;
  $('#check-protection').textContent=report?`保护区 ${report.protectedChanges} 像素变化 · 本次改动 ${report.changedPixels} 像素`:'无本次差分报告（不代表已验证历史修改）';
  $('#check-outer').textContent=report?`${report.outerChanges} 像素变化 · 当前${validation.outerPixels?'有外层':'无外层'}`:(validation.outerPixels?'当前双层纹理':'当前单层纹理');
  $('#check-visual').textContent=version.verification.visual==='user-confirmed'?'你已确认当前版本':'待你检查接缝与还原度';
  $('#mark-reviewed').disabled=state.busy || version.verification.visual==='user-confirmed';
  for(const id of ['edit-character','local-edit-scope']) $(`#${id}`).disabled=state.busy;
  const previous=$('#source-color').value;
  const colors=extractColors({data:pixelsOf(state.image),...patchOptions(character)});
  $('#source-color').replaceChildren();
  colors.forEach(({hex,count})=>{const option=text('option',`${hex} · ${count} px`);option.value=hex;$('#source-color').append(option);});
  if(colors.some(color=>color.hex===previous)) $('#source-color').value=previous;
  if(!colors.length) $('#source-color').append(text('option','没有可改色像素'));
  $('#source-color').disabled=state.busy || !colors.length;
  $('#apply-recolor').disabled=state.busy || !colors.length;
  $('#target-color').disabled=state.busy;
}
let profileBaseId=null;
function openCharacter() {
  if(state.busy || !state.current) return;
  const character=state.current.character; profileBaseId=state.current.id;
  $('#profile-name').value=character.name;$('#profile-identity').value=character.identity.description;$('#profile-outfit').value=character.outfit.description;
  for(const [container,selected,prefix] of [['#editable-parts',character.edit.parts,'edit'],['#locked-parts',character.locks.parts,'lock']]) {
    $(container).replaceChildren();
    for(const [part,label] of Object.entries(PART_LABELS)) {
      const el=document.createElement('label');const input=document.createElement('input');input.type='checkbox';input.id=`${prefix}-${part}`;input.value=part;input.checked=selected.includes(part);el.append(input,document.createTextNode(label));$(container).append(el);
    }
  }
  $('#preserve-outer').checked=character.locks.outerLayer;$('#profile-error').hidden=true;showDialog('#character-dialog');
}
async function saveCharacter(event) {
  event.preventDefault();if(state.busy || !state.current) return;
  try {
    if(profileBaseId!==state.current.id) throw new Error('当前版本已变化，请关闭档案后重新打开。');
    const parent=state.current, character=structuredClone(parent.character);
    character.name=$('#profile-name').value.trim();
    for(const key of ['identity','outfit']) if($(`#profile-${key}`).value!==character[key].description) character[key]={description:$(`#profile-${key}`).value,provenance:'user'};
    character.edit.parts=$$('#editable-parts input:checked').map(el=>el.value);
    character.locks.parts=$$('#locked-parts input:checked').map(el=>el.value);
    character.locks.outerLayer=$('#preserve-outer').checked;
    state.contract.assert(character);
    if(JSON.stringify(character)===JSON.stringify(parent.character)) {$('#character-dialog').close();toast('档案没有变化。');return;}
    setBusy(true);
    const before=pixelsOf(state.image);const {report}=applyPixelPatch({before,candidate:before,...patchOptions(character)});
    await commitVersion(makeVersion({...parent,character,parentId:parent.id,source:'profile',presetId:undefined,operation:{kind:'profile',description:'更新角色档案与编辑约束（未重画）'},preservation:report,visual:parent.verification.visual}));
    $('#character-dialog').close();toast('档案与范围已保存为新版本；皮肤像素未变化。');
  } catch(error) {$('#profile-error').textContent=error.message;$('#profile-error').hidden=false;}
  finally{setBusy(false);}
}
async function serializeProtected(before,data,options) {
  const png=canvasFromPixels(data).toDataURL('image/png');
  const decoded=await loadImage(png);checkAtlas(decoded,options.model);
  const actual=pixelsOf(decoded);
  const merged=applyPixelPatch({before,candidate:actual,...options});
  // Verify the encoded/decoded deliverable, not merely the pre-encoding buffer.
  if(actual.some((value,index)=>value!==merged.data[index])) throw new Error('PNG 编码后保护区发生变化，已拒绝本次结果。');
  return {png,report:merged.report};
}
async function applyLocalRecolor() {
  if(state.busy || !state.current) return;
  const parent=state.current, options=patchOptions(parent.character), from=$('#source-color').value, to=$('#target-color').value.toUpperCase();
  try {
    setBusy(true);$('#busy-label').textContent='正在应用局部改色与像素保护…';
    const before=pixelsOf(state.image);const result=recolorPixels({before,...options,from,to});
    if(!result.report.changedPixels) {$('#local-edit-feedback').textContent='没有像素发生变化：检查原色、目标色或锁定范围。未创建新版本。';toast('零像素变化，保留当前版本。');return;}
    const {png,report}=await serializeProtected(before,result.data,options);
    const description=`${scopeDescription(parent.character)}：${from} → ${to}`;
    const version=makeVersion({...parent,png,source:'local',presetId:undefined,parentId:parent.id,prompts:[...parent.prompts,`本地精确改色：${description}`].slice(-12),operation:{kind:'recolor',description,from,to,parts:options.parts,preserveOuter:options.preserveOuter},preservation:report});
    await commitVersion(version);
    $('#local-edit-feedback').textContent=`已改 ${report.changedPixels} 个像素；保护区 0 变化。原版本仍可回退。`;
    message('assistant',`本地改色完成，没有调用 API。\n${description}\n保护区逐像素保留，外层变化 ${report.outerChanges} 像素。请检查可见效果；同色像素可能属于不同物件。`);
  } catch(error) {toast(error.message);}
  finally{setBusy(false);}
}
function showCandidate(version,image,description,skillAtlas) {
  state.pending={version,description,baseId:state.current?.id || null};
  for(const id of ['candidate-before','candidate-after']) $(`#${id}`).replaceChildren();
  const addFigures=(container,source,model)=>{for(const side of ['front','back']) {const figure=document.createElement('figure');figure.className='flat-figure';figure.append(renderFlat(source,model,side,5),text('figcaption',side==='front'?'正面':'背面'));$(container).append(figure);}};
  $('#candidate-before-title').textContent = skillAtlas ? 'Skill 底稿' : '修改前';
  if (skillAtlas) addFigures('#candidate-before',skillAtlas,version.model);
  else if (version.parentId) addFigures('#candidate-before',state.image,state.current.model);
  else $('#candidate-before').append(text('p','新建角色，没有修改前纹理'));
  addFigures('#candidate-after',image,version.model);
  const report=version.verification.preservation;
  $('#candidate-report').textContent=report?`结构通过 · 改动 ${report.changedPixels} 像素 · 保护区 ${report.protectedChanges} 变化 · 外层 ${report.outerChanges} 变化。未选部位直接保留；接缝与实际还原度仍待检查。`:'新角色结构通过，请检查正背面细节与还原度。';
  showDialog('#candidate-dialog');
}
async function acceptCandidate() {
  if(state.busy || !state.pending) return;
  const pending=state.pending;
  if(pending.baseId!==(state.current?.id || null)) {state.pending=null;$('#candidate-dialog').close();toast('底稿已变化，请重新生成候选结果。');return;}
  try {
    setBusy(true);await commitVersion(pending.version);state.pending=null;$('#candidate-dialog').close();
    if($('#prompt-input').value.trim()===pending.description) {$('#prompt-input').value='';updatePromptCount();}
    message('assistant','已采用候选结果并保留原版本。角色档案与编辑约束已随版本保存；可继续局部修改，或下载 PNG。视觉检查仍需单独确认。');
  } catch(error) {toast(error.message);}
  finally{setBusy(false);}
}
function updateConfigStatus(verified=false) { $('#api-status').textContent = state.config.key ? verified ? 'API 已响应' : 'API 已配置' : '连接创作 API'; $('.status-dot').classList.toggle('connected',!!state.config.key); }
function loadConfig() {
  try {
    const saved = JSON.parse(localStorage.getItem('skin-foundry-connection') || 'null');
    if (!saved) return;
    const config = defaultConfig();
    config.base = normalizeBaseURL(saved.base);
    config.model = typeof saved.model === 'string' ? saved.model.slice(0,160) : '';
    config.mode = saved.mode === 'generate' ? 'generate' : 'edit';
    config.responseFormat = saved.responseFormat === 'b64_json' ? 'b64_json' : 'auto';
    if (typeof saved.text?.base === 'string' && typeof saved.text?.model === 'string') {
      config.text.base = saved.text.base ? normalizeBaseURL(saved.text.base) : '';
      config.text.model = saved.text.model.slice(0,160);
      if (saved.engine === 'skill' && config.text.base && config.text.model) config.engine = 'skill';
    } else if (saved.engine === 'native' && typeof saved.planner === 'string' && saved.planner) {
      if (isImageModelId(saved.planner)) {
        if (!config.model || config.model === 'gpt-image-1') config.model = saved.planner.slice(0,160);
      } else {
        config.text.base = config.base;
        config.text.model = saved.planner.slice(0,160);
      }
    }
    state.config = config;
    $('#remember-config').checked = true;
  } catch { /* Storage can be absent or denied; memory-only works. */ }
}
const imageModelGuidance = '角色设计需要对话模型。请从列表选择，或输入服务商开通的 Chat Completions 模型名。';
let modelListRequest;

function resetModelList() {
  modelListRequest?.abort();
  modelListRequest = null;
  $('#load-models').disabled = false;
  $('#api-model-list').hidden = true;
  $('#api-model-list').replaceChildren();
  $('#model-list-status').textContent = '';
}

async function loadDesignModelList() {
  resetModelList();
  const status = $('#model-list-status');
  const key = $('#api-text-key').value.trim();
  if (!key) { status.textContent = '请先填写文本 API Key。'; return; }
  const controller = new AbortController();
  modelListRequest = controller;
  $('#load-models').disabled = true;
  $('#settings-error').hidden = true;
  status.textContent = '正在读取模型…';
  try {
    const ids = await listDesignModels({base:$('#api-text-base').value, key,
      signal:AbortSignal.any([controller.signal, AbortSignal.timeout(12000)])});
    if (modelListRequest !== controller) return;
    if (!ids.length) {
      status.textContent = '此令牌的列表里没有可选的对话模型。请检查令牌分组，或手动填写模型名。';
      return;
    }
    const input = $('#api-planner');
    if (ids.length === 1 && (!input.value.trim() || isImageModelId(input.value.trim()))) input.value = ids[0];
    const select = $('#api-model-list');
    select.replaceChildren(new Option('从服务商列表选择', ''), ...ids.map(id => new Option(id, id)));
    select.value = ids.includes(input.value.trim()) ? input.value.trim() : '';
    select.hidden = false;
    status.textContent = '请选择文本令牌可用的对话模型。';
  } catch (error) {
    if (modelListRequest !== controller) return;
    status.textContent = ['TypeError','TimeoutError'].includes(error.name)
      ? '无法读取模型列表，请检查地址或网络，也可以手动输入对话模型。'
      : error.message;
  } finally {
    if (modelListRequest === controller) {
      modelListRequest = null;
      $('#load-models').disabled = false;
    }
  }
}

function updateEngineSettings() {
  resetModelList();
  const skill = $('#api-engine').value === 'skill';
  $('#planner-fields').hidden = !skill;
  for (const id of ['api-text-base','api-text-key','api-planner']) {
    $(`#${id}`).required = skill;
    $(`#${id}`).disabled = !skill;
  }
  $('#settings-error').hidden = true;
}
function openSettings() {
  $('#api-engine').value = state.config.engine;
  $('#api-planner').value = state.config.text.model;
  $('#api-text-base').value = state.config.text.base;
  $('#api-text-key').value = state.config.text.key;
  updateEngineSettings();
  for (const field of ['base','key','model','mode']) $(`#api-${field}`).value = state.config[field];
  $('#api-format').value = state.config.responseFormat;
  const wrongModel = state.config.engine === 'skill' && isImageModelId(state.config.text.model);
  $('#settings-error').textContent = wrongModel ? imageModelGuidance : '';
  $('#settings-error').hidden = !wrongModel;
  showDialog('#settings-dialog');
}
function saveConfig(event) {
  event.preventDefault();
  try {
    const base = normalizeBaseURL($('#api-base').value);
    const config = {engine:$('#api-engine').value,base,key:$('#api-key').value.trim(),model:$('#api-model').value.trim(),mode:$('#api-mode').value,responseFormat:$('#api-format').value,text:state.config.text};
    if (!config.key || !config.model) throw new Error('请输入图片 API Key 和图片模型。');
    if (config.engine === 'skill') {
      config.text = {base:normalizeBaseURL($('#api-text-base').value),key:$('#api-text-key').value.trim(),model:$('#api-planner').value.trim()};
      if (!config.text.key || !config.text.model) throw new Error('请输入文本 API Key 和对话模型。');
      if (isImageModelId(config.text.model)) throw new Error(imageModelGuidance);
    }
    state.config = config;
    const preferences = {engine:config.engine,base:config.base,model:config.model,mode:config.mode,
      responseFormat:config.responseFormat,text:{base:config.text.base,model:config.text.model}};
    try { if ($('#remember-config').checked) localStorage.setItem('skin-foundry-connection',JSON.stringify(preferences)); else localStorage.removeItem('skin-foundry-connection'); } catch { toast('浏览器不允许保存偏好；设置仍在本次页面内有效。'); }
    $('#settings-dialog').close(); $('#api-key').value = ''; updateConfigStatus();
    toast('设置已保存。点一次「生成」即可创作皮肤。');
  } catch (error) { $('#settings-error').textContent = error.message; $('#settings-error').hidden = false; }
}
function setBusy(busy) {
  state.busy = busy; $('#busy-overlay').hidden = !busy;
  for (const selector of ['#generate-button','#prompt-input','#reference-input','#remove-reference','#model-select','#continue-edit','#api-button','#import-project','#new-character','#empty-create','#empty-import','#edit-character','#local-edit-scope','#source-color','#target-color','#apply-recolor','#mark-reviewed','#accept-candidate','#character-form input','#character-form textarea','#character-form button[type="submit"]','.preset-card','.history-card','.quick-prompts button']) $$(selector).forEach(el => { el.disabled = busy; });
  $('#generate-button').firstChild.textContent = busy ? '绘制中 ' : '生成 ';
  renderConsistency();updateGenerationMode();
}
async function generate(event) {
  event?.preventDefault(); if (state.busy || state.pending) return;
  const description = $('#prompt-input').value.trim();
  if (!description) { $('#prompt-input').focus(); toast('先描述你的角色，或点选一个修改建议。'); return; }
  const current = $('#continue-edit').checked ? state.current : null;
  const model = $('#model-select').value;
  if(current && model!==current.model) {message('error','局部修改不能切换模型。请取消「基于当前皮肤修改」以新建另一种模型，原角色仍会保留。');return;}
  const character=current?state.contract.assert(current.character):createCharacter({name:[...description.replace(/\s+/g,' ')].slice(0,18).join(''),model,brief:description});
  const options=patchOptions(character,true);
  if(current && !buildEditMask(options).some(Boolean)) {message('error','没有可修改的像素。请在「档案与范围」中选择部位，并检查是否被硬锁定；尚未调用 API。',{label:'修改编辑范围',run:openCharacter});return;}
  const config = state.config;
  const skill = config.engine === 'skill';
  if (!config.key || (skill && (!config.text.key || !config.text.model || isImageModelId(config.text.model)))) { openSettings(); return; }
  if (state.reference && config.mode === 'generate') { message('error','参考图需要图片编辑接口。请在 API 设置中启用「文生图 + 图片编辑」，或先移除参考图。',{label:'打开 API 设置',run:openSettings}); return; }
  state.selectToken++;
  const previous = current?.prompts || [];
  const before=current?pixelsOf(state.image):null;
  const sourceImage=state.image;
  const hasReference = !!state.reference;
  const controller = new AbortController(); state.controller = controller;
  let timedOut = false;
  const timeout = setTimeout(() => { timedOut=true; controller.abort(); },skill ? 240000 : 180000);
  setBusy(true); $('#busy-label').textContent = skill ? '文本模型正在整理角色设计…' : '图片模型正在绘制分面纹理…';
  message('user',description + (hasReference ? '\n[已附角色参考图]' : '') + (current?`\n[局部修改：${scopeDescription({...character,locks:{...character.locks,outerLayer:true}})}]`:'\n[新建角色]'));
  try {
    const {signal} = controller;
    let design = null, skillAtlas = null;
    if (skill) {
      design = await planSkin({config:config.text, description, model, current, signal});
      if (!current) {
        $('#busy-label').textContent = 'Skill 正在绘制分面底稿…';
        skillAtlas = await loadImage(await renderSkill(design, signal));
        if (!checkAtlas(skillAtlas,model).outerPixels) throw new Error('Skill 未生成有效的外层纹理。');
        if (typeof design.name === 'string' && design.name.trim()) character.name = [...design.name.trim()].slice(0,80).join('');
      }
    }
    const images = [];
    const skillGuide = !!skillAtlas && config.mode === 'edit';
    if (skillGuide) images.push(await blobOf(createFaceSheet(skillAtlas,model,{compositeHeadFront:true})));
    else if (current && config.mode === 'edit') images.push(await blobOf(createFaceSheet(sourceImage,current.model)));
    if (state.reference) images.push(state.reference.blob);
    signal.throwIfAborted();
    $('#busy-label').textContent = '图片模型正在绘制分面纹理…';
    const prompt = buildPrompt({description,model,history:previous,hasReference,editing:!!current && images.length>0,
      character:current?character:null,protectedEdit:!!current,design,skillGuide});
    const result = await requestImage({config,prompt,images,signal});
    signal.throwIfAborted();
    $('#busy-label').textContent = '正在合成皮肤并校验…';
    const image = await loadImage(result);
    signal.throwIfAborted();
    const {canvas, validation} = assembleFaceSheet(image,model);
    if (!validation.ok) throw new Error('UV 校验失败，本次结果不会作为可用皮肤交付。');
    let finalCanvas = canvas;
    if (skillAtlas) {
      const {data} = applyPixelPatch({before:pixelsOf(skillAtlas),candidate:pixelsOf(canvas),model,
        parts:Object.keys(PART_LABELS),preserveOuter:true});
      // A fixed front overlay would hide the generated bangs, eyes or accessory.
      const [x,y,width,height] = getUV(model).head.outer.faces.front;
      for (let row = y; row < y + height; row++) data.fill(0,(row*64+x)*4,(row*64+x+width)*4);
      if (!validatePixels(data,64,64,model).outerPixels) throw new Error('合成结果缺少外层纹理。');
      finalCanvas = canvasFromPixels(data);
    }
    controller.signal.throwIfAborted(); updateConfigStatus(true);
    let png=finalCanvas.toDataURL('image/png'),report=null;
    if(current) {
      const merged=applyPixelPatch({before,candidate:pixelsOf(canvas),...options});
      if(!merged.report.changedPixels) {message('assistant','服务商已返回结果，但允许修改的区域没有像素变化。未创建新版本，原图与档案保持不变；本次 API 请求仍可能计费。');return;}
      ({png,report}=await serializeProtected(before,merged.data,options));
    }
    const candidateImage=await loadImage(png);controller.signal.throwIfAborted();
    const version = makeVersion({name:character.name,model,png,source:'ai',character,parentId:current?.id || null,prompts:[...previous,description].slice(-12),operation:{kind:current?'ai-patch':'ai-create',description,...(design?{design,renderer:'images-with-skill'}:{}),parts:current?options.parts:Object.keys(PART_LABELS),preserveOuter:!!current},preservation:report});
    const summary = current ? '已保留锁定区域、未选部位与原外层。' : skillAtlas ? '图片模型绘制的头部和服装已合成，角色正脸保留在基础层。' : '已完成基础层绘制。';
    message('assistant',`候选结果已准备。${summary}${current && config.mode==='generate'?'\n原图未发送给图片模型，请检查修改区域的接缝。':''}\n请比较正背面，再决定采用或放弃。`);
    showCandidate(version,candidateImage,description,skillAtlas);
  } catch (error) {
    if (controller.signal.aborted) message('assistant',timedOut ? '生成超时，已停止等待。请先检查服务商记录后再决定是否重试。' : '已取消本地等待，保留原有皮肤。服务商可能仍在处理并计费。');
    else { let safe = error instanceof TypeError && /fetch|network/i.test(error.message) ? '无法连接 API 或下载图片。请检查网络、HTTPS 和服务商 CORS。' : String(error.message || '生成失败。'); for (const key of [config.key,config.text.key]) if (key) safe = safe.replaceAll(key,'[密钥已隐藏]'); message('error',safe+'\n原有皮肤没有被覆盖。',{label:'填回这条描述',run:() => { $('#prompt-input').value=description; updatePromptCount(); $('#prompt-input').focus(); }}); }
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
  if (!state.current || state.busy) return;
  const version=state.current, pixels=pixelsOf(state.image);
  const project=await makeProject(version,pixels,state.contract);
  download(new Blob([JSON.stringify(project,null,2)],{type:'application/json'}),`${version.name.replace(/[<>:"/\\|?*\x00-\x1f]/g,'').slice(0,48)}.skin.json`);
}
async function importProject(file) {
  if (!file || state.busy) return;
  const token=++state.selectToken;
  if (file.size > 2 * 1024 * 1024) throw new Error('作品文件不能超过 2 MB。');
  const project=parseProject(JSON.parse(await file.text()),state.contract);
  const image=await loadImage(project.png);checkAtlas(image,project.model);
  if(project.digest && await pixelDigest(pixelsOf(image))!==project.digest) throw new Error('作品像素摘要不匹配，文件可能已修改或损坏；未导入。');
  if (state.busy || token!==state.selectToken) return;
  const version=makeVersion({...project,source:'import',parentId:null,operation:{kind:'import',description:project.legacy?'旧版作品迁移；身份设定未核实':'结构与像素摘要重验通过；历史差分未复验',importedFrom:project.importedFrom,archivedOperation:project.archivedOperation}});
  await commitVersion(version);
  toast(project.legacy?'旧版作品已迁移为角色档案；请补充身份特征。':'作品与锁定范围已恢复，像素摘要一致。视觉确认已重置。');
}

function bindEvents() {
  $('#api-engine').addEventListener('change',updateEngineSettings);
  $('#load-models').addEventListener('click',loadDesignModelList);
  for (const id of ['api-text-base','api-text-key']) $(`#${id}`).addEventListener('input',resetModelList);
  $('#api-model-list').addEventListener('change',event=>{
    if (event.target.value) $('#api-planner').value = event.target.value;
    $('#settings-error').hidden = true;
  });
  $('#api-planner').addEventListener('input', () => {
    $('#api-model-list').value = $('#api-planner').value.trim();
    $('#settings-error').hidden = true;
  });
  $('#new-character').addEventListener('click',()=>{ startNewCharacter(); $('#prompt-input').focus(); });
  $('#empty-create').addEventListener('click',()=>$('#prompt-input').focus());
  $('#empty-import').addEventListener('click',()=>$('#import-project').click());
  for(const id of ['edit-character','local-edit-scope']) $(`#${id}`).addEventListener('click',openCharacter);
  $('#character-form').addEventListener('submit',saveCharacter);
  $('#apply-recolor').addEventListener('click',applyLocalRecolor);
  $('#continue-edit').addEventListener('change',updateGenerationMode);
  $('#mark-reviewed').addEventListener('click',()=>{if(state.current && !state.busy){state.current.verification.visual='user-confirmed';renderConsistency();toast('已记录你对当前版本的视觉确认。');}});
  $('#accept-candidate').addEventListener('click',acceptCandidate);
  $('#discard-candidate').addEventListener('click',()=>$('#candidate-dialog').close());
  $('#candidate-dialog').addEventListener('close',()=>{if(state.pending){state.pending=null;message('assistant','已放弃候选结果，当前皮肤与角色档案未改变。描述仍在输入框中，可以调整后重试。');}});
  $('#api-button').addEventListener('click',openSettings); $('#settings-form').addEventListener('submit',saveConfig);
  $('#clear-config').addEventListener('click',() => { state.config=defaultConfig(); try { localStorage.removeItem('skin-foundry-connection'); } catch {} $('#remember-config').checked=false; updateConfigStatus(); openSettings(); toast('密钥和已保存的连接偏好已清除。'); });
  $$('.close-dialog').forEach(button=>button.addEventListener('click',()=>button.closest('dialog').close()));
  $('#settings-dialog').addEventListener('close',()=>{ $('#api-key').value=''; $('#api-text-key').value=''; resetModelList(); });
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
  $$('.quick-prompts button').forEach(button=>button.addEventListener('click',()=>{$('#prompt-input').value=state.current && $('#continue-edit').checked ? button.dataset.prompt : button.dataset.createPrompt;updatePromptCount();$('#prompt-input').focus();}));
  $('#cancel-generation').addEventListener('click',()=>state.controller?.abort());
  $('#reference-input').addEventListener('change',event=>{attachReference(event.target.files[0]).catch(error=>toast(error.message));event.target.value='';});
  $('#remove-reference').addEventListener('click',()=>{referenceToken++;state.reference=null;$('#reference-preview').hidden=true;$('#reference-thumb').removeAttribute('src');});
  $('#download-skin').addEventListener('click',async()=>{if(state.image)try{checkAtlas(state.image,state.current.model);download(await blobOf(canvasOf(state.image)),`${currentName()}_${state.current.model}_64.png`);}catch(error){toast(error.message);}});
  $('#export-project').addEventListener('click',()=>exportProject().catch(error=>toast(error.message)));
  $('#import-project').addEventListener('change',event=>{importProject(event.target.files[0]).catch(error=>toast(error instanceof SyntaxError?'作品 JSON 无法解析。':error.message));event.target.value='';});
  document.addEventListener('visibilitychange',()=>{if(state.viewer)state.viewer.renderPaused=document.hidden;});
  window.addEventListener('pagehide',()=>{state.controller?.abort();modelListRequest?.abort();state.config.key='';state.config.text.key='';});
}
async function start() {
  const response=await fetch('./contracts/character.schema.json');
  if(!response.ok) throw new Error('角色规范文件加载失败。');
  state.contract=createCharacterContract(await response.json());
  bindEvents();loadConfig();initializeViewer();await renderPresets();
  startNewCharacter();
}
start().catch(()=>toast('页面初始化失败，请刷新或检查静态文件是否完整。'));
