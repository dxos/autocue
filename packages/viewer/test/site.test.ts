import { cpSync, globSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import type { Page } from 'playwright';
import { afterAll, assert, beforeAll, describe, test, vi } from 'vitest';

import { BUNDLE, makeWorld, SITE, type World } from './world.ts';

const COLLECTION = 'place.wisp.fs';
const POST = 'app.bsky.feed.post';

describe('autocue.dev', () => {
  let world: World;
  /** Publishes. */
  let did: string;
  /** Only watches. */
  let visitor: string;

  beforeAll(async () => {
    world = await makeWorld();
    [did, visitor] = await Promise.all([world.account('Alice'), world.account('Bob')]);
  });
  afterAll(() => world?.close());

  const record = async (collection: string) => {
    const agent = await world.agentOf(did);
    const { data } = await agent.com.atproto.repo.listRecords({ repo: did, collection });
    return data.records.map(({ uri, cid, value }) => ({
      uri,
      cid,
      name: uri.split('/').at(-1),
      value: JSON.parse(JSON.stringify(value)),
    }));
  };
  /** Publishes as anyone can without the CLI: whatever they like. */
  const publishRecord = async (
    repo: string,
    name: string,
    manifest: object,
    files: Record<string, string> = {},
  ) => {
    const agent = await world.agentOf(repo);
    const texts = Object.entries({ ...files, 'autocue.json': JSON.stringify(manifest) });
    const entries = await Promise.all(
      texts.map(async ([file, text]) => {
        const { data } = await agent.com.atproto.repo.uploadBlob(Buffer.from(text));
        return { name: file, node: { $type: `${COLLECTION}#file`, type: 'file', blob: data.blob } };
      }),
    );
    const root = { $type: `${COLLECTION}#directory`, type: 'directory', entries };
    await agent.com.atproto.repo.putRecord({
      repo,
      collection: COLLECTION,
      rkey: name,
      record: { $type: COLLECTION, site: name, root, createdAt: new Date().toISOString() },
    });
  };
  const listed = async () => {
    const response = await fetch(`${world.site}/api/explore?sort=latest`);
    const { demos }: { demos: ReadonlyArray<{ name: string; likes: number; replies: number }> } =
      await response.json();
    return demos;
  };
  /** What goes wrong on a page, for a test to find nothing in. */
  const watch = (page: Page) => {
    const problems: Array<string> = [];
    page.on('console', (entry) => entry.type() === 'error' && problems.push(entry.text()));
    page.on('pageerror', (error) => problems.push(error.message));
    return problems;
  };

  test('nothing is published before a sign-in and a yes', async () => {
    assert.match((await world.run(['publish', BUNDLE])).stderr, /sign in first/);
    assert.match((await world.signIn(did, 'Deny access')).stderr, /was declined/);
    const { code, stderr } = await world.signIn(did);
    assert.strictEqual(code, 0, stderr);
    const account = join(world.home, 'autocue/account.json');
    assert.strictEqual(statSync(account).mode & 0o777, 0o600);
    assert.strictEqual(
      JSON.parse(readFileSync(account, 'utf8')).session.tokenSet.scope,
      'atproto repo:place.wisp.fs?action=create&action=delete repo:app.bsky.feed.post?action=create&action=delete blob:*/*',
    );

    const { stdout } = await world.run(['publish', BUNDLE, '--text', 'Café plans ☕']);
    assert.match(stdout, /Café plans ☕/);
    assert.match(stdout, /weekend\/weekend\.flow\.mjs/);
    assert.match(stdout, /Nothing is published yet/);
    assert.deepStrictEqual(await Promise.all([record(COLLECTION), record(POST)]), [[], []]);
  });

  test('a demo whose post is not about it is never listed, and holds up no other', async () => {
    const agent = await world.agentOf(visitor);
    const manifest = JSON.parse(readFileSync(join(BUNDLE, 'autocue.json'), 'utf8'));
    const link = {
      $type: 'app.bsky.richtext.facet#link',
      uri: 'https://example.com/demo/bob.test/borrowed/',
    };
    const { data } = await agent.com.atproto.repo.createRecord({
      repo: visitor,
      collection: POST,
      record: {
        text: 'Elsewhere',
        createdAt: new Date().toISOString(),
        facets: [{ index: { byteStart: 0, byteEnd: 9 }, features: [link] }],
      },
    });
    const posts = { borrowed: data.uri, malformed: `at://${visitor}/${POST}/none` };
    for (const [name, post] of Object.entries(posts)) {
      await publishRecord(visitor, name, { ...manifest, post });
      assert.strictEqual((await fetch(`${world.site}/demo/bob.test/${name}/`)).status, 200);
    }
    // The test of Explore finds only the demo that is published next.
  });

  test('a demo is published with a post, and plays', async () => {
    const published = await world.run(['publish', BUNDLE, '--yes', '--text', 'Café plans ☕']);
    assert.strictEqual(published.code, 0, published.stderr);
    const [address = '', post] = published.stdout.trim().split('\n');
    assert.strictEqual(address, `${world.site}/demo/alice.test/plan-the-weekend/`);

    const [{ uri, value } = assert.fail('there is no post')] = await record(POST);
    assert.strictEqual(post, `https://bsky.app/profile/alice.test/post/${uri.split('/').at(-1)}`);
    assert.strictEqual(value.text, `Café plans ☕\n\n${address.replace('http://', '').replace(/\/$/, '')}`);
    assert.strictEqual(value.facets[0].features[0].uri, address);
    assert.strictEqual(value.embed.video.mimeType, 'video/mp4');
    assert.deepStrictEqual(value.embed.aspectRatio, { width: 1920, height: 1200 });
    assert.strictEqual(value.embed.captions[0].file.mimeType, 'text/vtt');

    const page = await world.browser.newPage();
    const problems = watch(page);
    await page.goto(address);
    await page.getByRole('heading', { name: 'Plan the weekend' }).waitFor();
    assert.strictEqual(await page.title(), 'Plan the weekend | Autocue');
    await page.locator('video').evaluate((video: HTMLVideoElement) => {
      video.muted = true;
      return video.play();
    });
    await page.waitForFunction(() => (document.querySelector('video')?.currentTime ?? 0) > 0.5);
    // The end of a long script can be scrolled to.
    const panel = page.getByRole('tabpanel', { name: 'Script' });
    await page.getByRole('tab', { name: 'Script' }).click();
    await panel.hover();
    await page.mouse.wheel(0, 5_000);
    await page.waitForFunction(
      (element) => {
        const end = element?.querySelector('pre')?.getBoundingClientRect().bottom ?? Infinity;
        return end <= (element?.getBoundingClientRect().bottom ?? 0);
      },
      await panel.elementHandle(),
    );
    assert.deepStrictEqual(problems, []);
    assert.strictEqual(
      await page.locator('meta[property="og:image"]').getAttribute('content'),
      `${address}weekend/poster.jpg`,
    );
    await page.close();

    const video = readFileSync(join(BUNDLE, 'weekend/demo.mp4'));
    const part = await fetch(`${address}weekend/demo.mp4`, { headers: { range: 'bytes=100-199' } });
    assert.strictEqual(part.status, 206);
    assert.strictEqual(part.headers.get('content-range'), `bytes 100-199/${video.length}`);
    assert.deepStrictEqual(Buffer.from(await part.arrayBuffer()), video.subarray(100, 200));
    const clip = await fetch(`${world.site}/features/together.mp4`, { headers: { range: 'bytes=0-1' } });
    assert.strictEqual(clip.status, 206);
    const script = await fetch(`${address}weekend/weekend.flow.mjs`);
    assert.strictEqual(script.headers.get('content-type'), 'text/plain; charset=utf-8');
  });

  test('a demo is never published over another', async () => {
    assert.match((await world.run(['publish', BUNDLE, '--yes'])).stderr, /already/);
    assert.strictEqual((await record(POST)).length, 1);
  });

  test('a visitor finds a demo on Explore, signs in, likes it and comments', async () => {
    await vi.waitFor(
      async () =>
        assert.deepStrictEqual(
          (await listed()).map(({ name }) => name),
          ['plan-the-weekend'],
        ),
      { timeout: 60_000, interval: 1_000 },
    );
    const page = await world.browser.newPage();
    await page.goto(`${world.site}/explore/`);
    const card = page.getByRole('link', { name: /Plan the weekend.*alice\.test/ });

    // A list that did not load can be asked for again.
    await page.route('**/api/explore?sort=latest*', (route) => route.abort(), { times: 1 });
    await page.getByText('Latest', { exact: true }).click();
    await page.getByRole('button', { name: 'Try again' }).click();
    await card.getByText('0:14').waitFor();
    assert.strictEqual(await page.getByRole('alert').count(), 0);

    // While it plays under the mouse, its length counts down.
    await card.hover();
    await card.getByText('0:12').waitFor();
    await page.mouse.move(0, 0);
    await card.getByText('0:14').waitFor();
    await card.click();
    await page.getByRole('button', { name: 'Log in to comment' }).click();
    await page.getByRole('combobox', { name: 'Your handle' }).pressSequentially('bo');
    await page.getByRole('option', { name: /bob\.test/ }).click();
    await world.authorize(page, 'Authorize');

    // Back where they were.
    await page.waitForURL(`${world.site}/demo/alice.test/plan-the-weekend/`);
    await page.getByRole('button', { name: 'Like 0', exact: true }).click();
    await page.getByRole('button', { name: 'Like 1', exact: true }).waitFor();
    await page.getByRole('textbox', { name: 'Add a comment' }).fill('Does the list sync?');
    await page.getByRole('button', { name: 'Post', exact: true }).click();
    await page.getByRole('heading', { name: '1 comment' }).waitFor();

    // Kept on their own server, and there for them when they come back.
    const agent = await world.agentOf(visitor);
    const { data } = await agent.com.atproto.repo.listRecords({ repo: visitor, collection: POST });
    const { value } = JSON.parse(JSON.stringify(data.records[0]));
    const [post] = await record(POST);
    assert.strictEqual(value.text, 'Does the list sync?');
    assert.deepStrictEqual(value.reply.root, { uri: post?.uri, cid: post?.cid });
    const like = page.getByRole('button', { name: /^Like \d/ });
    await vi.waitFor(
      async () => {
        await page.reload();
        await page.getByText('Does the list sync?').waitFor({ timeout: 2_000 });
        await page
          .getByRole('button', { name: 'Like 1', exact: true, pressed: true })
          .waitFor({ timeout: 5_000 });
      },
      { timeout: 60_000, interval: 2_000 },
    );
    await like.click();
    await page.getByRole('button', { name: 'Like 0', exact: true }).waitFor();
    await vi.waitFor(async () => {
      const likes = await agent.com.atproto.repo.listRecords({
        repo: visitor,
        collection: 'app.bsky.feed.like',
      });
      assert.strictEqual(likes.data.records.length, 0);
    });

    // Whoever may not reply is told so, and is not offered a box to write in.
    world.closed.add(post?.uri ?? '');
    await page.reload();
    await page.getByText('Alice limits who can comment.').waitFor();
    assert.strictEqual(await page.getByRole('textbox', { name: 'Add a comment' }).count(), 0);

    // Their server is out of reach as the sign-in has to be renewed, and they stay signed in.
    await page.clock.setFixedTime(Date.now() + 24 * 3_600_000);
    await page.route('**/oauth/token', (route) => route.abort());
    await page.reload();
    await page.getByText('Does the list sync?').waitFor();
    await page
      .getByRole('button', { name: /^Like \d/ })
      .first()
      .click();
    await page.getByRole('alert').first().waitFor();
    assert.include((await page.evaluate(() => localStorage.getItem('autocue:viewer'))) ?? '', visitor);
    await page.context().close();
  });

  test('a search from a demo finds demos by title and author', async () => {
    const page = await world.browser.newPage();
    await page.goto(`${world.site}/demo/alice.test/plan-the-weekend/`);
    const search = page.getByRole('searchbox', { name: 'Search demos' });
    await search.fill('WEEKEND alice');
    await search.press('Enter');
    await page.waitForURL(`${world.site}/explore/?q=WEEKEND+alice`);
    const card = page.getByRole('link', { name: /Plan the weekend.*alice\.test/ });
    await card.waitFor();
    assert.strictEqual(await search.inputValue(), 'WEEKEND alice');

    await search.fill('weekend zebra');
    await page.getByText('No demos for "weekend zebra"').waitFor();
    assert.strictEqual(await card.count(), 0);
    await page.getByRole('button', { name: 'Show all' }).click();
    await card.waitFor();
    assert.strictEqual(await search.inputValue(), '');
    assert.strictEqual(page.url(), `${world.site}/explore/`);
    await page.close();
  });

  test('a comment that the author or a moderator hides is not shown', async () => {
    const agent = await world.agentOf(visitor);
    const [post] = await record(POST);
    const parent = { uri: post?.uri ?? '', cid: post?.cid ?? '' };
    const say = async (text: string) => {
      const { data } = await agent.com.atproto.repo.createRecord({
        repo: visitor,
        collection: POST,
        record: { text, createdAt: new Date().toISOString(), reply: { root: parent, parent } },
      });
      return data.uri;
    };
    const shown = async () => {
      const response = await fetch(`${world.site}/api/comments/alice.test/plan-the-weekend`);
      const { thread } = JSON.parse(await response.text());
      return thread.comments.map(({ text }: { text: string }) => text).toSorted();
    };
    const [off, rude] = [await say('Off topic'), await say('Rude')];
    const wait = { timeout: 60_000, interval: 1_000 };
    await vi.waitFor(
      async () => assert.deepStrictEqual(await shown(), ['Does the list sync?', 'Off topic', 'Rude']),
      wait,
    );
    world.hidden.add(off);
    world.labels.set(rude, 'rude');
    await vi.waitFor(async () => assert.deepStrictEqual(await shown(), ['Does the list sync?']), wait);
    // Bluesky shows this account's posts only to people who are signed in, as it asked.
    world.labels.set(visitor, '!no-unauthenticated');
    await vi.waitFor(async () => assert.deepStrictEqual(await shown(), []), wait);
    world.labels.delete(visitor);
  });

  test('a demo goes out of view with its post if moderators hide it, but not if its author deletes it', async () => {
    const agent = await world.agentOf(did);
    const statusOf = async (path: string) => (await fetch(`${world.site}/demo/alice.test/${path}`)).status;
    const wait = { timeout: 60_000, interval: 1_000 };
    const [posted] = await record(POST);
    const labelled = async () => {
      world.labels.set(posted?.uri ?? '', 'spam');
      await vi.waitFor(async () => assert.strictEqual(await statusOf('plan-the-weekend/'), 404), wait);
      assert.strictEqual(await statusOf('plan-the-weekend/weekend/demo.mp4'), 404);
      world.labels.delete(posted?.uri ?? '');
      await vi.waitFor(async () => assert.strictEqual(await statusOf('plan-the-weekend/'), 200), wait);
    };
    const takenDown = async () => {
      const { data: post } = await agent.com.atproto.repo.createRecord({
        repo: did,
        collection: POST,
        record: { text: 'A demo', createdAt: '2026-01-01T00:00:00.000Z' },
      });
      world.takenDown.add(post.uri);
      const manifest = JSON.parse(readFileSync(join(BUNDLE, 'autocue.json'), 'utf8'));
      const { data } = await agent.com.atproto.repo.uploadBlob(
        Buffer.from(JSON.stringify({ ...manifest, post: post.uri })),
      );
      const file = { $type: `${COLLECTION}#file`, type: 'file', blob: data.blob };
      const root = {
        $type: `${COLLECTION}#directory`,
        type: 'directory',
        entries: [{ name: 'autocue.json', node: file }],
      };
      const demo = { repo: did, collection: COLLECTION, rkey: 'taken-down' };
      await agent.com.atproto.repo.putRecord({
        ...demo,
        record: { $type: COLLECTION, site: 'taken-down', root, createdAt: new Date().toISOString() },
      });
      assert.strictEqual(await statusOf('taken-down/'), 404);
      await agent.com.atproto.repo.deleteRecord({
        repo: did,
        collection: POST,
        rkey: post.uri.split('/').at(-1) ?? '',
      });
      await vi.waitFor(async () => assert.strictEqual(await statusOf('taken-down/'), 200), wait);
      await agent.com.atproto.repo.deleteRecord(demo);
    };
    await Promise.all([labelled(), takenDown()]);
  });

  test('an unlisted demo of a private project has a page, and none of its code', async () => {
    const bundle = join(world.home, 'private');
    cpSync(BUNDLE, bundle, { recursive: true });
    const manifest = readFileSync(join(bundle, 'autocue.json'), 'utf8');
    writeFileSync(
      join(bundle, 'autocue.json'),
      manifest.replace(
        '"repository": "https://github.com/dxos/autocue"',
        '"repository": "https://git.invalid/a/b"',
      ),
    );
    const { code, stdout, stderr } = await world.run([
      'publish',
      bundle,
      '--name',
      'quiet',
      '--unlisted',
      '--yes',
    ]);
    assert.strictEqual(code, 0, stderr);
    assert.strictEqual((await record(POST)).length, 1);
    const page = await world.browser.newPage();
    await page.goto(stdout.trim());
    await page.getByRole('button', { name: 'Open in' }).click();
    assert.deepStrictEqual(await page.getByRole('menuitem').allInnerTexts(), ['wisp.place']);
    assert.strictEqual(await page.getByRole('region', { name: 'Comments' }).count(), 0);
    await page.keyboard.press('Escape');
    assert.deepStrictEqual(await page.getByRole('tab').allInnerTexts(), ['Chapters', 'Recording']);
    for (const file of ['autocue.json', 'index.html']) {
      const [{ value } = assert.fail()] = (await record(COLLECTION)).filter(({ name }) => name === 'quiet');
      const { node } = value.root.entries.find(({ name }: { name: string }) => name === file);
      const agent = await world.agentOf(did);
      const { data } = await agent.com.atproto.sync.getBlob({ did, cid: node.blob.ref.$link });
      const text = Buffer.from(data).toString();
      assert.notMatch(text, /git\.invalid|weekend\.flow|f209c694|127\.0\.0\.1:4321/);
      if (file === 'index.html') {
        // What other places show, such as wisp.place.
        const copy = await world.browser.newPage();
        await copy.setContent(text);
        await copy.getByRole('link', { name: 'Autocue' }).waitFor();
        assert.deepStrictEqual(await copy.getByRole('tab').allInnerTexts(), ['Chapters', 'Recording']);
        await copy.getByText('by alice.test').waitFor();
        await copy.close();
      }
    }
    await page.close();
  });

  test('what a stranger publishes cannot run or pose as something else', async () => {
    const manifest = JSON.parse(readFileSync(join(BUNDLE, 'autocue.json'), 'utf8'));
    const [demo] = manifest.demos;
    const script = { ...demo.script, file: 'evil.html', url: 'javascript:alert(1)' };
    const evil = {
      ...manifest,
      title: '</title><script>alert(1)</script>',
      // Someone else's post, whose likes and comments are not this demo's.
      post: `at://${visitor}/${POST}/3kaaaaaaaaaaa`,
      demos: [{ ...demo, script }],
    };
    const html = '<script>alert(1)</script>';
    const files = { 'evil.html': html, 'index.html': html };
    await Promise.all([did, world.blocked].map((each) => publishRecord(each, 'evil', evil, files)));
    // Its Download button would lead there.
    const away = { ...demo, videos: [{ src: 'https://example.com/demo.mp4', type: 'video/mp4' }] };
    await publishRecord(visitor, 'away', { ...manifest, demos: [away] });
    assert.strictEqual((await fetch(`${world.site}/demo/bob.test/away/`)).status, 404);

    const address = `${world.site}/demo/${did}/evil/`;
    const page = await world.browser.newPage();
    let alerts = 0;
    page.on('dialog', (dialog) => {
      alerts++;
      return dialog.dismiss();
    });
    await page.goto(address);
    await page.getByRole('heading', { name: '</title>' }).waitFor();
    await page.getByRole('tab', { name: 'Script' }).click();
    assert.strictEqual(await page.locator('a[href^="javascript:"]').count(), 0);
    assert.strictEqual(alerts, 0);

    const file = await fetch(`${address}evil.html`);
    assert.strictEqual(file.headers.get('content-type'), 'text/plain; charset=utf-8');
    assert.strictEqual(file.headers.get('x-content-type-options'), 'nosniff');
    // In the record, but not a file that the manifest names.
    assert.strictEqual((await fetch(`${address}index.html`)).status, 404);
    assert.strictEqual((await fetch(`${world.site}/demo/${world.blocked}/evil/`)).status, 404);
  });

  test('every page runs the scripts of the site and no others', async () => {
    const page = await world.browser.newPage();
    const problems = watch(page);
    const pages = globSync('**/index.html', { cwd: SITE }).filter((file) => !file.startsWith('demo-page'));
    assert.isAbove(pages.length, 20);
    for (const file of pages) {
      const answer = await page.goto(`${world.site}/${file.replace('index.html', '')}`, {
        waitUntil: 'networkidle',
      });
      assert.include(answer?.headers()['content-security-policy'], "frame-ancestors 'none'", file);
    }
    assert.deepStrictEqual(problems, []);

    await page.evaluate(() => {
      const script = document.createElement('script');
      script.textContent = 'document.title = "taken over"';
      document.body.append(script);
    });
    assert.notStrictEqual(await page.title(), 'taken over');
    await page.close();
  });

  test('a demo is deleted with its post, and nothing else is', async () => {
    const agent = await world.agentOf(did);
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
    assert.strictEqual((await fetch(`${world.site}/demo/${did}/blog/`)).status, 404);
    assert.match((await world.run(['unpublish', 'blog'])).stderr, /no demo named blog.*plan-the-weekend/);
    assert.match(
      (await world.run(['unpublish', `${world.site}/demo/${world.blocked}/evil/`])).stderr,
      /belongs to/,
    );
    const address = `${world.site}/demo/${did}/plan-the-weekend/`;
    assert.strictEqual((await fetch(address)).status, 200);
    assert.match((await world.run(['unpublish', address])).stdout, /Bluesky post[^]*Nothing is deleted yet/);
    assert.strictEqual((await record(POST)).length, 1);
    assert.strictEqual((await world.run(['unpublish', address, '--yes'])).code, 0);
    assert.deepStrictEqual((await record(COLLECTION)).map(({ name }) => name).toSorted(), [
      'blog',
      'evil',
      'quiet',
    ]);
    assert.deepStrictEqual(await record(POST), []);
    // The Worker remembers a demo for a short while.
    await vi.waitFor(
      async () => {
        assert.strictEqual((await fetch(address)).status, 404);
        assert.deepStrictEqual(await listed(), []);
      },
      { timeout: 60_000, interval: 1_000 },
    );
    assert.strictEqual((await fetch(`${address}weekend/demo.mp4`)).status, 404);
  });

  test('signing out ends the session', async () => {
    assert.strictEqual((await world.run(['logout'])).code, 0);
    assert.match((await world.run(['publish', BUNDLE])).stderr, /sign in first/);
  });
});
