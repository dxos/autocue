import type { BundledDemo } from '../../cli/src/Manifest.ts';

type Chapters = BundledDemo['chapters'];

/** `1:05`. */
export const clock = (seconds: number) => {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
};

/** The chapter playing at a moment. */
export const chapterAt = (chapters: Chapters, time: number) =>
  // A seek lands a hair before where it was asked to.
  Math.max(
    0,
    chapters.findLastIndex(({ at }) => at <= time + 0.05),
  );

/**
 * Where "previous chapter" goes: back to the start of this one, or to the one before when this one has only just begun.
 */
export const previousChapter = (chapters: Chapters, time: number) => {
  const current = chapterAt(chapters, time);
  const begun = time - (chapters[current]?.at ?? 0) < 2;
  return chapters[Math.max(0, begun ? current - 1 : current)]?.at ?? 0;
};

export const nextChapter = (chapters: Chapters, time: number) => chapters[chapterAt(chapters, time) + 1]?.at;

/** An address such as `#plan-your-day:12`, which opens a demo at a moment. */
export const parseHash = (hash: string): { id?: string; at?: number } => {
  const match = /^#([a-z0-9-]+)(?::(\d+(?:\.\d+)?))?$/.exec(hash);
  return match?.[1] ? { id: match[1], ...(match[2] ? { at: Number(match[2]) } : {}) } : {};
};
