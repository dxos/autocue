import { type RefObject, useCallback, useEffect } from 'react';

/**
 * Fills the screen. With a mouse, that is the video and its controls here. On a phone or a tablet it is the video alone,
 * in the player people know from everything else there. That player shows none of this page, so it draws the captions.
 */
export const useFullscreen = (
  screen: RefObject<HTMLElement | null>,
  videoRef: RefObject<HTMLVideoElement | null>,
  captions: boolean,
) => {
  useEffect(() => {
    const video = videoRef.current;
    if (!video) {
      return;
    }
    const track = video.querySelector('track')?.track;
    const native = (on: boolean) => {
      video.controls = on;
      if (track) {
        track.mode = on && captions ? 'showing' : 'disabled';
      }
    };
    const show = () => native(true);
    const hide = () => native(false);
    const change = () => native(document.fullscreenElement === video);
    // Safari has its own events for the video alone.
    video.addEventListener('webkitbeginfullscreen', show);
    video.addEventListener('webkitendfullscreen', hide);
    document.addEventListener('fullscreenchange', change);
    return () => {
      video.removeEventListener('webkitbeginfullscreen', show);
      video.removeEventListener('webkitendfullscreen', hide);
      document.removeEventListener('fullscreenchange', change);
    };
  }, [videoRef, captions]);

  return useCallback(() => {
    const video = videoRef.current;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else if (document.fullscreenEnabled && !matchMedia('(pointer: coarse)').matches) {
      // Refused where the page is embedded without leave to fill the screen.
      screen.current?.requestFullscreen().catch(() => {});
    } else if (video) {
      const enter = () =>
        video.webkitEnterFullscreen
          ? video.webkitEnterFullscreen()
          : void video.requestFullscreen().catch(() => {});
      if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
        enter();
      } else {
        // An iPhone loads no picture until it plays, and one that opens without it keeps its size when the phone turns.
        video
          .play()
          .then(enter)
          .catch(() => {});
      }
    }
  }, [screen, videoRef]);
};
