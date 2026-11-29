// Serve only the built closure page on loopback, with the same privacy headers as production.
import { createServer } from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const root = new URL('../../build/run-share-web/', import.meta.url);
const parsedHeaders = (await readFile(new URL('_headers', root), 'utf8')).trim().split(/\r?\n/).slice(1);
const headers = Object.fromEntries(parsedHeaders.map(line => {
  const colon = line.indexOf(':');
  return [line.slice(0, colon).trim(), line.slice(colon + 1).trim()];
}));
const html = await readFile(new URL('index.html', root));
const robots = await readFile(new URL('robots.txt', root));
const server = createServer((req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  if (['/', '/index.html', '/share/', '/share/index.html'].includes(pathname)) {
    res.writeHead(200, { ...headers, 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
  } else if (pathname === '/robots.txt') {
    res.writeHead(200, { ...headers, 'Content-Type': 'text/plain' });
    res.end(robots);
  } else {
    res.writeHead(404, headers);
    res.end();
  }
});
server.listen(0, '127.0.0.1', async () => {
  const origin = 'http://127.0.0.1:' + server.address().port;
  const report = new URL('../../.cache/run-share-qa/', import.meta.url);
  await mkdir(report, { recursive: true });
  await writeFile(new URL('server.json', report), JSON.stringify({ origin }));
  console.log(origin);
});
