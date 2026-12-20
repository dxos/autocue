import { Effect } from 'effect';

import type { Manifest } from '../../cli/src/Manifest.ts';
import type { PageData } from './Api.ts';
import { type Publisher, unanswered } from './Atproto.ts';

/** Fills the site's page for a demo, which `docs/src/pages/demo-page.astro` makes with nothing in it. */

const TEMPLATE = '/demo-page/';

/** Kept from one request to the next, as it only changes with the Worker itself. */
let made: { html: string; policy: string } | undefined;

const template = Effect.fnUntraced(function* (assets: Fetcher, origin: string) {
  if (made) {
    return made;
  }
  made = yield* Effect.tryPromise({
    try: async () => {
      const response = await assets.fetch(new Request(`${origin}${TEMPLATE}`));
      // Made by the build, for every page. With a manifest in it, this page must never go without.
      const policy = response.headers.get('content-security-policy');
      if (!response.ok || !policy) {
        throw new Error(`the page for demos answered ${response.status} with ${policy ? 'a' : 'no'} policy`);
      }
      return { html: await response.text(), policy };
    },
    catch: unanswered,
  });
  return made;
});

/** The page's own name for the publisher. */
export const nameOf = ({ did, handle }: Publisher) => (handle === 'handle.invalid' ? did : handle);

export const demoPage = Effect.fn('demoPage')(function* (options: {
  assets: Fetcher;
  origin: string;
  manifest: Manifest;
  publisher: Publisher;
  name: string;
}) {
  const { assets, origin, manifest, publisher, name } = options;
  const { html, policy } = yield* template(assets, origin);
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
