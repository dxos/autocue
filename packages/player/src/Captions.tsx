import { mx } from '@dxos/ui-theme';

import type { BundledDemo } from '../../cli/src/Manifest.ts';

/**
 * The caption for a moment, over the picture. Drawn here rather than by the browser, so that it has the style the config
 * asks for, and shows on a page opened from a disk. Sizes follow the picture's, through the container it sits in.
 */
export const Captions = ({ captions, time }: { captions: BundledDemo['captions']; time: number }) => {
  const cue = captions?.cues.find(({ start, end }) => time >= start && time < end);
  if (!captions || !cue) {
    return null;
  }
  const { position, background, colors } = captions;
  const [color, surface] =
    colors === 'white-on-black'
      ? ['#fff', `rgb(0 0 0 / ${background})`]
      : ['#000', `rgb(255 255 255 / ${background})`];
  return (
    <div
      data-testid="caption"
      className={mx(
        'pointer-events-none absolute inset-0 flex justify-center p-[4cqh]',
        { top: 'items-start', middle: 'items-center', bottom: 'items-end' }[position],
      )}
    >
      <div
        className="max-w-[86%] rounded-[1.4cqh] px-[3cqh] py-[1.5cqh] text-center text-[max(4cqh,13px)] leading-tight font-semibold text-balance"
        style={{ color, backgroundColor: surface }}
      >
        {cue.text}
        {cue.subtitle && (
          <div className="mt-[0.6cqh] text-[max(2.5cqh,11px)] font-normal">{cue.subtitle}</div>
        )}
      </div>
    </div>
  );
};
