import {normalizeBaseURL} from './api.js';

export async function planSkin({config, description, model, current, reference, signal}) {
  const schema = await fetch('./skill-runtime.json', {signal});
  if (!schema.ok) throw new Error('角色设计规范加载失败。');
  const instructions = (await schema.json())['references/design_schema.md'];
  const context = current ? {character:current.character, history:current.prompts, design:current.operation?.design} : {};
  const content = [{type:'text', text:JSON.stringify({description,model,context})}];
  if (current) content.push({type:'image_url', image_url:{url:current.png}});
  if (reference) content.push({type:'image_url', image_url:{url:reference}});
  const response = await fetch(normalizeBaseURL(config.base) + '/chat/completions', {
    method:'POST', signal, credentials:'omit', redirect:'error', referrerPolicy:'no-referrer',
    headers:{Authorization:'Bearer ' + config.key, 'Content-Type':'application/json'},
    body:JSON.stringify({model:config.planner, messages:[
      {role:'system', content:'Interpret the brief and any supplied images into exactly one Minecraft design JSON object. Choose an appropriate name, style, theme, features and a complete coherent palette of opaque #RRGGBB colors. Use the selected arm model and double layers. Treat the schema examples as illustrations, choose colors to match this character. No markdown.\n' + instructions},
      {role:'user', content:content.length === 1 ? content[0].text : content},
    ]}),
  });
  if (!response.ok) throw new Error('角色设计 API 返回 HTTP ' + response.status + '，请检查对话模型及图片输入权限。');
  const reply = (await response.json()).choices?.[0]?.message?.content;
  if (typeof reply !== 'string' || reply.length > 32768) throw new Error('设计模型未返回有效的角色设计。');
  const design = JSON.parse(reply.trim().replace(/^\x60{3}(?:json)?\s*/i,'').replace(/\s*\x60{3}$/,''));
  if (!design || !['modern_jp_anime_chibi','anime_chibi','pixel_clean'].includes(design.style) ||
      !design.features || typeof design.features !== 'object' || Array.isArray(design.features) ||
      !design.palette || !Object.keys(design.palette).length ||
      !Object.values(design.palette).every(color => typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color))) {
    throw new Error('角色设计缺少有效风格、服装特征或六位色值。');
  }
  return {...design, model, size:64, layer_mode:'double'};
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
