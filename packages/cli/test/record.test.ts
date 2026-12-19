import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { chromium } from 'playwright';
import { afterAll, assert, beforeAll, describe, test } from 'vitest';

import { EXAMPLE, makeWorkspace, pixelOf, type Workspace } from './harness.ts';

const json = (file: string) => JSON.parse(readFileSync(file, 'utf8'));

describe('record', () => {
  let workspace: Workspace;
  beforeAll(async () => {
    workspace = await makeWorkspace();
  });
  afterAll(() => workspace.dispose());

  test('a flow becomes a trimmed video with chapters, captions and a page that plays it', async () => {
    const { ok, out } = workspace;
    const printed = await ok('record', join(EXAMPLE, 'plan.flow.ts'), '--webm', '--burn-captions');
    assert.match(printed, /✓ 4\/4 Share the list/);

    const demo = json(join(out, 'demo.json'));
    assert.deepStrictEqual(
      demo.chapters.map(({ title }: { title: string }) => title),
      ['Add a task', 'Finish a task', 'Share the list'],
    );
    assert.strictEqual(demo.chapters[0].ms, 0);
    // These steps take a moment each, and are held until their captions can be read.
    const starts = [...demo.chapters.map(({ ms }: { ms: number }) => ms / 1000), demo.seconds];
    assert.isTrue(
      starts.slice(1).every((end, index) => end - starts[index] >= 1.5),
      `chapters start at ${starts.join(', ')}`,
    );
    assert.match(
      readFileSync(join(out, 'captions.vtt'), 'utf8'),
      /<b>Add a task<\/b>\nType it and press Enter/,
    );
    // The page's background, which a shift in colour would move by more than rounding does, and that differs between
    // versions of ffmpeg. The app is asked for light mode.
    const pixel = await pixelOf(join(out, 'demo.mp4'), 1, 5, 5);
    assert.isTrue(
      [244, 245, 247].every((value, channel) => Math.abs(value - (pixel[channel] ?? 0)) <= 5),
      `background is ${pixel.join(', ')}`,
    );

    // Only the copy has captions in its picture: the box behind the words darkens it.
    const { width, height } = demo;
    const shown = demo.captions.cues[0].start + 0.5;
    const under = [width / 2, height * 0.938] as const;
    const [plain] = await pixelOf(join(out, 'demo.mp4'), shown, ...under);
    const [burned] = await pixelOf(join(out, 'demo-captioned.mp4'), shown, ...under);
    assert.isAbove(plain ?? 0, 200);
    assert.isBelow(burned ?? 255, 180);

    await ok('pack', '--allow-dirty', '--zip');
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage();
      const errors: Array<string> = [];
      page.on('pageerror', ({ message }) => errors.push(message));
      // Straight from the disk, as someone who unzips a bundle opens it.
      await page.goto(`file://${join(out, 'bundle/index.html')}#plan-your-day:${shown}`);
      const caption = page.getByTestId('caption');
      await caption.filter({ hasText: 'Type it and press Enter' }).waitFor();
      await page.keyboard.press('c');
      await caption.waitFor({ state: 'detached' });
      await page.getByRole('tab', { name: 'Spec' }).click();
      await page.getByRole('button', { name: /Share the list with a link/ }).click();
      await page
        .locator('[role=tabpanel] [aria-current=step]', { hasText: 'Share the list with a link' })
        .waitFor();
      await page.waitForFunction((at) => {
        const video = document.querySelector('video');
        return video && !video.seeking && video.currentTime >= at;
      }, demo.chapters[2].ms / 1000);
      assert.deepStrictEqual(errors, []);
    } finally {
      await browser.close();
    }
  });

  test('a voice-over adds sound and makes room for what it says', async ({ skip }) => {
    const { run, ok, out } = workspace;
    skip((await run('voices')).code !== 0, 'this machine has no system voice');
    const before = json(join(out, 'demo.json')).seconds;
    await ok('trim', '--voice-over');
    const demo = json(join(out, 'demo.json'));
    assert.isTrue(demo.voice);
    assert.isAbove(demo.seconds, before);
    assert.match(readFileSync(join(out, 'captions.vtt'), 'utf8'), /share the list with a link\./);
    assert.isFalse(existsSync(join(out, 'demo.webm')), 'the video from the last trim is gone');
  });

  test('a recording that fails keeps the last video, however often it is tried', async () => {
    const { run, out, directory } = workspace;
    const last = readFileSync(join(out, 'demo.mp4'));
    const file = join(directory, 'broken.flow.mjs');
    writeFileSync(
      file,
      `export default { steps: [{ name: 'Break', run: () => { throw new Error('broken'); } }] };`,
    );
    for (const attempt of [1, 2]) {
      assert.strictEqual((await run('record', file)).code, 1, `attempt ${attempt}`);
      assert.isFalse(existsSync(join(out, 'demo.mp4')));
      assert.isTrue(readFileSync(join(out, 'previous/demo.mp4')).equals(last));
    }
  });

  test('an `inspect` that fails costs its facts, and not the recording', async () => {
    const other = await makeWorkspace({}, `inspect: () => { throw new Error('no build number'); }`);
    try {
      await other.ok('open');
      assert.match(await other.ok('stop'), /recorded [^]*no build number/);
      assert.isTrue(existsSync(join(other.out, 'session.webm')));
    } finally {
      await other.dispose();
    }
  });

  test('people in a flow each get a browser, side by side', async () => {
    const { ok, out } = workspace;
    await ok('record', join(EXAMPLE, 'together.flow.ts'));
    const demo = json(join(out, 'demo.json'));
    assert.strictEqual(demo.width, 800 * 2 + 16);
    assert.isAbove(demo.height, 600);
    assert.deepStrictEqual(
      json(join(out, 'timeline.json')).peers.map(({ name }: { name: string }) => name),
      ['Alice', 'Bob'],
    );
  });
});
