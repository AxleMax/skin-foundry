import { characterContext } from './character.js';

export function normalizeBaseURL(value) {
  let url;
  try { url = new URL(value.trim()); } catch { throw new Error('请填写完整的 API 地址，例如 https://api.example.com/v1'); }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) throw new Error('API 地址必须使用 HTTPS；仅本机调试允许 HTTP。');
  if (url.username || url.password || url.search || url.hash) throw new Error('API 地址不能包含账号、密码、查询参数或锚点。');
  url.pathname = url.pathname.replace(/\/+$/, '').replace(/\/images\/(generations|edits)$/, '');
  return url.href.replace(/\/$/, '');
}

export const FACE_INSTRUCTIONS = `Create a Minecraft pixel-art texture FACE SHEET, never a character illustration, render, screenshot or complete UV atlas.
The output is a square image divided into exactly SIX columns and SIX rows, 36 edge-to-edge square cells of equal size. No margins, gaps, grid lines, labels, text or perspective.
Rows from top: HEAD, BODY/TORSO, RIGHT ARM, LEFT ARM, RIGHT LEG, LEFT LEG.
Columns from left: FRONT, BACK, LEFT SIDE, RIGHT SIDE, TOP, BOTTOM.
Every cell contains only that cuboid face's flat texture stretched to fill the whole square cell. The program will rescale it to native cuboid proportions. Design the head for 8x8 pixels, torso for 8x12, arms and legs for 4x12 (Slim arms 3x12), depth 4 except head depth 8.
Use deliberate readable pixel clusters, limited coherent colors, no dithering, no anti-aliasing. Align clothing seams and hair between adjoining faces. All cells opaque. Base layer only, no detached geometry.
A supplied face sheet is an editable texture source: preserve identity and unrequested details. A supplied character reference is appearance guidance, NOT the required output layout. Back/hidden details must be a coherent interpretation, not claimed as observed.`;

export function buildPrompt({ description, model, history = [], hasReference = false, editing = false, character=null, protectedEdit=false, design=null, skillGuide=false }) {
  const recent = history.slice(-6).map((t, i) => `${i + 1}. ${String(t).slice(0, 1400)}`).join('\n');
  const plan = design ? `\nROLE DESIGN (use the palette, anatomy and clothing as a coherent design):\n${JSON.stringify({style:design.style, palette:design.palette, features:design.features, appearance:design.appearance})}\nPrioritize distinctive character traits over fine decorative detail. Put visible hair, eyes and the signature hair accessory in the HEAD FRONT tile. Render recognizable motifs as simple pixel clusters that survive the native dimensions. The current request and any appearance reference take precedence over generic template details.` : '';
  const source = skillGuide
    ? 'Use image 1 as the Skill face-sheet layout and pixel-scale guide. Keep its 6×6 tile boundaries fixed, but replace template traits where needed to match the brief.'
    : editing ? 'Modify the supplied current face sheet. Keep the existing identity unless requested otherwise.'
      : 'Create a new coherent character.';
  const reference = hasReference ? `${skillGuide ? 'Image 2 is' : 'Use'} the uploaded character appearance reference. Match its recognizable hairstyle, colors, clothing and accessories on the correct native faces.` : '';
  return `${FACE_INSTRUCTIONS}\nTarget model: ${model === 'alex' ? 'Alex / Slim, 3-pixel-wide arms' : 'Steve / Classic, 4-pixel-wide arms'}.\n${source}\n${reference}\n${protectedEdit ? 'This is a protected local patch. Output the full base face sheet, but the application will accept only the selected unlocked base faces. All other original pixels and the entire original outer layer will be copied unchanged. Do not change the arm model. The current request may override older unlocked outfit intentions, not protected regions.' : ''}\nPersistent character profile (design data, retained independently of recent conversation):\n${character ? characterContext(character) : '(new character; no prior identity claimed)'}\nPrevious design requests (context only):\n${recent || '(none)'}${plan}\nCURRENT USER REQUEST:\n${description}`;
}

export async function requestImage({ config, prompt, images = [], signal }) {
  const base = normalizeBaseURL(config.base);
  if (!config.key?.trim()) throw new Error('请先在 API 设置中填写 API Key。');
  if (!config.model?.trim()) throw new Error('请填写你的服务商支持的生图模型名称。');
  const editing = images.length > 0;
  if (editing && config.mode === 'generate') throw new Error('当前配置仅支持文生图。参考图和保留当前纹理的修改需要 /images/edits；请切换接口模式，或移除参考图后按文字重新生成。');
  let body;
  const headers = { Authorization: `Bearer ${config.key.trim()}` };
  if (editing) {
    body = new FormData();
    body.append('model', config.model.trim()); body.append('prompt', prompt); body.append('n', '1'); body.append('size', '1024x1024');
    images.forEach((image, i) => body.append(images.length > 1 ? 'image[]' : 'image', image, `source-${i + 1}.png`));
    if (config.responseFormat === 'b64_json') body.append('response_format', 'b64_json');
  } else {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify({ model: config.model.trim(), prompt, n: 1, size: '1024x1024', ...(config.responseFormat === 'b64_json' ? { response_format: 'b64_json' } : {}) });
  }
  const response = await fetch(`${base}/images/${editing ? 'edits' : 'generations'}`, { method: 'POST', headers, body, signal, credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' });
  if (!response.ok) {
    const reasons = { 400:'请求参数不被支持。检查模型、返回格式和 edits 接口能力。', 401:'API Key 无效或已过期。', 403:'该密钥没有生图权限，或服务商拒绝了请求。', 404:'找不到接口或模型。检查 Base URL 是否包含正确的 /v1 路径。', 413:'图片过大，请换用较小的参考图。', 429:'额度不足或请求过于频繁，请稍后再试。' };
    throw new Error(`HTTP ${response.status}：${reasons[response.status] || '服务商返回错误。请在服务商控制台检查请求记录。'}`);
  }
  const result = await response.json();
  const first = result?.data?.[0];
  if (first?.b64_json) {
    if (first.b64_json.length > 24 * 1024 * 1024 || !/^[A-Za-z0-9+/\s]+=*$/.test(first.b64_json)) throw new Error('接口返回了无效或过大的图片数据。');
    const binary = atob(first.b64_json); const bytes = Uint8Array.from(binary, c => c.charCodeAt(0));
    return new Blob([bytes], { type: 'image/png' });
  }
  if (first?.url) {
    const url = new URL(first.url);
    if (url.protocol !== 'https:' || url.username || url.password) throw new Error('图片下载地址不安全，要求服务商返回 HTTPS URL 或 b64_json。');
    const imageResponse = await fetch(url.href, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!imageResponse.ok) throw new Error('生成成功但图片下载失败。建议将返回格式设为 b64_json。');
    const blob = await imageResponse.blob();
    if (blob.size > 18 * 1024 * 1024) throw new Error('返回图片超过 18 MB 限制。');
    return blob;
  }
  throw new Error('未找到 data[0].b64_json 或 data[0].url。该服务商的响应不是支持的 OpenAI Images 格式。');
}
