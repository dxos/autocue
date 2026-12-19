import type { FeedEntry, Installer, Overlay, OverlayOptions, OverlayState, Point, Text } from './Protocol.ts';
import { STYLES } from './styles.ts';

/**
 * The cursor, captions, titles, action feed and countdown, painted into the recorded page so every frame carries them.
 *
 * It lives in one `pointer-events: none` host under a shadow root: the app's styles cannot reach it, it cannot reach
 * them, and hit testing sees straight through it. The host is a manual popover, because a modal `<dialog>` is in the
 * top layer, above any z-index. No `innerHTML` and no `<style>`, which a strict content security policy refuses.
 */

const FEED_MS = 3_500;
const FEED_LENGTH = 4;
const FADE_MS = 300;
const OPENING_FADE_MS = 600;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const element = (className: string, text?: string, tag = 'div') => {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
};

const svg = (className: string, viewBox: string, shape: string, attributes: Record<string, string>) => {
  const namespace = 'http://www.w3.org/2000/svg';
  const root = document.createElementNS(namespace, 'svg');
  root.setAttribute('class', className);
  root.setAttribute('viewBox', viewBox);
  const child = document.createElementNS(namespace, shape);
  for (const [name, value] of Object.entries(attributes)) {
    child.setAttribute(name, value);
  }
  root.append(child);
  return root;
};

const hoop = () =>
  svg('hoop', '0 0 100 100', 'circle', { class: 'arc', cx: '50', cy: '50', r: '48', pathLength: '100' });

const write = (box: HTMLElement, text: Text) => {
  box.replaceChildren(element('title', text.title));
  if (text.subtitle) {
    box.append(element('subtitle', text.subtitle));
  }
};

const same = (left?: Text, right?: Text) =>
  left?.title === right?.title && left?.subtitle === right?.subtitle;

const install = (options: OverlayOptions): Overlay => {
  const host = document.createElement('autocue-overlay');
  host.setAttribute('popover', 'manual');
  host.setAttribute('aria-hidden', 'true');
  for (const [name, value] of Object.entries({
    position: 'fixed',
    inset: '0',
    width: '100%',
    height: '100%',
    margin: '0',
    padding: '0',
    border: '0',
    background: 'transparent',
    'pointer-events': 'none',
    'z-index': '2147483647',
  })) {
    host.style.setProperty(name, value, 'important');
  }
  // Closed, as text search looks into open ones, and would find a caption in place of the button it names.
  const root = host.attachShadow({ mode: 'closed' });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(STYLES);
  root.adoptedStyleSheets = [sheet];

  const layer = element(`layer ${options.colors}`);
  layer.style.setProperty('--caption-alpha', String(options.captionBackground));
  const feed = element(`feed ${options.feedCorner.replace('-', ' ')}`);
  const band = element('band text');
  const caption = element('caption text');
  const opening = element('opening text hidden');
  const speed = element('speed');
  const cursor = svg('cursor', '0 0 24 24', 'path', {
    d: 'M3 2l7.5 19 2.6-7.9L21 10.5z',
    fill: '#fff',
    stroke: '#111',
    'stroke-width': '1.5',
    'stroke-linejoin': 'round',
  });
  for (const node of [band, caption, opening, speed, cursor]) {
    node.style.display = 'none';
  }
  layer.append(band, feed, caption, opening, speed, cursor);
  root.append(layer);

  /** Modals and popovers the host is already above; re-entering the top layer restarts transitions, so only for new ones. */
  let beneath = new Set<Element>();
  const raise = () => {
    if (!host.isConnected) {
      document.documentElement.append(host);
      beneath = new Set();
    }
    const open = [...document.querySelectorAll(':modal, :popover-open')].filter((node) => node !== host);
    if (!host.matches(':popover-open')) {
      host.showPopover();
    } else if (open.some((node) => !beneath.has(node))) {
      host.hidePopover();
      host.showPopover();
    }
    beneath = new Set(open);
  };

  let shown: Text | undefined;
  let captionTimer: ReturnType<typeof setTimeout> | undefined;
  const setCaption = (text: Text | undefined, animate: boolean) => {
    if (same(text, shown)) {
      return;
    }
    clearTimeout(captionTimer);
    const replacing = shown !== undefined;
    shown = text;
    const show = () => {
      caption.style.display = text ? '' : 'none';
      if (text) {
        write(caption, text);
        if (animate) {
          caption.classList.add('hidden');
          // Reading layout commits the transparent state, so the next line fades in.
          void caption.offsetHeight;
        }
        caption.classList.remove('hidden');
      }
    };
    if (replacing && animate) {
      caption.classList.add('hidden');
      captionTimer = setTimeout(show, FADE_MS);
    } else {
      show();
    }
  };

  const moveCursor = ({ x, y }: Point) => {
    cursor.style.display = '';
    cursor.style.transform = `translate(${x}px, ${y}px)`;
  };

  const pending = new Map<string, FeedEntry>();
  const render = ({ kind, label, detail, keys, id }: FeedEntry) => {
    const entry = element('entry');
    if (id) {
      entry.dataset['id'] = id;
    }
    const body = element('body');
    body.append(element(keys ? 'label keys' : 'label', label));
    if (detail) {
      body.append(element('detail', detail));
    }
    entry.append(element(`badge ${kind}`, kind, 'span'), body);
    feed.append(entry);
    while (feed.children.length > FEED_LENGTH) {
      feed.firstElementChild?.remove();
    }
    return entry;
  };
  const retire = (entry: Element) => {
    setTimeout(() => entry.classList.add('fade'), FEED_MS);
    setTimeout(() => entry.remove(), FEED_MS + 450);
  };

  let openings = 0;

  const overlay: Overlay = {
    update: (state: OverlayState, animate) => {
      caption.classList.toggle('top', state.captionPosition === 'top');
      caption.classList.toggle('middle', state.captionPosition === 'middle');
      setCaption(state.caption, animate);
      band.style.display = state.band ? '' : 'none';
      if (state.band) {
        write(band, state.band);
      }
      speed.style.display = state.speed > 1 ? '' : 'none';
      speed.textContent = `\u23e9 ${state.speed}\u00d7`;
      if (state.cursor && !animate) {
        moveCursor(state.cursor);
      }
    },
    open: (text, ms) => {
      const current = ++openings;
      write(opening, text);
      // The title opens alone; the caption and band wait for it.
      const waiting = [caption, band];
      opening.style.display = '';
      waiting.forEach((node) => (node.style.visibility = 'hidden'));
      void opening.offsetHeight;
      opening.classList.remove('hidden');
      setTimeout(() => {
        if (current === openings) {
          opening.classList.add('hidden');
          waiting.forEach((node) => (node.style.visibility = ''));
        }
      }, ms);
      setTimeout(() => {
        if (current === openings) {
          opening.style.display = 'none';
        }
      }, ms + OPENING_FADE_MS);
    },
    moveCursor,
    click: (point) => {
      moveCursor(point);
      const ripple = element('ripple');
      ripple.style.left = `${point.x}px`;
      ripple.style.top = `${point.y}px`;
      layer.append(ripple);
      setTimeout(() => ripple.remove(), 700);
    },
    event: (spec) => {
      if (!options.feed) {
        return;
      }
      const entry = render(spec);
      if (spec.id) {
        pending.set(spec.id, spec);
      } else {
        retire(entry);
      }
    },
    resolve: (id, ok, note) => {
      const spec = pending.get(id);
      pending.delete(id);
      // Newer entries may have pushed it out while it was in flight; show it again so its outcome is not lost.
      const entry = feed.querySelector(`[data-id="${CSS.escape(id)}"]`) ?? (spec && render(spec));
      if (!entry) {
        return;
      }
      retire(entry);
      entry.append(element('status', ok ? '\u2713' : '\u2717', 'span'));
      if (!ok) {
        entry.querySelector('.badge')?.classList.add('error');
      }
      if (note) {
        entry.querySelector('.detail')?.remove();
        entry.querySelector('.body')?.append(element('detail', note));
      }
    },
    countdown: async ({ from, wait }) => {
      const curtain = element('curtain');
      const button = element('ring', undefined, 'button');
      button.setAttribute('aria-label', 'Start recording');
      button.append(
        hoop(),
        svg('triangle', '0 0 24 24', 'path', { d: 'M5 3.5v17l15-8.5z', fill: 'currentColor' }),
      );
      curtain.append(button);
      layer.append(curtain);
      // Hidden from assistive technology otherwise, but this button is for a person.
      host.removeAttribute('aria-hidden');
      try {
        await (wait
          ? new Promise((resolve) => button.addEventListener('click', resolve, { once: true }))
          : sleep(1_200));
        const ring = element('ring');
        const circle = hoop();
        const arc = circle.firstElementChild;
        if (arc instanceof SVGElement) {
          arc.style.animationDuration = `${from}s`;
          arc.classList.add('unwind');
        }
        ring.append(circle);
        curtain.replaceChildren(ring);
        for (let count = from; count > 0; count--) {
          const number = element('number', String(count));
          ring.querySelector('.number')?.remove();
          ring.append(number);
          await sleep(1_000);
        }
        curtain.classList.add('out');
        await sleep(350);
      } finally {
        curtain.remove();
        host.setAttribute('aria-hidden', 'true');
      }
    },
    clear: () => {
      openings++;
      opening.style.display = 'none';
      caption.style.visibility = '';
      band.style.visibility = '';
      feed.replaceChildren();
      pending.clear();
    },
  };

  // Every call first makes sure the host is attached and on top.
  const raised = <Args extends unknown[], Result>(method: (...args: Args) => Result) => {
    return (...args: Args): Result => {
      raise();
      return method(...args);
    };
  };
  raise();
  // A dialog that opens between two calls would cover what is already up.
  document.addEventListener('toggle', ({ target }) => target !== host && raise(), true);
  return {
    update: raised(overlay.update),
    open: raised(overlay.open),
    moveCursor: raised(overlay.moveCursor),
    click: raised(overlay.click),
    event: raised(overlay.event),
    resolve: raised(overlay.resolve),
    countdown: raised(overlay.countdown),
    clear: raised(overlay.clear),
  };
};

const installer: Installer = { install };
window.__autocueInstaller = installer;
