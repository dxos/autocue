import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';

import { assert, describe, onTestFinished, test } from 'vitest';

import { makeWorkspace } from './harness.ts';

describe('upload', () => {
  test('a bundle goes up signed, page last, and is not overwritten by accident', async () => {
    const stored = new Map<string, { body: string; type: string | undefined }>();
    const server = createServer(async (request, response) => {
      const path = request.url ?? '';
      if (request.method === 'PUT') {
        if (!request.headers.authorization?.startsWith('AWS4-HMAC-SHA256 Credential=id/')) {
          return response.writeHead(403).end('<Error><Code>AccessDenied</Code></Error>');
        }
        let body = '';
        for await (const chunk of request) {
          body += chunk;
        }
        stored.delete(path);
        stored.set(path, { body, type: request.headers['content-type'] });
        return response.writeHead(200).end();
      }
      return response.writeHead(stored.has(path) ? 200 : 404).end();
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    assert(typeof address === 'object' && address);
    const { port } = address;
    const endpoint = `http://127.0.0.1:${port}`;
    const { ok, run, directory, dispose } = await makeWorkspace({
      upload: { endpoint, bucket: 'demos', publicUrl: `${endpoint}/demos`, prefix: 'web' },
    });
    onTestFinished(async () => {
      server.close();
      await dispose();
    });

    const bundle = join(directory, 'bundle');
    mkdirSync(join(bundle, 'plan'), { recursive: true });
    const recording = { at: '', autocue: '', url: '', browser: '', platform: '', viewport: '', theme: '' };
    const demo = {
      id: 'plan',
      title: 'Plan',
      seconds: 1,
      width: 1,
      height: 1,
      videos: [],
      poster: '',
      chapters: [],
      recording,
    };
    writeFileSync(
      join(bundle, 'autocue.json'),
      JSON.stringify({ format: 'autocue@2', title: 'My demo', demos: [demo] }),
    );
    writeFileSync(join(bundle, 'index.html'), 'page');
    writeFileSync(join(bundle, 'plan/demo.mp4'), 'video');

    assert.match(
      await ok('upload', bundle),
      /my-demo\/index\.html[^]*plan\/demo\.mp4[^]*Nothing is uploaded yet/,
    );
    assert.strictEqual(stored.size, 0);
    assert.strictEqual(
      (await ok('upload', bundle, '--yes')).trim(),
      `${endpoint}/demos/web/my-demo/index.html`,
    );
    assert.strictEqual([...stored.keys()].at(-1), '/demos/web/my-demo/index.html');
    assert.strictEqual(stored.get('/demos/web/my-demo/plan/demo.mp4')?.type, 'video/mp4');

    writeFileSync(join(bundle, 'index.html'), 'newer');
    assert.match((await run('upload', bundle)).stderr, /already exists/);
    assert.strictEqual(stored.get('/demos/web/my-demo/index.html')?.body, 'page');
    assert.match(await ok('upload', bundle, '--replace'), /replaces the demo/);
    assert.strictEqual(stored.get('/demos/web/my-demo/index.html')?.body, 'page');
    await ok('upload', bundle, '--replace', '--yes');
    assert.strictEqual(stored.get('/demos/web/my-demo/index.html')?.body, 'newer');
  });
});
