import { Effect, Option, Schema } from 'effect';

import { type Blob } from '../../cli/src/Wisp.ts';
import { type Publisher, readBlob, unanswered } from './Atproto.ts';

/** Cloudflare asks for a host of one's own here, and nothing is published under this path. */
const CACHE = 'https://demo.autocue.dev/.cache';

const find = (address: string, headers?: Headers) =>
  Effect.tryPromise({
    try: () => caches.default.match(new Request(address, headers ? { headers } : {})),
    catch: unanswered,
  });
const keep = (address: string, response: Response) =>
  Effect.tryPromise({ try: () => caches.default.put(address, response), catch: unanswered });

/** Keeps the answer to a question for a while, so that a page and its files ask it once. */
export const remember = Effect.fn('remember')(function* <S extends Schema.ConstraintDecoder<unknown>, E, R>(
  key: string,
  seconds: number,
  schema: S,
  ask: Effect.Effect<S['Type'], E, R>,
) {
  const address = `${CACHE}/${key}`;
  const kept = yield* find(address);
  if (kept) {
    const text = yield* Effect.tryPromise({ try: () => kept.text(), catch: unanswered });
    const known = Schema.decodeUnknownOption(Schema.fromJsonString(schema))(text);
    if (Option.isSome(known)) {
      return known.value;
    }
  }
  const answer = yield* ask;
  const headers = { 'cache-control': `public, max-age=${seconds}` };
  yield* keep(address, new Response(JSON.stringify(answer), { headers }));
  return answer;
});

/** A published file, or the part of it that `headers` ask for. Safari plays a video only from a server that has parts. */
export const getBlob = Effect.fn('getBlob')(function* (publisher: Publisher, blob: Blob, headers?: Headers) {
  // By account as well: the bytes are what that account's server says they are.
  const address = `${CACHE}/blob/${publisher.did}/${blob.ref.$link}`;
  const wanted = new Headers();
  for (const name of ['if-none-match', 'range']) {
    const value = headers?.get(name);
    if (value) {
      wanted.set(name, value);
    }
  }
  const fetched = Effect.map(readBlob(publisher, blob), ({ body }) => {
    // The cache can give parts only of a file whose length it knows.
    const { readable, writable } = new FixedLengthStream(blob.size);
    // Goes on after this has answered. A failure reaches whoever reads the other end.
    (body ? body.pipeTo(writable) : writable.close()).catch(() => {});
    return new Response(readable, {
      headers: {
        'cache-control': 'public, max-age=31536000, immutable',
        'content-length': String(blob.size),
        etag: `"${blob.ref.$link}"`,
      },
    });
  });
  const kept = yield* find(address, wanted);
  if (kept) {
    return kept;
  }
  yield* keep(address, yield* fetched);
  return (yield* find(address, wanted)) ?? (yield* fetched);
});
