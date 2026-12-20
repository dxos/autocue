import { closeSync, openSync } from 'node:fs';

import { Console, Effect, FileSystem, Option, Path, Schedule } from 'effect';
import { Argument, Command, Flag } from 'effect/cli';
import { ChildProcess, ChildProcessSpawner } from 'effect/process';

import { fail, failedTo } from '../AutocueError.ts';
import { serveApp } from '../DevServer.ts';
import { stateDirectory } from '../Directories.ts';
import { loadFlow } from '../Flow.ts';
import { localServer } from '../LocalServer.ts';
import { isAnswering, isOpen, send, sendFor } from '../session/Client.ts';
import { Inputs, isOpName, parseAssignments, RunStatus, type StepResult, Take } from '../session/Ops.ts';
import { resolveOptions } from '../session/Options.ts';
import { serveSession } from '../session/Server.ts';
import { makeSession } from '../session/Session.ts';
import { headed, keepBoot, optionalPath, print, profile, root, seconds, settings, theme } from './shared.ts';

export const describeStep = ({ step, name, ok, skipped, replayed, error }: StepResult, of: number) => {
  const mark = ok ? (skipped ? '-' : '\u2713') : '\u2717';
  const note = skipped ? ' (already done)' : replayed ? ' (off camera)' : '';
  return `${mark} ${step}/${of} ${name}${note}${error ? `\n  ${error.replaceAll('\n', '\n  ')}` : ''}`;
};

export const describeTake = (take: Take) =>
  take.video
    ? `recorded ${seconds(take.seconds ?? 0)} to ${take.video}${take.warning ? `\nwarning: ${take.warning}` : ''}\nnext: autocue trim`
    : 'session ended';

const peers = Flag.String('peers').pipe(
  Flag.withDescription('Names of two or more people, separated by commas, each given a browser'),
  Flag.optional,
);

export const open = Command.make(
  'open',
  {
    url: Argument.String('url').pipe(
      Argument.withDescription('Where the app is served. `url` in the config by default'),
      Argument.optional,
    ),
    manual: Flag.Boolean('manual').pipe(
      Flag.withDescription(
        'Open a window for a person to record themselves. Autocue drives it and records nothing',
      ),
      Flag.withDefault(false),
    ),
    peers,
    headed,
    keepBoot,
    profile,
    theme,
    foreground: Flag.Boolean('foreground').pipe(
      Flag.withDescription('Stay attached until the session ends'),
      Flag.withDefault(false),
    ),
  },
  Effect.fnUntraced(function* (input) {
    const path = yield* Path.Path;
    const { out, config } = yield* settings;
    if (yield* isOpen(out)) {
      return yield* fail(`a session is already open in ${out}. Use it, or end it with \`autocue stop\`.`);
    }
    if (!input.foreground) {
      yield* detach(out);
      return yield* print(
        { ok: true, out },
        input.manual
          ? `the window is open. Drive it with \`autocue do\` or \`autocue run\`, and close it when you finish.`
          : `recording in ${out}. Drive it with \`autocue do\` or \`autocue run\`, then \`autocue stop\`.`,
      );
    }

    const names = Option.getOrElse(input.peers, () => '')
      .split(',')
      .map((name) => name.trim())
      .filter(Boolean);
    const options = resolveOptions(config, {
      out,
      mode: input.manual ? 'manual' : 'record',
      peers: names,
      headed: input.headed,
      keepBoot: input.keepBoot,
      profile:
        (yield* optionalPath(input.profile)) ??
        (input.manual ? path.join(yield* stateDirectory, 'profile') : undefined),
      ...Option.match(input.url, { onNone: () => ({}), onSome: (url) => ({ url }) }),
      ...Option.match(input.theme, { onNone: () => ({}), onSome: (theme) => ({ theme }) }),
    });
    yield* Effect.gen(function* () {
      yield* serveApp(config.serve, options.url, out);
      const session = yield* makeSession(options);
      if (options.url !== undefined) {
        yield* session.open();
      }
      const { url, stopped } = yield* serveSession(session, out);
      yield* Console.log(`session at ${url}`);
      const keep = session.finish.pipe(
        Effect.flatMap((take) => Console.log(describeTake(take))),
        Effect.catch((error) => Console.error(error.message)),
      );
      yield* Effect.raceAllFirst([
        stopped,
        session.closed.pipe(Effect.andThen(keep)),
        session.forgotten.pipe(
          Effect.andThen(Console.log(`nothing happened for ${(options.endAfter ?? 0) / 60_000} minutes`)),
          Effect.andThen(keep),
        ),
      ]).pipe(
        // Ctrl-C ends the take. It does not throw it away.
        Effect.onInterrupt(() => keep),
      );
    }).pipe(Effect.scoped, Effect.provide(localServer));
  }),
).pipe(
  Command.withDescription('Start a session: a browser that records while you drive it'),
  Command.withExamples([
    { command: 'autocue open http://localhost:3000', description: 'Record an app that is already running' },
    {
      command: 'autocue open --manual',
      description: 'Open a window to record yourself, with autocue driving',
    },
    { command: 'autocue open --peers Alice,Bob', description: 'Record two people side by side' },
  ]),
);

/** Runs this same command again with `--foreground`, on its own, and waits until its session answers. */
const detach = Effect.fnUntraced(function* (out: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  yield* fs.makeDirectory(out, { recursive: true }).pipe(Effect.mapError(failedTo(`make ${out}`)));
  const log = path.join(out, 'session.log');
  // A file and not a pipe, which would break when this process ends and the session goes on.
  const descriptor = yield* Effect.acquireRelease(
    Effect.try({ try: () => openSync(log, 'w'), catch: failedTo(`write ${log}`) }),
    (descriptor) => Effect.sync(() => closeSync(descriptor)),
  );
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const child = yield* spawner
    .spawn(
      ChildProcess.make(process.execPath, [...process.argv.slice(1), '--foreground'], {
        detached: true,
        stdin: 'ignore',
        stdout: descriptor,
        stderr: descriptor,
      }),
    )
    .pipe(Effect.mapError(failedTo('start the session')));
  const exited = Effect.exit(child.exitCode).pipe(
    Effect.andThen(fs.readFileString(log).pipe(Effect.orElseSucceed(() => ''))),
    Effect.flatMap((text) =>
      // This process adds the heading again.
      Effect.fail(fail(text.trim().replace(/^ERROR\s+/, '') || 'the session ended as it started')),
    ),
  );
  const answering = isAnswering(out).pipe(
    Effect.repeat({ schedule: Schedule.spaced('200 millis'), until: (open) => open }),
  );
  yield* Effect.raceFirst(answering, exited);
  // From here on it is left running. Before, it ends with this process.
  yield* child.unref.pipe(Effect.mapError(failedTo('leave the session running')));
}, Effect.scoped);

const assignments = Argument.String('input').pipe(
  Argument.withDescription('key=value pairs, or one JSON object'),
  Argument.variadic(),
);

export const perform = Command.make(
  'do',
  {
    op: Argument.String('op').pipe(
      Argument.withDescription(`One of ${Object.keys(Inputs).toSorted().join(', ')}`),
    ),
    input: assignments,
  },
  Effect.fnUntraced(function* ({ op, input }) {
    const { out } = yield* settings;
    if (!isOpName(op)) {
      return yield* fail(`there is no op ${op}. Ops are ${Object.keys(Inputs).toSorted().join(', ')}.`);
    }
    const parsed = yield* Effect.fromResult(parseAssignments(op, input));
    yield* Console.log(JSON.stringify({ ok: true, ...Object(yield* send(out, op, parsed)) }));
  }),
).pipe(
  Command.withDescription('Make one gesture in the open session'),
  Command.withExamples([
    { command: `autocue do click text=Save`, description: 'Click what says Save' },
    { command: `autocue do type selector=#title value="Buy milk"`, description: 'Type into a field' },
    { command: `autocue do screenshot name=now.png`, description: 'See what the page shows' },
  ]),
);

const stepRef = (name: string, description: string) =>
  Flag.String(name).pipe(Flag.withDescription(description), Flag.optional);

export const run = Command.make(
  'run',
  {
    flow: Argument.File('flow').pipe(
      Argument.withDescription('The flow. The last one run by default'),
      Argument.optional,
    ),
    from: stepRef('from', 'Step to start at, by number or name. Where the last run stopped by default'),
    until: stepRef('until', 'Step to stop after'),
    restart: Flag.Boolean('restart').pipe(
      Flag.withDescription('Begin a new take: reload the app and do the steps before --from off camera'),
      Flag.withDefault(false),
    ),
    countdown: Flag.Boolean('countdown').pipe(
      Flag.withDescription('Count down before the first step'),
      Flag.optional,
    ),
  },
  Effect.fnUntraced(function* ({ flow, from, until, restart, countdown }) {
    const { out } = yield* settings;
    const { json } = yield* root;
    const input = {
      restart,
      ...some('file', yield* optionalPath(flow)),
      ...some('from', Option.getOrUndefined(from)),
      ...some('until', Option.getOrUndefined(until)),
      ...some('countdown', Option.getOrUndefined(countdown)),
    };
    yield* send(out, 'run', input);
    let printed = 0;
    let cued = false;
    const poll = Effect.gen(function* () {
      const status = yield* sendFor(RunStatus, out, 'status');
      for (; printed < status.results.length && !json; printed++) {
        const result = status.results[printed];
        yield* result ? Console.log(describeStep(result, status.steps.length)) : Effect.void;
      }
      if (status.state === 'cued' && !cued && !json) {
        cued = true;
        yield* Console.log('waiting for you to press play in the window');
      }
      return status;
    });
    const status = yield* poll.pipe(
      Effect.repeat({
        schedule: Schedule.spaced('250 millis'),
        until: ({ state }) => state === 'done' || state === 'failed' || state === 'aborted',
      }),
      Effect.onInterrupt(() => Effect.ignore(send(out, 'abort'))),
    );
    yield* json ? Console.log(JSON.stringify(status, null, 2)) : Effect.void;
    if (status.state === 'failed') {
      // A step that failed has already been printed, with why. Anything else has only this.
      const reason = status.results.some(({ ok }) => !ok) ? undefined : status.error;
      return yield* fail(
        reason ?? `stopped at step ${status.next}. Fix it, then \`autocue run\` carries on from there.`,
      );
    }
    if (!json) {
      yield* Console.log(
        status.next === null
          ? 'the flow is finished'
          : `stopped before step ${status.next}. \`autocue run\` carries on.`,
      );
    }
  }),
).pipe(
  Command.withDescription('Run a flow, or part of one, in the open session'),
  Command.withExamples([
    { command: 'autocue run demo.flow.ts', description: 'Run every step' },
    { command: 'autocue run', description: 'Carry on from the step that failed or was stopped' },
    {
      command: 'autocue run --restart --from "Share it"',
      description: 'Record a new take that opens on that step',
    },
  ]),
);

const some = <Key extends string, Value>(key: Key, value: Value | undefined) =>
  value === undefined ? {} : { [key]: value };

export const steps = Command.make(
  'steps',
  { flow: Argument.File('flow').pipe(Argument.withDescription('The flow to list')) },
  Effect.fnUntraced(function* ({ flow }) {
    const path = yield* Path.Path;
    const loaded = yield* loadFlow(path.resolve(flow));
    yield* print(
      loaded.steps.map(({ name, setup }) => ({ name, setup: setup ?? false })),
      loaded.steps
        .map(({ name, setup }, index) => `${index + 1}. ${name}${setup ? ' (off camera)' : ''}`)
        .join('\n'),
    );
  }),
).pipe(Command.withDescription('List the steps of a flow'));

export const status = Command.make(
  'status',
  {},
  Effect.fnUntraced(function* () {
    const { out } = yield* settings;
    if (!(yield* isOpen(out))) {
      return yield* print({ state: 'closed' }, `no session is open in ${out}`);
    }
    const status = yield* sendFor(RunStatus, out, 'status');
    const lines = [
      status.state === 'idle' ? 'open, with no flow run yet' : `${status.state}: ${status.file}`,
      ...status.results.map((result) => describeStep(result, status.steps.length)),
      ...(status.next === null ? [] : [`next: step ${status.next}`]),
    ];
    yield* print(status, lines.join('\n'));
  }),
).pipe(Command.withDescription('Say what the open session is doing'));

export const abort = Command.make(
  'abort',
  {},
  Effect.fnUntraced(function* () {
    const { out } = yield* settings;
    yield* send(out, 'abort');
    yield* print({ ok: true }, 'stopped. `autocue run` starts again from the same step.');
  }),
).pipe(Command.withDescription('Stop the flow at once, keeping the session open'));

export const stop = Command.make(
  'stop',
  {},
  Effect.fnUntraced(function* () {
    const { out } = yield* settings;
    const take = yield* sendFor(Take, out, 'stop');
    yield* print(take, describeTake(take));
  }),
).pipe(Command.withDescription('End the session and write the recording'));
