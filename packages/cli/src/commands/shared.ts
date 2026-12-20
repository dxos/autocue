import { Console, Effect, Option, Path } from 'effect';
import { Argument, Command, Flag, Prompt } from 'effect/cli';

import { loadConfig } from '../Config.ts';

/** The root command, whose flags every other command shares. */
export const root = Command.make('autocue').pipe(
  Command.withSharedFlags({
    out: Flag.String('out').pipe(
      Flag.withAlias('o'),
      Flag.withDescription('Directory the take is kept in'),
      Flag.withDefault('.autocue'),
    ),
    config: Flag.File('config').pipe(
      Flag.withAlias('c'),
      Flag.withDescription('Config file. The nearest autocue.config.* by default'),
      Flag.optional,
    ),
    json: Flag.Boolean('json').pipe(Flag.withDescription('Print results as JSON'), Flag.withDefault(false)),
  }),
  Command.withDescription('Record demos of a web app, from a script or one gesture at a time'),
);

/** The shared flags, with the config loaded and the directory absolute. */
export const settings = Effect.gen(function* () {
  const path = yield* Path.Path;
  const { out, config: named, json } = yield* root;
  const { config, file } = yield* loadConfig(Option.getOrUndefined(named));
  return { out: path.resolve(out), config, configFile: file, json };
});

/** Prints for a person, or as JSON for a program. */
export const print = Effect.fnUntraced(function* (value: unknown, text: string) {
  const { json } = yield* root;
  yield* Console.log(json ? JSON.stringify(value, null, 2) : text);
});

export const yes = Flag.Boolean('yes').pipe(
  Flag.withAlias('y'),
  Flag.withDescription('Do it without asking first'),
  Flag.withDefault(false),
);

/**
 * Shows what is about to happen, and asks whether it should. Without someone there to ask, it says how to go ahead, so
 * that an agent can show the person first.
 */
export const confirm = Effect.fnUntraced(function* (options: {
  value: unknown;
  text: string;
  question: string;
  /** What to say when nobody can be asked. */
  otherwise: string;
}) {
  const { json } = yield* root;
  const asks = !json && process.stdin.isTTY && process.stdout.isTTY;
  yield* print(options.value, `${options.text}\n${asks ? '' : `\n${options.otherwise}`}`);
  return asks && (yield* Prompt.run(Prompt.Confirm({ message: options.question, initial: false })));
});

export const url = Flag.String('url').pipe(
  Flag.withAlias('u'),
  Flag.withDescription('Where the app is served. `url` in the config by default'),
  Flag.optional,
);
export const theme = Flag.Literals('theme', ['light', 'dark']).pipe(
  Flag.withDescription('Color scheme the app is asked for'),
  Flag.optional,
);
export const profile = Flag.String('profile').pipe(
  Flag.withDescription('Browser profile directory to keep between sessions, so a demo can start signed in'),
  Flag.optional,
);
export const headed = Flag.Boolean('headed').pipe(
  Flag.withDescription('Show the browser window while recording'),
  Flag.withDefault(false),
);
export const keepBoot = Flag.Boolean('keep-boot').pipe(
  Flag.withDescription('Keep the app loading on camera'),
  Flag.withDefault(false),
);

/** A path or undefined from an optional flag. */
export const optionalPath = (option: Option.Option<string>) =>
  Effect.map(Path.Path, (path) =>
    Option.match(option, { onNone: () => undefined, onSome: (value) => path.resolve(value) }),
  );

export const seconds = (value: number) => {
  const minutes = Math.floor(value / 60);
  return minutes > 0 ? `${minutes}m ${Math.round(value % 60)}s` : `${value.toFixed(1)}s`;
};

export const bundle = Argument.Directory('bundle', { mustExist: true }).pipe(
  Argument.withDescription('A bundle. `bundle` inside --out by default'),
  Argument.optional,
);
export const bundlePath = Effect.fnUntraced(function* (given: Option.Option<string>) {
  const path = yield* Path.Path;
  const { out } = yield* settings;
  return Option.match(given, {
    onNone: () => path.join(out, 'bundle'),
    onSome: (value) => path.resolve(value),
  });
});
