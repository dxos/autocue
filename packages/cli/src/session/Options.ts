import type { Config } from '../Config.ts';

/** A session's settings with every default filled in. */
export type SessionOptions = {
  /** Where the take is kept: the recording, its timeline, the app's log and the screenshots. */
  out: string;
  /** `manual` opens a window for a person to record themselves, and records nothing. */
  mode: 'record' | 'manual';
  headed: boolean;
  /** Keep the app's loading on camera, when loading is the subject. */
  keepBoot: boolean;
  url?: string | undefined;
  peers: ReadonlyArray<string>;
  /** A browser profile to keep between sessions, so a demo can start signed in. */
  profile?: string | undefined;
  ready?: string | undefined;
  readyTimeout: number;
  settle: number;
  viewport: { width: number; height: number };
  scale: number;
  fps: number;
  theme: 'light' | 'dark';
  css?: string | undefined;
  browser: NonNullable<Config['browser']>;
  captions: boolean;
  captionPosition: 'top' | 'middle' | 'bottom';
  captionBackground: number;
  captionColors: 'white-on-black' | 'black-on-white';
  feed?: Config['feed'];
  cadence: number;
  dwell: number;
  pace: number;
  actionTimeout: number;
  idleTimeout: number;
  app?: Config['app'];
  services?: Config['services'];
  inspect?: Config['inspect'];
};

export type SessionFlags = Pick<SessionOptions, 'out' | 'mode' | 'peers'> &
  Partial<Pick<SessionOptions, 'headed' | 'keepBoot' | 'url' | 'profile' | 'theme'>>;

export const resolveOptions = (config: Config, flags: SessionFlags): SessionOptions => {
  const manual = flags.mode === 'manual';
  const captions = config.captions === false ? undefined : (config.captions ?? {});
  const side = flags.peers.length > 0;
  return {
    out: flags.out,
    mode: flags.mode,
    peers: flags.peers,
    headed: manual || (flags.headed ?? false),
    keepBoot: flags.keepBoot ?? false,
    profile: flags.profile,
    url: flags.url ?? config.url,
    ready: config.ready,
    readyTimeout: config.readyTimeout ?? 60_000,
    settle: config.settle ?? 500,
    // Two people side by side fit a wide screen only if each is narrower.
    viewport: config.viewport ?? (side ? { width: 1024, height: 900 } : { width: 1440, height: 900 }),
    scale: manual ? 1 : (config.scale ?? 2),
    fps: config.fps ?? 25,
    theme: flags.theme ?? config.theme ?? 'light',
    css: config.css,
    browser: config.browser ?? {},
    // Someone recording their own screen wants the product in frame, not captions about it.
    captions: captions !== undefined && !manual,
    captionPosition: captions?.position ?? 'bottom',
    captionBackground: captions?.background ?? 0.6,
    captionColors: captions?.colors ?? 'white-on-black',
    feed: config.feed,
    cadence: config.cadence ?? 600,
    dwell: config.dwell ?? (manual ? 1_000 : 350),
    pace: manual ? 800 : 400,
    actionTimeout: config.actionTimeout ?? 5_000,
    idleTimeout: 300_000,
    app: config.app,
    services: config.services,
    inspect: config.inspect,
  };
};
