import { Effect, FileSystem, Path, Schema } from 'effect';

import { failedTo } from './AutocueError.ts';
import { draw, textBox } from './Draw.ts';
import { Ffmpeg } from './Ffmpeg.ts';
import type { Plan } from './Plan.ts';
import { chaptersOf, type Entry } from './Timeline.ts';

/**
 * Captions are a track beside the video, not part of its picture, so that a viewer can turn them off. `burnCaptions`
 * draws them into a copy, for a place that shows a video without its track.
 */

/** One caption. Times are in seconds. */
export const Cue = Schema.Struct({
  start: Schema.Finite,
  end: Schema.Finite,
  text: Schema.String,
  subtitle: Schema.optionalKey(Schema.String),
});
export type Cue = typeof Cue.Type;

const style = {
  position: Schema.Literals(['top', 'middle', 'bottom']),
  /** Opacity of the box behind the words, 0 to 1. */
  background: Schema.Finite,
  colors: Schema.Literals(['white-on-black', 'black-on-white']),
};
export const CaptionStyle = Schema.Struct(style);
export type CaptionStyle = typeof CaptionStyle.Type;

/** What `trim` says of the captions it wrote. */
export const Captions = Schema.Struct({
  /** As a WebVTT file. */
  file: Schema.String,
  ...style,
  /** The same captions as data, as a browser will not load a caption file for a page opened from a disk. */
  cues: Schema.Array(Cue),
  /** A copy of the MP4 with the captions drawn in. */
  burned: Schema.optionalKey(Schema.String),
});
export type Captions = typeof Captions.Type;

export type Line = { chapter: number; ms: number; seconds: number; text: string };

/** What the voice says where it speaks, and each step's caption everywhere else. */
export const placeCues = (
  entries: ReadonlyArray<Entry>,
  plan: Plan,
  lines: ReadonlyArray<Line>,
): ReadonlyArray<Cue> => {
  const marks = chaptersOf(entries);
  const spoken = (ms: number) => {
    const chapter = marks.findLastIndex((mark) => mark.ms <= ms);
    return lines.some((line) => line.chapter === chapter);
  };
  const captions = entries.filter(({ kind }) => kind === 'caption');
  const shown = captions.flatMap(({ ms, text, subtitle }, index): ReadonlyArray<Cue> => {
    const start = plan.at(ms) / 1000;
    const end = Math.min(plan.at(captions[index + 1]?.ms ?? Infinity) / 1000, plan.seconds);
    return text === '' || spoken(ms) || end <= start
      ? []
      : [{ start, end, text, ...(subtitle ? { subtitle } : {}) }];
  });
  const said = lines.map(({ ms, seconds, text }) => ({
    start: ms / 1000,
    end: Math.round(ms + seconds * 1000) / 1000,
    text,
  }));
  return [...shown, ...said].toSorted((left, right) => left.start - right.start);
};

/** `HH:MM:SS.mmm`, the time of a WebVTT cue. */
const vttTime = (seconds: number): string =>
  new Date(Math.max(0, Math.round(seconds * 1000))).toISOString().slice(11, 23);

/** `-->` and blank lines would end a cue early, and `<` starts a tag. */
const payload = (text: string) =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replace(/\n\s*\n/g, '\n');

export const toVtt = (cues: ReadonlyArray<Cue>, position: CaptionStyle['position'] = 'bottom'): string => {
  const place = { top: ' line:8%', middle: ' line:45%', bottom: '' }[position];
  return (
    [
      'WEBVTT',
      ...cues.map(({ start, end, text, subtitle }) =>
        [
          `${vttTime(start)} --> ${vttTime(end)}${place}`,
          subtitle ? `<b>${payload(text)}</b>\n${payload(subtitle)}` : payload(text),
        ].join('\n'),
      ),
    ].join('\n\n') + '\n'
  );
};

/** Writes a copy of a video with its captions drawn in. Chapters and sound are kept, and the track is left out. */
export const burnCaptions = Effect.fn('burnCaptions')(function* (options: {
  video: string;
  out: string;
  cues: ReadonlyArray<Cue>;
  style: CaptionStyle;
}) {
  const ffmpeg = yield* Ffmpeg;
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const { width, height } = yield* ffmpeg.probe(options.video);
  yield* Effect.gen(function* () {
    const directory = yield* fs
      .makeTempDirectoryScoped({ prefix: 'autocue-captions-' })
      .pipe(Effect.mapError(failedTo('make a temporary directory')));
    const pictures = options.cues.map(({ text, subtitle }, index) => ({
      file: path.join(directory, `${index}.png`),
      html: textBox({ text, subtitle, width, height, ...options.style }),
      width,
      height,
    }));
    yield* draw(pictures);
    const graph = options.cues.map(
      ({ start, end }, index) =>
        `[${index === 0 ? '0:v' : `v${index}`}][${index + 1}:v]overlay=enable='between(t,${start.toFixed(3)},${end.toFixed(3)})'[v${index + 1}]`,
    );
    yield* ffmpeg.run([
      '-i',
      options.video,
      ...pictures.flatMap(({ file }) => ['-i', file]),
      '-filter_complex',
      [
        ...graph,
        `[${options.cues.length === 0 ? '0:v' : `v${options.cues.length}`}]format=yuv420p[out]`,
      ].join(';'),
      '-map',
      '[out]',
      '-map',
      '0:a?',
      '-c:a',
      'copy',
      '-c:v',
      'libx264',
      '-crf',
      '20',
      '-movflags',
      '+faststart',
      '-y',
      options.out,
    ]);
  }).pipe(Effect.scoped);
});
