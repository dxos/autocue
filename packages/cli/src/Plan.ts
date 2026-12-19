import { chaptersOf, type Entry, type Pause, type SpeedChange } from './Timeline.ts';

/**
 * Decides which frames of a recording survive. Pure, so one pass over the video can be planned many times: to report,
 * to fit a length, to make room for a voice.
 */

/** Marks the frames that differ from the last one that did. `changed` compares two frames. */
export const makeMotion = (changed: (reference: Uint8Array, frame: Uint8Array) => boolean) => {
  const moving: Array<boolean> = [];
  let reference: Uint8Array | undefined;
  return {
    moving,
    add: (frame: Uint8Array) => {
      // Against the last frame that moved, not the previous one: a slow fade changes little from frame to frame.
      const moved = reference === undefined || changed(reference, frame);
      if (moved) {
        reference = frame;
      }
      moving.push(moved);
    },
  };
};

/**
 * Counts the pixels that changed, rather than averaging the change: over a whole screen a typed letter averages out to
 * nothing.
 */
export const framesDiffer = (reference: Uint8Array, frame: Uint8Array): boolean => {
  let changed = 0;
  for (let index = 0; index < frame.length; index++) {
    if (Math.abs((frame[index] ?? 0) - (reference[index] ?? 0)) > 12 && ++changed >= 4) {
      return true;
    }
  }
  return false;
};

/** Seconds it takes to read a line on screen. */
export const readingTime = (text: string): number => Math.min(4, Math.max(1.5, 0.8 + text.length * 0.055));

const captionTime = ({ text, subtitle }: { text: string; subtitle?: string | undefined }) =>
  readingTime(`${text} ${subtitle ?? ''}`);

export type PlanInput = {
  fps: number;
  moving: ReadonlyArray<boolean>;
  entries: ReadonlyArray<Entry>;
  speed: ReadonlyArray<SpeedChange>;
  pauses?: ReadonlyArray<Pause>;
  /** Longest a still stretch may last, in seconds. */
  maxStatic: number;
  /** The least a chapter lasts, in seconds, by its position among the chapters: the length of its voice-over. */
  minimums?: ReadonlyArray<number>;
};

export type Hold = { frame: number; frames: number };

export type Plan = {
  fps: number;
  /** Frames of the recording to keep, in order. */
  kept: ReadonlyArray<number>;
  /** Kept frames, by their position in `kept`, that stay up for longer: to read a caption, or hear a line. */
  holds: ReadonlyArray<Hold>;
  seconds: number;
  /** Where a moment of the recording lands in the result, both in milliseconds. */
  at: (ms: number) => number;
};

/** The first position in ascending `values` whose value is at least `value`. */
const lowerBound = (values: ReadonlyArray<number>, value: number) => {
  let low = 0;
  let high = values.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if ((values[middle] ?? 0) < value) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }
  return low;
};

export const makePlan = ({
  fps,
  moving,
  entries,
  speed,
  pauses = [],
  maxStatic,
  minimums = [],
}: PlanInput): Plan => {
  const frameAt = (ms: number) => Math.round((ms / 1000) * fps);
  // Text on screen has to stay long enough to read, whatever else is still.
  const reading = entries
    .filter(({ kind, text }) => kind !== 'chapter' && text !== '')
    .map(({ ms, text, subtitle }) => ({
      from: frameAt(ms),
      to: frameAt(ms + captionTime({ text, subtitle }) * 1000),
    }));

  const asked = (frame: number) =>
    pauses.some(({ from, to }) => frameAt(from) <= frame && frame < frameAt(to));

  const kept: Array<number> = [];
  let still = 0;
  let factor = 1;
  let changes = 0;
  let reads = 0;
  moving.forEach((moved, frame) => {
    for (let change = speed[changes]; change && frameAt(change.ms) <= frame; change = speed[++changes]) {
      factor = change.factor;
    }
    while ((reading[reads]?.to ?? Infinity) <= frame) {
      reads++;
    }
    still = moved ? 0 : still + 1;
    const toRead = (reading[reads]?.from ?? Infinity) <= frame;
    if (factor > 1) {
      if (frame % Math.round(factor) === 0 && still / factor <= maxStatic * fps) {
        kept.push(frame);
      }
    } else if (toRead || asked(frame) || still <= maxStatic * fps) {
      kept.push(frame);
    }
  });

  const holds: Array<Hold> = [];
  const chapters = chaptersOf(entries);
  const starts = chapters.map(({ ms }) => lowerBound(kept, frameAt(ms)));
  starts.forEach((start, index) => {
    const end = starts[index + 1] ?? kept.length;
    const until = chapters[index + 1]?.ms ?? Infinity;
    const caption = entries.findLast(({ kind, ms }) => kind === 'caption' && ms < until);
    const read =
      caption?.text && caption.ms >= (chapters[index]?.ms ?? 0)
        ? lowerBound(kept, frameAt(caption.ms)) + Math.ceil(captionTime(caption) * fps)
        : 0;
    const missing = Math.max(start + Math.ceil((minimums[index] ?? 0) * fps), read) - end;
    if (missing > 0 && kept.length > 0) {
      holds.push({ frame: Math.max(0, end - 1), frames: missing });
    }
  });

  const total = kept.length + holds.reduce((sum, { frames }) => sum + frames, 0);
  return {
    fps,
    kept,
    holds,
    seconds: total / fps,
    at: (ms) => {
      const position = lowerBound(kept, frameAt(ms));
      const held = holds.reduce((sum, { frame, frames }) => (frame < position ? sum + frames : sum), 0);
      return Math.round((Math.min(position + held, total) / fps) * 1000);
    },
  };
};

export type Range = { min: number; max: number };

/** `45-60`, or `60` for at most 60. */
export const parseRange = (text: string): Range | undefined => {
  const match = /^(?:(\d+(?:\.\d+)?)-)?(\d+(?:\.\d+)?)$/.exec(text.trim());
  const range = match && { min: Number(match[1] ?? 0), max: Number(match[2]) };
  return range && range.max > 0 && range.min <= range.max ? range : undefined;
};

/** Finds the longest pause that brings the length into `range`, or as near to it as pauses alone can. */
export const fitPlan = (input: PlanInput, range: Range): Plan => {
  const preferred = makePlan(input);
  if (preferred.seconds >= range.min && preferred.seconds <= range.max) {
    return preferred;
  }
  const long = preferred.seconds > range.max;
  let low = long ? 0.1 : input.maxStatic;
  let high = long ? input.maxStatic : Math.max(input.maxStatic, input.moving.length / input.fps);
  let best = makePlan({ ...input, maxStatic: long ? low : high });
  for (let step = 0; step < 24; step++) {
    const middle = (low + high) / 2;
    const plan = makePlan({ ...input, maxStatic: middle });
    if (plan.seconds > range.max) {
      high = middle;
    } else {
      low = middle;
      best = plan;
    }
  }
  return best;
};

/** Runs of consecutive frames, as [first, last]. */
export const runsOf = (kept: ReadonlyArray<number>): ReadonlyArray<readonly [number, number]> => {
  const runs: Array<[number, number]> = [];
  for (const frame of kept) {
    const last = runs.at(-1);
    if (last && last[1] === frame - 1) {
      last[1] = frame;
    } else {
      runs.push([frame, frame]);
    }
  }
  return runs;
};
