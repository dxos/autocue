import {
  CompositeDidDocumentResolver,
  CompositeHandleResolver,
  DohJsonHandleResolver,
  LocalActorResolver,
  PlcDidDocumentResolver,
  WebDidDocumentResolver,
  WellKnownHandleResolver,
  XrpcHandleResolver,
} from '@atcute/identity-resolver';
import { isActorIdentifier } from '@atcute/lexicons/syntax';
import { Effect, Schema, Stream } from 'effect';

import { type Blob, COLLECTION, Site } from '../../cli/src/Wisp.ts';

/** Reads public records and files from the server of whoever published them. */

/** There is nothing to show, and why. `gone` is for a demo that its account does not have. */
export class NotFound extends Schema.TaggedError<NotFound>()('NotFound', {
  message: Schema.String,
  gone: Schema.optionalKey(Schema.Boolean),
}) {}
/** The server that keeps a demo did not give it. */
export class Unanswered extends Schema.TaggedError<Unanswered>()('Unanswered', { message: Schema.String }) {}

export const notFound = (message: string) => new NotFound({ message });
export const unanswered = (cause: unknown) =>
  new Unanswered({ message: cause instanceof Error ? cause.message : String(cause) });

export const Publisher = Schema.Struct({ did: Schema.String, handle: Schema.String, pds: Schema.String });
export type Publisher = typeof Publisher.Type;

const TIMEOUT = '10 seconds';
const MAX_JSON = 4_000_000;

/** `fetch` itself rather than Effect's client: the runtime can then pass a video on without this Worker touching it. */
export const get = (url: string) =>
  Effect.tryPromise({ try: (signal) => fetch(url, { signal }), catch: unanswered }).pipe(
    Effect.timeoutOrElse({
      duration: TIMEOUT,
      orElse: () => Effect.fail(unanswered(`${new URL(url).origin} did not answer`)),
    }),
  );

/** Reads a whole reply, unless it is longer than any that autocue writes. */
export const readText = Effect.fnUntraced(function* ({ body }: Response) {
  if (!body) {
    return '';
  }
  let size = 0;
  return yield* Stream.fromReadableStream<Uint8Array, Unanswered>({
    evaluate: () => body,
    onError: unanswered,
  }).pipe(
    Stream.tap((chunk) => {
      size += chunk.byteLength;
      return size > MAX_JSON ? Effect.fail(notFound('it is too large')) : Effect.void;
    }),
    Stream.decodeText,
    Stream.mkString,
    Effect.timeoutOrElse({
      duration: TIMEOUT,
      orElse: () => Effect.fail(unanswered('the reply took too long')),
    }),
  );
});

/** Finds the account by handle or DID, and checks that each names the other. */
export const findPublisher = Effect.fn('findPublisher')(function* (
  actor: string,
  { plcUrl, appViewUrl }: { plcUrl: string; appViewUrl: string },
) {
  if (!isActorIdentifier(actor)) {
    return yield* notFound(`${actor} is not a handle`);
  }
  const direct = new CompositeHandleResolver({
    methods: {
      dns: new DohJsonHandleResolver({ dohUrl: 'https://cloudflare-dns.com/dns-query' }),
      http: new WellKnownHandleResolver(),
    },
  });
  const bluesky = new XrpcHandleResolver({ serviceUrl: appViewUrl });
  const resolver = new LocalActorResolver({
    // Bluesky may know a handle whose own site does not answer just now.
    handleResolver: {
      resolve: (handle, options) =>
        direct.resolve(handle, options).catch(() => bluesky.resolve(handle, options)),
    },
    didDocumentResolver: new CompositeDidDocumentResolver({
      methods: { plc: new PlcDidDocumentResolver({ apiUrl: plcUrl }), web: new WebDidDocumentResolver() },
    }),
  });
  const { did, handle, pds } = yield* Effect.tryPromise((signal) => resolver.resolve(actor, { signal })).pipe(
    Effect.timeout(TIMEOUT),
    Effect.mapError(() => notFound(`there is no account ${actor}`)),
  );
  const { protocol, origin } = new URL(pds);
  // Only a directory on this computer, in a test, may point at a server without TLS.
  if (protocol !== 'https:' && !plcUrl.startsWith('http://')) {
    return yield* notFound(`the server of ${actor} is not secure`);
  }
  const publisher: Publisher = { did, handle, pds: origin };
  return publisher;
});

/** A record as JSON, or undefined if the account does not have it. */
const readRecord = Effect.fn('readRecord')(function* (
  { did, pds }: Publisher,
  collection: string,
  rkey: string,
) {
  const query = new URLSearchParams({ repo: did, collection, rkey });
  const response = yield* get(`${pds}/xrpc/com.atproto.repo.getRecord?${query}`);
  // A server answers 400 for a record that is not there.
  if (response.status === 400 || response.status === 404) {
    return undefined;
  }
  return response.ok ? yield* readText(response) : yield* unanswered(`${pds} answered ${response.status}`);
});

const SiteRecord = Schema.fromJsonString(Schema.Struct({ value: Site }));

export const readSite = Effect.fn('readSite')(function* (publisher: Publisher, name: string) {
  const record = yield* readRecord(publisher, COLLECTION, name);
  if (record === undefined) {
    return yield* new NotFound({ message: `there is no demo named ${name}`, gone: true });
  }
  const { value } = yield* Schema.decodeUnknownEffect(SiteRecord)(record).pipe(
    Effect.mapError(() => notFound(`${name} is not a demo`)),
  );
  return value;
});

const PostRecord = Schema.fromJsonString(
  Schema.Struct({ value: Schema.Struct({ createdAt: Schema.String }) }),
);

/** When its author says a post was made, or undefined if they deleted it. */
export const readPostDate = Effect.fn('readPostDate')(function* (publisher: Publisher, rkey: string) {
  const record = yield* readRecord(publisher, 'app.bsky.feed.post', rkey);
  if (record === undefined) {
    return undefined;
  }
  const { value } = yield* Schema.decodeUnknownEffect(PostRecord)(record).pipe(Effect.mapError(unanswered));
  return Date.parse(value.createdAt);
});

export const readBlob = Effect.fn('readBlob')(function* ({ did, pds }: Publisher, { ref }: Blob) {
  const query = new URLSearchParams({ did, cid: ref.$link });
  const response = yield* get(`${pds}/xrpc/com.atproto.sync.getBlob?${query}`);
  return response.ok ? response : yield* unanswered(`${pds} answered ${response.status} for a file`);
});
