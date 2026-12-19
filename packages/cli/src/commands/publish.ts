import { Effect, Option } from 'effect';
import { Argument, Command, Flag } from 'effect/cli';

import { login as signIn, logout as signOut } from '../Atproto.ts';
import { publishBundle } from '../Publish.ts';
import { bundle, bundlePath, print } from './shared.ts';

export const login = Command.make(
  'login',
  {
    account: Argument.String('handle').pipe(
      Argument.withDescription('Your atproto handle, such as alice.bsky.social, or your DID'),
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
  Command.withDescription('Sign in to publish demos, with a Bluesky or other atproto account'),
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
    'Publish a bundle for anyone to see, from your atproto account, and print its address',
  ),
);
