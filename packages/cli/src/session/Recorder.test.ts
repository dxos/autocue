import { assert, describe, test } from 'vitest';

import { concatList } from './Recorder.ts';

describe('Recorder', () => {
  test('each frame lasts until the next, and the last until the end', () => {
    const list = concatList(
      [
        { file: 'a.jpg', ms: 0 },
        { file: 'b.jpg', ms: 1_500 },
      ],
      4_000,
    );
    assert.strictEqual(
      list,
      [
        'ffconcat version 1.0',
        "file 'a.jpg'",
        'duration 1.500',
        "file 'b.jpg'",
        'duration 2.500',
        "file 'tail.jpg'",
        '',
      ].join('\n'),
    );
  });
});
