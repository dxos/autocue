import { assert, describe, test } from 'vitest';

import { toVtt } from './Vtt.ts';

describe('Vtt', () => {
  test('text cannot end its cue early or open a tag', () => {
    assert.strictEqual(
      toVtt([{ startMs: 0, endMs: 3_661_005, text: 'a --> b\n\n<c>' }]),
      'WEBVTT\n\n00:00:00.000 --> 01:01:01.005\na --&gt; b\n&lt;c&gt;\n',
    );
  });
});
