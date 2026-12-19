import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { NodeServices } from '@effect/platform-node';
import { assert, describe, it } from '@effect/vitest';
import { Effect } from 'effect';

import type { BundledDemo } from './Manifest.ts';
import { whyWithheld } from './Publish.ts';

const SOURCE = 'export default { steps: [] };\n';

const demo = (commit: string, source: string): BundledDemo => ({
  id: 'a',
  title: 'A',
  seconds: 1,
  width: 1,
  height: 1,
  videos: [],
  poster: 'a/poster.jpg',
  chapters: [],
  recording: {
    at: '2026-01-01T00:00:00Z',
    autocue: '0.1.0',
    browser: 'Chromium',
    platform: 'linux x64',
    viewport: '1440x900 @2x',
    theme: 'light',
    commit,
  },
  script: { path: 'a.flow.mjs', file: 'a/a.flow.mjs', source },
});

describe('Publish', () => {
  it.effect('code goes out only as a public repository already has it', () =>
    Effect.gen(function* () {
      const directory = yield* Effect.acquireRelease(
        Effect.sync(() => mkdtempSync(join(tmpdir(), 'autocue-publish-'))),
        (made) => Effect.sync(() => rmSync(made, { recursive: true, force: true })),
      );
      const root = join(directory, 'app');
      const git = (...args: ReadonlyArray<string>) =>
        execFileSync('git', ['-c', 'user.name=a', '-c', 'user.email=a@example.com', ...args], {
          cwd: root,
          encoding: 'utf8',
          stdio: 'pipe',
        }).trim();
      execFileSync('git', ['init', '--quiet', '--bare', join(directory, 'origin.git')]);
      execFileSync('git', ['init', '--quiet', root]);
      git('remote', 'add', 'origin', join(directory, 'origin.git'));
      writeFileSync(join(root, 'a.flow.mjs'), SOURCE);
      git('add', '.');
      git('commit', '--quiet', '--no-gpg-sign', '--message', 'Add a flow');
      const commit = git('rev-parse', 'HEAD');

      assert.strictEqual(yield* whyWithheld(demo(commit, SOURCE), { root, open: true }), 'unpushed');
      git('push', '--quiet', 'origin', 'HEAD');
      assert.isUndefined(yield* whyWithheld(demo(commit, SOURCE), { root, open: true }));
      assert.strictEqual(
        yield* whyWithheld(demo(commit, `${SOURCE}// draft`), { root, open: true }),
        'unpushed',
      );
      assert.strictEqual(yield* whyWithheld(demo(commit, SOURCE), { root, open: false }), 'private');
    }).pipe(Effect.provide(NodeServices.layer)),
  );
});
