import { Console, Effect, Option, Schema } from 'effect';
import { Command, Flag } from 'effect/cli';

import { fail } from '../AutocueError.ts';
import { parseRange } from '../Plan.ts';
import { pickVoice, silentLayer, Speech, speechLayer } from '../Speech.ts';
import { type Format, reportTrim, trim as trimTake } from '../Trim.ts';
import { print, seconds, settings } from './shared.ts';

export const provider = Flag.Literals('provider', ['system', 'heygen']).pipe(
  Flag.withDescription("Who speaks: this computer's own voice, or HeyGen's"),
  Flag.optional,
);

/** Shared by `trim` and `record`. */
export const trimFlags = {
  duration: Flag.String('duration').pipe(
    Flag.withDescription('Length to aim for in seconds: 60 for at most a minute, or 45-60'),
    Flag.optional,
  ),
  maxStatic: Flag.Finite('max-static').pipe(
    Flag.withDescription('Longest a still screen may last, in seconds. 1.5 by default'),
    Flag.optional,
  ),
  width: Flag.Int('width').pipe(
    Flag.withDescription('Scale the video down to this many pixels across'),
    Flag.optional,
  ),
  webm: Flag.Boolean('webm').pipe(
    Flag.withDescription('Write a WebM beside the MP4'),
    Flag.withDefault(false),
  ),
  burnCaptions: Flag.Boolean('burn-captions').pipe(
    Flag.withDescription('Also write demo-captioned.mp4, for places that cannot show a caption track'),
    Flag.withDefault(false),
  ),
  voiceOver: Flag.Boolean('voice-over').pipe(
    Flag.withDescription("Speak each step's narration, making room for it"),
    Flag.withDefault(false),
  ),
  voice: Flag.String('voice').pipe(
    Flag.withDescription('Voice to speak with, by id or name. See `autocue voices`'),
    Flag.optional,
  ),
  voiceSpeed: Flag.Finite('voice-speed').pipe(
    Flag.withDescription('How fast it speaks, 1 being normal'),
    Flag.withSchema(Schema.Finite.check(Schema.isBetween({ minimum: 0.5, maximum: 2 }))),
    Flag.optional,
  ),
  provider,
};

type TrimInput = {
  [Name in keyof typeof trimFlags]: (typeof trimFlags)[Name] extends Flag.Flag<infer Value> ? Value : never;
};

export const runTrim = Effect.fnUntraced(function* (input: TrimInput) {
  const { out, config } = yield* settings;
  const duration = Option.map(input.duration, parseRange);
  if (Option.isSome(duration) && !duration.value) {
    return yield* fail('--duration is a number of seconds, or a range such as 45-60');
  }
  const formats: ReadonlyArray<Format> = input.webm ? ['mp4', 'webm'] : ['mp4'];
  const chosen = Option.getOrElse(input.provider, () => config.voice?.provider ?? 'system');
  const speak = input.voiceOver || Option.isSome(input.voice);
  const result = yield* trimTake({
    directory: out,
    formats,
    maxStatic: Option.getOrUndefined(input.maxStatic),
    duration: Option.getOrUndefined(duration),
    width: Option.getOrUndefined(input.width),
    captions:
      config.captions === false
        ? false
        : {
            position: config.captions?.position ?? 'bottom',
            background: config.captions?.background ?? 0.6,
            colors: config.captions?.colors ?? 'white-on-black',
          },
    burn: input.burnCaptions,
    voice: speak
      ? {
          name: pickVoice(input.voice, config.voice?.name),
          speed: Option.getOrElse(input.voiceSpeed, () => config.voice?.speed ?? 1),
        }
      : undefined,
  }).pipe(Effect.provide(speak ? speechLayer(chosen) : silentLayer));
  const range = Option.getOrUndefined(duration);
  if (range && (result.demo.seconds > range.max + 0.1 || result.demo.seconds < range.min - 0.1)) {
    yield* Console.error(
      `warning: ${seconds(result.demo.seconds)} is as near to --duration as changing pauses gets. ${
        result.demo.seconds > range.max
          ? 'Use `speed` in the flow, or fewer steps'
          : 'Give steps a longer `pace`'
      }.`,
    );
  }
  if (input.burnCaptions && !result.demo.captions?.burned) {
    yield* Console.error('warning: there are no captions to burn in');
  }
  yield* print(
    { directory: out, ...result.demo },
    `recorded ${seconds(result.before)}, and made a demo of ${seconds(result.demo.seconds)}: ${out}/${result.demo.videos[0].file}`,
  );
});

export const trim = Command.make(
  'trim',
  {
    ...trimFlags,
    report: Flag.Boolean('report').pipe(
      Flag.withDescription('Say how long the result would be, chapter by chapter, and write nothing'),
      Flag.withDefault(false),
    ),
  },
  Effect.fnUntraced(function* ({ report, ...input }) {
    if (!report) {
      return yield* runTrim(input);
    }
    const { out } = yield* settings;
    const duration = Option.getOrUndefined(Option.map(input.duration, parseRange));
    const found = yield* reportTrim({
      directory: out,
      maxStatic: Option.getOrUndefined(input.maxStatic),
      duration,
    });
    yield* print(
      found,
      [
        `${seconds(found.before)} recorded, ${seconds(found.moving)} of it moving, ${seconds(found.after)} after trimming`,
        ...found.chapters.map(
          ({ title, before, after }) => `  ${seconds(before)} \u2192 ${seconds(after)}  ${title}`,
        ),
      ].join('\n'),
    );
  }),
).pipe(
  Command.withDescription('Cut the pauses out of the recording, and write chapters and captions'),
  Command.withExamples([
    { command: 'autocue trim', description: 'Write demo.mp4' },
    { command: 'autocue trim --duration 45-60', description: 'Aim for under a minute' },
    { command: 'autocue trim --burn-captions', description: 'Also write a copy with captions drawn in' },
    { command: 'autocue trim --voice-over', description: "Speak each step's narration" },
  ]),
);

export const voices = Command.make(
  'voices',
  { provider },
  Effect.fnUntraced(function* (input) {
    const { config } = yield* settings;
    const chosen = Option.getOrElse(input.provider, () => config.voice?.provider ?? 'system');
    const found = yield* Effect.gen(function* () {
      return yield* (yield* Speech).voices;
    }).pipe(Effect.provide(speechLayer(chosen)));
    yield* print(found, found.map(({ id, name, language }) => [id, name, language].join('\t')).join('\n'));
  }),
).pipe(Command.withDescription('List the voices that can speak'));
