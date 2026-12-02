import { readFile, writeFile } from 'node:fs/promises';

export async function syncSkill() {
  const root = new URL('../plugin/skills/minecraft-skin-artist/', import.meta.url);
  const paths = [
    ...['skin_generator', 'skin_validator', 'style_validator', 'uv_mapper', 'anime_artist', 'premium_artist'].map(name => 'scripts/' + name + '.py'),
    'assets/uv_alex_64.json', 'assets/uv_steve_64.json', 'references/design_schema.md',
  ];
  const files = await Promise.all(paths.map(async name => [name, await readFile(new URL(name, root), 'utf8')]));
  await writeFile(new URL('../web/skill-runtime.json', import.meta.url), JSON.stringify(Object.fromEntries(files)));
}
