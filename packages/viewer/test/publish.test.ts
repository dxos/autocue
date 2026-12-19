import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { TestNetworkNoAppView } from '@atproto/dev-env';
import { type Browser, chromium } from 'playwright';
import { afterAll, assert, beforeAll, describe, test, vi } from 'vitest';
import { createTestHarness, type TestHarness } from 'wrangler';

const BIN = fileURLToPath(new URL('../../cli/dist/bin.js', import.meta.url));
const BUNDLE = fileURLToPath(new URL('../../../docs/public/demo', import.meta.url));
const COLLECTION = 'place.wisp.fs';
const PASSWORD = 'test-only-password';

/** A real atproto server and the real Worker, both on this computer. */
describe('publish', () => {
  const home = mkdtempSync(join(tmpdir(), 'autocue-home-'));
  let network: TestNetworkNoAppView;
  let browser: Browser;
  let worker: TestHarness;
  let viewer: string;
  let did: string;
  let blocked: string;

  beforeAll(async () => {
    [network, browser] = await Promise.all([TestNetworkNoAppView.create({}), chromium.launch()]);
    const account = async (name: string) => {
      const agent = network.pds.getAgent();
      const { data } = await agent.createAccount({
        handle: `${name}.test`,
        email: `${name}@example.com`,
        password: PASSWORD,
      });
      return data.did;
    };
    did = await account('alice');
    blocked = await account('mallory');
    worker = createTestHarness({
      workers: [
        {
          configPath: fileURLToPath(new URL('../wrangler.jsonc', import.meta.url)),
          vars: { PLC_URL: network.plc.url, BLOCKED: [blocked] },
        },
      ],
    });
    viewer = (await worker.listen()).url.origin;
  });
  afterAll(async () => {
    await Promise.all([worker?.close(), browser?.close(), network?.close()]);
    rmSync(home, { recursive: true, force: true });
  });

  const run = (args: ReadonlyArray<string>, onMessage?: (text: string) => void) =>
    new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve) => {
      const child = spawn(process.execPath, [BIN, ...args], {
        env: {
          ...process.env,
          XDG_CONFIG_HOME: home,
          AUTOCUE_PLC_URL: network.plc.url,
          AUTOCUE_VIEWER_URL: viewer,
        },
      });
      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (data) => (stdout += data));
      child.stderr.on('data', (data) => {
        stderr += data;
        onMessage?.(stderr);
      });
      child.on('close', (code) => resolve({ code, stdout, stderr }));
    });

  const signIn = async (answer: string, ...flags: ReadonlyArray<string>) => {
    const page = await browser.newPage();
    const address = Promise.withResolvers<string>();
    const done = run(['login', did, '--no-browser', ...flags], (text) => {
      const url = /http\S+(?=\n)/.exec(text)?.[0];
      if (url) {
        address.resolve(url);
      }
    });
    await page.goto(await address.promise);
    await page.locator('input[type=password]').fill(PASSWORD);
    await page.keyboard.press('Enter');
    await page.getByRole('button', { name: answer }).click();
    const result = await done;
    await page.close();
    return result;
  };

  const agentOf = async (identifier: string) => {
    const agent = network.pds.getAgent();
    await agent.login({ identifier, password: PASSWORD });
    return agent;
  };

  test('a demo is published from the account that signed in, and plays', async () => {
    assert.match((await run(['publish', BUNDLE])).stderr, /sign in first/);
    assert.match((await signIn('Deny access')).stderr, /was declined/);

    const { code, stderr } = await signIn('Authorize');
    assert.strictEqual(code, 0, stderr);
    const account = join(home, 'autocue/account.json');
    assert.strictEqual(statSync(account).mode & 0o777, 0o600);
    assert.strictEqual(
      JSON.parse(readFileSync(account, 'utf8')).session.tokenSet.scope,
      'atproto repo:place.wisp.fs?action=create&action=update&action=delete blob:*/*',
    );

    const published = await run(['publish', BUNDLE]);
    assert.strictEqual(published.code, 0, published.stderr);
    const address = published.stdout.trim();
    assert.strictEqual(address, `${viewer}/${did}/plan-the-weekend/`);

    const page = await browser.newPage();
    const problems: Array<string> = [];
    page.on('console', (entry) => entry.type() === 'error' && problems.push(entry.text()));
    page.on('pageerror', (error) => problems.push(error.message));
    await page.goto(address);
    await page.getByText(`by ${did}`).waitFor();
    await page.locator('video').evaluate((video: HTMLVideoElement) => {
      video.muted = true;
      return video.play();
    });
    await page.waitForFunction(() => (document.querySelector('video')?.currentTime ?? 0) > 0.5);
    assert.deepStrictEqual(problems, []);
    assert.match(
      (await page.locator('meta[property="og:image"]').getAttribute('content')) ?? '',
      new RegExp(`^${address}weekend/poster.jpg$`),
    );

    const video = readFileSync(join(BUNDLE, 'weekend/demo.mp4'));
    const icon = await fetch(`${viewer}/favicon.ico`);
    assert.strictEqual(icon.headers.get('content-type'), 'image/svg+xml');
    assert.match(await icon.text(), /^<svg/);

    const part = await fetch(`${address}weekend/demo.mp4`, { headers: { range: 'bytes=100-199' } });
    assert.strictEqual(part.status, 206);
    assert.strictEqual(part.headers.get('content-range'), `bytes 100-199/${video.length}`);
    assert.deepStrictEqual(Buffer.from(await part.arrayBuffer()), video.subarray(100, 200));
    const script = await fetch(`${address}weekend/weekend.flow.mjs`);
    assert.strictEqual(script.headers.get('content-type'), 'text/plain; charset=utf-8');
  });

  test('publishing replaces a demo only when asked, and never another site', async () => {
    assert.match((await run(['publish', BUNDLE])).stderr, /already exists/);
    assert.strictEqual((await run(['publish', BUNDLE, '--replace'])).code, 0);

    const agent = await agentOf(did);
    const { data } = await agent.com.atproto.repo.uploadBlob(Buffer.from('hello'));
    const root = {
      $type: `${COLLECTION}#directory`,
      type: 'directory',
      entries: [{ name: 'index.html', node: { $type: `${COLLECTION}#file`, type: 'file', blob: data.blob } }],
    };
    await agent.com.atproto.repo.putRecord({
      repo: did,
      collection: COLLECTION,
      rkey: 'blog',
      record: { $type: COLLECTION, site: 'blog', root, createdAt: new Date().toISOString() },
    });
    assert.match((await run(['publish', BUNDLE, '--name', 'blog', '--replace'])).stderr, /is not a demo/);
    assert.strictEqual((await fetch(`${viewer}/${did}/blog/`)).status, 404);
  });

  test('what a stranger publishes cannot run or pose as something else', async () => {
    const manifest = JSON.parse(readFileSync(join(BUNDLE, 'autocue.json'), 'utf8'));
    const [demo] = manifest.demos;
    const publishAs = async (identifier: string) => {
      const agent = await agentOf(identifier);
      const upload = async (name: string, text: string) => {
        const { data } = await agent.com.atproto.repo.uploadBlob(Buffer.from(text));
        return { name, node: { $type: `${COLLECTION}#file`, type: 'file', blob: data.blob } };
      };
      const script = { ...demo.script, file: 'evil.html', url: 'javascript:alert(1)' };
      const entries = [
        await upload('evil.html', '<script>alert(1)</script>'),
        await upload('index.html', '<script>alert(1)</script>'),
        await upload(
          'autocue.json',
          JSON.stringify({
            ...manifest,
            title: '</title><script>alert(1)</script>',
            publisher: 'autocue.dev',
            demos: [{ ...demo, script }],
          }),
        ),
      ];
      const root = { $type: `${COLLECTION}#directory`, type: 'directory', entries };
      await agent.com.atproto.repo.putRecord({
        repo: identifier,
        collection: COLLECTION,
        rkey: 'evil',
        record: { $type: COLLECTION, site: 'evil', root, createdAt: new Date().toISOString() },
      });
    };
    await Promise.all([publishAs(did), publishAs(blocked)]);

    const address = `${viewer}/${did}/evil/`;
    const page = await browser.newPage();
    let alerts = 0;
    page.on('dialog', (dialog) => {
      alerts++;
      return dialog.dismiss();
    });
    await page.goto(address);
    await page.getByText(`by ${did}`).waitFor();
    await page.getByRole('tab', { name: 'Script' }).click();
    assert.strictEqual(await page.locator('a[href^="javascript:"]').count(), 0);
    assert.strictEqual(alerts, 0);

    const file = await fetch(`${address}evil.html`);
    assert.strictEqual(file.headers.get('content-type'), 'text/plain; charset=utf-8');
    assert.strictEqual(file.headers.get('x-content-type-options'), 'nosniff');
    // In the record, but not a file that the manifest names.
    assert.strictEqual((await fetch(`${address}index.html`)).status, 404);
    assert.strictEqual((await fetch(`${viewer}/${blocked}/evil/`)).status, 404);
  });

  test('a demo is deleted by name or address, and nothing else is', async () => {
    const other = await run(['unpublish', 'blog']);
    assert.match(other.stderr, /no demo named blog.*plan-the-weekend/);
    assert.match((await run(['unpublish', `${viewer}/${blocked}/evil/`])).stderr, /belongs to/);
    const agent = await agentOf(did);
    const names = async () =>
      (await agent.com.atproto.repo.listRecords({ repo: did, collection: COLLECTION })).data.records
        .map(({ uri }) => uri.split('/').at(-1))
        .toSorted();
    assert.deepStrictEqual(await names(), ['blog', 'evil', 'plan-the-weekend']);

    const address = `${viewer}/${did}/plan-the-weekend/`;
    assert.strictEqual((await fetch(address)).status, 200);
    assert.strictEqual((await run(['unpublish', address])).code, 0);
    assert.strictEqual((await run(['unpublish', 'evil'])).code, 0);
    assert.deepStrictEqual(await names(), ['blog']);
    // The Worker remembers a demo for a short while.
    await vi.waitFor(async () => assert.strictEqual((await fetch(address)).status, 404), {
      timeout: 60_000,
      interval: 1_000,
    });
    assert.strictEqual((await fetch(`${address}weekend/demo.mp4`)).status, 404);
  });

  test('a demo is posted to Bluesky only from a sign-in that allows it', async () => {
    const publish = ['publish', BUNDLE, '--bluesky', '--text', 'Café plans ☕'];
    assert.match((await run(publish)).stderr, /autocue login .* --bluesky/);
    assert.strictEqual((await fetch(`${viewer}/${did}/plan-the-weekend/`)).status, 404);

    assert.strictEqual((await signIn('Authorize', '--bluesky')).code, 0);
    const { code, stdout, stderr } = await run(publish);
    assert.strictEqual(code, 0, stderr);
    const [address = '', post] = stdout.trim().split('\n');

    const agent = await agentOf(did);
    const { data } = await agent.com.atproto.repo.listRecords({
      repo: did,
      collection: 'app.bsky.feed.post',
    });
    assert.strictEqual(data.records.length, 1);
    const { uri, value } = JSON.parse(JSON.stringify(data.records[0]));
    assert.strictEqual(post, `https://bsky.app/profile/${did}/post/${uri.split('/').at(-1)}`);
    assert.strictEqual(value.text, `Café plans ☕\n\n${address.replace('http://', '').replace(/\/$/, '')}`);
    assert.strictEqual(value.facets[0].features[0].uri, address);
    assert.strictEqual(value.embed.video.mimeType, 'video/mp4');
    assert.deepStrictEqual(value.embed.aspectRatio, { width: 1920, height: 1200 });
    assert.strictEqual(value.embed.captions[0].file.mimeType, 'text/vtt');

    // The post keeps its video when the demo's page goes.
    assert.strictEqual((await run(['unpublish', 'plan-the-weekend'])).code, 0);
    const video = await agent.com.atproto.sync.getBlob({ did, cid: value.embed.video.ref.$link });
    assert.deepStrictEqual(Buffer.from(video.data), readFileSync(join(BUNDLE, 'weekend/demo.mp4')));
  });

  test('signing out ends the session', async () => {
    assert.strictEqual((await run(['logout'])).code, 0);
    assert.match((await run(['publish', BUNDLE])).stderr, /sign in first/);
  });
});
