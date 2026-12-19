import { Config, Context, Effect, FileSystem, Layer, Option, Path, Redacted, Schedule, Schema } from 'effect';
import { HttpClient, HttpClientRequest, HttpClientResponse } from 'effect/http';
import { ChildProcessSpawner } from 'effect/process';

import { AutocueError, fail, failedTo } from './AutocueError.ts';
import { exec } from './Exec.ts';

export type Voice = { id: string; name: string; language: string };
export type Provider = 'system' | 'heygen';

/** Turns lines into audio files. */
export class Speech extends Context.Service<
  Speech,
  {
    readonly voices: Effect.Effect<ReadonlyArray<Voice>, AutocueError>;
    /** Speaks `text` into a file whose path begins with `stem`, and returns the path. */
    readonly speak: (line: {
      text: string;
      stem: string;
      /** A voice's id, or the start of its name. */
      voice?: string | undefined;
      speed: number;
    }) => Effect.Effect<string, AutocueError>;
  }
>()('autocue/Speech') {}

export const findVoice = (voices: ReadonlyArray<Voice>, wanted: string | undefined): Voice | undefined =>
  wanted === undefined
    ? voices.find(({ language }) => /^en/i.test(language))
    : (voices.find(({ id }) => id === wanted) ??
      voices.find(({ name }) => name.toLowerCase().startsWith(wanted.toLowerCase())));

const WORDS_PER_MINUTE = 180;

/** The voice that came with the computer: `say` on macOS, `espeak-ng` elsewhere. Free, offline, and good for a draft. */
export const systemLayer = Layer.effect(
  Speech,
  Effect.gen(function* () {
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
    const mac = process.platform === 'darwin';
    const command = mac ? 'say' : 'espeak-ng';
    const run = (args: ReadonlyArray<string>) =>
      exec(command, args).pipe(
        Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, spawner),
        Effect.mapError(() => fail(`could not run ${command}. Install it, or use \`--provider heygen\`.`)),
        Effect.flatMap(({ stdout, stderr, code }) =>
          code === 0
            ? Effect.succeed(stdout.toString('utf8'))
            : Effect.fail(fail(`${command} failed: ${stderr.trim()}`)),
        ),
      );
    return Speech.of({
      voices: run(mac ? ['-v', '?'] : ['--voices']).pipe(
        Effect.map((text) =>
          text.split('\n').flatMap((line): Array<Voice> => {
            const match = mac
              ? /^(?<name>.+?)\s+(?<language>[a-z]{2,3}_\w+)\s+#/.exec(line)
              : /^\s*\d+\s+(?<language>\S+)\s+\S+\s+(?<name>\S+)/.exec(line);
            const { name, language } = match?.groups ?? {};
            return name && language ? [{ id: mac ? name : language, name, language }] : [];
          }),
        ),
      ),
      speak: Effect.fnUntraced(function* ({ text, stem, voice, speed }) {
        const file = `${stem}.${mac ? 'aiff' : 'wav'}`;
        const rate = String(Math.round(WORDS_PER_MINUTE * speed));
        yield* run([
          ...(voice ? ['-v', voice] : []),
          ...(mac ? ['-r', rate, '-o', file] : ['-s', rate, '-w', file]),
          '--',
          text,
        ]);
        return file;
      }),
    });
  }),
);

const HeygenVoices = Schema.Struct({
  data: Schema.Array(
    Schema.Struct({
      voice_id: Schema.String,
      name: Schema.String,
      language: Schema.optionalKey(Schema.NullOr(Schema.String)),
    }),
  ),
  has_more: Schema.optionalKey(Schema.Boolean),
  next_token: Schema.optionalKey(Schema.NullOr(Schema.String)),
});
const HeygenSpeech = Schema.Struct({ data: Schema.Struct({ audio_url: Schema.String }) });

/** HeyGen's text to speech. Needs `HEYGEN_API_KEY`, and sends the narration to HeyGen. */
export const heygenLayer = Layer.effect(
  Speech,
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const key = yield* Config.Redacted('HEYGEN_API_KEY').pipe(
      Effect.mapError(() => fail('set HEYGEN_API_KEY to use a HeyGen voice')),
    );
    const http = yield* HttpClient.HttpClient;
    const api = http.pipe(
      HttpClient.mapRequest((request) =>
        request.pipe(
          HttpClientRequest.prependUrl('https://api.heygen.com'),
          HttpClientRequest.setHeader('x-api-key', Redacted.value(key)),
        ),
      ),
      HttpClient.filterStatusOk,
      // Busy and rate limited both clear within seconds.
      HttpClient.retryTransient({ times: 5, schedule: Schedule.exponential('2 seconds') }),
    );

    const page = (filter: string, token?: string) =>
      api
        .get('/v3/voices', {
          urlParams: { ...Object.fromEntries(new URLSearchParams(filter)), ...(token ? { token } : {}) },
        })
        .pipe(
          Effect.flatMap(HttpClientResponse.schemaBodyJson(HeygenVoices)),
          Effect.mapError(failedTo('list the HeyGen voices')),
        );
    const list = Effect.fnUntraced(function* (filter: string) {
      const voices: Array<Voice> = [];
      let token: string | undefined;
      do {
        const { data, has_more, next_token } = yield* page(filter, token);
        voices.push(
          ...data.map(({ voice_id, name, language }) => ({ id: voice_id, name, language: language ?? '' })),
        );
        token = has_more ? (next_token ?? undefined) : undefined;
      } while (token);
      return voices;
    });
    // The account's own voices come first, so a name finds them before a public one.
    const voices = yield* Effect.cached(
      Effect.map(Effect.all([list('type=private'), list('engine=starfish')]), (lists) => lists.flat()),
    );

    return Speech.of({
      voices,
      speak: Effect.fnUntraced(function* ({ text, stem, voice, speed }) {
        const found = findVoice(yield* voices, voice);
        if (!found) {
          return yield* fail(
            voice ? `HeyGen has no voice called ${voice}` : 'name a HeyGen voice with --voice',
          );
        }
        const { data } = yield* HttpClientRequest.post('/v3/voices/speech').pipe(
          HttpClientRequest.bodyJsonUnsafe({ text, voice_id: found.id, speed }),
          api.execute,
          Effect.flatMap(HttpClientResponse.schemaBodyJson(HeygenSpeech)),
          Effect.mapError(failedTo('get speech from HeyGen')),
        );
        // Fetched without the key: the audio is on a storage host.
        const audio = yield* HttpClient.filterStatusOk(http)
          .get(data.audio_url)
          .pipe(
            Effect.flatMap((response) => response.arrayBuffer),
            Effect.mapError(failedTo('download the speech')),
          );
        const file = `${stem}${path.extname(new URL(data.audio_url).pathname) || '.mp3'}`;
        yield* fs.writeFile(file, new Uint8Array(audio)).pipe(Effect.mapError(failedTo(`write ${file}`)));
        return file;
      }),
    });
  }),
);

export const speechLayer = (
  provider: Provider,
): Layer.Layer<
  Speech,
  AutocueError,
  ChildProcessSpawner.ChildProcessSpawner | FileSystem.FileSystem | HttpClient.HttpClient | Path.Path
> => (provider === 'heygen' ? heygenLayer : systemLayer);

/** For a trim with no voice-over, so nothing looks for a key or a program it will not use. */
export const silentLayer = Layer.succeed(Speech, {
  voices: Effect.succeed([]),
  speak: () => Effect.fail(fail('there is no voice to speak with')),
});

export const pickVoice = (option: Option.Option<string>, configured: string | undefined) =>
  Option.getOrElse(option, () => configured);
