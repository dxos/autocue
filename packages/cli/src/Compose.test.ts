import { assert, describe, test } from 'vitest';

import { bandSpans } from './Compose.ts';

describe('Compose', () => {
  test('a caption shows until the next, and an empty one clears the band', () => {
    const bands = [
      { ms: 0, text: 'One' },
      { ms: 2_000, text: '' },
      { ms: 3_000, text: 'Two' },
    ];
    assert.deepStrictEqual(
      bandSpans(bands, 5).map(({ band, start, end }) => [band.text, start, end]),
      [
        ['One', 0, 2],
        ['Two', 3, 5],
      ],
    );
  });
});
