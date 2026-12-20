import { isTid } from '@atcute/lexicons/syntax';
import { Cause, Clock, Context, Effect, Schema } from 'effect';

import { bundleFiles, Manifest } from '../../cli/src/Manifest.ts';
import { Site, siteFiles } from '../../cli/src/Wisp.ts';
import { Author, SORTS, Thread } from './Api.ts';
import { findAccounts, getThread, isPostHidden } from './AppView.ts';
import {
  findPublisher,
  notFound,
  Publisher,
  readPostDate,
  readSite,
  readText,
  unanswered,
} from './Atproto.ts';
import { getBlob, remember } from './Cache.ts';
import { Explore } from './Explore.ts';
import { demoPage, nameOf } from './Page.ts';
import { staticFile } from './Static.ts';

export { Explore };

/**
 * Serves autocue.dev. Its docs and other pages are static, and this adds the demos people publish with `autocue publish`,
 * at `/demo/<handle>/<name>/`. Anyone can publish anything, and visitors sign in on this site, so none of it runs here: the
 * page is always our own, filled from a manifest that fits the schema, and a file is served only if the manifest names
 * it, as a type that a browser does not run.
 */

type Bindings = {
  PLC_URL: string;
  APPVIEW_URL: string;
  BLOCKED: ReadonlyArray<string>;
  LIMITER: RateLimit;
  ASSETS: Fetcher;
  EXPLORE: DurableObjectNamespace<Explore>;
};
class Env extends Context.Service<Env, Bindings>()('autocue/viewer/Env') {}
class Execution extends Context.Service<Execution, ExecutionContext>()('autocue/viewer/Execution') {}

const TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  mp4: 'video/mp4',
  vtt: 'text/vtt; charset=utf-8',
  webm: 'video/webm',
};
const typeOf = (file: string) => TYPES[file.slice(file.lastIndexOf('.') + 1)] ?? 'text/plain; charset=utf-8';

const COMMON = {
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-content-type-options': 'nosniff',
  // What people publish here is theirs, and should not speak for autocue.dev in a search.
  'x-robots-tag': 'noindex',
};

const PUBLISHER_SECONDS = 300;
const SITE_SECONDS = 30;
const THREAD_SECONDS = 20;
const ACCOUNTS_SECONDS = 300;
const HIDDEN_SECONDS = 20;
const LISTING_SECONDS = 30;

const explore = Effect.map(Env, ({ EXPLORE }) => EXPLORE.get(EXPLORE.idFromName('explore')));

/** Goes on after the answer is sent, which it must not hold up or spoil. */
const later = <R>(effect: Effect.Effect<unknown, unknown, R>) =>
  Effect.gen(function* () {
    const execution = yield* Execution;
    const context = yield* Effect.context<R>();
    execution.waitUntil(
      effect.pipe(
        Effect.catchCause((cause) => Effect.logError(Cause.pretty(cause))),
        Effect.runPromiseWith(context),
      ),
    );
  });

const decodeManifest = Schema.decodeUnknownEffect(Schema.fromJsonString(Manifest));

const lookUp = Effect.fnUntraced(function* (actor: string) {
  const env = yield* Env;
  const publisher = yield* remember(
    `publisher/${encodeURIComponent(actor)}`,
    PUBLISHER_SECONDS,
    Publisher,
    findPublisher(actor, { plcUrl: env.PLC_URL, appViewUrl: env.APPVIEW_URL }),
  );
  return env.BLOCKED.includes(publisher.did) ? yield* notFound('this account is not shown here') : publisher;
});

const HOUR = 3_600_000;

/**
 * Whether Bluesky's moderators hid a demo's post or took it down. Bluesky has neither a post that was taken down nor one
 * that was deleted, but the author's own server still has the first. It may also not have seen a new post yet.
 */
const isModerated = Effect.fn('isModerated')(function* (publisher: Publisher, post: string) {
  const { APPVIEW_URL } = yield* Env;
  const rkey = post.slice(post.lastIndexOf('/') + 1);
  const ask = Effect.gen(function* () {
    const hidden = yield* isPostHidden(APPVIEW_URL, post);
    if (hidden !== undefined) {
      return hidden;
    }
    const at = yield* readPostDate(publisher, rkey);
    return at !== undefined && Math.abs((yield* Clock.currentTimeMillis) - at) > HOUR;
  });
  return yield* remember(
    `hidden/${publisher.did}/${encodeURIComponent(rkey)}`,
    HIDDEN_SECONDS,
    Schema.Boolean,
    // A demo can be watched while Bluesky is down.
    ask.pipe(
      Effect.timeout('3 seconds'),
      Effect.catch(() => Effect.succeed(false)),
    ),
  );
});

const ANY_DEMO = 'https://autocue.dev/demo/account/name/';
/** Whether a path in a manifest stays within the demo. The page plays and downloads whatever is there. */
const isWithin = (file: string) =>
  URL.canParse(file, ANY_DEMO) && new URL(file, ANY_DEMO).href.startsWith(ANY_DEMO);

const findDemo = Effect.fn('findDemo')(function* (actor: string, name: string) {
  const publisher = yield* lookUp(actor);
  const site = yield* remember(
    `site/${publisher.did}/${encodeURIComponent(name)}`,
    SITE_SECONDS,
    Site,
    readSite(publisher, name),
  ).pipe(
    Effect.tapError((error) =>
      error._tag === 'NotFound' && error.gone
        ? later(
            Effect.flatMap(explore, (listed) => Effect.tryPromise(() => listed.remove(publisher.did, name))),
          )
        : Effect.void,
    ),
  );
  const files = siteFiles(site);
  const entry = files.get('autocue.json');
  if (!entry) {
    return yield* notFound(`${name} is not a demo`);
  }
  const manifest = yield* decodeManifest(yield* readText(yield* getBlob(publisher, entry.blob))).pipe(
    Effect.catchTag('SchemaError', () =>
      Effect.fail(notFound(`${name} is not a demo that this site can read`)),
    ),
  );
  if (!bundleFiles(manifest).every(isWithin)) {
    return yield* notFound(`${name} has files from somewhere else`);
  }
  // Only the publisher's own post, as anyone can name any. Bluesky refuses a whole list of posts for one that cannot be.
  const prefix = `at://${publisher.did}/app.bsky.feed.post/`;
  const post =
    manifest.post?.startsWith(prefix) && isTid(manifest.post.slice(prefix.length))
      ? manifest.post
      : undefined;
  if (post && (yield* isModerated(publisher, post))) {
    return yield* notFound('the post of this demo is hidden on Bluesky');
  }
  return { publisher, files, manifest, post };
});

const escapeText = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');

const message = (status: number, text: string) =>
  new Response(
    `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Autocue</title><link rel="icon" href="/icon.svg"><style>:root{color-scheme:light dark}body{font:1.1rem/1.5 system-ui;display:grid;place-items:center;min-height:90vh;margin:0 1.5rem}</style><main><p>${escapeText(text)}</p><p><a href="/explore/">See other demos</a></p></main>`,
    {
      status,
      headers: {
        ...COMMON,
        'content-type': 'text/html; charset=utf-8',
        'content-security-policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'",
      },
    },
  );

const json = (value: unknown, seconds: number) =>
  Response.json(value, { headers: { ...COMMON, 'cache-control': `public, max-age=${seconds}` } });

const showPage = Effect.fn('showPage')(function* (url: URL, actor: string, name: string) {
  const { ASSETS, PLC_URL } = yield* Env;
  const { publisher, manifest, post } = yield* findDemo(actor, name);
  const [demo] = manifest.demos;
  const video = demo.videos.find(({ src }) => src.endsWith('.mp4'))?.src;
  if (post && video) {
    const found = {
      did: publisher.did,
      name,
      post,
      handle: nameOf(publisher),
      title: manifest.title,
      seconds: demo.seconds,
      poster: demo.poster,
      video,
    };
    yield* later(Effect.flatMap(explore, (listed) => Effect.tryPromise(() => listed.add(found))));
  }
  const response = yield* demoPage({
    assets: ASSETS,
    origin: url.origin,
    local: PLC_URL.startsWith('http://'),
    manifest,
    publisher,
    name,
  });
  for (const [key, value] of Object.entries(COMMON)) {
    response.headers.set(key, value);
  }
  return response;
});

const showFile = Effect.fn('showFile')(function* (
  request: Request,
  actor: string,
  name: string,
  file: string,
) {
  const { publisher, files, manifest } = yield* findDemo(actor, name);
  const node = bundleFiles(manifest).includes(file) ? files.get(file) : undefined;
  if (!node) {
    return yield* notFound('there is no such file in this demo');
  }
  const found = yield* getBlob(publisher, node.blob, request.headers);
  const headers = new Headers(found.headers);
  for (const [key, value] of Object.entries(COMMON)) {
    headers.set(key, value);
  }
  headers.set('accept-ranges', 'bytes');
  // The address is free again once a demo is deleted.
  headers.set('cache-control', 'public, max-age=60');
  headers.set('content-security-policy', "default-src 'none'; sandbox");
  headers.set('content-type', typeOf(file));
  return new Response(found.body, { status: found.status, headers });
});

const listDemos = Effect.fn('listDemos')(function* (query: URLSearchParams) {
  const { BLOCKED } = yield* Env;
  const sort = SORTS.find((each) => each === query.get('sort')) ?? 'popular';
  const from = Math.min(10_000, Math.max(0, Math.trunc(Number(query.get('from')) || 0)));
  const search = (query.get('q') ?? '').trim().slice(0, 100);
  const listed = yield* explore;
  const { demos, next } = yield* Effect.tryPromise({
    try: async () => listed.list(sort, search, from),
    catch: unanswered,
  });
  return json({ demos: demos.filter(({ did }) => !BLOCKED.includes(did)), next }, LISTING_SECONDS);
});

/** Suggests accounts to sign in with. It asks from here, so Bluesky is not told who is about to. */
const suggestAccounts = Effect.fn('suggestAccounts')(function* (query: string) {
  const { APPVIEW_URL, BLOCKED } = yield* Env;
  const asked = query.trim().toLowerCase().slice(0, 64);
  const accounts = yield* remember(
    `accounts/${encodeURIComponent(asked)}`,
    ACCOUNTS_SECONDS,
    Schema.Array(Author),
    asked ? findAccounts(APPVIEW_URL, asked) : Effect.succeed([]),
  );
  return json(
    accounts.filter(({ did }) => !BLOCKED.includes(did)),
    ACCOUNTS_SECONDS,
  );
});

const showComments = Effect.fn('showComments')(function* (actor: string, name: string) {
  const { APPVIEW_URL } = yield* Env;
  const { publisher, post } = yield* findDemo(actor, name);
  if (!post) {
    return json({}, THREAD_SECONDS);
  }
  const thread = yield* remember(
    `thread/${publisher.did}/${post.split('/').at(-1)}`,
    THREAD_SECONDS,
    Schema.Struct({ thread: Schema.optionalKey(Thread) }),
    Effect.map(getThread(APPVIEW_URL, post), (thread) => (thread ? { thread } : {})),
  );
  return json(thread, 0);
});

const answer = Effect.fn('answer')(function* (request: Request) {
  const { ASSETS, PLC_URL } = yield* Env;
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('only GET and HEAD', { status: 405, headers: { allow: 'GET, HEAD' } });
  }
  const url = new URL(request.url);
  const path = yield* Effect.try({
    try: () => decodeURIComponent(url.pathname.slice(1)).split('/'),
    catch: () => notFound('the address is not one that a browser makes'),
  });
  const [first = '', second = '', name = '', ...rest] = path;
  if (first === 'api') {
    switch (second) {
      case 'explore':
        return yield* listDemos(url.searchParams);
      case 'accounts':
        return yield* suggestAccounts(url.searchParams.get('q') ?? '');
      case 'comments':
        return yield* showComments(name, rest[0] ?? '');
      // For a sign-in on this computer, whose accounts are in a directory on this computer too.
      case 'plc':
        return new Response(PLC_URL, { headers: COMMON });
    }
  }
  // Signing in with a handle asks this site for the account, rather than tell someone else who is signing in.
  if (url.pathname === '/xrpc/com.atproto.identity.resolveHandle') {
    const { did } = yield* lookUp(url.searchParams.get('handle')?.toLowerCase() ?? '');
    return json({ did }, 0);
  }
  // Every handle has a dot and every DID a colon, which no folder of the site's own does.
  if (first !== 'demo' || !/[.:]/.test(second) || !name) {
    // The page that demos are put into is not one to open by itself.
    const asked = url.pathname.startsWith('/demo-page') ? new Request(new URL('/nothing', url)) : request;
    return yield* staticFile(ASSETS, asked);
  }
  if (rest.length === 0) {
    return Response.redirect(`${url.origin}${url.pathname}/`, 301);
  }
  const actor = second.toLowerCase();
  const file = rest.join('/');
  return yield* file === '' ? showPage(url, actor, name) : showFile(request, actor, name, file);
});

const handle = Effect.fn('handle')(
  function* (request: Request) {
    const { LIMITER } = yield* Env;
    const key = request.headers.get('cf-connecting-ip') ?? '';
    const { success } = yield* Effect.promise(() => LIMITER.limit({ key }));
    return success ? yield* answer(request) : message(429, 'Too many requests. Try again in a minute.');
  },
  Effect.catchTag('NotFound', (error) => Effect.succeed(message(404, `Nothing to show: ${error.message}.`))),
  Effect.catchCause((cause) =>
    Effect.logError(Cause.pretty(cause)).pipe(
      Effect.as(message(502, 'The server that keeps this did not answer. Try again in a moment.')),
    ),
  ),
);

export default {
  fetch: (request, env, execution) =>
    handle(request).pipe(
      Effect.provideService(Env, env),
      Effect.provideService(Execution, execution),
      Effect.runPromise,
    ),
} satisfies ExportedHandler<Bindings>;
