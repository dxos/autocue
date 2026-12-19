import { Effect, FileSystem, Path } from 'effect';

import { AutocueError, fail, failedTo } from './AutocueError.ts';
import { draw, escapeHtml, FONT, textBox } from './Draw.ts';
import { Ffmpeg } from './Ffmpeg.ts';

/** Tiles recordings side by side, with a name over each. */

export type Pane = { file: string; label: string };
/** A title across all the panes. Times are in seconds. */
export type Title = { start: number; end: number; text: string; subtitle?: string | undefined };

const COLOR = '#111111';

export const compose = Effect.fn('compose')(function* (options: {
  panes: ReadonlyArray<Pane>;
  titles?: ReadonlyArray<Title>;
  colors?: 'white-on-black' | 'black-on-white';
  out: string;
  fps: number;
}): Effect.fn.Return<
  { seconds: number; width: number; height: number },
  AutocueError,
  Ffmpeg | FileSystem.FileSystem | Path.Path
> {
  const ffmpeg = yield* Ffmpeg;
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const { panes, out, fps, titles = [], colors = 'white-on-black' } = options;
  const media = yield* Effect.forEach(panes, ({ file }) => ffmpeg.probe(file), { concurrency: 'unbounded' });
  const [first] = media;
  if (!first || panes.length < 2) {
    return yield* fail('side by side needs two or more videos');
  }

  // Every pane takes the first one's size; one of another shape is letterboxed rather than stretched.
  const { width, height } = first;
  const seconds = Math.max(...media.map((each) => each.seconds));
  // Text grows with the frame, so a 2x recording does not get 1x text.
  const unit = Math.max(1, Math.round(height / 900));
  const gap = 16 * unit;
  const header = 44 * unit;
  const fullWidth = panes.length * width + (panes.length - 1) * gap;

  return yield* Effect.gen(function* () {
    const directory = yield* fs
      .makeTempDirectoryScoped({ prefix: 'autocue-text-' })
      .pipe(Effect.mapError(failedTo('make a temporary directory')));
    const style = `margin:0;height:100vh;display:flex;align-items:center;justify-content:center;background:${COLOR};color:#fff;font:600 ${22 * unit}px ${FONT};text-align:center`;
    const labels = panes.map(({ label }, index) => ({
      file: path.join(directory, `label-${index}.png`),
      width,
      height: header,
      html: `<body style="${style}"><div style="max-width:94%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(label)}</div></body>`,
    }));
    const cards = titles.map(({ text, subtitle }, index) => ({
      file: path.join(directory, `title-${index}.png`),
      width: fullWidth,
      height,
      html: textBox({
        text,
        subtitle,
        width: fullWidth,
        height,
        position: 'middle',
        colors,
        background: 0.92,
      }),
    }));
    yield* draw([...labels, ...cards]);

    const color = COLOR.replace('#', '0x');
    const graph: Array<string> = panes.map((_, index) =>
      [
        `[${index}:v]setpts=PTS-STARTPTS,fps=${fps},scale=${width}:${height}:force_original_aspect_ratio=decrease`,
        `pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=${color}`,
        // One that ends early holds its last frame.
        `tpad=stop_mode=clone:stop_duration=${(seconds - (media[index]?.seconds ?? 0) + 1).toFixed(3)}`,
        `pad=${width + (index < panes.length - 1 ? gap : 0)}:${height + header}:0:${header}:color=${color}[pane${index}]`,
      ].join(','),
    );
    graph.push(`${panes.map((_, index) => `[pane${index}]`).join('')}hstack=inputs=${panes.length},null[v0]`);
    let last = 0;
    const over = (input: number, x: number, y: number, enable = '') => {
      graph.push(`[v${last}][${input}:v]overlay=${x}:${y}${enable}[v${++last}]`);
    };
    panes.forEach((_, index) => over(panes.length + index, index * (width + gap), 0));
    titles.forEach(({ start, end }, index) =>
      over(2 * panes.length + index, 0, header, `:enable='between(t,${start.toFixed(3)},${end.toFixed(3)})'`),
    );
    graph.push(`[v${last}]format=yuv420p[out]`);

    yield* ffmpeg.run([
      ...panes.flatMap(({ file }) => ['-i', file]),
      ...[...labels, ...cards].flatMap(({ file }) => ['-i', file]),
      '-filter_complex',
      graph.join(';'),
      '-map',
      '[out]',
      '-t',
      seconds.toFixed(3),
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
      '-y',
      out,
    ]);
    return { seconds, width: fullWidth, height: header + height };
  }).pipe(Effect.scoped);
});
