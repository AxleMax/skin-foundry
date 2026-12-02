import {normalizeBaseURL} from './api.js';

const imageEndpoints = new Set(['image-generation', 'image-edit', 'image-edits']);
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);

export function isImageModelId(id) {
  return /^(?:gpt-image-|chatgpt-image-|dall-e-)/i.test(id);
}

export async function listDesignModels({base, key, signal}) {
  const response = await fetch(normalizeBaseURL(base) + '/models', {
    headers:{Authorization:`Bearer ${key}`},
    signal, credentials:'omit', redirect:'error', referrerPolicy:'no-referrer', cache:'no-store',
  });
  if (!response.ok) throw new Error(`模型列表返回 HTTP ${response.status}。请检查地址、令牌权限，或手动输入对话模型。`);
  const payload = await response.json().catch(() => null);
  if (!Array.isArray(payload?.data)) throw new Error('服务商未返回兼容的模型列表。请手动输入对话模型。');
  const ids = new Set();
  for (const model of payload.data) {
    const id = model?.id;
    if (typeof id !== 'string' || !id || id.length > 160 || id.trim() !== id || isImageModelId(id)) continue;
    // Some gateways publish endpoint types. The standard list may omit them.
    const endpoints = model.supported_endpoint_types;
    if (Array.isArray(endpoints) && endpoints.length && endpoints.every(type => imageEndpoints.has(type))) continue;
    ids.add(id);
  }
  return [...ids].sort((a,b) => a.localeCompare(b));
}

export async function planSkin({config, description, model, current, signal}) {
  const schema = await fetch('./skill-runtime.json', {signal});
  if (!schema.ok) throw new Error('角色设计规范加载失败。');
  const instructions = (await schema.json())['references/design_schema.md'];
  const context = current ? {character:current.character, history:current.prompts, design:current.operation?.design} : {};
  const response = await fetch(normalizeBaseURL(config.base) + '/chat/completions', {
    method:'POST', signal, credentials:'omit', redirect:'error', referrerPolicy:'no-referrer',
    headers:{Authorization:'Bearer ' + config.key, 'Content-Type':'application/json'},
    body:JSON.stringify({model:config.model, messages:[
      {role:'system', content:'Interpret the brief into exactly one Minecraft design JSON object. Choose a name, style, theme, features and coherent opaque #RRGGBB palette. In an appearance string (at most 1000 characters), preserve explicit identity traits such as eye color, silhouette, hair accessory and signature emblem. Prioritize the most recognizable traits and specify their placement on the head, chest, back or limbs with simple native-pixel shapes. Render traits unsupported by the Skill template through this description for the image model. Use one palette across head and clothing, the selected arm model, and double layers. No markdown.\n' + instructions},
      {role:'user', content:JSON.stringify({description,model,context})},
    ]}),
  });
  if (!response.ok) {
    throw new Error(`文本 API 返回 HTTP ${response.status}。请检查文本地址、模型及令牌权限。`);
  }
  const reply = (await response.json()).choices?.[0]?.message?.content;
  if (typeof reply !== 'string' || reply.length > 32768) throw new Error('设计模型未返回有效的角色设计。');
  let design;
  try { design = JSON.parse(reply.trim().replace(/^\x60{3}(?:json)?\s*/i,'').replace(/\s*\x60{3}$/,'')); }
  catch { throw new Error('文本模型没有返回可读取的角色设计 JSON。'); }
  if (!design || !['modern_jp_anime_chibi','anime_chibi','pixel_clean'].includes(design.style) ||
      !isRecord(design.features) || !isRecord(design.palette) || !Object.keys(design.palette).length ||
      !Object.values(design.palette).every(color => typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color))) {
    throw new Error('角色设计缺少有效风格、服装特征或六位色值。');
  }
  const {name, style, palette, features, art_constraints, appearance} = design;
  return {name, style, palette, features, art_constraints, model, size:64, layer_mode:'double',
    appearance:typeof appearance === 'string' ? appearance.slice(0,1000) : ''};
}

export function renderSkill(design, signal) {
  signal.throwIfAborted();
  return new Promise((resolve,reject) => {
    const worker = new Worker(new URL('./skill-worker.js', import.meta.url));
    function finish(callback, value) {
      worker.terminate();
      signal.removeEventListener('abort', abort);
      callback(value);
    }
    function abort() { finish(reject, signal.reason); }
    signal.addEventListener('abort', abort, {once:true});
    worker.onerror = event => finish(reject, new Error(event.message || '皮肤绘制器启动失败'));
    worker.onmessage = ({data}) => data.error ? finish(reject,new Error(data.error)) : finish(resolve,new Blob([data.bytes],{type:'image/png'}));
    worker.postMessage(design);
  });
}
