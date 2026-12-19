import { Effect, Option } from 'effect';
import { Argument, Command, Flag } from 'effect/cli';

import { login as signIn, logout as signOut } from '../Atproto.ts';
import { publishBundle, unpublish as deleteDemo } from '../Publish.ts';
import { bundle, bundlePath, print } from './shared.ts';

export const login = Command.make(
  'login',
  {
    account: Argument.String('handle').pipe(
      Argument.withDescription('Your handle, such as alice.bsky.social, or your DID'),
    ),
    browser: Flag.Boolean('browser').pipe(
      Flag.withDescription('Open the sign-in page. With --no-browser, autocue only prints its address'),
      Flag.withDefault(true),
    ),
  },
  Effect.fnUntraced(function* (options) {
    const account = yield* signIn(options);
    yield* print(account, `signed in as ${account.handle ?? account.did}`);
  }),
).pipe(
  Command.withDescription('Sign in to publish demos, with an Atmosphere account'),
  Command.withExamples([
    { command: 'autocue login alice.bsky.social', description: 'Sign in in your browser' },
  ]),
);

export const logout = Command.make(
  'logout',
  {},
  Effect.fnUntraced(function* () {
    const account = yield* signOut;
    yield* print({ account: account ?? null }, account ? `signed out of ${account}` : 'nobody was signed in');
  }),
).pipe(Command.withDescription('Sign out'));

export const publish = Command.make(
  'publish',
  {
    bundle,
    name: Flag.String('name').pipe(
      Flag.withDescription("Last part of the address. The bundle's title by default"),
      Flag.optional,
    ),
    replace: Flag.Boolean('replace').pipe(
      Flag.withDescription('Overwrite the demo that is already at that address'),
      Flag.withDefault(false),
    ),
  },
  Effect.fnUntraced(function* ({ bundle, name, replace }) {
    const result = yield* publishBundle({
      bundle: yield* bundlePath(bundle),
      name: Option.getOrUndefined(name),
      replace,
    });
    yield* print(result, result.url);
  }),
).pipe(
  Command.withDescription(
    'Publish a bundle for anyone to see, from your Atmosphere account, and print its address',
  ),
);

export const unpublish = Command.make(
  'unpublish',
  {
    demo: Argument.String('demo').pipe(
      Argument.withDescription('Last part of its address, or the whole address'),
    ),
  },
  Effect.fnUntraced(function* ({ demo }) {
    const result = yield* deleteDemo(demo);
    yield* print(result, `deleted ${result.url}\nit can stay visible for up to a minute`);
  }),
).pipe(
  Command.withDescription('Delete a demo that you published'),
  Command.withExamples([
    { command: 'autocue unpublish plan-the-weekend', description: 'Delete one by its name' },
  ]),
);
