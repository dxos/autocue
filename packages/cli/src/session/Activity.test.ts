import { assert, describe, it } from '@effect/vitest';
import { Effect, Fiber } from 'effect';
import { TestClock } from 'effect/testing';

import { makeActivity } from './Activity.ts';

describe('Activity', () => {
  it.effect('quiet waits out the limit again after each command, and through a long one', () =>
    Effect.gen(function* () {
      const activity = yield* makeActivity;
      const quiet = yield* Effect.forkChild(activity.quiet('30 minutes'));
      yield* TestClock.adjust('29 minutes');
      yield* activity.during(Effect.void);
      yield* Effect.forkChild(activity.during(Effect.sleep('60 minutes')));
      yield* TestClock.adjust('60 minutes');
      assert.strictEqual(activity.idleFor(), 0);
      yield* TestClock.adjust('29 minutes');
      assert.isUndefined(quiet.pollUnsafe());
      yield* TestClock.adjust('2 minutes');
      yield* Fiber.join(quiet);
    }),
  );
});
