/** Safari leaves our captions off, and also finds the track inside the MP4, which would double them. */
export const useOwnTrack = (video: HTMLVideoElement) => {
  const own = video.querySelector('track')?.track;
  const choose = () => {
    for (const track of video.textTracks) {
      track.mode = track === own ? 'showing' : 'disabled';
    }
  };
  video.textTracks.addEventListener('addtrack', choose);
  video.addEventListener('loadedmetadata', choose, { once: true });
  choose();
};

/** Plays while on screen, unless the viewer stopped it or asked for less motion. */
export const playInView = (video: HTMLVideoElement) => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return;
  }
  let paused = false;
  new IntersectionObserver(
    ([entry]) => {
      if (entry.isIntersecting && !paused) {
        void video.play().catch(() => {});
      } else if (!entry.isIntersecting) {
        paused = video.paused && video.currentTime > 0;
        video.pause();
      }
    },
    { threshold: 0.4 },
  ).observe(video);
};
