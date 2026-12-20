import { Clock, Data, Deferred, Effect, FileSystem, Path, Schema } from 'effect';
import { ChildProcessSpawner } from 'effect/process';

import { AutocueError, fail, failedTo } from '../AutocueError.ts';
import { compose } from '../Compose.ts';
import { Ffmpeg } from '../Ffmpeg.ts';
import { type Flow, findStep, loadFlow, peerKey, type Peer, type Step, type StepContext } from '../Flow.ts';
import { readCheckout } from '../Git.ts';
import type { Recording } from '../Manifest.ts';
import { type Entry, type Pause, type SpeedChange, type Timeline, writeJson } from '../Timeline.ts';
import { version } from '../Version.ts';
import { makeActivity } from './Activity.ts';
import { type Actor, attempt, makeActor } from './Actor.ts';
import {
  type ControlInput,
  type Demo,
  Inputs,
  type OpInput,
  type OpName,
  type OpResult,
  type RunStatus,
  type StepResult,
  type Take,
} from './Ops.ts';
import type { SessionOptions } from './Options.ts';
import { type Recorder, startRecorder } from './Recorder.ts';

/** The step in flight was told to stop. */
class Aborted extends Data.TaggedError('Aborted') {}

type Handlers = { [Name in OpName]: (input: OpInput<Name>) => Effect.Effect<OpResult<Name>, AutocueError> };

/** What a take and its trimming leave in the directory. */
const TAKE_FILES = [
  'app.log',
  'bundle',
  'captions.vtt',
  'demo-captioned.mp4',
  'demo.json',
  'demo.mp4',
  'demo.webm',
  'poster.jpg',
  'session.webm',
  'steps',
  'timeline.json',
];

const inputs: { [Name in OpName]: Schema.ConstraintDecoder<OpInput<Name>> } = Inputs;

const slug = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);

/**
 * Clears the directory for a new take, whose files would otherwise mix with the last one's. A take that became a video
 * is kept in `previous`, and a recording that was never trimmed in `untrimmed`, so that one that failed does not replace
 * a video.
 */
const setAside = Effect.fnUntraced(function* (out: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const has = (name: string) => fs.exists(path.join(out, name));
  const keep = (yield* has('demo.mp4')) ? 'previous' : (yield* has('session.webm')) ? 'untrimmed' : undefined;
  if (keep) {
    yield* fs.remove(path.join(out, keep), { recursive: true, force: true });
    yield* fs.makeDirectory(path.join(out, keep));
  }
  yield* Effect.forEach(TAKE_FILES, (name) => {
    const file = path.join(out, name);
    return keep
      ? Effect.flatMap(fs.exists(file), (there) =>
          there ? fs.rename(file, path.join(out, keep, name)) : Effect.void,
        )
      : fs.remove(file, { recursive: true, force: true });
  });
});

/**
 * A browser, or one for each person in the demo, kept open and recording while ops arrive one at a time. Each op can be
 * chosen from what the last one showed, which a script written up front cannot do.
 */
export const makeSession = Effect.fn('makeSession')(function* (options: SessionOptions) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const services = yield* Effect.context<
    ChildProcessSpawner.ChildProcessSpawner | Ffmpeg | FileSystem.FileSystem | Path.Path
  >();
  yield* fs.makeDirectory(options.out, { recursive: true });
  if (options.mode === 'record') {
    yield* setAside(options.out);
  }

  const first = yield* makeActor(options, options.peers[0]);
  const others = yield* Effect.forEach(options.peers.slice(1), (name) => makeActor(options, name), {
    concurrency: 'unbounded',
  });
  const actors = [first, ...others];
  const together = others.length > 0;

  const clock = yield* Clock.Clock;
  const time = () => clock.currentTimeMillisUnsafe();

  const activity = yield* makeActivity;

  /** The first frame of the recording. Every recorder is cut at the same instant, so their videos line up. */
  let started = time();
  let entries: Array<Entry> = [];
  let speed: Array<SpeedChange> = [];
  let pauses: Array<Pause> = [];
  const now = () => time() - started;

  const startRecorderFor = (actor: Actor) =>
    startRecorder(actor.page, started, {
      frames: path.join(options.out, 'frames', ...(actor.name ? [peerKey(actor.name)] : [])),
      size: {
        width: options.viewport.width * options.scale,
        height: options.viewport.height * options.scale,
      },
      fps: options.fps,
      quality: 92,
      idle: () => activity.idleFor() > options.idleTimeout,
    }).pipe(Effect.map((recorder) => ({ actor, recorder })));
  const recorders: ReadonlyArray<{ actor: Actor; recorder: Recorder }> =
    options.mode === 'manual'
      ? []
      : yield* Effect.forEach(actors, startRecorderFor, { concurrency: 'unbounded' });

  const everyone = <A>(use: (actor: Actor) => Effect.Effect<A, AutocueError>) =>
    Effect.forEach(actors, use, { concurrency: 'unbounded', discard: true });

  /** Drops the recording so far, and what its captions and speeds pointed into. */
  const cut = Effect.gen(function* () {
    if (recorders.length === 0) {
      return { cut: false };
    }
    yield* everyone((actor) =>
      Effect.gen(function* () {
        yield* actor.setState({ band: undefined, speed: 1 });
        yield* actor.paint('clear');
        yield* actor.flush;
      }),
    );
    started = time();
    yield* Effect.forEach(recorders, ({ recorder }) => recorder.cut(started), {
      concurrency: 'unbounded',
      discard: true,
    });
    entries = [];
    speed = [];
    pauses = [];
    return { cut: true };
  });

  let booted = options.keepBoot;
  let offCamera = false;
  const setOffCamera = (value: boolean) => {
    offCamera = value;
    actors.forEach((actor) => actor.setOnCamera(!value));
  };

  const addEntry = (
    kind: Entry['kind'],
    text: string,
    rest: { subtitle?: string | undefined; narration?: string | undefined } = {},
  ) => {
    entries.push({
      ms: now(),
      kind,
      text,
      ...(rest.subtitle === undefined ? {} : { subtitle: rest.subtitle }),
      ...(rest.narration === undefined ? {} : { narration: rest.narration }),
    });
  };

  const openTitle = Effect.fnUntraced(function* ({ value, subtitle, open = 3_000, band }: OpInput<'title'>) {
    if (offCamera) {
      return;
    }
    if (value) {
      addEntry('title', value, { subtitle });
    }
    // Someone recording their own screen wants the product in frame, not a title over it.
    if (options.mode === 'manual') {
      return;
    }
    if (together) {
      // It is drawn across all the panes when they are put side by side.
      return yield* Effect.sleep(value ? open : 0);
    }
    const text = { title: value, subtitle };
    yield* first.setState({ band: value && band ? text : undefined });
    if (value && open > 0) {
      yield* first.paint('open', text, open);
      yield* Effect.sleep(open + 600);
    }
  });

  const handlersFor = (actor: Actor): Handlers => ({
    ...actor.ops,
    goto: Effect.fnUntraced(function* (input) {
      const result = yield* actor.ops.goto(input);
      // Loading is rarely what a demo is about, so the recording opens once the app has.
      if (!booted) {
        booted = true;
        yield* cut;
      }
      return result;
    }),
    caption: Effect.fnUntraced(function* ({ value, subtitle, hold }) {
      if (offCamera) {
        return {};
      }
      addEntry('caption', value, { subtitle });
      if (hold) {
        yield* Effect.sleep(hold);
      }
      return {};
    }),
    clearCaption: () =>
      Effect.sync(() => {
        if (!offCamera) {
          addEntry('caption', '');
        }
        return {};
      }),
    title: (input) => openTitle(input).pipe(Effect.as({})),
    speed: Effect.fnUntraced(function* ({ factor }) {
      if (!offCamera) {
        speed.push({ ms: now(), factor });
        // The badge keeps it honest: what is sped up says so.
        yield* everyone((each) => each.setState({ speed: factor }));
      }
      return {};
    }),
    sleep: ({ ms }) => Effect.sleep(ms).pipe(Effect.as({})),
    countdown: ({ from = 3, wait = options.mode === 'manual' }) =>
      actor.overlay('countdown', { from, wait }).pipe(Effect.as({})),
    cut: () => cut,
  });
  const handlers = new Map(actors.map((actor) => [peerKey(actor.name ?? ''), handlersFor(actor)]));
  const firstHandlers = handlersFor(first);

  const handlersOf = (name: string | undefined) => {
    const found = name === undefined ? firstHandlers : handlers.get(peerKey(name));
    return (
      found ??
      fail(
        together
          ? `there is no ${name} here, only ${options.peers.join(', ')}`
          : `this session has no \`peers\`, so no ${name}`,
      )
    );
  };

  /** Checks the input, then performs the op. */
  const perform = <Name extends OpName>(name: Name, raw: unknown, defaultPeer?: string) =>
    Effect.gen(function* () {
      const input = yield* Schema.decodeUnknownEffect(inputs[name])(raw, { onExcessProperty: 'error' }).pipe(
        Effect.mapError(failedTo(name)),
      );
      const peer = 'peer' in input && typeof input.peer === 'string' ? input.peer : defaultPeer;
      const found = handlersOf(peer);
      if (found instanceof AutocueError) {
        return yield* found;
      }
      return yield* found[name](input);
    }).pipe(activity.during);

  const demoFor = (peer: string | undefined, signal: AbortSignal): Demo => {
    const op =
      <Name extends OpName>(name: Name) =>
      (input: unknown = {}): Promise<OpResult<Name>> =>
        Effect.runPromise(perform(name, input, peer), { signal });
    return {
      caption: op('caption'),
      clearCaption: op('clearCaption'),
      click: op('click'),
      count: op('count'),
      countdown: op('countdown'),
      cut: op('cut'),
      drag: op('drag'),
      eval: op('eval'),
      fill: op('fill'),
      goto: op('goto'),
      hover: op('hover'),
      note: op('note'),
      press: op('press'),
      screenshot: op('screenshot'),
      scroll: op('scroll'),
      sleep: op('sleep'),
      speed: op('speed'),
      text: op('text'),
      title: op('title'),
      type: op('type'),
      waitFor: op('waitFor'),
    };
  };

  const contextFor = (signal: AbortSignal): StepContext => ({
    demo: demoFor(undefined, signal),
    page: first.page,
    peer: (name): Peer => {
      const actor = actors.find((each) => each.name !== undefined && peerKey(each.name) === peerKey(name));
      if (!actor) {
        throw fail(`there is no ${name} in this flow's \`peers\``);
      }
      return { ...demoFor(name, signal), page: actor.page };
    },
    signal,
  });

  let flow: { file: string; flow: Flow; source: string } | undefined;
  let next = 0;
  let status: RunStatus = { state: 'idle', steps: [], next: null, results: [] };
  /** How many entries there were before the step in flight. */
  let rollback = 0;
  let abort: Deferred.Deferred<never, Aborted> | undefined;

  const use = Effect.fn('useFlow')(function* (named: string | undefined) {
    const file = named === undefined ? flow?.file : path.resolve(named);
    if (file === undefined) {
      return yield* fail('name a flow file');
    }
    const loaded = yield* loadFlow(file);
    const peers = (loaded.peers ?? []).map(peerKey).join(',');
    if (peers !== options.peers.map(peerKey).join(',')) {
      return yield* fail(
        loaded.peers
          ? `${file} has \`peers\`: open the session with --peers ${loaded.peers.join(',')}`
          : `this session was opened with --peers, and ${file} has none`,
      );
    }
    if (file !== flow?.file) {
      next = 0;
    }
    const source = yield* fs.readFileString(file).pipe(Effect.mapError(failedTo(`read ${file}`)));
    flow = { file, flow: loaded, source };
    return flow;
  });

  /** Opens the app for everyone who is there from the start. The recording begins when all of them are ready. */
  const open = Effect.fn('open')(function* (from?: Flow) {
    const present = from?.boot?.map(peerKey);
    const booting = present ? actors.filter(({ name }) => name && present.includes(peerKey(name))) : actors;
    yield* Effect.forEach(
      booting,
      (actor) => actor.ops.goto(from?.url === undefined ? {} : { url: from.url }),
      {
        concurrency: 'unbounded',
        discard: true,
      },
    );
    if (!booted) {
      booted = true;
      yield* cut;
    }
  });

  const shoot = Effect.fnUntraced(
    function* (index: number, step: Step) {
      const directory = path.join(options.out, 'steps');
      yield* fs.makeDirectory(directory, { recursive: true });
      const files = actors.map(({ name }) =>
        path.join(
          directory,
          [String(index + 1).padStart(2, '0'), slug(step.name), ...(name ? [slug(name)] : [])].join('-') +
            '.png',
        ),
      );
      yield* Effect.forEach(
        actors,
        ({ page }, at) => attempt(() => page.screenshot({ path: files[at] ?? '' })),
        {
          concurrency: 'unbounded',
        },
      );
      return files[0];
    },
    Effect.orElseSucceed(() => undefined),
  );

  const runStep = (step: Step) =>
    Effect.tryPromise({
      try: async (signal) => {
        await step.run(contextFor(signal));
      },
      catch: failedTo(`finish "${step.name}"`),
    });

  const isDone = (step: Step) =>
    step.done
      ? Effect.tryPromise({
          try: async (signal) => (await step.done?.(contextFor(signal))) === true,
          catch: failedTo(`check whether "${step.name}" is done`),
        })
      : Effect.succeed(false);

  const runSteps = Effect.fnUntraced(function* (
    input: ControlInput<'run'>,
    report: (result: StepResult) => Effect.Effect<void>,
  ) {
    const loaded = yield* use(input.file);
    const { steps, title } = loaded.flow;
    const refer = Effect.fnUntraced(function* (ref: string | number) {
      const index = findStep(steps, ref);
      return index ?? (yield* fail(`there is no step ${ref}: steps are 1 to ${steps.length}`));
    });
    const from = input.from === undefined ? (input.restart ? 0 : next) : yield* refer(input.from);
    const until = input.until === undefined ? steps.length - 1 : yield* refer(input.until);

    const results: Array<StepResult> = [];
    const advance = (change: Partial<RunStatus>) => {
      status = { ...status, next: next < steps.length ? next + 1 : null, results: [...results], ...change };
    };
    status = {
      state: 'running',
      file: loaded.file,
      steps: steps.map(({ name }) => name),
      next: null,
      results: [],
    };
    const add = (result: StepResult) => {
      results.push(result);
      advance({});
      return report(result);
    };
    const failed = (index: number, step: Step, replayed: boolean) =>
      Effect.fnUntraced(function* (error: AutocueError) {
        next = index;
        const screenshot = yield* shoot(index, step);
        yield* add({
          step: index + 1,
          name: step.name,
          ok: false,
          error: error.message,
          ...(replayed ? { replayed } : {}),
          ...(screenshot ? { screenshot } : {}),
        });
        return yield* error;
      });

    if (input.restart) {
      next = 0;
      advance({ state: 'replaying' });
      setOffCamera(true);
      yield* open(loaded.flow);
      for (const [index, step] of steps.slice(0, from).entries()) {
        advance({ current: index + 1 });
        const result = { step: index + 1, name: step.name, ok: true, replayed: true };
        if (yield* isDone(step).pipe(Effect.catch(failed(index, step, true)))) {
          yield* add({ ...result, skipped: true });
          continue;
        }
        yield* runStep(step).pipe(Effect.catch(failed(index, step, true)));
        yield* add(result);
      }
    }

    for (let index = from; index <= until; index++) {
      const step = steps[index];
      if (!step) {
        break;
      }
      next = index;
      advance({ state: step.setup ? 'setup' : 'running', current: index + 1 });
      if (step.setup) {
        setOffCamera(true);
        yield* runStep(step).pipe(Effect.catch(failed(index, step, false)));
        next = index + 1;
        yield* add({ step: index + 1, name: step.name, ok: true });
        continue;
      }

      const opening = index === 0 || steps[index - 1]?.setup === true;
      if (offCamera) {
        setOffCamera(false);
        yield* cut;
      }
      if (opening && (input.countdown ?? options.mode === 'manual')) {
        advance({ state: 'cued' });
        yield* first.overlay('countdown', { from: 3, wait: options.mode === 'manual' });
        advance({ state: 'running' });
      }
      rollback = entries.length;
      if (opening && title) {
        yield* openTitle({ value: title });
      }
      addEntry('chapter', step.name, {
        narration: step.narration === false ? undefined : (step.narration ?? step.name),
      });
      const caption = step.caption === false ? '' : (step.caption ?? step.name);
      addEntry('caption', caption, { subtitle: step.subtitle });
      yield* runStep(step).pipe(Effect.catch(failed(index, step, false)));
      const from = now();
      yield* Effect.sleep(step.pace ?? options.pace);
      if (step.pace !== undefined) {
        pauses.push({ from, to: now() });
      }
      rollback = entries.length;
      const screenshot = yield* shoot(index, step);
      next = index + 1;
      yield* add({ step: index + 1, name: step.name, ok: true, ...(screenshot ? { screenshot } : {}) });
    }
    advance({ state: 'done', current: undefined });
  });

  /** Runs steps in order and stops at the first that fails, with a later `run` starting again from it. */
  const runFlow = Effect.fn('run')(function* (
    input: ControlInput<'run'>,
    report: (result: StepResult) => Effect.Effect<void> = () => Effect.void,
  ) {
    if (abort) {
      return yield* fail('a run is already in progress. Wait for it, or `autocue abort`.');
    }
    const stopped = yield* Deferred.make<never, Aborted>();
    abort = stopped;
    rollback = entries.length;
    // Before the flow is read, so that nobody asking how this run goes is told how the last one went.
    status = { state: 'running', steps: [], next: null, results: [] };
    yield* Effect.raceFirst(runSteps(input, report), Deferred.await(stopped)).pipe(
      Effect.catch((error) =>
        Effect.sync(() => {
          // The step will be tried again, and should not leave two chapters.
          entries.length = Math.min(entries.length, rollback);
          const aborted = error instanceof Aborted;
          status = {
            ...status,
            state: aborted ? 'aborted' : 'failed',
            next: next + 1,
            current: undefined,
            ...(aborted ? {} : { error: error.message }),
          };
        }),
      ),
      Effect.ensuring(
        Effect.sync(() => {
          abort = undefined;
          setOffCamera(false);
        }),
      ),
    );
    return status;
  });

  const describe = Effect.gen(function* () {
    const page = first.page;
    let warning: string | undefined;
    const inspected: Awaited<ReturnType<NonNullable<typeof options.inspect>>> = yield* Effect.tryPromise({
      try: async () => (await options.inspect?.({ page })) ?? {},
      catch: failedTo('run `inspect` from the config'),
    }).pipe(
      // It only adds facts to the demo's page, and the recording is worth more than those.
      Effect.catch(({ message }) =>
        Effect.sync(() => {
          warning = message;
          return {};
        }),
      ),
    );
    const directory = flow ? path.dirname(flow.file) : path.resolve('.');
    const checkout = yield* readCheckout(directory);
    const details = Object.entries(inspected).filter(([, value]) => value !== undefined && value !== null);
    const recording: Recording = {
      at: new Date(time()).toISOString(),
      autocue: yield* version,
      url: page.url(),
      browser: `Chromium ${first.context.browser()?.version() ?? ''}`.trim(),
      platform: `${process.platform} ${process.arch}`,
      viewport: `${options.viewport.width}x${options.viewport.height} @${options.scale}x`,
      theme: options.theme,
      ...(options.app ? { app: options.app } : {}),
      ...(options.services ? { services: options.services } : {}),
      ...(details.length > 0
        ? { details: Object.fromEntries(details.map(([key, value]) => [key, String(value)])) }
        : {}),
      ...(checkout
        ? {
            commit: checkout.commit,
            directory: path.relative(checkout.root, path.resolve('.')) || '.',
            ...(checkout.branch ? { branch: checkout.branch } : {}),
            ...(checkout.repository ? { repository: checkout.repository } : {}),
          }
        : {}),
    };
    return { recording, warning };
  });

  /** Encodes the recording and writes the timeline beside it. The browser closes with the session's scope. */
  const finish = Effect.gen(function* () {
    if (recorders.length === 0) {
      const none: Take = {};
      return none;
    }
    const { recording, warning } = yield* describe;
    const at = time();
    const video = path.join(options.out, 'session.webm');
    const recorded = yield* Effect.forEach(
      recorders,
      ({ actor, recorder }) => {
        const file = actor.name ? path.join(options.out, `${slug(actor.name)}.webm`) : video;
        return recorder.stop(at, file).pipe(
          Effect.map((result) => ({ ...result, file, name: actor.name ?? '' })),
          Effect.mapError((error) =>
            error instanceof AutocueError ? error : failedTo('encode the recording')(error),
          ),
        );
      },
      { concurrency: 'unbounded' },
    );
    yield* Effect.ignore(fs.remove(path.join(options.out, 'frames'), { recursive: true, force: true }));
    if (together) {
      yield* compose({
        panes: recorded.map(({ file, name }) => ({ file, label: name })),
        // Each title stays up until something follows it.
        titles: entries.flatMap(({ ms, kind, text, subtitle }, index) =>
          kind === 'title' && text
            ? [{ start: ms / 1000, end: (entries[index + 1]?.ms ?? at - started) / 1000, text, subtitle }]
            : [],
        ),
        colors: options.titleColors,
        out: video,
        fps: options.fps,
      });
    }
    const seconds = (at - started) / 1000;
    const timeline: Timeline = {
      version: 1,
      video: 'session.webm',
      seconds,
      entries,
      speed,
      pauses,
      recording,
      ...(flow
        ? {
            flow: { file: flow.file, source: flow.source },
            ...(flow.flow.title ? { title: flow.flow.title } : {}),
            ...(flow.flow.description ? { description: flow.flow.description } : {}),
            ...(flow.flow.spec ? { spec: flow.flow.spec } : {}),
            ...(flow.flow.prompt ? { prompt: flow.flow.prompt } : {}),
          }
        : {}),
      ...(together
        ? { peers: recorded.map(({ name, file }) => ({ name, video: path.basename(file) })) }
        : {}),
    };
    const timelineFile = path.join(options.out, 'timeline.json');
    yield* writeJson(timelineFile, timeline);
    const warnings = [recorded.find((each) => each.lost)?.lost, warning].filter(Boolean).join('\n');
    const take: Take = { video, seconds, timeline: timelineFile, ...(warnings ? { warning: warnings } : {}) };
    return take;
  }).pipe(activity.during, Effect.provideContext(services));

  return {
    open,
    perform,
    run: (...args: Parameters<typeof runFlow>) =>
      activity.during(runFlow(...args)).pipe(Effect.provideContext(services)),
    running: () => abort !== undefined,
    finish,
    status: () => status,
    /** Stops the step in flight, which is the one a later `run` starts from. */
    abort: Effect.suspend(() => (abort ? Deferred.fail(abort, new Aborted()) : Effect.succeed(false))),
    steps: Effect.fn('steps')(function* (file: string | undefined) {
      const loaded = yield* use(file);
      const names = loaded.flow.steps.map(({ name }) => name);
      return { steps: names, next: next < names.length ? next + 1 : null };
    }, Effect.provideContext(services)),
    /** Resolves when nothing has happened for so long that the session was probably forgotten. */
    forgotten: options.endAfter === undefined ? Effect.never : activity.quiet(options.endAfter),
    /** Resolves when the window is closed. */
    closed: Effect.callback<void>((resume) => {
      first.page.once('close', () => resume(Effect.void));
    }),
  };
});
export type Session = Effect.Success<ReturnType<typeof makeSession>>;
