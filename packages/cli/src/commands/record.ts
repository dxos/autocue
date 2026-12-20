import { Console, Effect, Option, Path } from 'effect';
import { Argument, Command, Flag } from 'effect/cli';

import { fail } from '../AutocueError.ts';
import { serveApp } from '../DevServer.ts';
import { loadFlow } from '../Flow.ts';
import { isOpen } from '../session/Client.ts';
import { resolveOptions } from '../session/Options.ts';
import { makeSession } from '../session/Session.ts';
import { describeStep, describeTake } from './session.ts';
import { headed, keepBoot, optionalPath, print, profile, settings, theme, url } from './shared.ts';
import { runTrim, trimFlags } from './trim.ts';

export const record = Command.make(
  'record',
  {
    flow: Argument.File('flow').pipe(Argument.withDescription('The flow to record')),
    url,
    headed,
    keepBoot,
    profile,
    theme,
    raw: Flag.Boolean('raw').pipe(
      Flag.withDescription('Stop after recording, without trimming'),
      Flag.withDefault(false),
    ),
    ...trimFlags,
  },
  Effect.fnUntraced(function* ({ flow: named, url, headed, keepBoot, profile, theme, raw, ...trimming }) {
    const path = yield* Path.Path;
    const { out, config, json } = yield* settings;
    if (yield* isOpen(out)) {
      return yield* fail(`a session is open in ${out}. End it with \`autocue stop\`, or pass another --out.`);
    }
    const file = path.resolve(named);
    const flow = yield* loadFlow(file);
    const options = resolveOptions(config, {
      out,
      mode: 'record',
      peers: flow.peers ?? [],
      headed,
      keepBoot,
      profile: yield* optionalPath(profile),
      ...Option.match(url, { onNone: () => ({}), onSome: (url) => ({ url }) }),
      ...Option.match(theme, { onNone: () => ({}), onSome: (theme) => ({ theme }) }),
    });
    // Progress goes to standard error, so --json leaves one document on standard output.
    const say = json ? Console.error : Console.log;
    const { status, take } = yield* Effect.gen(function* () {
      yield* serveApp(config.serve, options.url, out);
      const session = yield* makeSession(options);
      yield* session.open(flow);
      const status = yield* session.run({ file }, (result) => say(describeStep(result, flow.steps.length)));
      // Also when a step failed: the recording shows how.
      const { warning, ...take } = yield* session.finish;
      yield* warning ? Console.error(`warning: ${warning}`) : Effect.void;
      return { status, take };
    }).pipe(Effect.scoped);
    if (status.state !== 'done') {
      const last = status.results.at(-1);
      return yield* fail(
        `stopped at step ${status.next}.${last?.screenshot ? ` It looked like this: ${last.screenshot}` : ''}`,
      );
    }
    yield* raw ? print(take, describeTake(take)) : runTrim(trimming);
  }),
).pipe(
  Command.withDescription('Record a flow from start to finish, and trim it'),
  Command.withExamples([
    { command: 'autocue record demo.flow.ts', description: 'Write .autocue/demo.mp4' },
    {
      command: 'autocue record demo.flow.ts --theme dark --voice-over',
      description: 'In dark mode, with a voice',
    },
  ]),
);
