import { Effect, FileSystem, Path, Schema } from 'effect';

import { failedTo } from './AutocueError.ts';
import { burnCaptions, placeCues, toVtt } from './Captions.ts';
import { Ffmpeg } from './Ffmpeg.ts';
import { Captions, type CaptionStyle } from './Manifest.ts';
import {
  fitPlan,
  framesDiffer,
  makeMotion,
  makePlan,
  type Plan,
  type PlanInput,
  type Range,
  runsOf,
} from './Plan.ts';
import { Speech } from './Speech.ts';
import { chaptersOf, type Entry, readTimeline, type Timeline, writeJson } from './Timeline.ts';

/**
 * Cuts the dead air out of a recording. Most of one is a still screen, while an agent decides what to do or a server
 * answers: what moves is kept, and each pause is kept for only as long as it takes to see what happened.
 */

export const Chapter = Schema.Struct({ ms: Schema.Finite, title: Schema.String });
export type Chapter = typeof Chapter.Type;

export const Format = Schema.Literals(['mp4', 'webm']);
export type Format = typeof Format.Type;

/** `demo.json`, which says what `trim` wrote. File names are relative to it. */
export const Demo = Schema.Struct({
  version: Schema.Literal(1),
  videos: Schema.NonEmptyArray(Schema.Struct({ format: Format, file: Schema.String })),
  poster: Schema.String,
  captions: Schema.optionalKey(Captions),
  chapters: Schema.Array(Chapter),
  seconds: Schema.Finite,
  width: Schema.Finite,
  height: Schema.Finite,
  voice: Schema.optionalKey(Schema.Boolean),
});
export type Demo = typeof Demo.Type;

const FPS = 25;
const DEFAULT_MAX_STATIC = 1.5;

/** Reads the video small and grey, which is enough to tell motion from stillness and quick to compare. */
const findMotion = Effect.fn('findMotion')(function* (file: string, width: number, height: number) {
  const ffmpeg = yield* Ffmpeg;
  const scaled = { width: Math.max(1, Math.round(width / 8)), height: Math.max(1, Math.round(height / 8)) };
  const size = scaled.width * scaled.height;
  const motion = makeMotion(framesDiffer);
  let frame = new Uint8Array(size);
  let filled = 0;
  yield* ffmpeg.read(
    [
      '-i',
      file,
      '-vf',
      `fps=${FPS},scale=${scaled.width}:${scaled.height}:flags=area,format=gray`,
      '-f',
      'rawvideo',
      '-',
    ],
    (chunk) => {
      for (let offset = 0; offset < chunk.length;) {
        const part = chunk.subarray(offset, offset + size - filled);
        frame.set(part, filled);
        filled += part.length;
        offset += part.length;
        if (filled === size) {
          motion.add(frame);
          frame = new Uint8Array(size);
          filled = 0;
        }
      }
    },
  );
  return motion.moving;
});

/** Chapters on the trimmed video. The first always opens it, so every moment belongs to one. */
export const placeChapters = (entries: ReadonlyArray<Entry>, plan: Plan): ReadonlyArray<Chapter> =>
  chaptersOf(entries)
    .filter(({ text }) => text !== '')
    .map(({ ms, text }, index) => ({ ms: index === 0 ? 0 : plan.at(ms), title: text }));

const metadata = (chapters: ReadonlyArray<Chapter>, seconds: number, title: string | undefined) => {
  const escape = (text: string) => text.replace(/[=;#\\\n]/g, (character) => `\\${character}`);
  return [
    ';FFMETADATA1',
    ...(title ? [`title=${escape(title)}`] : []),
    ...chapters.flatMap(({ ms, title }, index) => [
      '[CHAPTER]',
      'TIMEBASE=1/1000',
      `START=${ms}`,
      `END=${Math.round(chapters[index + 1]?.ms ?? seconds * 1000)}`,
      `title=${escape(title)}`,
    ]),
    '',
  ].join('\n');
};

/** The filter that keeps the planned frames, closes the gaps and stretches the held ones. */
export const planFilter = (plan: Plan): string => {
  const keep = runsOf(plan.kept)
    .map(([first, last]) => (first === last ? `eq(n,${first})` : `between(n,${first},${last})`))
    .join('+');
  // Nothing follows the last frame to push back, so a hold on it is padded.
  const tail = plan.holds.reduce(
    (sum, { frame, frames }) => (frame >= plan.kept.length - 1 ? sum + frames : sum),
    0,
  );
  const held = plan.holds.map(({ frame, frames }) => `+gt(N,${frame})*${frames}`).join('');
  return `fps=${plan.fps},select='${keep}',setpts='(N${held})/${plan.fps}/TB',fps=${plan.fps},tpad=stop_mode=clone:stop=${tail + 1}`;
};

export type TrimOptions = {
  /** The take's directory. */
  directory: string;
  formats: ReadonlyArray<Format>;
  maxStatic?: number | undefined;
  duration?: Range | undefined;
  /** Scales the result down to this many pixels across. */
  width?: number | undefined;
  /** How captions look, or false for none. */
  captions: CaptionStyle | false;
  /** Also write a copy with the captions drawn in. */
  burn?: boolean | undefined;
  voice?: { name?: string | undefined; speed: number } | undefined;
};

const planInput = (
  timeline: Timeline,
  moving: ReadonlyArray<boolean>,
  maxStatic: number | undefined,
): PlanInput => ({
  fps: FPS,
  moving,
  entries: timeline.entries,
  speed: timeline.speed,
  pauses: timeline.pauses ?? [],
  maxStatic: maxStatic ?? DEFAULT_MAX_STATIC,
});

const choosePlan = (input: PlanInput, duration: Range | undefined) =>
  duration ? fitPlan(input, duration) : makePlan(input);

/** Says what trimming would do, without doing it. */
export const reportTrim = Effect.fn('reportTrim')(function* (
  options: Pick<TrimOptions, 'directory' | 'maxStatic' | 'duration'>,
) {
  const path = yield* Path.Path;
  const ffmpeg = yield* Ffmpeg;
  const timeline = yield* readTimeline(options.directory);
  const video = path.join(options.directory, timeline.video);
  const { width, height } = yield* ffmpeg.probe(video);
  const moving = yield* findMotion(video, width, height);
  const plan = choosePlan(planInput(timeline, moving, options.maxStatic), options.duration);
  const chapters = chaptersOf(timeline.entries).map(({ ms, text }, index, all) => {
    const next = all[index + 1];
    return {
      title: text,
      before: ((next?.ms ?? timeline.seconds * 1000) - ms) / 1000,
      // The last one ends with the video, which may hold its last frame.
      after: next ? (plan.at(next.ms) - plan.at(ms)) / 1000 : plan.seconds - plan.at(ms) / 1000,
    };
  });
  return {
    before: timeline.seconds,
    moving: moving.filter(Boolean).length / FPS,
    after: plan.seconds,
    chapters,
  };
});

export const trim = Effect.fn('trim')(function* (options: TrimOptions) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const ffmpeg = yield* Ffmpeg;
  const { directory, voice } = options;
  const timeline = yield* readTimeline(directory);
  const source = path.join(directory, timeline.video);
  const { width, height } = yield* ffmpeg.probe(source);
  const moving = yield* findMotion(source, width, height);

  return yield* Effect.gen(function* () {
    const work = yield* fs.makeTempDirectoryScoped({ prefix: 'autocue-trim-' });

    const marks = chaptersOf(timeline.entries);
    const clips = yield* voice
      ? Effect.forEach(
          marks
            .map((entry, chapter) => ({ chapter, text: entry.narration ?? '' }))
            .filter(({ text }) => text !== ''),
          Effect.fnUntraced(function* ({ chapter, text }) {
            const speech = yield* Speech;
            const stem = path.join(work, `line-${chapter}`);
            const file = yield* speech.speak({ text, stem, voice: voice.name, speed: voice.speed });
            return { chapter, text, file, seconds: (yield* ffmpeg.probe(file)).seconds };
          }),
          { concurrency: 3 },
        )
      : Effect.succeed([]);

    const input = planInput(timeline, moving, options.maxStatic);
    // Each chapter lasts as long as its line takes to say, and a breath after it.
    const minimums = marks.map((_, index) => {
      const clip = clips.find(({ chapter }) => chapter === index);
      return clip ? clip.seconds + 0.4 : 0;
    });
    const plan = choosePlan({ ...input, minimums }, options.duration);
    const chapters = placeChapters(timeline.entries, plan);
    const lines = clips.map((clip) => ({ ...clip, ms: plan.at(marks[clip.chapter]?.ms ?? 0) }));

    const cues = options.captions ? placeCues(timeline.entries, plan, lines) : [];
    const track = path.join(directory, 'captions.vtt');
    yield* options.captions && cues.length > 0
      ? fs.writeFileString(track, toVtt(cues, options.captions.position))
      : fs.remove(track, { force: true });

    const size =
      options.width && options.width < width ? `,scale=${2 * Math.round(options.width / 2)}:-2` : '';
    const audio =
      lines.length > 0
        ? `;${lines.map(({ ms }, index) => `[${index + 2}:a]aresample=48000,adelay=${ms}:all=1[a${index}]`).join(';')};${lines.map((_, index) => `[a${index}]`).join('')}amix=inputs=${lines.length}:normalize=0,apad[audio]`
        : '';
    const filter = `[0:v]${planFilter(plan)}${size},format=yuv420p[video]${audio}`;
    const meta = path.join(work, 'metadata.txt');
    yield* fs.writeFileString(meta, metadata(chapters, plan.seconds, timeline.title));

    // So that a downloaded MP4 still has captions to turn on in a video player.
    const soft = (format: Format) => format === 'mp4' && cues.length > 0;
    const encode = (format: Format) => {
      const file = path.join(directory, `demo.${format}`);
      return ffmpeg
        .run([
          '-i',
          source,
          '-i',
          meta,
          ...lines.flatMap((line) => ['-i', line.file]),
          ...(soft(format) ? ['-i', track] : []),
          '-filter_complex',
          filter,
          '-map',
          '[video]',
          ...(lines.length > 0 ? ['-map', '[audio]'] : []),
          ...(soft(format)
            ? ['-map', `${lines.length + 2}:s`, '-c:s', 'mov_text', '-metadata:s:s:0', 'language=eng']
            : []),
          '-map_metadata',
          '1',
          '-map_chapters',
          '1',
          '-t',
          plan.seconds.toFixed(3),
          ...(format === 'mp4'
            ? ['-c:v', 'libx264', '-crf', '20', '-preset', 'medium', '-movflags', '+faststart', '-c:a', 'aac']
            : [
                '-c:v',
                'libvpx-vp9',
                '-crf',
                '30',
                '-b:v',
                '0',
                '-row-mt',
                '1',
                '-cpu-used',
                '4',
                '-c:a',
                'libopus',
              ]),
          '-b:a',
          '128k',
          '-y',
          file,
        ])
        .pipe(Effect.as({ format, file }));
    };
    // A video left from an earlier trim would not match the new captions.
    yield* Effect.forEach(Format.literals, (format) =>
      fs.remove(path.join(directory, `demo.${format}`), { force: true }),
    );
    const captioned = path.join(directory, 'demo-captioned.mp4');
    yield* fs.remove(captioned, { force: true });
    const [first, ...rest] = options.formats;
    const main = yield* encode(first ?? 'mp4');
    const videos = [main, ...(yield* Effect.forEach(rest, encode))] as const;

    const poster = path.join(directory, 'poster.jpg');
    const firstCaption = timeline.entries.find(({ kind }) => kind === 'caption')?.ms ?? 0;
    const posterAt = Math.min(plan.at(firstCaption) / 1000 + 1, plan.seconds / 2);
    yield* ffmpeg.run([
      '-ss',
      posterAt.toFixed(3),
      '-i',
      main.file,
      '-frames:v',
      '1',
      '-q:v',
      '3',
      '-update',
      '1',
      '-y',
      poster,
    ]);

    const burn = options.burn && options.captions && cues.length > 0 ? options.captions : undefined;
    if (burn) {
      yield* burnCaptions({ video: main.file, out: captioned, cues, style: burn });
    }

    const result = yield* ffmpeg.probe(main.file);
    const demo: Demo = {
      version: 1,
      videos: [relative(main), ...videos.slice(1).map(relative)],
      poster: path.basename(poster),
      ...(options.captions && cues.length > 0
        ? {
            captions: {
              file: path.basename(track),
              ...options.captions,
              cues,
              ...(burn ? { burned: path.basename(captioned) } : {}),
            },
          }
        : {}),
      chapters,
      seconds: result.seconds,
      width: result.width,
      height: result.height,
      ...(lines.length > 0 ? { voice: true } : {}),
    };
    yield* writeJson(path.join(directory, 'demo.json'), demo);
    return { demo, before: timeline.seconds };

    function relative({ format, file }: { format: Format; file: string }) {
      return { format, file: path.basename(file) };
    }
  }).pipe(
    Effect.scoped,
    Effect.catchTag('PlatformError', (error) => Effect.fail(failedTo('trim the recording')(error))),
  );
});
