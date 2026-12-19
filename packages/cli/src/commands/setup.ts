import { Console, Effect, FileSystem, Option, Path } from 'effect';
import { Argument, Command, Flag } from 'effect/cli';
import { HttpClient } from 'effect/http';
import { chromium } from 'playwright';

import { skill } from '../Assets.ts';
import { AutocueError, fail, failedTo } from '../AutocueError.ts';
import { Ffmpeg } from '../Ffmpeg.ts';
import { print, settings } from './shared.ts';

const configTemplate = (
  url: string,
) => `// Every field: https://github.com/dxos/autocue/blob/main/docs/src/content/docs/reference/config.md
export default {
  url: ${JSON.stringify(url)},
  // serve: { command: 'npm run dev' },
  // ready: 'main',
  // app: { name: 'My app', environment: 'local' },
};
`;

const FLOW_TEMPLATE = `export default {
  title: 'My first demo',
  steps: [
    {
      name: 'Open the app',
      run: async ({ demo }) => {
        await demo.sleep({ ms: 1000 });
      },
    },
    {
      name: 'Read the page',
      run: async ({ demo }) => {
        await demo.scroll({ by: 400 });
      },
    },
  ],
};
`;

export const init = Command.make(
  'init',
  {
    url: Argument.String('url').pipe(
      Argument.withDescription('Where your app is served'),
      Argument.withDefault('http://localhost:3000'),
    ),
    skill: Flag.String('skill').pipe(
      Flag.withDescription(
        'Also write instructions for coding agents, into this skills directory, such as .claude/skills',
      ),
      Flag.optional,
    ),
  },
  Effect.fnUntraced(function* ({ url, skill: skills }) {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    // Any config that already applies here stays the only one, as a second would win over it or be ignored.
    const { configFile } = yield* settings;
    const files = [
      { name: configFile ? path.relative('.', configFile) : 'autocue.config.mjs', text: configTemplate(url) },
      { name: 'demo.flow.mjs', text: FLOW_TEMPLATE },
      ...(Option.isSome(skills)
        ? [{ name: path.join(skills.value, 'autocue', 'SKILL.md'), text: yield* skill }]
        : []),
    ];
    const written = yield* Effect.filter(files, ({ name, text }) =>
      Effect.gen(function* () {
        if (yield* fs.exists(name)) {
          return false;
        }
        yield* fs.makeDirectory(path.dirname(name), { recursive: true });
        yield* fs.writeFileString(name, text);
        return true;
      }).pipe(Effect.mapError(failedTo(`write ${name}`))),
    );
    const names = written.map(({ name }) => name);
    yield* print(
      { written: names },
      [
        ...files.map(({ name }) =>
          names.includes(name) ? `wrote ${name}` : `kept ${name}, which was already there`,
        ),
        '',
        Option.isSome(skills)
          ? 'next: autocue doctor, then ask your agent for a demo'
          : 'next: autocue doctor, then autocue record demo.flow.mjs',
        'add .autocue/ to .gitignore, as that is where recordings go',
      ].join('\n'),
    );
  }),
).pipe(Command.withDescription('Write a config and a first flow'));

export const doctor = Command.make(
  'doctor',
  {},
  Effect.fnUntraced(function* () {
    const fs = yield* FileSystem.FileSystem;
    const ffmpeg = yield* Ffmpeg;
    const http = yield* HttpClient.HttpClient;

    const chromiumCheck = Effect.gen(function* () {
      const found = yield* fs.exists(chromium.executablePath()).pipe(Effect.orElseSucceed(() => false));
      return found ? 'installed' : yield* fail('not installed. Run `npx playwright install chromium`.');
    });
    const loaded = yield* Effect.result(settings);
    const config = loaded._tag === 'Success' ? loaded.success.config : {};
    const configCheck = Effect.map(
      Effect.fromResult(loaded),
      ({ configFile }) => configFile ?? 'none, so every setting is the default',
    );
    const { url, serve } = config;
    const appCheck =
      url === undefined
        ? Effect.succeed('no `url` in the config')
        : http.get(url).pipe(
            Effect.timeout('5 seconds'),
            Effect.scoped,
            Effect.as(`${url} answers`),
            Effect.catch(() =>
              serve
                ? Effect.succeed(`${url} is down, and will be started with \`${serve.command}\``)
                : Effect.fail(fail(`${url} does not answer. Start your app, or set \`serve\`.`)),
            ),
          );
    const checks: ReadonlyArray<readonly [string, Effect.Effect<string, AutocueError>]> = [
      ['ffmpeg', Effect.map(ffmpeg.check, ({ version }) => version)],
      ['Chromium', chromiumCheck],
      ['config', configCheck],
      ['app', appCheck],
    ];
    const results = yield* Effect.forEach(checks, ([name, check]) =>
      check.pipe(
        Effect.map((note) => ({ name, ok: true, note })),
        Effect.catch((error) => Effect.succeed({ name, ok: false, note: error.message })),
      ),
    );
    yield* print(
      results,
      results.map(({ name, ok, note }) => `${ok ? '\u2713' : '\u2717'} ${name}: ${note}`).join('\n'),
    );
    if (results.some(({ ok }) => !ok)) {
      return yield* fail('autocue is not ready to record yet');
    }
    yield* Console.error('ready to record');
  }),
).pipe(Command.withDescription('Check that everything autocue needs is here'));
