declare module 'virtual:icons' {
  /** An SVG sprite of the icons the page uses. */
  const sprite: string;
  export default sprite;
}
declare module '@dxos-theme' {}

/** Only Safari has this. On an iPhone it is the one way to fill the screen. */
interface HTMLVideoElement {
  webkitEnterFullscreen?: () => void;
}
