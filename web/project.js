import { createCharacter, ENGINE_VERSION, normalizeSkinDesign } from './character.js';

const PNG_PATTERN = /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/;
const bounded = (value,max) => typeof value === 'string' ? [...value].slice(0,max).join('') : '';
const record = value => value && typeof value === 'object' && !Array.isArray(value);

export async function pixelDigest(pixels) {
  if (!(pixels instanceof Uint8Array || pixels instanceof Uint8ClampedArray) || pixels.length !== 64*64*4) throw new Error('像素摘要要求 64×64 RGBA 数据。');
  if (!globalThis.crypto?.subtle) throw new Error('作品完整性校验需要 HTTPS 或 localhost 安全环境。');
  const hash=await crypto.subtle.digest('SHA-256',new Uint8Array(pixels));
  return [...new Uint8Array(hash)].map(byte=>byte.toString(16).padStart(2,'0')).join('');
}

export function parseProject(project, contract) {
  if (!record(project) || project.format !== 'skin-foundry-project' || ![1,2].includes(project.version)) throw new Error('不是支持的方块衣橱作品文件。');
  if (typeof project.png !== 'string' || project.png.length > 1500000 || !PNG_PATTERN.test(project.png)) throw new Error('作品缺少有效的 PNG 数据。');
  if (!['alex','steve'].includes(project.model)) throw new Error('作品模型无效。');
  const prompts=Array.isArray(project.prompts) ? project.prompts.filter(item=>typeof item==='string').slice(-12).map(item=>bounded(item,1800)) : [];
  const name=bounded(project.name,80).trim() || '导入的角色';
  const character=project.version===1
    ? createCharacter({name,model:project.model,brief:prompts[0] || '',identity:'',outfit:''})
    : contract.assert(project.character);
  contract.assert(character);
  if (character.model !== project.model || character.name !== name) throw new Error('作品与角色档案的名称或模型不一致。');
  let digest=null;
  let digestEncoding;
  let design;
  if (project.version===2) {
    if (!record(project.integrity) || project.integrity.algorithm!=='SHA-256' || typeof project.integrity.pixels!=='string' || !/^[0-9a-f]{64}$/.test(project.integrity.pixels)) throw new Error('v2 作品缺少有效的像素 SHA-256 摘要。');
    digest=project.integrity.pixels;
    digestEncoding=project.integrity.encoding;
    if (digestEncoding !== undefined && digestEncoding !== 'raw-rgba') throw new Error('作品像素摘要格式不受支持。');
    if (project.design !== undefined) {
      if (project.design?.model !== project.model) throw new Error('角色设计与作品的手臂模型不一致。');
      design=normalizeSkinDesign(project.design,project.model);
    } else if (project.revision?.operation?.design?.model === project.model) {
      // Older v2 files stored the plan in the originating operation.
      try { design=normalizeSkinDesign(project.revision.operation.design,project.model); } catch { /* Keep legacy artwork importable. */ }
    }
  }
  // Do not trust imported verification claims. Structure/digest are rechecked by the
  // caller; visual approval is reset, and old protected-change counts aren't proof.
  return {
    name,model:project.model,png:project.png,character,prompts,digest,digestEncoding,design,
    legacy:project.version===1,
    importedFrom:bounded(project.revision?.id,80) || null,
    archivedOperation:record(project.revision?.operation) ? {
      kind:bounded(project.revision.operation.kind,40),description:bounded(project.revision.operation.description,1800),
    } : null,
  };
}

export async function makeProject(version, pixels, contract) {
  const character=contract.assert(version.character);
  if (character.model !== version.model || character.name !== version.name) throw new Error('版本与角色档案不一致，未导出。');
  return {
    format:'skin-foundry-project',version:2,name:version.name,model:version.model,png:version.png,
    character,prompts:[...(version.prompts || [])],
    ...(version.design ? {design:normalizeSkinDesign(version.design,version.model)} : {}),
    revision:{id:version.id,parentId:version.parentId || null,created:version.created,engine:ENGINE_VERSION,operation:structuredClone(version.operation || {kind:'snapshot',description:''})},
    integrity:{algorithm:'SHA-256',encoding:'raw-rgba',pixels:await pixelDigest(pixels)},
    verification:{structure:true,preservation:version.verification?.preservation || null,visual:version.verification?.visual || 'pending'},
  };
}
