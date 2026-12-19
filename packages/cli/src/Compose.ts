import { Effect, FileSystem, Path } from 'effect';
import { chromium } from 'playwright';

import { AutocueError, fail, failedTo } from './AutocueError.ts';
import { Ffmpeg } from './Ffmpeg.ts';

/**
 * Tiles recordings side by side: a label over each, and captions in a band under all of them, which no one page could
 * show across the whole width.
 *
 * Chromium draws the text as images for ffmpeg to lay over, because many builds of ffmpeg have no `drawtext`.
 */

export type Pane = { file: string; label: string };
export type Band = { ms: number; text: string; subtitle?: string | undefined };

const COLOR = '#111111';
const FONT = `'Helvetica Neue', Helvetica, Arial, sans-serif`;

const escapeHtml = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

type Picture = { name: string; html: string; width: number; height: number };

const draw = (directory: string, pictures: ReadonlyArray<Picture>) =>
  Effect.tryPromise({
    try: async () => {
      const browser = await chromium.launch();
      try {
        const page = await browser.newPage();
        for (const { name, html, width, height } of pictures) {
          await page.setViewportSize({ width, height });
          await page.setContent(html);
          await page.screenshot({ path: `${directory}/${name}` });
        }
      } finally {
        await browser.close();
      }
    },
    catch: failedTo('draw the captions'),
  });

/** When each band shows, in seconds. Each gives way to the next, and an empty one clears the band. */
export const bandSpans = (bands: ReadonlyArray<Band>, seconds: number) =>
  bands
    .map((band, index) => ({
      band,
      start: band.ms / 1000,
      end: (bands[index + 1]?.ms ?? seconds * 1000) / 1000,
    }))
    .filter(({ band, start, end }) => band.text !== '' && end > start);

export const compose = Effect.fn('compose')(function* (options: {
  panes: ReadonlyArray<Pane>;
  bands: ReadonlyArray<Band>;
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
  const { panes, out, fps } = options;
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
  const bands = bandSpans(options.bands, seconds);
  const footer = bands.length > 0 ? (bands.some(({ band }) => band.subtitle) ? 110 : 80) * unit : 0;
  const fullWidth = panes.length * width + (panes.length - 1) * gap;

  return yield* Effect.gen(function* () {
    const directory = yield* fs
      .makeTempDirectoryScoped({ prefix: 'autocue-text-' })
      .pipe(Effect.mapError(failedTo('make a temporary directory')));
    const style = `margin:0;height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;background:${COLOR};color:#fff;font:600 ${22 * unit}px ${FONT};text-align:center`;
    const line = 'max-width:94%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap';
    yield* draw(directory, [
      ...panes.map(({ label }, index) => ({
        name: `label-${index}.png`,
        width,
        height: header,
        html: `<body style="${style}"><div style="${line}">${escapeHtml(label)}</div></body>`,
      })),
      ...bands.map(({ band }, index) => ({
        name: `band-${index}.png`,
        width: fullWidth,
        height: footer,
        html: `<body style="${style}"><div style="${line};font-size:${30 * unit}px">${escapeHtml(band.text)}</div>${
          band.subtitle
            ? `<div style="${line};font-size:${19 * unit}px;font-weight:400;color:#aaa;margin-top:${6 * unit}px">${escapeHtml(band.subtitle)}</div>`
            : ''
        }</body>`,
      })),
    ]);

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
    graph.push(
      `${panes.map((_, index) => `[pane${index}]`).join('')}hstack=inputs=${panes.length},pad=iw:ih+${footer}:0:0:color=${color}[v0]`,
    );
    let last = 0;
    const over = (input: number, x: number, y: number, enable = '') => {
      graph.push(`[v${last}][${input}:v]overlay=${x}:${y}${enable}[v${++last}]`);
    };
    panes.forEach((_, index) => over(panes.length + index, index * (width + gap), 0));
    bands.forEach(({ start, end }, index) =>
      over(
        2 * panes.length + index,
        0,
        header + height,
        `:enable='between(t,${start.toFixed(3)},${end.toFixed(3)})'`,
      ),
    );
    graph.push(`[v${last}]format=yuv420p[out]`);

    const images = [
      ...panes.map((_, index) => path.join(directory, `label-${index}.png`)),
      ...bands.map((_, index) => path.join(directory, `band-${index}.png`)),
    ];
    yield* ffmpeg.run([
      ...panes.flatMap(({ file }) => ['-i', file]),
      ...images.flatMap((file) => ['-i', file]),
      ...['-filter_complex', graph.join(';'), '-map', '[out]', '-t', seconds.toFixed(3)],
      ...[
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
      ],
      ...['-y', out],
    ]);
    return { seconds, width: fullWidth, height: header + height + footer };
  }).pipe(Effect.scoped);
});
