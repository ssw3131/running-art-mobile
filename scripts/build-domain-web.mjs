import { mkdir, copyFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { buildShareWeb } from './build-share-web.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
for (const site of ['company', 'runpen']) {
  const destination = path.join(root, 'build/domain-web', site);
  await mkdir(destination, { recursive: true });
  for (const file of ['index.html', '404.html', '_headers']) {
    await copyFile(path.join(root, 'web/domains', site, file), path.join(destination, file));
  }
}
await buildShareWeb(new URL('../build/domain-web/runpen/share/', import.meta.url), true);
console.log('Built company and RunPen domain assets; no policy drafts or private records included.');
