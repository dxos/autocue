import { Schema } from 'effect';

/** What a bundle says about its demos. It needs nothing of Node's, as the page and the published demos' site read it too. */

const optional = Schema.optionalKey;

/** One caption. Times are in seconds. */
export const Cue = Schema.Struct({
  start: Schema.Finite,
  end: Schema.Finite,
  text: Schema.String,
  subtitle: optional(Schema.String),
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
  burned: optional(Schema.String),
});
export type Captions = typeof Captions.Type;

/** Where and how a take was recorded. */
export const Recording = Schema.Struct({
  at: Schema.String,
  autocue: Schema.String,
  url: optional(Schema.String),
  browser: Schema.String,
  platform: Schema.String,
  viewport: Schema.String,
  theme: Schema.String,
  app: optional(
    Schema.Struct({
      name: optional(Schema.String),
      version: optional(Schema.String),
      environment: optional(Schema.String),
    }),
  ),
  services: optional(Schema.Record(Schema.String, Schema.String)),
  details: optional(Schema.Record(Schema.String, Schema.String)),
  repository: optional(Schema.String),
  branch: optional(Schema.String),
  commit: optional(Schema.String),
  /** Where in the repository autocue ran. */
  directory: optional(Schema.String),
});
export type Recording = typeof Recording.Type;

export const SpecStep = Schema.Struct({
  name: Schema.String,
  /** First and last line, counted from 0 in `lines`. */
  start: Schema.Int,
  end: Schema.Int,
  /** The chapter that shows it, by position. */
  chapter: optional(Schema.Int),
});
export type SpecStep = typeof SpecStep.Type;

export const Spec = Schema.Struct({
  path: Schema.String,
  section: optional(Schema.String),
  url: optional(Schema.String),
  /** The line of the file that `lines` starts on, from 1. */
  line: Schema.Int,
  lines: Schema.Array(Schema.String),
  steps: Schema.Array(SpecStep),
});
export type Spec = typeof Spec.Type;

export const BundledDemo = Schema.Struct({
  /** Names the demo's folder, and its `#` in the page's address. */
  id: Schema.String,
  title: Schema.String,
  description: optional(Schema.String),
  seconds: Schema.Finite,
  width: Schema.Finite,
  height: Schema.Finite,
  voice: optional(Schema.Boolean),
  videos: Schema.Array(Schema.Struct({ src: Schema.String, type: Schema.String })),
  poster: Schema.String,
  captions: optional(Captions),
  /** `at` is in seconds. */
  chapters: Schema.Array(Schema.Struct({ at: Schema.Finite, title: Schema.String })),
  recording: Recording,
  script: optional(
    Schema.Struct({
      path: Schema.String,
      file: Schema.String,
      source: Schema.String,
      url: optional(Schema.String),
    }),
  ),
  spec: optional(Spec),
  /** Asks an agent to record the demo again. */
  prompt: optional(Schema.String),
});
export type BundledDemo = typeof BundledDemo.Type;

/** `autocue.json` in a bundle, and the data inside its page. Paths are relative to the bundle. */
export const Manifest = Schema.Struct({
  format: Schema.Literal('autocue@2'),
  title: Schema.String,
  archive: optional(Schema.String),
  /** The handle of the account that published it, for its own page to show. Anyone can claim one here. */
  author: optional(Schema.String),
  /** The at:// address of the publisher's post about it, whose likes and replies are the demo's. */
  post: optional(Schema.String),
  demos: Schema.NonEmptyArray(BundledDemo),
});
export type Manifest = typeof Manifest.Type;

/** Every file a bundle's page plays or offers, apart from the zip of them all. */
export const bundleFiles = ({ demos }: Manifest): ReadonlyArray<string> =>
  demos.flatMap(({ videos, poster, captions, script }) => [
    ...videos.map(({ src }) => src),
    poster,
    ...(captions ? [captions.file] : []),
    ...(captions?.burned ? [captions.burned] : []),
    ...(script ? [script.file] : []),
  ]);
