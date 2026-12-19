import type { OAuthSession } from '@atproto/oauth-client-node';
import { Config, Effect, FileSystem, Path, Schema } from 'effect';

import { playerHtml } from './Assets.ts';
import { signedIn } from './Atproto.ts';
import { AutocueError, fail, failedTo } from './AutocueError.ts';
import { bundleFiles, Manifest } from './Manifest.ts';
import { slug } from './Pack.ts';
import { renderPage } from './Page.ts';
import { readJson } from './Timeline.ts';
import { Blob, COLLECTION, makeSite, MAX_FILES, Site, siteFiles } from './Wisp.ts';

/** Publishes a bundle to the Atmosphere account that is signed in, as a site that demo.autocue.dev and wisp.place show. */

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.jpg': 'image/jpeg',
  '.json': 'application/json',
  '.mp4': 'video/mp4',
  '.vtt': 'text/vtt',
  '.webm': 'video/webm',
};

const Uploaded = Schema.Struct({ blob: Blob });
const Written = Schema.Struct({ uri: Schema.String });
const Existing = Schema.Struct({ cid: Schema.String, value: Schema.Unknown });
const Refused = Schema.Struct({
  error: Schema.optionalKey(Schema.String),
  message: Schema.optionalKey(Schema.String),
});

/** Calls the account's server. The answer is undefined for a record that is not there. */
const call = <S extends Schema.ConstraintDecoder<unknown>>(
  session: OAuthSession,
  schema: S,
  doing: string,
  method: string,
  init?: RequestInit,
) =>
  Effect.gen(function* () {
    const { ok, status, body } = yield* Effect.tryPromise({
      try: async (signal) => {
        const response = await session.fetchHandler(`/xrpc/${method}`, { ...init, signal });
        const body: unknown = await response.json().catch(() => ({}));
        return { ok: response.ok, status: response.status, body };
      },
      catch: failedTo(doing),
    });
    if (!ok) {
      const { error, message } = yield* Schema.decodeUnknownEffect(Refused)(body).pipe(
        Effect.orElseSucceed((): typeof Refused.Type => ({})),
      );
      if (error === 'RecordNotFound') {
        return undefined;
      }
      return yield* fail(`could not ${doing}: ${message ?? error ?? `the server answered ${status}`}`);
    }
    return yield* Schema.decodeUnknownEffect(schema)(body).pipe(Effect.mapError(failedTo(doing)));
  });

export const publishBundle = Effect.fn('publishBundle')(
  function* (options: { bundle: string; name?: string | undefined; replace: boolean }) {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const { bundle } = options;
    const viewer = yield* Config.String('AUTOCUE_VIEWER_URL').pipe(
      Config.withDefault('https://demo.autocue.dev'),
    );
    const packed = yield* readJson(Manifest, path.join(bundle, 'autocue.json')).pipe(
      Effect.mapError(() => fail(`${bundle} is not a bundle. Run \`autocue pack\` first.`)),
    );
    // The zip holds everything a second time.
    const { archive: _, ...manifest } = packed;
    const files = bundleFiles(manifest);
    if (files.length + 2 > MAX_FILES) {
      return yield* fail(`the bundle has ${files.length} files, and ${MAX_FILES - 2} is the most that fit`);
    }
    const { did, name: account, session } = yield* signedIn;
    const name = slug(options.name ?? manifest.title);
    const address = `${viewer.replace(/\/$/, '')}/${account}/${name}/`;

    const existing = yield* call(
      session,
      Existing,
      `look for ${name} in your account`,
      `com.atproto.repo.getRecord?${new URLSearchParams({ repo: did, collection: COLLECTION, rkey: name })}`,
    );
    if (existing) {
      const demo = yield* Schema.decodeUnknownEffect(Site)(existing.value).pipe(
        Effect.map((site) => siteFiles(site).has('autocue.json')),
        Effect.orElseSucceed(() => false),
      );
      if (!demo) {
        return yield* fail(
          `your account has a site named ${name} that is not a demo. Pass --name to publish under another.`,
        );
      }
      if (!options.replace) {
        return yield* fail(
          `${address} already exists. Pass --replace to overwrite it, or --name for another address.`,
        );
      }
    }

    const upload = (body: Uint8Array, file: string) =>
      call(session, Uploaded, `upload ${file}`, 'com.atproto.repo.uploadBlob', {
        method: 'POST',
        // Named in the record instead, as some servers refuse a type that their own look at the bytes disagrees with.
        headers: { 'content-type': 'application/octet-stream' },
        body: Uint8Array.from(body),
      }).pipe(
        Effect.flatMap((uploaded) =>
          uploaded ? Effect.succeed(uploaded.blob) : Effect.fail(fail(`could not upload ${file}`)),
        ),
        Effect.map((blob) => ({ blob, mimeType: MIME_TYPES[path.extname(file)] ?? 'text/plain' })),
      );
    const encoder = new TextEncoder();
    const contents = [
      { file: 'index.html', body: encoder.encode(renderPage(yield* playerHtml, manifest)) },
      { file: 'autocue.json', body: encoder.encode(JSON.stringify(manifest)) },
    ];
    const uploaded = yield* Effect.all(
      [
        ...contents.map(({ file, body }) =>
          Effect.map(upload(body, file), (entry) => [file, entry] as const),
        ),
        ...files.map((file) =>
          fs.readFile(path.join(bundle, file)).pipe(
            Effect.flatMap((body) => upload(body, file)),
            Effect.map((entry) => [file, entry] as const),
          ),
        ),
      ],
      { concurrency: 3 },
    );

    const written = yield* call(session, Written, `publish ${name}`, 'com.atproto.repo.putRecord', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        repo: did,
        collection: COLLECTION,
        rkey: name,
        record: makeSite(name, new Map(uploaded), new Date()),
        // Refused if someone else changed it since it was read above.
        swapRecord: existing?.cid ?? null,
      }),
    });
    if (!written) {
      return yield* fail(`could not publish ${name}`);
    }
    return { url: address, uri: written.uri, files: uploaded.length };
  },
  Effect.mapError((error) => (error instanceof AutocueError ? error : failedTo('publish the demo')(error))),
);
