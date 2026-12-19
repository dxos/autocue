/** What the session asks of the code it installs in the recorded page (`overlay.ts`). Types only. */

export type CaptionPosition = 'top' | 'middle' | 'bottom';
export type Colors = 'white-on-black' | 'black-on-white';
export type FeedCorner = 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left';
export type Point = { x: number; y: number };
export type Text = { title: string; subtitle?: string | undefined };

export type OverlayOptions = {
  /** Paint an entry for every gesture. The cursor and ripple show either way. */
  feed: boolean;
  feedCorner: FeedCorner;
  colors: Colors;
  captionBackground: number;
};

/** Everything that outlives a navigation, so a multi-page app keeps its caption and cursor from page to page. */
export type OverlayState = {
  caption?: Text | undefined;
  captionPosition: CaptionPosition;
  band?: Text | undefined;
  speed: number;
  cursor?: Point | undefined;
};

export type FeedEntry = {
  kind: 'click' | 'type' | 'key' | 'drag' | 'eval' | 'nav' | 'note';
  label: string;
  detail?: string | undefined;
  keys?: boolean | undefined;
  /** An entry with an id stays up until `resolve` says how it ended. */
  id?: string | undefined;
};

export type Overlay = {
  /** Applies the state. `animate: false` paints it at once, for a page that has just loaded. */
  update: (state: OverlayState, animate: boolean) => void;
  open: (text: Text, ms: number) => void;
  moveCursor: (point: Point) => void;
  click: (point: Point) => void;
  event: (entry: FeedEntry) => void;
  resolve: (id: string, ok: boolean, note?: string) => void;
  countdown: (options: { from: number; wait: boolean }) => Promise<void>;
  clear: () => void;
};

export type Installer = { install: (options: OverlayOptions) => Overlay };

declare global {
  interface Window {
    /** Defined by `assets/page.js`. */
    __autocueInstaller?: Installer;
    __autocue?: Overlay;
  }
}
