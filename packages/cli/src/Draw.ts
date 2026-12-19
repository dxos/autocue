import { Effect } from 'effect';
import { chromium } from 'playwright';

import { failedTo } from './AutocueError.ts';

/**
 * Text as pictures for ffmpeg to lay over a video. Chromium draws them, because many builds of ffmpeg have no
 * `drawtext`.
 */
export type Picture = { file: string; html: string; width: number; height: number };

export const FONT = `'Helvetica Neue', Helvetica, Arial, sans-serif`;

export const escapeHtml = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

/** Draws each picture. What its HTML leaves empty is transparent. */
export const draw = (pictures: ReadonlyArray<Picture>) =>
  Effect.tryPromise({
    try: async () => {
      const browser = await chromium.launch();
      try {
        const page = await browser.newPage();
        for (const { file, html, width, height } of pictures) {
          await page.setViewportSize({ width, height });
          await page.setContent(html);
          await page.screenshot({ path: file, omitBackground: true });
        }
      } finally {
        await browser.close();
      }
    },
    catch: failedTo('draw the text'),
  });

/** A box of text over the whole frame, for captions and titles. */
export const textBox = (options: {
  text: string;
  subtitle?: string | undefined;
  width: number;
  height: number;
  position: 'top' | 'middle' | 'bottom';
  colors: 'white-on-black' | 'black-on-white';
  /** Opacity of the box, 0 to 1. */
  background: number;
}): string => {
  // Text grows with the frame, so a 2x recording does not get 1x text.
  const unit = options.height / 900;
  const [ink, surface] =
    options.colors === 'white-on-black' ? ['#fff', '0, 0, 0'] : ['#000', '255, 255, 255'];
  const place = { top: 'flex-start', middle: 'center', bottom: 'flex-end' }[options.position];
  return `<body style="margin:0;height:100vh;box-sizing:border-box;padding:${48 * unit}px;display:flex;justify-content:center;align-items:${place}"><div style="max-width:80%;padding:${14 * unit}px ${28 * unit}px ${16 * unit}px;border-radius:${14 * unit}px;background:rgba(${surface}, ${options.background});color:${ink};text-align:center;font:700 ${36 * unit}px/1.2 ${FONT}">${escapeHtml(options.text)}${
    options.subtitle
      ? `<div style="font-weight:500;font-size:${20 * unit}px;line-height:1.35;margin-top:${6 * unit}px">${escapeHtml(options.subtitle)}</div>`
      : ''
  }</div></body>`;
};
