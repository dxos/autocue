import { assert, describe, test } from 'vitest';

import type { Manifest } from './Manifest.ts';
import { reproducePrompt } from './Pack.ts';
import { renderPage } from './Page.ts';
import type { Timeline } from './Timeline.ts';

const recording = {
  at: '2026-01-01T00:00:00Z',
  autocue: '0.1.0',
  url: 'http://localhost:3000/',
  browser: 'Chromium',
  platform: 'linux x64',
  viewport: '1440x900 @2x',
  theme: 'light',
  commit: 'abc123',
  branch: 'main',
  directory: 'web',
};

describe('Pack', () => {
  test('text in a manifest cannot break out of the page', () => {
    const manifest: Manifest = {
      format: 'autocue@2',
      title: '<b>$& "quoted"',
      demos: [
        {
          id: 'a',
          title: '</script><script>alert(1)</script>',
          seconds: 1,
          width: 1,
          height: 1,
          videos: [],
          poster: 'a/poster.jpg',
          chapters: [],
          recording,
        },
      ],
    };
    const page = renderPage(
      '<title>{{TITLE}}</title><script type="application/json">{{MANIFEST}}</script>',
      manifest,
    );
    assert.include(page, '<title>&lt;b&gt;$&amp; &quot;quoted&quot;</title>');
    const embedded = /<script type="application\/json">(.*?)<\/script>/s.exec(page)?.[1] ?? '';
    assert.deepStrictEqual(JSON.parse(embedded), manifest);
  });

  test('a prompt names the commit only when the commit holds the flow', () => {
    const timeline: Timeline = {
      version: 1,
      video: 'session.webm',
      seconds: 1,
      entries: [],
      speed: [],
      recording,
    };
    assert.match(
      reproducePrompt(timeline, 'web/a.flow.ts', true),
      /^Check out commit abc123 \(branch main\)\./,
    );
    assert.notInclude(reproducePrompt(timeline, 'web/a.flow.ts', false), 'abc123');
  });
});
