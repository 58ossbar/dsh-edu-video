/**
 * Dependency-free client build.
 *
 * src/client.js assigns window.SHOTClient; this script appends the DSH module
 * loader registration to produce dist/client.js.
 */
import fs from 'node:fs/promises';

const source = await fs.readFile('src/client.js', 'utf8');
const footer = [
  '',
  "window.__ModuleLoader__.load({",
  "  id: 'dsh-edu-video',",
  '  factory(require) {',
  '    return window.SHOTClient.factory(require);',
  '  },',
  '});',
  '',
].join('\n');

await fs.mkdir('dist', { recursive: true });
await fs.writeFile('dist/client.js', `${source}${footer}`, 'utf8');
const info = await fs.stat('dist/client.js');
console.log(`dist/client.js ${(info.size / 1024).toFixed(1)} KiB`);
