import { Effect } from 'effect';

import type { Manifest } from '../../cli/src/Manifest.ts';
import type { PageData } from './Api.ts';
import { type Publisher, unanswered } from './Atproto.ts';

/** Fills the site's page for a demo, which `docs/src/pages/demo-page.astro` makes with nothing in it. */

const TEMPLATE = '/demo-page/';

const hash = (script: string) =>
  Effect.promise(() => crypto.subtle.digest('SHA-256', new TextEncoder().encode(script))).pipe(
    Effect.map((digest) => `'sha256-${btoa(String.fromCharCode(...new Uint8Array(digest)))}'`),
  );

/** Runs the scripts of our own page and nothing else, whatever the manifest says. A sign-in is kept on this site. */
const makePolicy = Effect.fnUntraced(function* (template: string, local: boolean) {
  const scripts = template.matchAll(
    /<script(?![^>]*(?:\ssrc=|type="application\/json"))[^>]*>([\s\S]*?)<\/script>/g,
  );
  const hashes = yield* Effect.forEach(scripts, ([, script = '']) => hash(script));
  return [
    "default-src 'none'",
    // WebAssembly is for the site's search.
    `script-src 'self' 'wasm-unsafe-eval' ${[...new Set(hashes)].join(' ')}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: https://cdn.bsky.app",
    "media-src 'self' data: blob:",
    "font-src 'self' data:",
    "worker-src 'self'",
    // Signing in and liking go to the server of whoever does, which can be anywhere.
    `connect-src 'self' https:${local ? ' http:' : ''}`,
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
});

/** Kept from one request to the next, as it only changes with the Worker itself. */
let made: { html: string; policy: string } | undefined;

const template = Effect.fnUntraced(function* (assets: Fetcher, origin: string, local: boolean) {
  if (made) {
    return made;
  }
  const html = yield* Effect.tryPromise({
    try: async () => {
      const response = await assets.fetch(new Request(`${origin}${TEMPLATE}`));
      if (!response.ok) {
        throw new Error(`the page for demos answered ${response.status}`);
      }
      return response.text();
    },
    catch: unanswered,
  });
  made = { html, policy: yield* makePolicy(html, local) };
  return made;
});

/** The page's own name for the publisher. */
export const nameOf = ({ did, handle }: Publisher) => (handle === 'handle.invalid' ? did : handle);

export const demoPage = Effect.fn('demoPage')(function* (options: {
  assets: Fetcher;
  origin: string;
  /** The servers are on this computer, for a test. */
  local: boolean;
  manifest: Manifest;
  publisher: Publisher;
  name: string;
}) {
  const { assets, origin, local, manifest, publisher, name } = options;
  const { html, policy } = yield* template(assets, origin, local);
  const { archive: _, ...shown } = manifest;
  const [demo] = manifest.demos;
  const data: PageData = { manifest: shown, did: publisher.did, handle: nameOf(publisher), name };
  const url = `${origin}/demo/${data.handle}/${name}/`;
  const text: Record<string, string> = {
    description: demo.description ?? '',
    'og:description': demo.description ?? '',
    'og:title': manifest.title,
    'og:type': 'video.other',
    'og:url': url,
  };
  const rewriter = new HTMLRewriter()
    .on('title', { element: (element) => void element.setInnerContent(`${manifest.title} | Autocue`) })
    .on('link[rel="canonical"]', { element: (element) => void element.setAttribute('href', url) })
    .on('meta', {
      element: (element) => {
        const value = text[element.getAttribute('property') ?? element.getAttribute('name') ?? ''];
        if (value !== undefined) {
          element.setAttribute('content', value);
        }
      },
    })
    .on('meta[property="og:image"]', {
      element: (element) => void element.setAttribute('content', new URL(demo.poster, url).href),
    })
    .on('script#data', {
      element: (element) =>
        // The first `</script` in it would otherwise end it.
        void element.setInnerContent(JSON.stringify(data).replaceAll('<', '\\u003c'), { html: true }),
    });
  return rewriter.transform(
    new Response(html, {
      headers: {
        'cache-control': 'no-cache',
        'content-security-policy': policy,
        'content-type': 'text/html; charset=utf-8',
      },
    }),
  );
});
