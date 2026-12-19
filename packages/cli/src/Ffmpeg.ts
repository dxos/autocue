import { Config, Context, Effect, Layer, Stream } from 'effect';
import { ChildProcess, ChildProcessSpawner } from 'effect/process';

import { AutocueError, fail, failedTo } from './AutocueError.ts';
import { exec } from './Exec.ts';

export type Media = {
  seconds: number;
  width: number;
  height: number;
  hasAudio: boolean;
};

/** Reads what ffmpeg prints about an input, so a separate `ffprobe` is not needed. */
export const parseMedia = (log: string): Partial<Media> => {
  const duration = /Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(log);
  const video = /Stream #\S+.*Video:.*?[ ,](\d{2,5})x(\d{2,5})/.exec(log);
  return {
    ...(duration
      ? { seconds: Number(duration[1]) * 3600 + Number(duration[2]) * 60 + Number(duration[3]) }
      : {}),
    ...(video ? { width: Number(video[1]), height: Number(video[2]) } : {}),
    hasAudio: /Stream #\S+.*Audio:/.test(log),
  };
};

/** The system ffmpeg, or the one `FFMPEG_PATH` names. */
export class Ffmpeg extends Context.Service<
  Ffmpeg,
  {
    /** Runs ffmpeg and returns its standard output. */
    readonly run: (args: ReadonlyArray<string>) => Effect.Effect<Buffer, AutocueError>;
    /** Hands over standard output a chunk at a time, for output too large to hold. */
    readonly read: (
      args: ReadonlyArray<string>,
      onChunk: (chunk: Uint8Array) => void,
    ) => Effect.Effect<void, AutocueError>;
    readonly probe: (file: string) => Effect.Effect<Media, AutocueError>;
    /** Fails, saying how to install it, unless ffmpeg can encode what autocue writes. */
    readonly check: Effect.Effect<{ version: string }, AutocueError>;
  }
>()('autocue/Ffmpeg') {
  static readonly layer = Layer.effect(
    Ffmpeg,
    Effect.gen(function* () {
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
      const binary = yield* Config.String('FFMPEG_PATH').pipe(
        Config.withDefault('ffmpeg'),
        Effect.mapError(failedTo('read FFMPEG_PATH')),
      );

      const spawn = (args: ReadonlyArray<string>) =>
        exec(binary, ['-hide_banner', '-nostdin', ...args]).pipe(
          Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, spawner),
          Effect.mapError(() => fail(`could not run ${binary}. Install ffmpeg, or set FFMPEG_PATH.`)),
        );

      const run = Effect.fn('Ffmpeg.run')(function* (args: ReadonlyArray<string>) {
        const { stdout, stderr, code } = yield* spawn(['-loglevel', 'error', ...args]);
        if (code !== 0) {
          return yield* fail(`ffmpeg exited ${code}: ${stderr.trim().split('\n').slice(-6).join('\n')}`);
        }
        return stdout;
      });

      const read = Effect.fn('Ffmpeg.read')(
        function* (args: ReadonlyArray<string>, onChunk: (chunk: Uint8Array) => void) {
          const handle = yield* spawner.spawn(
            ChildProcess.make(binary, ['-hide_banner', '-nostdin', '-loglevel', 'error', ...args], {
              stdin: 'ignore',
              stderr: 'ignore',
            }),
          );
          yield* Stream.runForEach(handle.stdout, (chunk) => Effect.sync(() => onChunk(chunk)));
          const code = Number(yield* handle.exitCode);
          return yield* code === 0 ? Effect.void : Effect.fail(new Error(`ffmpeg exited ${code}`));
        },
        Effect.scoped,
        Effect.mapError(failedTo('read the video')),
      );

      const probe = Effect.fn('Ffmpeg.probe')(function* (file: string) {
        // With no output named, ffmpeg describes the input and exits 1.
        const { stderr } = yield* spawn(['-i', file]);
        const { seconds, width, height, hasAudio } = parseMedia(stderr);
        if (seconds === undefined) {
          return yield* fail(`${file} is not a media file ffmpeg can read`);
        }
        return { seconds, width: width ?? 0, height: height ?? 0, hasAudio: hasAudio ?? false };
      });

      const check = Effect.gen(function* () {
        const { stdout } = yield* spawn(['-encoders']);
        const encoders = stdout.toString('utf8');
        const missing = ['libvpx-vp9', 'libx264'].filter((encoder) => !encoders.includes(encoder));
        if (missing.length > 0) {
          return yield* fail(
            `${binary} cannot encode ${missing.join(' or ')}. Install a full build of ffmpeg.`,
          );
        }
        const version = (yield* spawn(['-version'])).stdout.toString('utf8').split(' ')[2] ?? 'unknown';
        return { version };
      });

      return Ffmpeg.of({ run, read, probe, check });
    }),
  );
}
