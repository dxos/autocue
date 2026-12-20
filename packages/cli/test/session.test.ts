import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, assert, beforeEach, describe, test } from 'vitest';

import { makeWorkspace, type Workspace } from './harness.ts';

const flow = (last: string) => `export default {
  steps: [
    { name: 'Add', done: ({ page }) => page.getByText('One', { exact: true }).isVisible(), run: async ({ demo }) => {
      await demo.fill({ selector: '[name=title]', value: 'One' });
      await demo.press({ key: 'Enter' });
    } },
    { name: 'Last', run: ({ demo }) => ${last} },
  ],
};`;

describe('session', () => {
  let workspace: Workspace;
  beforeEach(async () => {
    workspace = await makeWorkspace({ actionTimeout: 500 });
  });
  afterEach(() => workspace.dispose());

  test('ops from the shell act on one page, until stop writes the recording', async () => {
    const { ok, run, out } = workspace;
    await ok('open');
    assert.strictEqual(statSync(join(out, 'session.json')).mode & 0o777, 0o600);
    await ok('do', 'type', 'selector=[name=title]', 'value=42');
    await ok('do', 'press', 'key=Enter');
    assert.deepStrictEqual(JSON.parse(await ok('do', 'count', 'selector=li')), { ok: true, count: 1 });
    assert.include(JSON.parse(await ok('do', 'text', 'selector=li')).text, '42');
    const missed = await run('do', 'click', 'text=Nowhere');
    assert.strictEqual(missed.code, 1);
    assert.match(missed.stderr, /Timeout 500ms/);
    assert.match((await run('open')).stderr, /already open/);

    await ok('stop');
    assert.isTrue(existsSync(join(out, 'session.webm')));
    assert.isFalse(existsSync(join(out, 'session.json')));
    assert.match((await run('do', 'click', 'text=All')).stderr, /no session is open/);
  });

  test('closing the window keeps the recording, and the next one sets it aside', async () => {
    const { ok, run, directory, out } = workspace;
    const file = join(directory, 'close.flow.mjs');
    writeFileSync(file, `export default { steps: [{ name: 'Close', run: ({ page }) => page.close() }] };`);
    await ok('open');
    await ok('do', 'type', 'selector=[name=title]', 'value=42');
    // Nothing is left to say how it went.
    await run('run', file);
    while (existsSync(join(out, 'session.json'))) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    const recording = readFileSync(join(out, 'session.webm'));

    await ok('open');
    assert.isTrue(readFileSync(join(out, 'untrimmed/session.webm')).equals(recording));
  });

  test('a target is what the viewer sees of the app, not a hidden copy of it or a title', async () => {
    const { ok, run } = workspace;
    await ok('open');
    await ok('do', 'eval', `expr=document.body.insertAdjacentHTML('afterbegin', '<p hidden>All</p>')`);
    await ok('do', 'click', 'text=All');
    await ok('do', 'title', 'value=Only a title', 'band=true', 'open=0');
    assert.deepStrictEqual(JSON.parse(await ok('do', 'count', 'text=Only a title')), {
      ok: true,
      count: 0,
    });
    assert.strictEqual((await run('do', 'click', 'text=Only a title')).code, 1);
  });

  test('typing clicks the field once, and goes on from the end of what is there', async () => {
    const { ok } = workspace;
    await ok('open');
    const read = async (expr: string) => JSON.parse(await ok('do', 'eval', `expr=${expr}`)).value;
    await read(
      `(() => { const field = document.querySelector('[name=title]'); field.value = 'Book the train to the coast and back again'; field.blur(); window.clicks = 0; field.addEventListener('click', () => window.clicks++); })()`,
    );
    await ok('do', 'type', 'selector=[name=title]', 'value= on');
    await ok('do', 'type', 'selector=[name=title]', 'value= Friday');
    assert.deepStrictEqual(await read(`[document.querySelector('[name=title]').value, window.clicks]`), [
      'Book the train to the coast and back again on Friday',
      1,
    ]);
  });

  test('a failed step is fixed and carried on from, and leaves one chapter', async () => {
    const { ok, run, directory, out } = workspace;
    const file = join(directory, 'demo.flow.mjs');
    writeFileSync(file, flow(`demo.click({ text: 'Nowhere' })`));
    await ok('open');
    const failed = await run('run', file);
    assert.strictEqual(failed.code, 1);
    assert.match(failed.stdout, /✓ 1\/2 Add\n✗ 2\/2 Last/);

    // Slow to load, so that asking how it goes would find the last run if its result were still there.
    const slow = 'await new Promise((resolve) => setTimeout(resolve, 1_000));\n';
    writeFileSync(file, slow + flow(`demo.click({ text: 'All' })`));
    const carried = await ok('run');
    assert.match(carried, /✓ 2\/2 Last/);
    assert.notMatch(carried, /Add/);
    await ok('stop');
    const { entries } = JSON.parse(readFileSync(join(out, 'timeline.json'), 'utf8'));
    assert.deepStrictEqual(
      entries
        .filter(({ kind }: { kind: string }) => kind === 'chapter')
        .map(({ text }: { text: string }) => text),
      ['Add', 'Last'],
    );
  });

  test('abort stops a step that would wait for minutes, and a restart skips what is already done', async () => {
    const { ok, run, directory } = workspace;
    const file = join(directory, 'demo.flow.mjs');
    writeFileSync(file, flow(`demo.sleep({ ms: 600000 })`));
    await ok('open');
    const running = run('run', file);
    while (!JSON.parse(await ok('status', '--json')).results.length) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    await ok('abort');
    assert.match((await running).stdout, /stopped before step 2/);

    writeFileSync(file, flow(`demo.waitFor({ text: 'One' })`));
    assert.match(await ok('run', '--restart', '--from', 'Last'), /- 1\/2 Add \(already done\)\n✓ 2\/2 Last/);
  });

  test('init keeps the config that is already there', async () => {
    const { ok, directory } = workspace;
    assert.match(await ok('init'), /kept .*autocue\.config\.ts.*\nwrote demo\.flow\.mjs/);
    assert.isFalse(existsSync(join(directory, 'autocue.config.mjs')));
    assert.match(await ok('record', 'demo.flow.mjs'), /✓ 2\/2 Read the page/);
    const { video } = JSON.parse(await ok('record', 'demo.flow.mjs', '--raw', '--json'));
    assert.strictEqual(video, join(workspace.out, 'session.webm'));
  });

  test('nothing without the token gets through', async () => {
    const { ok, out } = workspace;
    await ok('open');
    const { url } = JSON.parse(readFileSync(join(out, 'session.json'), 'utf8'));
    const body = JSON.stringify({ op: 'eval', input: { expr: '1' } });
    for (const token of ['', 'guess']) {
      const headers = { 'x-autocue-token': token };
      assert.strictEqual((await fetch(url, { method: 'POST', headers, body })).status, 403);
    }
  });
});
