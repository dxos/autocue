import { mx } from '@dxos/ui-theme';
import { type PointerEvent, useState } from 'react';

import type { BundledDemo } from '../../cli/src/Manifest.ts';
import { chapterAt, clock } from './time.ts';
import type { Playback } from './usePlayback.ts';

const KEY_STEP = 5;

/** The seek bar, with a segment for each chapter. Pointing at one names it. */
export const Timeline = ({ demo, playback }: { demo: BundledDemo; playback: Playback }) => {
  const { chapters, seconds } = demo;
  const { time, chapter, seek } = playback;
  const [hover, setHover] = useState<number>();
  const percent = (value: number) => `${(value / seconds) * 100}%`;
  const spans = chapters.length > 0 ? chapters : [{ at: 0, title: '' }];

  const timeAt = ({ currentTarget, clientX }: PointerEvent) => {
    const { left, width } = currentTarget.getBoundingClientRect();
    return Math.min(1, Math.max(0, (clientX - left) / width)) * seconds;
  };

  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label="Position"
      aria-valuemin={0}
      aria-valuemax={Math.round(seconds)}
      aria-valuenow={Math.round(time)}
      aria-valuetext={[clock(time), chapters[chapter]?.title].filter(Boolean).join(', ')}
      className="dx-focus-ring relative h-8 cursor-pointer touch-none select-none rounded-xs"
      onKeyDown={(event) => {
        const to = {
          ArrowDown: time - KEY_STEP,
          ArrowLeft: time - KEY_STEP,
          ArrowRight: time + KEY_STEP,
          ArrowUp: time + KEY_STEP,
          End: seconds,
          Home: 0,
        }[event.key];
        if (to !== undefined) {
          event.preventDefault();
          event.stopPropagation();
          seek(to);
        }
      }}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        seek(timeAt(event));
      }}
      onPointerMove={(event) => {
        setHover(timeAt(event));
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          seek(timeAt(event));
        }
      }}
      onPointerLeave={() => setHover(undefined)}
    >
      <div className="absolute inset-x-0 top-2.5 bottom-2.5">
        {spans.map(({ at }, index) => {
          const length = (spans[index + 1]?.at ?? seconds) - at;
          return (
            <div
              key={at}
              style={{ left: percent(at), width: percent(length) }}
              className="absolute inset-y-0 px-px"
            >
              <div
                className={mx(
                  'h-full overflow-hidden rounded-xs bg-input-surface',
                  index === chapter && 'bg-current-surface',
                )}
              >
                <div
                  className="h-full bg-accent-bg"
                  style={{ width: `${Math.min(1, Math.max(0, (time - at) / length)) * 100}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
      <div
        className="pointer-events-none absolute inset-y-1 -ms-px w-0.5 rounded-full bg-fg"
        style={{ left: percent(time) }}
      />
      {hover !== undefined && (
        <div
          className="pointer-events-none absolute bottom-9 z-10 max-w-80 -translate-x-1/2 truncate rounded-sm bg-popover-surface px-2 py-1 text-sm text-fg shadow-md"
          style={{ left: `clamp(5rem, ${percent(hover)}, 100% - 5rem)` }}
        >
          <span className="font-mono text-fg-muted">{clock(hover)}</span>{' '}
          {chapters[chapterAt(chapters, hover)]?.title}
        </div>
      )}
    </div>
  );
};
