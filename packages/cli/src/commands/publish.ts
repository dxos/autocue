import { Effect, Option } from 'effect';
import { Argument, Command, Flag, Prompt } from 'effect/cli';

import { login as signIn, logout as signOut } from '../Atproto.ts';
import { fail } from '../AutocueError.ts';
import { preparePublish, unpublish as deleteDemo } from '../Publish.ts';
import { bundle, bundlePath, print, root } from './shared.ts';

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

const WITHHELD = {
  private: [
    "The project's code is not public, so the page leaves out the script, the spec, the prompt,",
    'the commit, and where the demo was recorded',
  ],
  unpushed: [
    'The script is not in a pushed commit as it was recorded, so the page leaves out the script, the spec,',
    'the prompt, the commit, and where the demo was recorded. To include them, commit the script, push it,',
    'record again, and publish from inside the project',
  ],
};

/** What is about to become public, word for word. */
const describe = ({
  account,
  url,
  files,
  withheld,
  post,
}: Effect.Success<ReturnType<typeof preparePublish>>['preview']) =>
  [
    `This becomes public, from ${account}:`,
    '',
    `The page ${url}`,
    withheld ? 'with these files:' : 'with the script, how the demo was recorded, and these files:',
    ...files.map((file) => `  ${file}`),
    '',
    ...(withheld ? [...WITHHELD[withheld], ''] : []),
    ...(post
      ? [
          `A Bluesky post to the followers of ${account}, with ${post.video}:`,
          ...post.text.split('\n').map((line) => `  | ${line}`.trimEnd()),
          '',
          'A place on https://autocue.dev/explore, with the likes and replies that the post gets',
        ]
      : ['No post, and no place on Explore. Anyone who has the address can open the page']),
  ].join('\n');

export const publish = Command.make(
  'publish',
  {
    bundle,
    name: Flag.String('name').pipe(
      Flag.withDescription("Last part of the address. The bundle's title by default"),
      Flag.optional,
    ),
    unlisted: Flag.Boolean('unlisted').pipe(
      Flag.withDescription(
        'Do not post it, or list it on Explore. Anyone with the address can still open it, and it has no comments',
      ),
      Flag.withDefault(false),
    ),
    text: Flag.String('text').pipe(
      Flag.withDescription("What the post says before the link. The demo's title and description by default"),
      Flag.optional,
    ),
    yes: Flag.Boolean('yes').pipe(
      Flag.withAlias('y'),
      Flag.withDescription('Publish without asking first'),
      Flag.withDefault(false),
    ),
  },
  Effect.fnUntraced(function* ({ bundle, name, unlisted, text, yes }) {
    if (Option.isSome(text) && unlisted) {
      return yield* fail('--text is for the post, and --unlisted makes none. Leave one of them out.');
    }
    const { preview, publish } = yield* preparePublish({
      bundle: yield* bundlePath(bundle),
      name: Option.getOrUndefined(name),
      text: Option.getOrUndefined(text),
      unlisted,
    });
    if (!yes) {
      const { json } = yield* root;
      const asks = !json && process.stdin.isTTY && process.stdout.isTTY;
      yield* print(
        { published: false, ...preview },
        asks
          ? `${describe(preview)}\n`
          : `${describe(preview)}\n\nNothing is published yet. To publish this, run the same command with --yes`,
      );
      if (!asks || !(yield* Prompt.run(Prompt.Confirm({ message: 'Publish it?', initial: false })))) {
        return;
      }
    }
    const result = yield* publish;
    yield* print(result, result.post ? `${result.url}\n${result.post.url}` : result.url);
  }),
).pipe(
  Command.withDescription(
    'Publish a bundle from your Atmosphere account, post it to Bluesky, list it on Explore, and print its address',
  ),
  Command.withExamples([
    { command: 'autocue publish', description: 'See what would be published and posted, then say yes' },
    { command: 'autocue publish --yes', description: 'Publish and post it without being asked' },
    {
      command: 'autocue publish --unlisted',
      description: 'Publish only its page, to send to people yourself',
    },
  ]),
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
    yield* print(
      result,
      `deleted ${result.url}${result.post ? ' and its post' : ''}\nit can stay visible for a few minutes`,
    );
  }),
).pipe(
  Command.withDescription('Delete a demo that you published, and the post about it'),
  Command.withExamples([
    { command: 'autocue unpublish plan-the-weekend', description: 'Delete one by its name' },
  ]),
);
