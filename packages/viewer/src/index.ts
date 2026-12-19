import { Cause, Context, Effect, Schema } from 'effect';

import icon from '../../../docs/public/icon.svg';
import { bundleFiles, Manifest } from '../../cli/src/Manifest.ts';
import { renderPage } from '../../cli/src/Page.ts';
import { Site, siteFiles } from '../../cli/src/Wisp.ts';
import template from '../../player/dist/index.html';
import { findPublisher, notFound, Publisher, readSite, readText } from './Atproto.ts';
import { getBlob, remember } from './Cache.ts';

/**
 * Shows the demos people publish with `autocue publish`, at `/<handle>/<name>/`. Anyone can publish anything, so none of
 * it runs here: the page is always our own, filled from a manifest that fits the schema, and a file is served only if the
 * manifest names it, as a type that a browser does not run.
 */

type Bindings = {
  PLC_URL: string;
  BLOCKED: ReadonlyArray<string>;
  LIMITER: RateLimit;
};
class Env extends Context.Service<Env, Bindings>()('autocue/viewer/Env') {}

const GUIDE = 'https://autocue.dev/start/publish/';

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

const hash = (script: string) =>
  Effect.promise(() => crypto.subtle.digest('SHA-256', new TextEncoder().encode(script))).pipe(
    Effect.map((digest) => `'sha256-${btoa(String.fromCharCode(...new Uint8Array(digest)))}'`),
  );

/** Runs the scripts of our own page and nothing else, whatever the manifest says. */
const makePolicy = Effect.gen(function* () {
  const scripts = template.matchAll(/<script(?! type="application\/json")[^>]*>([\s\S]*?)<\/script>/g);
  const hashes = yield* Effect.forEach(scripts, ([, script = '']) => hash(script));
  return [
    "default-src 'none'",
    `script-src ${hashes.join(' ')}`,
    "style-src 'unsafe-inline'",
    "img-src 'self' data:",
    "media-src 'self' data: blob:",
    'font-src data:',
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');
});
// The text is kept, and not the work of making it: a Worker may not wait for what another request started.
let made: string | undefined;
const policy = Effect.suspend(() =>
  made === undefined
    ? Effect.tap(makePolicy, (text) =>
        Effect.sync(() => {
          made = text;
        }),
      )
    : Effect.succeed(made),
);

const PUBLISHER_SECONDS = 300;
const SITE_SECONDS = 30;

const decodeManifest = Schema.decodeUnknownEffect(Schema.fromJsonString(Manifest));

const findDemo = Effect.fn('findDemo')(function* (actor: string, name: string) {
  const env = yield* Env;
  const publisher = yield* remember(
    `publisher/${encodeURIComponent(actor)}`,
    PUBLISHER_SECONDS,
    Publisher,
    findPublisher(actor, env.PLC_URL),
  );
  if (env.BLOCKED.includes(publisher.did)) {
    return yield* notFound('this account is not shown here');
  }
  const site = yield* remember(
    `site/${publisher.did}/${encodeURIComponent(name)}`,
    SITE_SECONDS,
    Site,
    readSite(publisher, name),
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
  return { publisher, files, manifest };
});

const message = (status: number, text: string) =>
  new Response(
    `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Autocue</title><style>:root{color-scheme:light dark}body{font:1.1rem/1.5 system-ui;display:grid;place-items:center;min-height:90vh;margin:0 1.5rem}</style><main><p>${text}</p><p><a href="https://autocue.dev">What is Autocue?</a></p></main>`,
    {
      status,
      headers: {
        ...COMMON,
        'content-type': 'text/html; charset=utf-8',
        'content-security-policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'",
      },
    },
  );

const show = Effect.fn('show')(function* (request: Request) {
  const url = new URL(request.url);
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('only GET and HEAD', { status: 405, headers: { allow: 'GET, HEAD' } });
  }
  if (url.pathname === '/') {
    return Response.redirect(GUIDE, 302);
  }
  // Demo pages hold the icon, but Safari only takes one from an address, and other pages here have none.
  if (url.pathname === '/favicon.ico') {
    return new Response(icon, {
      headers: { ...COMMON, 'cache-control': 'public, max-age=86400', 'content-type': 'image/svg+xml' },
    });
  }
  const [actor = '', name = '', ...rest] = yield* Effect.try({
    try: () => decodeURIComponent(url.pathname.slice(1)).split('/'),
    catch: () => notFound('the address is not one that a browser makes'),
  });
  if (!actor || !name) {
    return yield* notFound('there is no demo at this address');
  }
  if (rest.length === 0) {
    return Response.redirect(`${url.origin}/${encodeURIComponent(actor)}/${encodeURIComponent(name)}/`, 301);
  }
  const { publisher, files, manifest } = yield* findDemo(actor.toLowerCase(), name);
  const file = rest.join('/');
  if (file === '') {
    const address = `${url.origin}/${publisher.did === actor ? actor : publisher.handle}/${name}/`;
    const { archive: _, ...shown } = manifest;
    const page = renderPage(
      template,
      { ...shown, publisher: publisher.handle === 'handle.invalid' ? publisher.did : publisher.handle },
      { url: address, image: new URL(manifest.demos[0].poster, address).href },
    );
    return new Response(page, {
      headers: {
        ...COMMON,
        'cache-control': 'no-cache',
        'content-security-policy': yield* policy,
        'content-type': 'text/html; charset=utf-8',
      },
    });
  }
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
  // The address stays the same when a demo is published again.
  headers.set('cache-control', 'public, max-age=60');
  headers.set('content-security-policy', "default-src 'none'; sandbox");
  headers.set('content-type', typeOf(file));
  return new Response(found.body, { status: found.status, headers });
});

const escapeText = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');

const handle = Effect.fn('handle')(
  function* (request: Request) {
    const { LIMITER } = yield* Env;
    const key = request.headers.get('cf-connecting-ip') ?? '';
    const { success } = yield* Effect.promise(() => LIMITER.limit({ key }));
    return success ? yield* show(request) : message(429, 'Too many requests. Try again in a minute.');
  },
  Effect.catchTag('NotFound', (error) =>
    Effect.succeed(message(404, `Nothing to show: ${escapeText(error.message)}.`)),
  ),
  Effect.catchCause((cause) =>
    Effect.logError(Cause.pretty(cause)).pipe(
      Effect.as(message(502, 'The server that keeps this demo did not answer. Try again in a moment.')),
    ),
  ),
);

export default {
  fetch: (request, env) => handle(request).pipe(Effect.provideService(Env, env), Effect.runPromise),
} satisfies ExportedHandler<Bindings>;
