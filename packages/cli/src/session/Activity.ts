import { Clock, Duration, Effect } from 'effect';

/** Knows how long it is since a command last ran, from when it was made. */
export const makeActivity = Effect.gen(function* () {
  const clock = yield* Clock.Clock;
  let inFlight = 0;
  let last = clock.currentTimeMillisUnsafe();
  const idleFor = () => (inFlight === 0 ? clock.currentTimeMillisUnsafe() - last : 0);
  return {
    /** Milliseconds since the last command ended, and none while one runs. */
    idleFor,
    /** Counts an effect as a command. */
    during: <A, E, R>(effect: Effect.Effect<A, E, R>) =>
      Effect.acquireUseRelease(
        Effect.sync(() => inFlight++),
        () => effect,
        () =>
          Effect.sync(() => {
            inFlight--;
            last = clock.currentTimeMillisUnsafe();
          }),
      ),
    /** Resolves once nothing has run for this long. */
    quiet: (limit: Duration.Input) =>
      Effect.sleep('10 seconds').pipe(
        Effect.repeat({ until: () => idleFor() >= Duration.toMillis(limit) }),
        Effect.asVoid,
      ),
  };
});
