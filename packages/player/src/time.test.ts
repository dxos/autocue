import { assert, describe, test } from 'vitest';

import { chapterAt, clock, nextChapter, parseHash, previousChapter } from './time.ts';

const chapters = [
  { at: 0, title: 'Add' },
  { at: 5, title: 'Finish' },
  { at: 12, title: 'Share' },
];

describe('player time', () => {
  test('a moment belongs to the chapter it is in, even when a seek lands just short', () => {
    assert.deepStrictEqual(
      [0, 4.9, 4.98, 5, 60].map((time) => chapterAt(chapters, time)),
      [0, 0, 1, 1, 2],
    );
    assert.strictEqual(chapterAt([], 3), 0);
  });

  test('previous goes to the start of a chapter first, then to the one before', () => {
    assert.strictEqual(previousChapter(chapters, 9), 5);
    assert.strictEqual(previousChapter(chapters, 5.5), 0);
  });

  test('next stops at the last chapter', () => {
    assert.strictEqual(nextChapter(chapters, 1), 5);
    assert.strictEqual(nextChapter(chapters, 13), undefined);
  });

  test('an address names a demo and a moment', () => {
    assert.deepStrictEqual(parseHash('#plan-your-day:12.5'), { id: 'plan-your-day', at: 12.5 });
    assert.deepStrictEqual(parseHash('#plan-your-day'), { id: 'plan-your-day' });
    assert.deepStrictEqual(parseHash('#<b>'), {});
  });

  test('clock', () => {
    assert.deepStrictEqual([0, 65, 600].map(clock), ['0:00', '1:05', '10:00']);
  });
});
