import { useCallback, useEffect, useRef, useState } from 'preact/hooks';

import type { BundledDemo } from '../../cli/src/Manifest.ts';
import { Icon } from './Icon.tsx';
import { chapterAt, clock, nextChapter, previousChapter } from './time.ts';

const RATES = [0.5, 0.75, 1, 1.25, 1.5, 2];

const SHORTCUTS = [
  ['Space or K', 'Play or pause'],
  ['\u2190 \u2192', 'Back or forward 5 seconds'],
  ['J L', 'Back or forward 10 seconds'],
  ['[ ]', 'Previous or next chapter'],
  ['< >', 'Slower or faster'],
  ['M', 'Mute'],
  ['C', 'Captions'],
  ['F', 'Full screen'],
  ['?', 'This list'],
];

export type Seek = (seconds: number) => void;

type PlayerProps = {
  demo: BundledDemo;
  startAt: number;
  onTime: (seconds: number) => void;
  /** Hands back a way to jump to a moment. */
  seekRef: { current: Seek | undefined };
};

export const Player = ({ demo, startAt, onTime, seekRef }: PlayerProps) => {
  const frame = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const help = useRef<HTMLDialogElement>(null);
  const [time, setTime] = useState(startAt);
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(1);
  const [muted, setMuted] = useState(false);
  // Off at first, as the picture already has captions drawn into it.
  const [captions, setCaptions] = useState(false);
  const { chapters, seconds } = demo;

  const toggle = useCallback(() => {
    const element = video.current;
    if (element?.paused) {
      // Rejects when the browser refuses to play, which the button then shows by staying as it is.
      element.play().catch(() => {});
    } else {
      element?.pause();
    }
  }, []);
  const seek = useCallback(
    (to: number) => {
      if (video.current) {
        video.current.currentTime = Math.min(Math.max(0, to), seconds);
      }
    },
    [seconds],
  );
  const changeRate = useCallback((next: number) => {
    if (video.current) {
      video.current.playbackRate = next;
    }
  }, []);
  const toggleFullscreen = useCallback(() => {
    void (document.fullscreenElement ? document.exitFullscreen() : frame.current?.requestFullscreen());
  }, []);

  useEffect(() => {
    seekRef.current = (to) => {
      seek(to);
      video.current?.play().catch(() => {});
    };
  }, [seek, seekRef]);

  // `timeupdate` comes four times a second, too coarse for a playhead.
  useEffect(() => {
    if (!playing) {
      return;
    }
    let request = requestAnimationFrame(function tick() {
      setTime(video.current?.currentTime ?? 0);
      request = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(request);
  }, [playing]);
  useEffect(() => onTime(time), [time, onTime]);

  useEffect(() => {
    const track = video.current?.textTracks[0];
    if (track) {
      track.mode = captions ? 'showing' : 'hidden';
    }
  }, [captions]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const { target } = event;
      const typing = target instanceof HTMLElement && target.closest('input, select, textarea, dialog');
      const onButton = target instanceof HTMLElement && target.closest('button, a, summary');
      if (
        typing ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        (onButton && [' ', 'Enter'].includes(event.key))
      ) {
        return;
      }
      const now = video.current?.currentTime ?? 0;
      const speed = video.current?.playbackRate ?? 1;
      const actions: Record<string, () => void> = {
        ' ': toggle,
        '<': () => changeRate(RATES.findLast((each) => each < speed) ?? speed),
        '>': () => changeRate(RATES.find((each) => each > speed) ?? speed),
        '?': () => help.current?.showModal(),
        '[': () => seek(previousChapter(chapters, now)),
        ']': () => seek(nextChapter(chapters, now) ?? now),
        arrowleft: () => seek(now - 5),
        arrowright: () => seek(now + 5),
        c: () => setCaptions((on) => !on),
        f: toggleFullscreen,
        j: () => seek(now - 10),
        k: toggle,
        l: () => seek(now + 10),
        m: () => setMuted((on) => !on),
      };
      const action = actions[event.key.toLowerCase()];
      if (action) {
        event.preventDefault();
        action();
      }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [toggle, seek, changeRate, toggleFullscreen, chapters]);

  const current = chapters[chapterAt(chapters, time)];
  return (
    <div class="player" ref={frame}>
      <video
        ref={video}
        poster={demo.poster}
        playsInline
        muted={muted}
        preload="metadata"
        width={demo.width}
        height={demo.height}
        onClick={toggle}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onRateChange={() => setRate(video.current?.playbackRate ?? 1)}
        onSeeking={() => setTime(video.current?.currentTime ?? 0)}
        onLoadedMetadata={() => startAt > 0 && seek(startAt)}
      >
        {demo.videos.map(({ src, type }) => (
          <source key={src} src={src} type={type} />
        ))}
        {demo.captions && <track kind="captions" label="English" srclang="en" src={demo.captions} />}
      </video>

      <div class="controls">
        <div class="timeline">
          {chapters.map(({ at, title }, index) => {
            const end = chapters[index + 1]?.at ?? seconds;
            const done = Math.min(1, Math.max(0, (time - at) / (end - at)));
            return (
              <span key={at} class="segment" style={{ flexGrow: end - at }} title={title}>
                <span style={{ width: `${done * 100}%` }} />
              </span>
            );
          })}
          <input
            type="range"
            aria-label="Position"
            aria-valuetext={`${clock(time)} of ${clock(seconds)}${current ? `, ${current.title}` : ''}`}
            min={0}
            max={seconds}
            step={0.1}
            value={time}
            onInput={({ currentTarget }) => seek(Number(currentTarget.value))}
          />
        </div>
        <div class="buttons">
          <button
            type="button"
            title="Previous chapter"
            onClick={() => seek(previousChapter(chapters, time))}
          >
            <Icon name="previous" />
          </button>
          <button type="button" title={playing ? 'Pause' : 'Play'} onClick={toggle}>
            <Icon name={playing ? 'pause' : 'play'} />
          </button>
          <button
            type="button"
            title="Next chapter"
            onClick={() => seek(nextChapter(chapters, time) ?? time)}
          >
            <Icon name="next" />
          </button>
          <span class="clock">
            {clock(time)} / {clock(seconds)}
          </span>
          <span class="now">{current?.title}</span>
          <select
            aria-label="Speed"
            value={rate}
            onChange={({ currentTarget }) => changeRate(Number(currentTarget.value))}
          >
            {RATES.map((each) => (
              <option key={each} value={each}>
                {each}×
              </option>
            ))}
          </select>
          {demo.voice && (
            <button type="button" title={muted ? 'Unmute' : 'Mute'} onClick={() => setMuted(!muted)}>
              <Icon name={muted ? 'muted' : 'sound'} />
            </button>
          )}
          {demo.captions && (
            <button
              type="button"
              title="Captions"
              aria-pressed={captions}
              onClick={() => setCaptions(!captions)}
            >
              <Icon name="captions" />
            </button>
          )}
          <button type="button" title="Keyboard shortcuts" onClick={() => help.current?.showModal()}>
            <Icon name="help" />
          </button>
          <button type="button" title="Full screen" onClick={toggleFullscreen}>
            <Icon name="fullscreen" />
          </button>
        </div>
      </div>

      <dialog ref={help} onClick={() => help.current?.close()}>
        <h2>Keyboard shortcuts</h2>
        <dl>
          {SHORTCUTS.map(([keys, what]) => (
            <div key={keys}>
              <dt>{keys}</dt>
              <dd>{what}</dd>
            </div>
          ))}
        </dl>
        <button type="button">Close</button>
      </dialog>
    </div>
  );
};
