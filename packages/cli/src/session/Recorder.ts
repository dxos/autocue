import { Clock, Effect, FileSystem, Path, Semaphore } from 'effect';
import type { Page } from 'playwright';

import { describeCause, fail, failedTo } from '../AutocueError.ts';
import { Ffmpeg } from '../Ffmpeg.ts';

/**
 * Records a page from its screencast, at the resolution it is given.
 *
 * Playwright's own `recordVideo` encodes at a fixed low bitrate, which smears text at two device pixels per CSS pixel.
 * Here JPEG frames go to disk as they arrive and are encoded once, at constant quality, when the take ends. Chromium
 * sends a frame only when it paints, so a still stretch costs one file however long it lasts.
 */

export type RecorderOptions = {
  /** Where frames are kept until they are encoded. */
  frames: string;
  size: { width: number; height: number };
  fps: number;
  quality: number;
  /** While true, one frame is kept and overwritten, so a session left open does not fill the disk. */
  idle: () => boolean;
};

export type Recorder = {
  /** Drops everything so far and makes `at` the start. The last frame stays, so the video opens on the screen as it is. */
  cut: (at: number) => Effect.Effect<void>;
  /** Encodes what was recorded up to `at`, and deletes the frames. */
  stop: (at: number, file: string) => Effect.Effect<{ seconds: number; lost?: string | undefined }, Error>;
};

type Frame = { file: string; ms: number };

/** An ffmpeg concat list giving each frame the time until the next. The last is listed twice, as ffmpeg ignores its duration. */
export const concatList = (frames: ReadonlyArray<Frame>, endMs: number): string => {
  const lines = ['ffconcat version 1.0'];
  frames.forEach((frame, index) => {
    const next = frames[index + 1]?.ms ?? endMs;
    lines.push(`file '${frame.file}'`, `duration ${(Math.max(next - frame.ms, 1) / 1000).toFixed(3)}`);
  });
  const last = frames.at(-1);
  if (last) {
    lines.push(`file 'tail.jpg'`);
  }
  return `${lines.join('\n')}\n`;
};

export const startRecorder = Effect.fn('startRecorder')(function* (
  page: Page,
  at: number,
  options: RecorderOptions,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const ffmpeg = yield* Ffmpeg;
  const { size, fps, quality, idle } = options;
  const directory = options.frames;
  yield* fs.remove(directory, { recursive: true, force: true });
  yield* fs.makeDirectory(directory, { recursive: true });

  let started = at;
  let frames: Array<Frame> = [];
  /** Never reset: after a cut the earlier files are gone from `frames`, but the one it kept still has its name. */
  let written = 0;
  let lost: string | undefined;
  let heldAt = 0;
  const minimumGap = 1000 / fps;

  /** Frames, cuts and the end each change the list of frames, so they take turns, in the order they came. */
  const turns = yield* Semaphore.make(1);

  const keep = Effect.fnUntraced(function* (data: Uint8Array, timestamp: number) {
    if (lost) {
      return;
    }
    const now = yield* Clock.currentTimeMillis;
    // When it was painted, not when it arrived: a frame from before a cut can be delivered after it.
    const ms = (Number.isFinite(timestamp) ? timestamp : now) - started;
    if (ms < 0) {
      return;
    }
    const last = frames.at(-1);
    const held = last !== undefined && idle();
    if (held && now - heldAt < 1000) {
      return;
    }
    const replaced = last && (held || ms - last.ms < minimumGap) ? last : undefined;
    const file = replaced?.file ?? `${String(written++).padStart(6, '0')}.jpg`;
    yield* fs.writeFile(path.join(directory, file), data).pipe(
      Effect.match({
        // The session goes on without the recording, and says so at the end.
        onFailure: (error) => {
          lost = `recording stopped at ${(ms / 1000).toFixed(1)}s: ${describeCause(error)}`;
          if (replaced) {
            frames.pop();
          }
        },
        onSuccess: () => {
          if (held) {
            heldAt = now;
          }
          if (!replaced) {
            frames.push({ file, ms });
          }
        },
      }),
    );
  });

  const run = Effect.runPromiseWith(yield* Effect.context<never>());
  yield* Effect.tryPromise({
    try: () =>
      page.screencast.start({
        size,
        quality,
        // The browser sends the next frame once this one is written, so they cannot pile up.
        onFrame: ({ data, timestamp }) => run(keep(data, timestamp).pipe(turns.withPermits(1))),
      }),
    catch: failedTo('start recording'),
  });

  const encode = Effect.fnUntraced(function* (at: number, file: string) {
    const [first] = frames;
    const last = frames.at(-1);
    if (!first || !last) {
      return yield* fail(lost ?? 'the browser sent no frames to record');
    }
    first.ms = 0;
    const seconds = (at - started) / 1000;
    const list = path.join(directory, 'frames.ffconcat');
    yield* fs
      .copyFile(path.join(directory, last.file), path.join(directory, 'tail.jpg'))
      .pipe(Effect.mapError(failedTo('write the last frame')));
    yield* fs.writeFileString(list, concatList(frames, at - started));
    const { width, height } = size;
    // JPEG frames are full range in BT.601 and video is limited range in BT.709; unconverted, players shift the colours.
    const color = 'in_range=pc:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709';
    const tags = [
      '-color_range',
      'tv',
      '-colorspace',
      'bt709',
      '-color_primaries',
      'bt709',
      '-color_trc',
      'bt709',
    ];
    const fit = `scale=${width}:${height}:force_original_aspect_ratio=decrease:${color},pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2`;
    yield* ffmpeg.run([
      '-f',
      'concat',
      '-safe',
      '0',
      '-i',
      list,
      '-vf',
      `${fit},format=yuv420p`,
      '-fps_mode',
      'vfr',
      '-c:v',
      'libvpx-vp9',
      '-crf',
      '24',
      '-b:v',
      '0',
      '-row-mt',
      '1',
      '-deadline',
      'good',
      '-cpu-used',
      '5',
      ...tags,
      '-y',
      file,
    ]);
    yield* fs.remove(directory, { recursive: true, force: true });
    return { seconds, lost };
  });

  const recorder: Recorder = {
    cut: (at) =>
      Effect.gen(function* () {
        const last = frames.at(-1);
        const dropped = frames.slice(0, -1);
        frames = last ? [{ file: last.file, ms: 0 }] : [];
        lost = undefined;
        started = at;
        yield* Effect.forEach(
          dropped,
          ({ file }) => Effect.ignore(fs.remove(path.join(directory, file), { force: true })),
          { concurrency: 16, discard: true },
        );
      }).pipe(turns.withPermits(1)),
    // Outside the turn that encodes: stopping may wait for a frame that is waiting for its own.
    stop: (at, file) =>
      Effect.tryPromise({ try: () => page.screencast.stop(), catch: failedTo('stop recording') }).pipe(
        // Whoever closed the window has stopped it, and what it recorded is on the disk.
        Effect.catch((error) => (page.isClosed() ? Effect.void : Effect.fail(error))),
        Effect.andThen(turns.withPermits(1)(encode(at, file))),
      ),
  };
  return recorder;
});
