import type { OAuthSession } from '@atproto/oauth-client-node';
import { Clock, Config, Effect, FileSystem, Option, Path, Schema } from 'effect';

import { playerHtml } from './Assets.ts';
import { requirePermissions, type SignedIn, signedIn } from './Atproto.ts';
import { AutocueError, fail, failedTo } from './AutocueError.ts';
import { makePost, POST_COLLECTION, postText, tid } from './Bluesky.ts';
import { fileAt, isPublic, isPushed } from './Git.ts';
import { type BundledDemo, bundleFiles, Manifest } from './Manifest.ts';
import { slug } from './Pack.ts';
import { renderPage } from './Page.ts';
import { readJson } from './Timeline.ts';
import { Blob, COLLECTION, makeSite, MAX_FILES, Site, siteFiles } from './Wisp.ts';

/** Publishes a bundle to the Atmosphere account that is signed in, as a site that autocue.dev and wisp.place show. */

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.jpg': 'image/jpeg',
  '.json': 'application/json',
  '.mp4': 'video/mp4',
  '.vtt': 'text/vtt',
  '.webm': 'video/webm',
};

const Uploaded = Schema.Struct({ blob: Blob });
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
  return found && { cid: found.cid, manifest: manifestOf(found.value) };
});

/** The file that makes a site a demo. */
const manifestOf = (value: unknown) =>
  Option.getOrUndefined(
    Option.map(Schema.decodeUnknownOption(Site)(value), (site) => siteFiles(site).get('autocue.json')),
  );

/** Makes every change or none, so that a demo and its post come and go together. */
const write = ({ did, session }: SignedIn, doing: string, writes: ReadonlyArray<object>) =>
  call(session, Schema.Struct({}), doing, 'com.atproto.repo.applyWrites', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ repo: did, writes }),
  });
const CREATE = 'com.atproto.repo.applyWrites#create';
const DELETE = 'com.atproto.repo.applyWrites#delete';

const viewerUrl = Config.String('AUTOCUE_VIEWER_URL').pipe(
  Config.withDefault('https://autocue.dev'),
  Effect.map((url) => url.replace(/\/$/, '')),
);

const preparePost = Effect.fnUntraced(function* (manifest: Manifest, url: string, text: string | undefined) {
  const [demo] = manifest.demos;
  const video = demo.videos.find(({ src }) => src.endsWith('.mp4'))?.src;
  if (!video) {
    return yield* fail(
      'Bluesky takes MP4 videos only, and the bundle has none. Pass --unlisted to make no post.',
    );
  }
  const words = yield* postText({ title: manifest.title, description: demo.description, text, url });
  return { demo, video, words, rkey: yield* tid };
});

/** A demo without its project's code, or what says where that is and how to run it. */
const withoutSource = (demo: BundledDemo): BundledDemo => {
  const { script: _, spec: __, prompt: ___, recording, ...rest } = demo;
  const { at, autocue, app, browser, platform, viewport, theme } = recording;
  return {
    ...rest,
    recording: {
      at,
      autocue,
      browser,
      platform,
      viewport,
      theme,
      ...(app
        ? {
            app: {
              ...(app.name ? { name: app.name } : {}),
              ...(app.version ? { version: app.version } : {}),
            },
          }
        : {}),
    },
  };
};

/** Why a demo's code stays out of what is published, or undefined when anyone can read it where it comes from. */
export const whyWithheld = Effect.fnUntraced(function* (
  { recording: { commit }, script, spec }: BundledDemo,
  project: { readonly root: string; readonly open: boolean },
) {
  if (!project.open) {
    return 'private' as const;
  }
  if (!commit) {
    return 'unpushed' as const;
  }
  const checkout = { root: project.root, commit };
  const pushed =
    (yield* isPushed(checkout)) &&
    (!script || (yield* fileAt(checkout, script.path)) === script.source) &&
    (!spec || (yield* fileAt(checkout, spec.path)) !== undefined);
  return pushed ? undefined : ('unpushed' as const);
});

/** Finds whatever would stop the demo from being published, and says what would become public. `publish` then does it. */
export const preparePublish = Effect.fn('preparePublish')(
  function* (options: {
    bundle: string;
    name?: string | undefined;
    /** What the post says, in place of the demo's title and description. */
    text?: string | undefined;
    /** Publishes the page alone, with no post about it. */
    unlisted: boolean;
  }) {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const { bundle } = options;
    const viewer = yield* viewerUrl;
    const packed = yield* readJson(Manifest, path.join(bundle, 'autocue.json')).pipe(
      Effect.mapError(() => fail(`${bundle} is not a bundle. Run \`autocue pack\` first.`)),
    );
    const open = new Map(
      yield* Effect.forEach(
        new Set(packed.demos.map(({ recording }) => recording.repository)),
        (repository) => Effect.map(isPublic(repository), (open) => [repository, open] as const),
        { concurrency: 'unbounded' },
      ),
    );
    const withheld = new Map(
      yield* Effect.forEach(packed.demos, (demo) =>
        Effect.map(
          whyWithheld(demo, { root: '.', open: open.get(demo.recording.repository) ?? false }),
          (why) => [demo.id, why] as const,
        ),
      ),
    );
    const show = (demo: BundledDemo) => (withheld.get(demo.id) ? withoutSource(demo) : demo);
    const [first, ...others] = packed.demos;
    // The zip holds everything a second time.
    const { archive: _, ...rest } = packed;
    const shown: Manifest = { ...rest, demos: [show(first), ...others.map(show)] };
    const files = bundleFiles(shown);
    if (files.length + 2 > MAX_FILES) {
      return yield* fail(`the bundle has ${files.length} files, and ${MAX_FILES - 2} is the most that fit`);
    }
    const account = yield* signedIn([
      { collection: COLLECTION, action: 'create' },
      ...(options.unlisted ? [] : [{ collection: POST_COLLECTION, action: 'create' } as const]),
    ]);
    const { did, session } = account;
    const name = slug(options.name ?? packed.title);
    const address = `${viewer}/demo/${account.name}/${name}/`;
    const post = options.unlisted ? undefined : yield* preparePost(shown, address, options.text);

    const existing = yield* find(account, name);
    if (existing) {
      return yield* fail(
        existing.manifest
          ? `${address} already exists. Pass --name for another address. To replace it, run \`autocue unpublish ${name}\` first, which also deletes its post with its likes and comments.`
          : `your account has a site named ${name} that is not a demo. Pass --name to publish under another.`,
      );
    }

    const manifest: Manifest = {
      ...shown,
      ...(account.name === did ? {} : { author: account.name }),
      ...(post ? { post: `at://${did}/${POST_COLLECTION}/${post.rkey}` } : {}),
    };
    const preview = {
      account: account.name,
      url: address,
      files,
      /** Why some demo's code stays out, if it does. */
      withheld: [...withheld.values()].find((why) => why !== undefined),
      post: post && { text: post.words.text, video: post.video },
    };

    const publish = Effect.gen(function* () {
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
      const uploaded = new Map(
        yield* Effect.all(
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
        ),
      );

      const createdAt = new Date(yield* Clock.currentTimeMillis);
      const video = post && uploaded.get(post.video)?.blob;
      if (post && video?.mimeType !== 'video/mp4') {
        return yield* fail(
          "could not post to Bluesky: your account's server did not take the video as an MP4",
        );
      }
      yield* write(account, `publish ${name}`, [
        { $type: CREATE, collection: COLLECTION, rkey: name, value: makeSite(name, uploaded, createdAt) },
        ...(post && video
          ? [
              {
                $type: CREATE,
                collection: POST_COLLECTION,
                rkey: post.rkey,
                value: makePost({
                  words: post.words,
                  demo: post.demo,
                  video,
                  captions: post.demo.captions && uploaded.get(post.demo.captions.file)?.blob,
                  createdAt,
                }),
              },
            ]
          : []),
      ]);
      // Opening the page is what lists it on Explore, and whoever opens it next would do that too.
      yield* Effect.tryPromise((signal) => fetch(address, { signal })).pipe(
        Effect.timeout('10 seconds'),
        Effect.ignore,
      );
      return {
        url: address,
        uri: `at://${did}/${COLLECTION}/${name}`,
        files: uploaded.size,
        post: post && {
          url: `https://bsky.app/profile/${account.name}/post/${post.rkey}`,
          uri: manifest.post,
        },
      };
    }).pipe(
      Effect.mapError((error) =>
        error instanceof AutocueError ? error : failedTo('publish the demo')(error),
      ),
    );
    return { preview, publish };
  },
  Effect.mapError((error) => (error instanceof AutocueError ? error : failedTo('publish the demo')(error))),
);

const Records = Schema.Struct({
  records: Schema.Array(Schema.Struct({ uri: Schema.String, value: Schema.Unknown })),
});

/** The post about a demo, by its key, if it is this account's and still there. */
const findPost = Effect.fnUntraced(function* ({ did, session }: SignedIn, name: string, manifest: Blob) {
  const known = yield* call(
    session,
    Manifest,
    `read ${name}`,
    `com.atproto.sync.getBlob?${new URLSearchParams({ did, cid: manifest.ref.$link })}`,
  );
  const prefix = `at://${did}/${POST_COLLECTION}/`;
  if (!known?.post?.startsWith(prefix)) {
    return undefined;
  }
  const rkey = known.post.slice(prefix.length);
  const found = yield* call(
    session,
    Existing,
    `look for the post about ${name}`,
    `com.atproto.repo.getRecord?${new URLSearchParams({ repo: did, collection: POST_COLLECTION, rkey })}`,
  );
  return found && rkey;
});

/**
 * Finds a demo, named as in its address, and the post about it, for `unpublish` to delete. It leaves any other site in
 * the account alone.
 */
export const prepareUnpublish = Effect.fn('prepareUnpublish')(
  function* (named: string) {
    const account = yield* signedIn([{ collection: COLLECTION, action: 'delete' }]);
    const { did, session } = account;
    const viewer = yield* viewerUrl;
    const prefix = `${viewer}/demo/`;
    const [owner, name = named] = named.startsWith(prefix)
      ? named.slice(prefix.length).split('/')
      : [undefined];
    if (owner !== undefined && owner !== account.name && owner !== did) {
      return yield* fail(`${named} belongs to ${owner}, and you are signed in as ${account.name}`);
    }
    const existing = yield* find(account, name);
    if (!existing?.manifest) {
      const listed = yield* call(
        session,
        Records,
        'list your demos',
        `com.atproto.repo.listRecords?${new URLSearchParams({ repo: did, collection: COLLECTION, limit: '100' })}`,
      );
      const demos = (listed?.records ?? [])
        .filter(({ value }) => manifestOf(value))
        .map(({ uri }) => uri.split('/').at(-1));
      return yield* fail(
        `you have no demo named ${name}. ${demos.length > 0 ? `You have: ${demos.join(', ')}` : 'You have published none'}`,
      );
    }
    const post = yield* findPost(account, name, existing.manifest.blob);
    if (post) {
      yield* requirePermissions(account, [{ collection: POST_COLLECTION, action: 'delete' }]);
    }
    return {
      account: account.name,
      result: {
        name,
        url: `${viewer}/demo/${account.name}/${name}/`,
        post: post && `at://${did}/${POST_COLLECTION}/${post}`,
      },
      unpublish: write(account, `delete ${name}`, [
        { $type: DELETE, collection: COLLECTION, rkey: name },
        ...(post ? [{ $type: DELETE, collection: POST_COLLECTION, rkey: post }] : []),
      ]).pipe(
        Effect.mapError((error) =>
          error instanceof AutocueError ? error : failedTo('delete the demo')(error),
        ),
      ),
    };
  },
  Effect.mapError((error) => (error instanceof AutocueError ? error : failedTo('delete the demo')(error))),
);
