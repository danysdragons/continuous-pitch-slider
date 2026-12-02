import { mkdir, copyFile, cp, rm, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const output = new URL('dist/', root);
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
for (const file of ['styles.css', 'favicon.svg']) {
  await copyFile(new URL(file, root), new URL(file, output));
}
await cp(new URL('src/', root), new URL('src/', output), { recursive: true });
// Give each published asset its own URL so cached modules match the page that loads them.
let html = await readFile(new URL('index.html', root), 'utf8');
const version = (content) => createHash('sha256').update(content).digest('hex').slice(0, 16);
let app = await readFile(new URL('src/app.js', root), 'utf8');
for (const name of ['pitch', 'audio']) {
  const content = await readFile(new URL(`src/${name}.js`, root));
  app = app.replace(`'./${name}.js'`, `'./${name}.js?v=${version(content)}'`);
}
await writeFile(new URL('src/app.js', output), app);
const css = await readFile(new URL('styles.css', root));
html = html.replace('./src/app.js', `./src/app.js?v=${version(app)}`)
  .replace('./styles.css', `./styles.css?v=${version(css)}`);
await writeFile(new URL('index.html', output), html);
console.log(`Built static app: ${fileURLToPath(output)}`);
