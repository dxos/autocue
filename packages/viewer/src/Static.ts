import { Effect } from 'effect';

import { unanswered } from './Atproto.ts';

/**
 * A static file, or the part of it that was asked for. Cloudflare gives them only in whole, and Safari plays a video only
 * from a server that has parts.
 */
export const staticFile = Effect.fn('staticFile')(function* (assets: Fetcher, request: Request) {
  const get = (request: Request) =>
    Effect.tryPromise({ try: () => assets.fetch(request), catch: unanswered });
  const response = yield* get(request);
  if (response.status === 404) {
    const { body, headers } = yield* get(new Request(new URL('/404', request.url)));
    return new Response(body, { status: 404, headers });
  }
  const [, from = '', to = ''] = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range') ?? '') ?? [];
  if (response.status !== 200 || (!from && !to)) {
    return response;
  }
  const bytes = yield* Effect.tryPromise({ try: () => response.arrayBuffer(), catch: unanswered });
  const size = bytes.byteLength;
  // `bytes=-100` is the last hundred.
  const start = from ? Number(from) : Math.max(0, size - Number(to));
  const end = from && to ? Math.min(Number(to), size - 1) : size - 1;
  const headers = new Headers(response.headers);
  if (start > end) {
    headers.set('content-range', `bytes */${size}`);
    return new Response(null, { status: 416, headers });
  }
  headers.set('content-range', `bytes ${start}-${end}/${size}`);
  headers.set('content-length', String(end - start + 1));
  return new Response(bytes.slice(start, end + 1), { status: 206, headers });
});
