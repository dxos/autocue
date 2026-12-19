import { useCallback, useEffect, useRef, useState } from 'react';

import type { BundledDemo } from '../../cli/src/Manifest.ts';
import { chapterAt, nextChapter, previousChapter } from './time.ts';

export const RATES = [0.5, 0.75, 1, 1.25, 1.5, 2];

/** Drives a video element, and follows it. */
export const usePlayback = ({ chapters, seconds }: BundledDemo, startAt: number) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [time, setTime] = useState(startAt);
  const [playing, setPlaying] = useState(false);
  const [rate, setRateState] = useState(1);
  const [volume, setVolumeState] = useState(1);
  const [muted, setMuted] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) {
      return;
    }
    const follow = () => setTime(video.currentTime);
    const listeners: Record<string, () => void> = {
      pause: () => setPlaying(false),
      play: () => setPlaying(true),
      ratechange: () => setRateState(video.playbackRate),
      seeking: follow,
      timeupdate: follow,
      volumechange: () => {
        setVolumeState(video.volume);
        setMuted(video.muted);
      },
    };
    for (const [name, listener] of Object.entries(listeners)) {
      video.addEventListener(name, listener);
    }
    // The page draws the captions. Safari also finds the track inside the MP4, and would show them twice.
    const hideTracks = () => {
      for (const track of video.textTracks) {
        track.mode = 'disabled';
      }
    };
    video.textTracks.addEventListener('addtrack', hideTracks);
    hideTracks();
    if (startAt > 0) {
      video.currentTime = startAt;
    }
    return () => {
      video.textTracks.removeEventListener('addtrack', hideTracks);
      for (const [name, listener] of Object.entries(listeners)) {
        video.removeEventListener(name, listener);
      }
    };
  }, [startAt]);

  // `timeupdate` comes four times a second, too coarse for a playhead.
  useEffect(() => {
    if (!playing) {
      return;
    }
    let request = requestAnimationFrame(function tick() {
      setTime(videoRef.current?.currentTime ?? 0);
      request = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(request);
  }, [playing]);

  /** Browsers may refuse to play, which the button then shows by staying as it is. */
  const play = useCallback(() => void videoRef.current?.play().catch(() => {}), []);
  const toggle = useCallback(() => (videoRef.current?.paused ? play() : videoRef.current?.pause()), [play]);
  const seek = useCallback(
    (to: number) => {
      if (videoRef.current) {
        videoRef.current.currentTime = Math.min(Math.max(0, to), seconds);
      }
    },
    [seconds],
  );
  const skip = useCallback((by: number) => seek((videoRef.current?.currentTime ?? 0) + by), [seek]);
  const setRate = useCallback((next: number) => {
    if (videoRef.current) {
      videoRef.current.playbackRate = next;
    }
  }, []);
  const setVolume = useCallback((next: number) => {
    if (videoRef.current) {
      videoRef.current.volume = Math.min(1, Math.max(0, next));
      videoRef.current.muted = next <= 0;
    }
  }, []);
  const toggleMute = useCallback(() => {
    if (videoRef.current) {
      videoRef.current.muted = !videoRef.current.muted;
    }
  }, []);

  return {
    videoRef,
    chapter: chapterAt(chapters, time),
    muted,
    playing,
    rate,
    time,
    volume,
    nextChapter: () => seek(nextChapter(chapters, time) ?? time),
    play,
    previousChapter: () => seek(previousChapter(chapters, time)),
    seek,
    setRate,
    setVolume,
    skip,
    toggle,
    toggleMute,
  };
};
export type Playback = ReturnType<typeof usePlayback>;
