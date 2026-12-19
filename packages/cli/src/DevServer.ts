import { Effect, FileSystem, Path, Schedule, Stream } from 'effect';
import { HttpClient } from 'effect/http';
import { ChildProcess, ChildProcessSpawner } from 'effect/process';

import { fail, failedTo } from './AutocueError.ts';
import type { Config } from './Config.ts';

/** Starts the app with the configured command, unless it is already up. It stops when the scope closes. */
export const serveApp = Effect.fn('serveApp')(function* (
  serve: Config['serve'],
  url: string | undefined,
  out: string,
) {
  if (!serve) {
    return;
  }
  if (url === undefined) {
    return yield* fail('`serve` needs `url` as well, to know when the app is up');
  }
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const client = yield* HttpClient.HttpClient;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  // Any answer will do: an app that returns 404 at its root is still up.
  const ask = client.get(url).pipe(Effect.timeout('2 seconds'), Effect.scoped);
  if (
    yield* ask.pipe(
      Effect.as(true),
      Effect.orElseSucceed(() => false),
    )
  ) {
    return;
  }

  yield* fs.makeDirectory(out, { recursive: true }).pipe(Effect.mapError(failedTo(`make ${out}`)));
  const log = path.join(out, 'serve.log');
  const handle = yield* spawner
    .spawn(
      ChildProcess.make(serve.command, {
        shell: true,
        cwd: serve.cwd,
        stdin: 'ignore',
        forceKillAfter: '3 seconds',
      }),
    )
    .pipe(Effect.mapError(failedTo(`run \`${serve.command}\``)));
  yield* handle.all.pipe(Stream.run(fs.sink(log)), Effect.ignore, Effect.forkScoped);

  const exited = handle.exitCode.pipe(
    Effect.mapError(failedTo(`run \`${serve.command}\``)),
    Effect.flatMap((code) =>
      Effect.fail(fail(`\`${serve.command}\` exited ${code} before ${url} answered. See ${log}.`)),
    ),
  );
  const timeout = serve.timeout ?? 120_000;
  const answered = ask.pipe(
    Effect.retry(Schedule.spaced('300 millis')),
    Effect.timeoutOrElse({
      duration: timeout,
      orElse: () =>
        Effect.fail(fail(`${url} did not answer within ${timeout} ms of \`${serve.command}\`. See ${log}.`)),
    }),
  );
  yield* Effect.raceFirst(answered, exited);
});
