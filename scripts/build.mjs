import { syncSkill } from './sync-skill.mjs';
await syncSkill();
import { mkdir, copyFile, readdir, cp } from 'node:fs/promises';
import path from 'node:path';
const root = path.resolve(import.meta.dirname, '..');
await mkdir(path.join(root, 'dist'), { recursive: true });
await cp(path.join(root, 'web'), path.join(root, 'dist'), { recursive: true });
const source = path.join(root, 'plugin/skills/minecraft-skin-artist/examples');
await mkdir(path.join(root, 'dist/assets'), { recursive: true });
for (const name of await readdir(source)) {
  if (name.endsWith('_64.png')) await copyFile(path.join(source, name), path.join(root, 'dist/assets', name));
}
console.log('Static site built in dist/ (no credentials, no server runtime).');
