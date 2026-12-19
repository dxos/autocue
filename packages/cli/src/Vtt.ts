/** `HH:MM:SS.mmm`, the time of a WebVTT cue. */
export const vttTime = (ms: number): string =>
  new Date(Math.max(0, Math.round(ms))).toISOString().slice(11, 23);

export type Cue = { startMs: number; endMs: number; text: string };

/** A cue's payload: `-->` and blank lines would end it early, and `<` starts a tag. */
const payload = (text: string) =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replace(/\n\s*\n/g, '\n');

export const toVtt = (cues: ReadonlyArray<Cue>): string =>
  [
    'WEBVTT',
    ...cues.map(({ startMs, endMs, text }) => `${vttTime(startMs)} --> ${vttTime(endMs)}\n${payload(text)}`),
  ].join('\n\n') + '\n';
