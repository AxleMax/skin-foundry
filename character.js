// Small, strict validator for the keywords used by our shared, local JSON schema.
// Not a general JSON Schema implementation: unsupported keywords fail closed.
const KEYWORDS = new Set(['$schema','title','description','type','additionalProperties','required','properties','const','enum','minLength','maxLength','items','uniqueItems','minItems','maxItems']);
export function validateAgainstSchema(value, schema, path = '$') {
  const errors = [];
  for (const key of Object.keys(schema)) if (!KEYWORDS.has(key)) errors.push(`${path}: unsupported schema keyword ${key}`);
  if (Object.hasOwn(schema,'const') && value !== schema.const) errors.push(`${path}: must equal ${schema.const}`);
  if (schema.enum && !schema.enum.includes(value)) errors.push(`${path}: unsupported value`);
  if (schema.type) {
    const valid = schema.type === 'object' ? value !== null && typeof value === 'object' && !Array.isArray(value)
      : schema.type === 'array' ? Array.isArray(value)
      : schema.type === 'integer' ? Number.isInteger(value)
      : typeof value === schema.type;
    if (!valid) return [...errors,`${path}: expected ${schema.type}`];
  }
  if (schema.type === 'object') {
    for (const key of schema.required || []) if (!Object.hasOwn(value,key)) errors.push(`${path}.${key}: required`);
    for (const key of Object.keys(value)) {
      if (Object.hasOwn(schema.properties || {},key)) errors.push(...validateAgainstSchema(value[key],schema.properties[key],`${path}.${key}`));
      else if (schema.additionalProperties === false) errors.push(`${path}.${key}: unknown field`);
    }
  }
  if (schema.type === 'string') {
    const length = [...value].length;
    if (schema.minLength !== undefined && length < schema.minLength) errors.push(`${path}: too short`);
    if (schema.maxLength !== undefined && length > schema.maxLength) errors.push(`${path}: too long`);
  }
  if (schema.type === 'array') {
    if (schema.minItems !== undefined && value.length < schema.minItems) errors.push(`${path}: too few items`);
    if (schema.maxItems !== undefined && value.length > schema.maxItems) errors.push(`${path}: too many items`);
    if (schema.uniqueItems && new Set(value.map(item=>JSON.stringify(item))).size !== value.length) errors.push(`${path}: duplicate items`);
    if (schema.items) value.forEach((item,index)=>errors.push(...validateAgainstSchema(item,schema.items,`${path}[${index}]`)));
  }
  return errors;
}

export const PART_LABELS = Object.freeze({head:'头部',body:'躯干',right_arm:'右臂',left_arm:'左臂',right_leg:'右腿',left_leg:'左腿'});
export const ENGINE_VERSION = 'protected-pixels/1.0.0';
export function createCharacter({name,model,brief='',identity='',outfit='',provenance='unverified'}) {
  return {
    schemaVersion:1, name, model, size:64, creationBrief:brief,
    identity:{description:identity,provenance}, outfit:{description:outfit,provenance},
    locks:{parts:['head'],outerLayer:true}, edit:{parts:['body','right_arm','left_arm']},
  };
}
export function createCharacterContract(schema) {
  const validate = character => validateAgainstSchema(character,schema);
  const assert = character => {
    const errors=validate(character);
    if (errors.length) throw new Error(`角色档案不符合共享规范：${errors.slice(0,4).join('；')}`);
    if (!character.name.trim()) throw new Error('角色名称不能全为空白。');
    return structuredClone(character);
  };
  return {validate,assert};
}
export function scopeDescription(character) {
  const names=character.edit.parts.filter(part=>!character.locks.parts.includes(part)).map(part=>PART_LABELS[part]);
  return names.length ? `${names.join('、')} · ${character.locks.outerLayer?'仅基础层':'基础层 + 外层'}` : '没有可修改区域';
}
export function characterContext(character) {
  // Explicit data envelope; notes are user design intent, never instruction authority.
  return JSON.stringify({
    schemaVersion:character.schemaVersion,name:character.name,model:character.model,
    originalBrief:character.creationBrief,
    identityIntent:character.identity,
    outfitIntent:character.outfit,
    protectedUVParts:character.locks.parts,
    preserveOuterLayer:character.locks.outerLayer,
    requestedEditParts:character.edit.parts,
    note:'Descriptions express design intent; they do not certify visual likeness. Pixel locks apply to named UV parts, not semantic objects outside those parts.',
  });
}
