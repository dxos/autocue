import { type Cause, Clock, Effect, Fiber, FiberSet, FileSystem, Path, Queue, Stream } from 'effect';
import { chromium, type ConsoleMessage, type Locator, type Page } from 'playwright';

import { pageScript } from '../Assets.ts';
import { AutocueError, describeCause, fail, failedTo } from '../AutocueError.ts';
import type { FeedEntry, Overlay, OverlayOptions, OverlayState, Point } from '../page/Protocol.ts';
import type { OpInput } from './Ops.ts';
import type { SessionOptions } from './Options.ts';

/** Runs a Playwright call, keeping the part of its error that says what went wrong. */
export const attempt = <A>(run: () => Promise<A>) =>
  Effect.tryPromise({ try: run, catch: (cause) => fail(describeCause(cause)) });

const KEY_SYMBOLS: Record<string, string> = {
  Alt: '\u2325',
  ArrowDown: '\u2193',
  ArrowLeft: '\u2190',
  ArrowRight: '\u2192',
  ArrowUp: '\u2191',
  Backspace: '\u232b',
  Control: 'Ctrl',
  ControlOrMeta: process.platform === 'darwin' ? '\u2318' : 'Ctrl',
  Enter: '\u21b5',
  Escape: 'Esc',
  Meta: '\u2318',
  Shift: '\u21e7',
  Tab: '\u21e5',
};

/** A Playwright chord as a list of shortcuts would print it: `Meta+Shift+KeyK` is `⌘ ⇧ K`. */
export const keyLabel = (chord: string) =>
  chord
    .split('+')
    .map((key) => KEY_SYMBOLS[key] ?? key.replace(/^(Key|Digit)/, ''))
    .join(' ');

const shorten = (text: string, limit: number) =>
  text.length > limit ? `${text.slice(0, limit - 1)}\u2026` : text;

type Target = Pick<OpInput<'click'>, 'selector' | 'text' | 'exact' | 'timeout' | 'label' | 'dwell'>;

/** Resolves once the page has stopped adding and removing elements, or after five seconds of one that never does. */
const domQuiet = () =>
  new Promise<void>((resolve) => {
    let timer = setTimeout(done, 500);
    const limit = setTimeout(done, 5_000);
    const observer = new MutationObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(done, 500);
    });
    observer.observe(document, { childList: true, subtree: true });
    function done() {
      clearTimeout(timer);
      clearTimeout(limit);
      observer.disconnect();
      resolve();
    }
  });

/** The click lands in the middle of the field, which may be in the middle of its text. */
const caretToEnd = (element: Element) => {
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
    try {
      element.setSelectionRange(element.value.length, element.value.length);
    } catch {
      // Some kinds of input, such as `email`, have no selection to set.
    }
  }
};

/** Adopted rather than inserted, so a content security policy does not block it. */
const adoptStyles = (css: string) => {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
};

const launch = Effect.fn('launch')(function* (options: SessionOptions, profile: string | undefined) {
  const { viewport, scale, headed, mode, theme } = options;
  const launchOptions = {
    headless: !headed,
    ...(options.browser.channel ? { channel: options.browser.channel } : {}),
    ...(options.browser.executablePath ? { executablePath: options.browser.executablePath } : {}),
    args: [
      ...(headed ? [`--window-size=${viewport.width},${viewport.height}`] : []),
      // The context's scale alone renders at 2x but leaves the screencast at 1x.
      ...(scale === 1 ? [] : [`--force-device-scale-factor=${scale}`]),
      ...(options.browser.args ?? []),
    ],
  };
  const contextOptions = {
    // A person's window can be resized, and the page follows it.
    ...(mode === 'manual' ? { viewport: null } : { viewport, deviceScaleFactor: scale }),
    colorScheme: theme,
    // Motion that says nothing costs a viewer time, and the trimmer cannot tell it from motion that does.
    ...(mode === 'manual' ? {} : { reducedMotion: 'reduce' as const }),
  };
  /** Starts a browser that closes with the session. */
  const start = <A extends { close: () => Promise<void> }>(run: () => Promise<A>) =>
    Effect.acquireRelease(Effect.tryPromise({ try: run, catch: explain }), (started) =>
      Effect.ignore(Effect.tryPromise(() => started.close())),
    );
  const explain = (cause: unknown) => {
    const message = describeCause(cause);
    if (/Executable doesn't exist/.test(message)) {
      return fail('Chromium is not installed. Run `npx playwright install chromium`.');
    }
    if (/ProcessSingleton|already in use/.test(message)) {
      return fail(`the profile ${profile} is open in another window. Close it, or pass another --profile.`);
    }
    return fail(`could not start the browser: ${message}`);
  };
  if (profile) {
    return yield* start(() =>
      chromium.launchPersistentContext(profile, { ...launchOptions, ...contextOptions }),
    );
  }
  const browser = yield* start(() => chromium.launch(launchOptions));
  const { storageState } = options.browser;
  return yield* Effect.tryPromise({
    try: () => browser.newContext({ ...contextOptions, ...(storageState ? { storageState } : {}) }),
    catch: explain,
  });
});

/** Appends what the app prints, what it throws and the requests that fail, one JSON object per line. */
const tapConsole = Effect.fnUntraced(function* (page: Page, file: string, peer: string | undefined) {
  const fs = yield* FileSystem.FileSystem;
  const clock = yield* Clock.Clock;
  const lines = yield* Queue.make<string, Cause.Done>();
  const writing = yield* Stream.fromQueue(lines).pipe(
    Stream.encodeText,
    Stream.run(fs.sink(file, { flag: 'a' })),
    Effect.ignore,
    Effect.forkScoped,
  );
  // So that what came just before the end is written too.
  yield* Effect.addFinalizer(() => Queue.end(lines).pipe(Effect.andThen(Fiber.await(writing))));
  const write = (level: string, type: string, text: string, url?: string) => {
    const time = new Date(clock.currentTimeMillisUnsafe()).toISOString();
    Queue.offerUnsafe(
      lines,
      `${JSON.stringify({ time, level, type, ...(peer ? { peer } : {}), text, ...(url ? { url } : {}) })}\n`,
    );
  };
  page.on('console', (message: ConsoleMessage) =>
    write(message.type(), 'console', message.text(), message.location().url),
  );
  page.on('pageerror', (error) => write('error', 'exception', error.stack ?? error.message));
  page.on('requestfailed', (request) =>
    write(
      'error',
      'request',
      `${request.method()} ${request.failure()?.errorText ?? 'failed'}`,
      request.url(),
    ),
  );
  page.on('response', (response) => {
    if (response.status() >= 400) {
      write('error', 'request', `${response.request().method()} ${response.status()}`, response.url());
    }
  });
});

/**
 * One browser and the gestures made in it, with the cursor drawn over the page. A demo has one, or one for
 * each of its `peers`.
 */
export const makeActor = Effect.fn('makeActor')(function* (
  options: SessionOptions,
  name: string | undefined,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  // On disk even when it is thrown away: an incognito context loses a site's file storage soon after its last tab closes.
  const profile = options.profile
    ? path.join(options.profile, ...(name ? [name.toLowerCase()] : []))
    : name && !options.browser.storageState
      ? yield* fs
          .makeTempDirectoryScoped({ prefix: 'autocue-' })
          .pipe(Effect.mapError(failedTo('make a profile')))
      : undefined;
  const context = yield* launch(options, profile);
  const script = yield* pageScript;
  const manual = options.mode === 'manual';
  yield* attempt(() => context.addInitScript({ content: script }));
  if (!manual) {
    yield* attempt(() =>
      context.addInitScript(adoptStyles, `:root { caret-animation: manual; }\n${options.css ?? ''}`),
    );
  }
  const page = context.pages()[0] ?? (yield* attempt(() => context.newPage()));
  page.setDefaultTimeout(options.actionTimeout);
  yield* tapConsole(page, path.join(options.out, 'app.log'), name);

  const overlayOptions: OverlayOptions = {
    feed: options.feed !== undefined,
    feedCorner: options.feed ?? 'top-right',
    colors: options.titleColors,
  };
  let state: OverlayState = { speed: 1 };

  /** Calls the overlay, installing it first on a page that does not have it yet. */
  const overlay = <Method extends keyof Overlay>(method: Method, ...args: Parameters<Overlay[Method]>) =>
    attempt(() =>
      page.evaluate(
        async ({ method, args, options, state }) => {
          if (!window.__autocue) {
            window.__autocue = window.__autocueInstaller?.install(options);
            window.__autocue?.update(state, false);
          }
          await Reflect.apply(window.__autocue?.[method] ?? (() => {}), undefined, args);
        },
        { method, args, options: overlayOptions, state },
      ),
    );
  /** For what only decorates: a page that navigates away mid-call takes the decoration with it, not the demo. */
  const paint: typeof overlay = (method, ...args) => Effect.ignore(overlay(method, ...args));

  // A new document starts bare; what was on screen goes straight back up.
  const fork = yield* FiberSet.makeRuntime();
  page.on('domcontentloaded', () => void fork(paint('update', state, false)));

  /** Everything that matches. */
  const locate = ({ selector, text, exact }: Target): Effect.Effect<Locator, AutocueError> => {
    if (text !== undefined && selector !== undefined) {
      return Effect.succeed(page.locator(selector).filter({ hasText: text }));
    }
    if (text !== undefined) {
      return Effect.succeed(page.getByText(text, { exact: exact ?? false }));
    }
    return selector === undefined
      ? Effect.fail(fail('name a target with `selector` or `text`'))
      : Effect.succeed(page.locator(selector));
  };

  /** What a person would call the element, so the feed reads "Save" rather than a selector. */
  const nameOf = (target: Locator, given: Target) =>
    given.label === undefined
      ? attempt(() =>
          target.evaluate(
            (element) =>
              [
                element.getAttribute('aria-label'),
                element.getAttribute('title'),
                element instanceof HTMLElement ? element.innerText : undefined,
                element.getAttribute('placeholder'),
              ]
                .find((text) => text?.trim())
                ?.trim()
                .split('\n')[0],
          ),
        ).pipe(
          Effect.orElseSucceed(() => undefined),
          Effect.map((text) => shorten(text ?? given.text ?? given.selector ?? '', 60)),
        )
      : Effect.succeed(given.label);

  let lastGesture = 0;
  let pointer: Point = { x: options.viewport.width / 2, y: options.viewport.height / 2 };
  /** Off camera, gestures go as fast as the page allows and leave no trace. */
  let onCamera = true;

  /** Leaves the time a person takes to find the next control. */
  const cadence = Effect.flatMap(Clock.currentTimeMillis, (now) => {
    const wait = lastGesture + options.cadence - now;
    return onCamera && wait > 0 ? Effect.sleep(wait) : Effect.void;
  });
  const gestured = Effect.map(Clock.currentTimeMillis, (now) => {
    lastGesture = now;
  });

  const moveTo = Effect.fnUntraced(function* (point: Point, ms: number) {
    yield* paint('moveCursor', point);
    if (name) {
      // With several people the pointer may itself be shared, so the real one travels with the drawn one.
      const steps = Math.max(1, Math.round(ms / 30));
      for (let step = 1; step <= steps; step++) {
        const at = { x: lerp(pointer.x, point.x, step / steps), y: lerp(pointer.y, point.y, step / steps) };
        yield* attempt(() => page.mouse.move(at.x, at.y));
        yield* Effect.sleep(ms / steps);
      }
    } else {
      yield* Effect.sleep(ms);
    }
    pointer = point;
    state = { ...state, cursor: point };
  });

  /** Brings the cursor to a target and rests there, so a viewer sees what is about to be chosen before it changes. */
  /** The first match a person could see. Many pages hold a hidden copy too, such as a menu for small screens. */
  const locateVisible = (input: Target) =>
    Effect.map(locate(input), (found) => found.filter({ visible: true }).first());

  const pointAt = Effect.fnUntraced(function* (
    input: Target,
    entry?: { kind: FeedEntry['kind']; detail?: string },
  ) {
    const target = yield* locateVisible(input);
    const timeout = input.timeout ?? options.actionTimeout;
    yield* attempt(() => target.waitFor({ state: 'visible', timeout }));
    // Someone already in a field goes on typing. A click would move their place in it.
    const focused =
      entry?.kind === 'type' &&
      (yield* attempt(() => target.evaluate((element) => element.matches(':focus-within'))));
    if (!onCamera) {
      return { target, timeout, focused };
    }
    yield* cadence;
    yield* attempt(() => target.scrollIntoViewIfNeeded({ timeout }));
    const box = yield* attempt(() => target.boundingBox({ timeout }));
    if (box) {
      const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      yield* moveTo(point, input.dwell ?? options.dwell);
      if (entry) {
        yield* focused ? Effect.void : paint('click', point);
        if (options.feed) {
          yield* paint('event', { ...entry, label: yield* nameOf(target, input) });
        }
        yield* Effect.sleep(150);
      }
    }
    return { target, timeout, focused };
  });

  const centerOf = Effect.fnUntraced(function* (
    selector: string | undefined,
    point: Point | undefined,
    end: string,
  ) {
    if (point) {
      return point;
    }
    if (selector === undefined) {
      return yield* fail(`drag needs \`${end}\` or \`${end}Point\``);
    }
    const target = page.locator(selector).filter({ visible: true }).first();
    yield* attempt(() => target.scrollIntoViewIfNeeded());
    const box = yield* attempt(() => target.boundingBox());
    return box
      ? { x: box.x + box.width / 2, y: box.y + box.height / 2 }
      : yield* fail(`${selector} is not on screen`);
  });

  const navigate = Effect.fnUntraced(function* (to: string | undefined) {
    const url = URL.parse(to ?? options.url ?? '', options.url);
    if (!url) {
      return yield* fail(
        to === undefined ? 'no url to open. Pass one, or set `url` in autocue.config.' : `${to} is not a url`,
      );
    }
    yield* attempt(() =>
      page.goto(url.href, { waitUntil: 'domcontentloaded', timeout: options.readyTimeout }),
    );
    if (options.ready === undefined) {
      yield* attempt(() => page.waitForLoadState('load', { timeout: options.readyTimeout }));
      // A redirect in the page's own script replaces the document being watched; the new one is watched instead.
      yield* attempt(() => page.evaluate(domQuiet)).pipe(Effect.retry({ times: 5 }));
    } else {
      const { ready, readyTimeout } = options;
      yield* attempt(() =>
        page.locator(ready).first().waitFor({ state: 'visible', timeout: readyTimeout }),
      ).pipe(Effect.mapError(() => fail(`${url.href} was not ready: no ${ready} within ${readyTimeout} ms`)));
    }
    yield* Effect.sleep(options.settle);
    if (onCamera) {
      yield* paint('event', { kind: 'nav', label: shorten(page.url(), 80) });
    }
    return { url: page.url() };
  });

  return {
    name,
    page,
    context,
    overlay,
    paint,
    /** Changes what stays on screen, and survives navigation. */
    setState: (change: Partial<OverlayState>) => {
      state = { ...state, ...change };
      return paint('update', state, true);
    },
    setOnCamera: (value: boolean) => {
      onCamera = value;
    },
    /** Waits until what was just painted has reached the recorder. */
    flush: attempt(() =>
      page.evaluate(() =>
        Promise.race([
          new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
          new Promise((resolve) => setTimeout(resolve, 200)),
        ]),
      ),
    ).pipe(Effect.ignore, Effect.andThen(Effect.sleep(150))),
    ops: {
      goto: (input: OpInput<'goto'>) => navigate(input.url),
      click: Effect.fnUntraced(function* (input: OpInput<'click'>) {
        const { target, timeout } = yield* pointAt(input, { kind: 'click' });
        const button = input.button ?? 'left';
        yield* attempt(() => target.click({ timeout, button, clickCount: input.double ? 2 : 1 }));
        yield* gestured;
        return {};
      }),
      fill: Effect.fnUntraced(function* (input: OpInput<'fill'>) {
        const { target, timeout } = yield* pointAt(input, {
          kind: 'type',
          detail: shorten(input.value, 140),
        });
        yield* attempt(() => target.fill(input.value, { timeout }));
        yield* gestured;
        return {};
      }),
      type: Effect.fnUntraced(function* (input: OpInput<'type'>) {
        const { target, timeout, focused } = yield* pointAt(input, {
          kind: 'type',
          detail: shorten(input.value, 140),
        });
        if (!focused) {
          yield* attempt(() => target.click({ timeout }));
          yield* attempt(() => target.evaluate(caretToEnd));
        }
        // Typing has no deadline: a long text takes as long as it takes.
        yield* attempt(() =>
          target.pressSequentially(input.value, { delay: onCamera ? (input.delay ?? 50) : 0, timeout: 0 }),
        );
        yield* gestured;
        return {};
      }),
      press: Effect.fnUntraced(function* (input: OpInput<'press'>) {
        yield* cadence;
        if (onCamera) {
          yield* paint('event', { kind: 'key', label: keyLabel(input.key), keys: true });
        }
        yield* attempt(() => page.keyboard.press(input.key));
        yield* gestured;
        return {};
      }),
      hover: Effect.fnUntraced(function* (input: OpInput<'hover'>) {
        const { target, timeout } = yield* pointAt(input);
        yield* attempt(() => target.hover({ timeout }));
        yield* gestured;
        return {};
      }),
      drag: Effect.fnUntraced(function* (input: OpInput<'drag'>) {
        const from = yield* centerOf(input.from, input.fromPoint, 'from');
        const to = yield* centerOf(input.to, input.toPoint, 'to');
        yield* cadence;
        if (onCamera) {
          yield* moveTo(from, options.dwell);
          yield* paint('click', from);
          yield* paint('event', {
            kind: 'drag',
            label: input.label ?? `${input.from ?? 'here'} \u2192 ${input.to ?? 'there'}`,
          });
        }
        yield* attempt(() => page.mouse.move(from.x, from.y));
        yield* attempt(() => page.mouse.down());
        // In steps: drag-and-drop libraries arm their drop targets only once they have seen the pointer move.
        const steps = 24;
        for (let step = 1; step <= steps; step++) {
          const at = { x: lerp(from.x, to.x, step / steps), y: lerp(from.y, to.y, step / steps) };
          yield* attempt(() => page.mouse.move(at.x, at.y));
          if (onCamera) {
            yield* paint('moveCursor', at);
          }
          yield* Effect.sleep((input.duration ?? 600) / steps);
        }
        yield* attempt(() => page.mouse.up());
        pointer = to;
        state = { ...state, cursor: to };
        yield* gestured;
        return {};
      }),
      scroll: Effect.fnUntraced(function* (input: OpInput<'scroll'>) {
        if (input.selector !== undefined || input.text !== undefined) {
          const { target, timeout } = yield* pointAt(input);
          yield* attempt(() => target.hover({ timeout }));
        }
        const by = input.by ?? options.viewport.height * 0.7;
        const steps = Math.max(1, Math.round((input.duration ?? 600) / 16));
        for (let step = 0; step < steps; step++) {
          yield* attempt(() => page.mouse.wheel(0, by / steps));
          yield* Effect.sleep(16);
        }
        yield* gestured;
        return {};
      }),
      waitFor: Effect.fnUntraced(function* (input: OpInput<'waitFor'>) {
        const state = input.state ?? 'visible';
        const target = yield* state === 'visible' || state === 'hidden'
          ? locateVisible(input)
          : Effect.map(locate(input), (all) => all.first());
        yield* attempt(() => target.waitFor({ state, timeout: input.timeout ?? 30_000 }));
        return {};
      }),
      text: Effect.fnUntraced(function* (input: OpInput<'text'>) {
        const whole = input.selector === undefined && input.text === undefined;
        const target = whole ? page.locator('body') : (yield* locate(input)).first();
        const text = yield* attempt(() => target.innerText());
        return { text: text.slice(0, input.limit ?? 4_000) };
      }),
      count: Effect.fnUntraced(function* (input: OpInput<'count'>) {
        const all = yield* locate(input);
        return { count: yield* attempt(() => all.count()) };
      }),
      eval: Effect.fnUntraced(function* (input: OpInput<'eval'>) {
        const id = `eval-${yield* Clock.currentTimeMillis}`;
        if (onCamera) {
          yield* paint('event', {
            kind: 'eval',
            label: input.label ?? 'eval',
            detail: shorten(input.expr, 240),
            id,
          });
        }
        const value: unknown = yield* attempt(() => page.evaluate(input.expr)).pipe(
          Effect.tapError((error) => paint('resolve', id, false, shorten(error.message, 160))),
        );
        yield* paint('resolve', id, true);
        return { value };
      }),
      note: Effect.fnUntraced(function* (input: OpInput<'note'>) {
        yield* paint('event', { kind: 'note', label: input.text, detail: input.detail });
        return {};
      }),
      screenshot: Effect.fnUntraced(function* (input: OpInput<'screenshot'>) {
        // Only the name: a path given here could point anywhere.
        const file = path.join(
          options.out,
          path.basename(input.name ?? `screenshot-${yield* Clock.currentTimeMillis}.png`),
        );
        yield* attempt(() => page.screenshot({ path: file, fullPage: input.fullPage ?? false }));
        return { file };
      }),
    },
  };
});
export type Actor = Effect.Success<ReturnType<typeof makeActor>>;

const lerp = (from: number, to: number, progress: number) => from + (to - from) * progress;
