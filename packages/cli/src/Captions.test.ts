import { assert, describe, test } from 'vitest';

import { placeCues, toVtt } from './Captions.ts';
import { makePlan } from './Plan.ts';
import type { Entry } from './Timeline.ts';

const entries: ReadonlyArray<Entry> = [
  { ms: 0, kind: 'chapter', text: 'Add' },
  { ms: 0, kind: 'caption', text: 'Add', subtitle: 'Press Enter' },
  { ms: 2_000, kind: 'chapter', text: 'Done' },
  { ms: 2_000, kind: 'caption', text: 'Done' },
  { ms: 3_000, kind: 'caption', text: '' },
];
const plan = makePlan({
  fps: 10,
  moving: Array.from({ length: 40 }, () => true),
  entries,
  speed: [],
  maxStatic: 1,
});

describe('Captions', () => {
  test('a caption shows until the next, and an empty one clears it', () => {
    assert.deepStrictEqual(placeCues(entries, plan, []), [
      { start: 0, end: 2, text: 'Add', subtitle: 'Press Enter' },
      { start: 2, end: 3, text: 'Done' },
    ]);
  });

  test('where the voice speaks, its words take the place of the caption', () => {
    const lines = [{ chapter: 0, ms: 0, seconds: 1.5, text: 'Add a task.' }];
    assert.deepStrictEqual(
      placeCues(entries, plan, lines).map(({ text, end }) => [text, end]),
      [
        ['Add a task.', 1.5],
        ['Done', 3],
      ],
    );
  });

  test('text cannot end its cue early or open a tag', () => {
    assert.strictEqual(
      toVtt([{ start: 0, end: 3661.005, text: 'a --> b\n\n<c>', subtitle: 'd' }], 'top'),
      'WEBVTT\n\n00:00:00.000 --> 01:01:01.005 line:8%\n<b>a --&gt; b\n&lt;c&gt;</b>\nd\n',
    );
  });
});
