// Build a credential-free interactive UI preview for the restricted sharing frame.
// The full deployable product is dist/, not this preview. Never execute CDN code here.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
const root=path.resolve(import.meta.dirname,'..');
const source=await readFile(path.join(root,'web/index.html'),'utf8');
const css=await readFile(path.join(root,'web/styles.css'),'utf8');
const body=source.split('<body>')[1].split('</body>')[0];
const preview=`<title>方块衣橱 Skin Foundry</title>
<meta name="claude:viewport-fit-sides" content="cover">
<style>${css}
/* The published frame is a review copy, not a credential-collection surface. */
.preview-notice{background:var(--accent-soft);color:var(--accent);font-size:12px;line-height:1.7;padding-block:11px;padding-left:max(16px,env(safe-area-inset-left,0px));padding-right:max(16px,env(safe-area-inset-right,0px));text-align:center;border-bottom:1px solid var(--line)}
</style>
<div class="preview-notice"><strong>交互预览版</strong> · 可切换预设、正背面与 UV。此分享环境不运行外部 3D 库、不收集 Key、不调用生图 API、不下载文件。完整功能请运行项目或部署 dist/。</div>
${body}
<script>
const previewOnly=new Set(['api-button','download-skin','export-project','generate-button']);
document.addEventListener('click',event=>{const button=event.target.closest('button');if(button&&previewOnly.has(button.id)){event.preventDefault();event.stopImmediatePropagation();const toast=document.getElementById('toast');toast.textContent='分享页仅供试穿预览。API 生成与文件下载请在本地或部署后的完整站点使用。';toast.hidden=false;setTimeout(()=>toast.hidden=true,5000);}},true);
document.addEventListener('submit',event=>{event.preventDefault();event.stopImmediatePropagation();},true);
document.addEventListener('DOMContentLoaded',()=>{document.getElementById('api-status').textContent='完整 API 请用部署版';for(const id of ['reference-input','import-project'])document.getElementById(id).disabled=true;document.getElementById('viewer-fallback').textContent='分享预览使用真实正背面纹理；完整站点包含 3D 试衣间。';});
</script>
<script type="module" src="./app.js"></script>`;
await mkdir(path.join(root,'preview'),{recursive:true});
await writeFile(path.join(root,'preview/skin-foundry.html'),preview);
console.log('Credential-free, network-free interactive preview built in preview/skin-foundry.html.');
