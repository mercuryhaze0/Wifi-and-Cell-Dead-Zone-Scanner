import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const APP_DIRECTORY = path.resolve('app');
const OUTPUT_DIRECTORY = path.resolve('output');
const PORT = 4173;
const CONTENT_TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.jsonl': 'application/x-ndjson',
  '.geojson': 'application/geo+json',
  '.csv': 'text/csv',
};

// A local static server is enough: the demo stores data in the browser, not here.
const server = http.createServer(async (request, response) => {
  try {
    const url = new URL(request.url, 'http://localhost');
    const requestedPath = url.pathname === '/' ? '/index.html' : url.pathname;
    const decodedPath = decodeURIComponent(requestedPath);
    const filePath = decodedPath.startsWith('/output/')
      ? path.resolve(OUTPUT_DIRECTORY, '.' + decodedPath.slice('/output'.length))
      : path.resolve(APP_DIRECTORY, '.' + decodedPath);

    // Only the local app and its read-only collector exports are reachable.
    if (!filePath.startsWith(APP_DIRECTORY + path.sep) && !filePath.startsWith(OUTPUT_DIRECTORY + path.sep)) {
      response.writeHead(403).end();
      return;
    }

    const content = await readFile(filePath);
    response.writeHead(200, {
      'Content-Type': CONTENT_TYPES[path.extname(filePath)] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    }).end(content);
  } catch {
    response.writeHead(404).end('Not found');
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Campus Signal Lab: http://127.0.0.1:${PORT}`);
});
