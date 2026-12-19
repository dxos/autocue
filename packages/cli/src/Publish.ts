import type { OAuthSession } from '@atproto/oauth-client-node';
import { Clock, Config, Effect, FileSystem, Option, Path, Schema } from 'effect';

import { playerHtml } from './Assets.ts';
import { allows, type SignedIn, signedIn } from './Atproto.ts';
import { AutocueError, fail, failedTo } from './AutocueError.ts';
import { makePost, POST_COLLECTION, postText } from './Bluesky.ts';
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
    const response = yield* Effect.tryPromise({
      try: (signal) => session.fetchHandler(`/xrpc/${method}`, { ...init, signal }),
      catch: failedTo(doing),
    });
    const body: unknown = yield* Effect.tryPromise(() => response.json()).pipe(
      Effect.orElseSucceed(() => ({})),
    );
    if (!response.ok) {
      const { error, message } = yield* Schema.decodeUnknownEffect(Refused)(body).pipe(
        Effect.orElseSucceed((): typeof Refused.Type => ({})),
      );
      if (error === 'RecordNotFound') {
        return undefined;
      }
      return yield* fail(
        `could not ${doing}: ${message ?? error ?? `the server answered ${response.status}`}`,
      );
    }
    return yield* Schema.decodeUnknownEffect(schema)(body).pipe(Effect.mapError(failedTo(doing)));
  });

/** What the account has under a name, and whether it is a demo rather than some other site. */
const find = Effect.fnUntraced(function* ({ did, session }: SignedIn, name: string) {
  const found = yield* call(
    session,
    Existing,
    `look for ${name} in your account`,
    `com.atproto.repo.getRecord?${new URLSearchParams({ repo: did, collection: COLLECTION, rkey: name })}`,
  );
  return found && { cid: found.cid, demo: isDemo(found.value) };
});

const isDemo = (value: unknown) => {
  const site = Schema.decodeUnknownOption(Site)(value);
  return Option.isSome(site) && siteFiles(site.value).has('autocue.json');
};

const viewerUrl = Config.String('AUTOCUE_VIEWER_URL').pipe(
  Config.withDefault('https://demo.autocue.dev'),
  Effect.map((url) => url.replace(/\/$/, '')),
);

const preparePost = Effect.fnUntraced(function* (
  { name, session }: SignedIn,
  manifest: Manifest,
  url: string,
  text: string | undefined,
) {
  const [demo] = manifest.demos;
  const video = demo.videos.find(({ src }) => src.endsWith('.mp4'))?.src;
  if (!video) {
    return yield* fail('Bluesky takes MP4 videos only, and the bundle has none');
  }
  const words = yield* postText({ title: manifest.title, description: demo.description, text, url });
  if (!(yield* allows(session, { collection: POST_COLLECTION, action: 'create' }))) {
    return yield* fail(
      `your sign-in does not let autocue post to Bluesky. Run \`autocue login ${name} --bluesky\` to allow it.`,
    );
  }
  return { demo, video, words };
});

const sendPost = Effect.fnUntraced(function* (
  { did, name, session }: SignedIn,
  { demo, video, words }: Effect.Success<ReturnType<typeof preparePost>>,
  blobs: ReadonlyMap<string, Blob>,
) {
  const blob = blobs.get(video);
  if (blob?.mimeType !== 'video/mp4') {
    return yield* fail("could not post to Bluesky: your account's server did not take the video as an MP4");
  }
  const written = yield* call(session, Written, 'post to Bluesky', 'com.atproto.repo.createRecord', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      repo: did,
      collection: POST_COLLECTION,
      record: makePost({
        words,
        demo,
        video: blob,
        captions: demo.captions && blobs.get(demo.captions.file),
        createdAt: new Date(yield* Clock.currentTimeMillis),
      }),
    }),
  });
  if (!written) {
    return yield* fail('could not post to Bluesky');
  }
  return { url: `https://bsky.app/profile/${name}/post/${written.uri.split('/').at(-1)}`, uri: written.uri };
});

export const publishBundle = Effect.fn('publishBundle')(
  function* (options: {
    bundle: string;
    name?: string | undefined;
    replace: boolean;
    /** Posts the first demo's video to Bluesky too. `text` is what to say in place of its title and description. */
    bluesky?: { text?: string | undefined } | undefined;
  }) {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const { bundle } = options;
    const viewer = yield* viewerUrl;
    const packed = yield* readJson(Manifest, path.join(bundle, 'autocue.json')).pipe(
      Effect.mapError(() => fail(`${bundle} is not a bundle. Run \`autocue pack\` first.`)),
    );
    // The zip holds everything a second time.
    const { archive: _, ...manifest } = packed;
    const files = bundleFiles(manifest);
    if (files.length + 2 > MAX_FILES) {
      return yield* fail(`the bundle has ${files.length} files, and ${MAX_FILES - 2} is the most that fit`);
    }
    const account = yield* signedIn;
    const { did, session } = account;
    const name = slug(options.name ?? manifest.title);
    const address = `${viewer}/${account.name}/${name}/`;

    // Whatever would stop the post is found before anything is public.
    const post = options.bluesky && (yield* preparePost(account, manifest, address, options.bluesky.text));

    const existing = yield* find(account, name);
    if (existing) {
      if (!existing.demo) {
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
        record: makeSite(name, new Map(uploaded), new Date(yield* Clock.currentTimeMillis)),
        // Refused if someone else changed it since it was read above.
        swapRecord: existing?.cid ?? null,
      }),
    });
    if (!written) {
      return yield* fail(`could not publish ${name}`);
    }
    const result = { url: address, uri: written.uri, files: uploaded.length };
    if (!post) {
      return result;
    }
    const blobs = new Map(uploaded.map(([file, { blob }]) => [file, blob]));
    const posted = yield* sendPost(account, post, blobs).pipe(
      Effect.mapError(({ message }) =>
        fail(`${message}. The demo is published at ${address}. To try both again, add --replace.`),
      ),
    );
    return { ...result, post: posted };
  },
  Effect.mapError((error) => (error instanceof AutocueError ? error : failedTo('publish the demo')(error))),
);

const Records = Schema.Struct({
  records: Schema.Array(Schema.Struct({ uri: Schema.String, value: Schema.Unknown })),
});

/** Deletes a demo, named as in its address. It leaves any other site in the account alone. */
export const unpublish = Effect.fn('unpublish')(
  function* (named: string) {
    const account = yield* signedIn;
    const { did, session } = account;
    const viewer = yield* viewerUrl;
    const [owner, name = named] = named.startsWith(`${viewer}/`)
      ? named.slice(viewer.length + 1).split('/')
      : [undefined];
    if (owner !== undefined && owner !== account.name && owner !== did) {
      return yield* fail(`${named} belongs to ${owner}, and you are signed in as ${account.name}`);
    }
    const existing = yield* find(account, name);
    if (!existing?.demo) {
      const listed = yield* call(
        session,
        Records,
        'list your demos',
        `com.atproto.repo.listRecords?${new URLSearchParams({ repo: did, collection: COLLECTION, limit: '100' })}`,
      );
      const demos = (listed?.records ?? [])
        .filter(({ value }) => isDemo(value))
        .map(({ uri }) => uri.split('/').at(-1));
      return yield* fail(
        `you have no demo named ${name}. ${demos.length > 0 ? `You have: ${demos.join(', ')}` : 'You have published none'}`,
      );
    }
    if (!(yield* allows(session, { collection: COLLECTION, action: 'delete' }))) {
      return yield* fail(
        `you signed in before autocue could delete demos. Run \`autocue login ${account.name}\` to allow it.`,
      );
    }
    yield* call(session, Schema.Struct({}), `delete ${name}`, 'com.atproto.repo.deleteRecord', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      // Refused if someone else changed it since it was read above.
      body: JSON.stringify({ repo: did, collection: COLLECTION, rkey: name, swapRecord: existing.cid }),
    });
    return { name, url: `${viewer}/${account.name}/${name}/` };
  },
  Effect.mapError((error) => (error instanceof AutocueError ? error : failedTo('delete the demo')(error))),
);
