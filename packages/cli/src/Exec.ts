import { Effect, Stream } from 'effect';
import { ChildProcess, ChildProcessSpawner } from 'effect/process';

const collect = <E, R>(stream: Stream.Stream<Uint8Array, E, R>) =>
  Stream.runCollect(stream).pipe(Effect.map((chunks) => Buffer.concat([...chunks])));

/** Runs a program to its end. Fails only when it cannot be started; a non-zero exit is in `code`. */
export const exec = (command: string, args: ReadonlyArray<string>, options: { cwd?: string } = {}) =>
  Effect.gen(function* () {
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
    const handle = yield* spawner.spawn(ChildProcess.make(command, args, { ...options, stdin: 'ignore' }));
    const [stdout, stderr, code] = yield* Effect.all(
      [collect(handle.stdout), collect(handle.stderr), handle.exitCode],
      { concurrency: 'unbounded' },
    );
    return { stdout, stderr: stderr.toString('utf8'), code: Number(code) };
  }).pipe(Effect.scoped);
