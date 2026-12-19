import { Schema } from 'effect';

import { bundleFiles, Manifest } from '../../cli/src/Manifest.ts';
import { renderPage } from '../../cli/src/Page.ts';
import { type Blob, Site, siteFiles } from '../../cli/src/Wisp.ts';
import template from '../../player/dist/index.html';
import { findPublisher, NotFound, type Publisher, readBlob, readSite, readText } from './Atproto.ts';

/**
 * Shows the demos people publish with `autocue publish`, at `/<handle>/<name>/`. Anyone can publish anything, so none of
 * it runs here: the page is always our own, filled from a manifest that fits the schema, and a file is served only if the
 * manifest names it, as a type that a browser does not run.
 */

type Env = {
  PLC_URL: string;
  BLOCKED: ReadonlyArray<string>;
  LIMITER: RateLimit;
};

const GUIDE = 'https://autocue.dev/guides/sharing/#publish-it';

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

/** Runs the scripts of our own page and nothing else, whatever the manifest says. */
const makePolicy = async () => {
  const hash = async (script: string) => {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(script));
    return `'sha256-${btoa(String.fromCharCode(...new Uint8Array(digest)))}'`;
  };
  const scripts = [...template.matchAll(/<script(?! type="application\/json")[^>]*>([\s\S]*?)<\/script>/g)];
  const hashes = await Promise.all(scripts.map(([, script = '']) => hash(script)));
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
};
// Made once, on the first request, as a Worker may not hash before one.
let policy: Promise<string> | undefined;

/** Where the cache keeps things. Cloudflare asks for a host of one's own, and nothing is published under this path. */
const CACHE = 'https://demos.autocue.dev/.cache';

/** Keeps the answer to a question for a while, so that a page and its files ask it once. */
const remember = async <T>(
  key: string,
  seconds: number,
  ask: () => Promise<T>,
  parse: (json: string) => T,
) => {
  const address = `${CACHE}/${key}`;
  const kept = await caches.default.match(address);
  if (kept) {
    return parse(await kept.text());
  }
  const answer = await ask();
  await caches.default.put(
    address,
    new Response(JSON.stringify(answer), { headers: { 'cache-control': `public, max-age=${seconds}` } }),
  );
  return answer;
};

const decodeSite = Schema.decodeUnknownSync(Schema.fromJsonString(Site));
const decodeManifest = Schema.decodeUnknownSync(Schema.fromJsonString(Manifest));

const PUBLISHER_SECONDS = 300;
const SITE_SECONDS = 30;

const findDemo = async (actor: string, name: string, env: Env) => {
  const publisher = await remember<Publisher>(
    `publisher/${encodeURIComponent(actor)}`,
    PUBLISHER_SECONDS,
    () => findPublisher(actor, env.PLC_URL),
    JSON.parse,
  );
  if (env.BLOCKED.includes(publisher.did)) {
    throw new NotFound('this account is not shown here');
  }
  const site = await remember(
    `site/${publisher.did}/${encodeURIComponent(name)}`,
    SITE_SECONDS,
    () => readSite(publisher, name),
    decodeSite,
  );
  const files = siteFiles(site);
  const entry = files.get('autocue.json');
  if (!entry) {
    throw new NotFound(`${name} is not a demo`);
  }
  const text = await readText(await getBlob(publisher, entry.blob, new Headers()));
  try {
    return { publisher, files, manifest: decodeManifest(text) };
  } catch {
    throw new NotFound(`${name} is not a demo that this site can read`);
  }
};

/** A published file, or the part of it that `headers` ask for. Safari plays a video only from a server that has parts. */
const getBlob = async (publisher: Publisher, blob: Blob, headers: Headers): Promise<Response> => {
  // By account as well: the bytes are what that account's server says they are.
  const address = `${CACHE}/blob/${publisher.did}/${blob.ref.$link}`;
  const wanted = new Headers();
  for (const name of ['if-none-match', 'range']) {
    const value = headers.get(name);
    if (value) {
      wanted.set(name, value);
    }
  }
  const find = () => caches.default.match(new Request(address, { headers: wanted }));
  const fetched = async () => {
    const { body } = await readBlob(publisher, blob);
    // The cache can give parts only of a file whose length it knows.
    const { readable, writable } = new FixedLengthStream(blob.size);
    // A failure reaches whoever reads the other end.
    (body ? body.pipeTo(writable) : writable.close()).catch(() => {});
    return new Response(readable, {
      headers: {
        'cache-control': 'public, max-age=31536000, immutable',
        'content-length': String(blob.size),
        etag: `"${blob.ref.$link}"`,
      },
    });
  };
  const kept = await find();
  if (kept) {
    return kept;
  }
  await caches.default.put(address, await fetched());
  return (await find()) ?? fetched();
};

const message = (status: number, text: string) =>
  new Response(
    `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Autocue</title><style>:root{color-scheme:light dark}body{font:1.1rem/1.5 system-ui;display:grid;place-items:center;min-height:90vh;margin:0 1.5rem}</style><main><p>${text}</p><p><a href="https://autocue.dev">What is Autocue?</a></p></main>`,
    {
      status,
      headers: {
        ...COMMON,
        'content-type': 'text/html; charset=utf-8',
        'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'",
      },
    },
  );

const show = async (request: Request, env: Env): Promise<Response> => {
  const url = new URL(request.url);
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('only GET and HEAD', { status: 405, headers: { allow: 'GET, HEAD' } });
  }
  if (url.pathname === '/') {
    return Response.redirect(GUIDE, 302);
  }
  const [actor = '', name = '', ...rest] = decodeURIComponent(url.pathname.slice(1)).split('/');
  if (!actor || !name) {
    throw new NotFound('there is no demo at this address');
  }
  if (rest.length === 0) {
    return Response.redirect(`${url.origin}/${encodeURIComponent(actor)}/${encodeURIComponent(name)}/`, 301);
  }
  const { publisher, files, manifest } = await findDemo(actor.toLowerCase(), name, env);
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
        'content-security-policy': await (policy ??= makePolicy()),
        'content-type': 'text/html; charset=utf-8',
      },
    });
  }
  const node = bundleFiles(manifest).includes(file) ? files.get(file) : undefined;
  if (!node) {
    throw new NotFound('there is no such file in this demo');
  }
  const found = await getBlob(publisher, node.blob, request.headers);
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
};

const escapeText = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');

export default {
  fetch: async (request, env) => {
    const { success } = await env.LIMITER.limit({ key: request.headers.get('cf-connecting-ip') ?? '' });
    if (!success) {
      return message(429, 'Too many requests. Try again in a minute.');
    }
    try {
      return await show(request, env);
    } catch (error) {
      if (error instanceof NotFound || error instanceof URIError) {
        return message(404, `Nothing to show: ${escapeText(error.message)}.`);
      }
      console.error(error);
      return message(502, 'The server that keeps this demo did not answer. Try again in a moment.');
    }
  },
} satisfies ExportedHandler<Env>;
