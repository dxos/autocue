import { type RefObject, useCallback, useEffect } from 'react';

/**
 * Fills the screen with the video and its controls. Safari on an iPhone lets only the video itself do that, in its own
 * player, which shows none of this page. There the browser draws the captions.
 */
export const useFullscreen = (
  screen: RefObject<HTMLElement | null>,
  videoRef: RefObject<HTMLVideoElement | null>,
  captions: boolean,
) => {
  useEffect(() => {
    const video = videoRef.current;
    const track = video?.querySelector('track')?.track;
    if (!video || !track) {
      return;
    }
    const show = () => {
      track.mode = captions ? 'showing' : 'disabled';
    };
    const hide = () => {
      track.mode = 'disabled';
    };
    video.addEventListener('webkitbeginfullscreen', show);
    video.addEventListener('webkitendfullscreen', hide);
    return () => {
      video.removeEventListener('webkitbeginfullscreen', show);
      video.removeEventListener('webkitendfullscreen', hide);
    };
  }, [videoRef, captions]);

  return useCallback(() => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else if (document.fullscreenEnabled) {
      // Refused where the page is embedded without leave to fill the screen.
      screen.current?.requestFullscreen().catch(() => {});
    } else {
      const video = videoRef.current;
      const enter = () => video?.webkitEnterFullscreen?.();
      if (!video || video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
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
