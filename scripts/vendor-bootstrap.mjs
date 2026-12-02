import { copyFile, mkdir } from 'node:fs/promises';

const target = new URL('../assets/vendor/bootstrap/', import.meta.url);
await mkdir(target, { recursive: true });
for (const [source, name] of [['dist/css/bootstrap.min.css', 'bootstrap.min.css'],
  ['dist/css/bootstrap.min.css.map', 'bootstrap.min.css.map'], ['LICENSE', 'LICENSE']]) {
  await copyFile(new URL('../node_modules/bootstrap/' + source, import.meta.url), new URL(name, target));
}
