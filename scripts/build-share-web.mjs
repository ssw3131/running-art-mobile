import { copyFile, mkdir, rm } from 'node:fs/promises';

const source = new URL('../web/run-share/', import.meta.url);
export async function buildShareWeb(destination, nested = false) {
  await mkdir(destination, { recursive: true });
  // Old viewer builds may still contain RPC configuration and map code.
  const obsolete = ['config.json', 'app.js', 'model.js', 'map-provider.js', 'style.css'];
  if (nested) obsolete.push('_headers');
  for (const name of obsolete) await rm(new URL(name, destination), { force: true });
  const files = nested ? ['index.html', 'robots.txt'] : ['index.html', 'robots.txt', '_headers'];
  for (const name of files) await copyFile(new URL(name, source), new URL(name, destination));
}
const workerAssets = new URL('../build/run-share-web/', import.meta.url);
await buildShareWeb(workerAssets);
await buildShareWeb(new URL('share/', workerAssets), true);
