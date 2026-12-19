// A static server with a strict content security policy, so the example also shows that autocue works under one.
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const types = { '.css': 'text/css', '.html': 'text/html', '.js': 'text/javascript' };
const port = Number(process.env.PORT ?? 4321);

/** Shared lists, as JSON, and whoever is watching each. In memory, so each run starts empty. */
const lists = new Map();

const serveList = async (name, request, response) => {
  const list = lists.get(name) ?? { tasks: '[]', watchers: new Set() };
  lists.set(name, list);
  if (request.method === 'POST') {
    list.tasks = (await Array.fromAsync(request)).join('');
    list.watchers.forEach((watcher) => watcher.write(`data: ${list.tasks}\n\n`));
    return response.writeHead(204).end();
  }
  response.writeHead(200, { 'content-type': 'text/event-stream' });
  response.write(`data: ${list.tasks}\n\n`);
  list.watchers.add(response);
  request.on('close', () => list.watchers.delete(response));
};

createServer(async (request, response) => {
  const { pathname } = new URL(request.url, 'http://localhost');
  if (pathname.startsWith('/lists/')) {
    return serveList(pathname, request, response);
  }
  const file = join(root, normalize(pathname === '/' ? '/index.html' : pathname));
  const type = types[extname(file)];
  const body = file.startsWith(root) && type ? await readFile(file).catch(() => undefined) : undefined;
  const script = pathname === '/task.html' ? "'self' 'unsafe-inline'" : "'self'";
  response.writeHead(body ? 200 : 404, {
    'content-type': type ?? 'text/plain',
    'content-security-policy': `default-src 'self'; script-src ${script}; style-src 'self'`,
  });
  response.end(body ?? 'not found');
}).listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}`));
