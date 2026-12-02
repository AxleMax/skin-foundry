/* One isolated interpreter per candidate. Terminating the worker cancels rendering. */
self.onmessage = async ({data: design}) => {
  try {
    const indexURL = new URL('./vendor/pyodide-0.27.7/', self.location.href).href;
    importScripts(indexURL + 'pyodide.js');
    const runtime = await loadPyodide({indexURL});
    await runtime.loadPackage('pillow');
    const response = await fetch('./skill-runtime.json');
    if (!response.ok) throw new Error('皮肤绘制器加载失败');
    for (const [file, source] of Object.entries(await response.json())) {
      runtime.FS.mkdirTree('/skill/' + file.split('/')[0]);
      runtime.FS.writeFile('/skill/' + file, source);
    }
    runtime.globals.set('design_json', JSON.stringify(design));
    runtime.runPython(`
import json, sys
sys.path.insert(0, '/skill/scripts')
from PIL import Image
# Pillow 10 exposes this sequence under its original API name.
if not hasattr(Image.Image, "get_flattened_data"):
    Image.Image.get_flattened_data = Image.Image.getdata
from skin_generator import build_skin
from skin_validator import validate_skin
design = json.loads(design_json)
atlas, uv = build_skin(design, 64, design["model"])
atlas.save('/skin.png')
report = validate_skin('/skin.png', uv['model'])
if not report['ok']:
    raise ValueError(' / '.join(report['errors']))
`);
    const bytes = runtime.FS.readFile('/skin.png');
    self.postMessage({bytes}, [bytes.buffer]);
  } catch (error) {
    self.postMessage({error: String(error.message || error).split('\n').filter(Boolean).at(-1)});
  }
};
