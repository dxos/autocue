import { assert, describe, test } from 'vitest';

import { fitPlan, framesDiffer, makeMotion, makePlan, parseRange, type PlanInput, runsOf } from './Plan.ts';

const FPS = 10;
/** `moves(5)` is five moving frames, `rests(20)` twenty still ones. */
const moves = (count: number) => Array.from({ length: count }, () => true);
const rests = (count: number) => Array.from({ length: count }, () => false);
const input = (moving: Array<boolean>, rest: Partial<PlanInput> = {}): PlanInput => ({
  fps: FPS,
  moving,
  entries: [],
  speed: [],
  maxStatic: 1,
  ...rest,
});

describe('Plan', () => {
  test('motion is kept whole and each pause is cut to the limit', () => {
    const plan = makePlan(input([...moves(5), ...rests(100), ...moves(5), ...rests(3)]));
    assert.strictEqual(plan.seconds, (5 + 10 + 5 + 3) / FPS);
    assert.deepStrictEqual(runsOf(plan.kept), [
      [0, 14],
      [105, 112],
    ]);
  });

  test('a caption on a still screen stays long enough to read', () => {
    const plan = makePlan(
      input([...moves(1), ...rests(200)], { entries: [{ ms: 10_000, kind: 'caption', text: 'Short' }] }),
    );
    assert.strictEqual(plan.seconds, (1 + 10 + 15) / FPS);
    assert.strictEqual(plan.at(10_000), 1_100);
    assert.strictEqual(plan.at(Infinity), plan.seconds * 1_000);
  });

  test('a pause that the flow asked for is kept whole', () => {
    const plan = makePlan(
      input([...moves(5), ...rests(100), ...moves(5)], { pauses: [{ from: 1_000, to: 5_000 }] }),
    );
    assert.deepStrictEqual(runsOf(plan.kept), [
      [0, 49],
      [105, 109],
    ]);
  });

  test('a sped-up stretch keeps one frame in every `factor`', () => {
    const plan = makePlan(
      input(moves(100), {
        speed: [
          { ms: 2_000, factor: 4 },
          { ms: 6_000, factor: 1 },
        ],
      }),
    );
    assert.strictEqual(plan.kept.length, 20 + 10 + 40);
  });

  test('a chapter shorter than its voice-over holds its last frame, and the next starts later', () => {
    const entries = [
      { ms: 0, kind: 'chapter' as const, text: 'One' },
      { ms: 1_000, kind: 'chapter' as const, text: 'Two' },
    ];
    const plan = makePlan(input(moves(20), { entries, minimums: [3, 0.5] }));
    assert.deepStrictEqual(plan.holds, [{ frame: 9, frames: 20 }]);
    assert.strictEqual(plan.at(1_000), 3_000);
    assert.strictEqual(plan.seconds, 4);
  });

  test('a step that ends before its caption can be read holds its result', () => {
    const step = (ms: number, text: string) => [
      { ms, kind: 'chapter' as const, text },
      { ms, kind: 'caption' as const, text },
    ];
    const plan = makePlan(input(moves(30), { entries: [...step(0, 'One'), ...step(1_000, 'Two')] }));
    assert.deepStrictEqual(plan.holds, [{ frame: 9, frames: 5 }]);
    assert.strictEqual(plan.at(1_000), 1_500);
  });

  test('fitting a length shortens or lengthens the pauses, and gets as near as they allow', () => {
    const take = input([...moves(20), ...rests(100), ...moves(20), ...rests(100)]);
    const lengthFor = (min: number, max: number) => fitPlan(take, { min, max }).seconds;
    assert.strictEqual(lengthFor(0, 60), 6);
    assert.approximately(lengthFor(0, 5), 5, 0.2);
    assert.approximately(lengthFor(10, 12), 11, 1);
    assert.approximately(lengthFor(0, 1), 4.2, 0.1);
  });

  test('a slow change counts as motion once it has added up, and one pixel of noise never does', () => {
    const frame = (value: number) => new Uint8Array(64).fill(value);
    const motion = makeMotion(framesDiffer);
    [0, 5, 10, 15, 15].forEach((value) => motion.add(frame(value)));
    assert.deepStrictEqual(motion.moving, [true, false, false, true, false]);
    assert.isFalse(framesDiffer(frame(0), frame(0).with(3, 255)));
  });

  test('a length is a limit or a range', () => {
    assert.deepStrictEqual(parseRange('45-60'), { min: 45, max: 60 });
    assert.deepStrictEqual(parseRange('30'), { min: 0, max: 30 });
    assert.deepStrictEqual(
      [parseRange('60-45'), parseRange('0'), parseRange('long')],
      [undefined, undefined, undefined],
    );
  });
});
