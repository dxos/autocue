import type { BrowserOAuthClient, OAuthSession } from '@atproto/oauth-client-browser';
import { Clock, Effect, Option, Schema, Semaphore } from 'effect';
import { useSyncExternalStore } from 'react';

import { APP_VIEW, CALLBACK, SCOPE, siteMetadata } from './metadata.ts';

/**
 * Who is signed in on autocue.dev, over OAuth, with any Atmosphere account. The password goes to their server's own page,
 * and what it grants stays in this browser: likes and comments go from here to that server, and never through ours.
 */

/** The sign-in has ended, or never was. */
export class SignedOut extends Schema.TaggedError<SignedOut>()('SignedOut', {}) {}
/** A server did not do what was asked, and why. */
export class Refused extends Schema.TaggedError<Refused>()('Refused', { message: Schema.String }) {}

const refused = (cause: unknown) =>
  new Refused({ message: cause instanceof Error ? cause.message : String(cause) });
const attempt = <A>(run: (signal: AbortSignal) => Promise<A>) =>
  Effect.tryPromise({ try: run, catch: refused });

const Viewer = Schema.Struct({
  did: Schema.String,
  handle: Schema.String,
  name: Schema.optionalKey(Schema.String),
  avatar: Schema.optionalKey(Schema.String),
});
export type Viewer = typeof Viewer.Type;

const KEY = 'autocue:viewer';
const readViewer = Effect.try({ try: () => localStorage.getItem(KEY), catch: refused }).pipe(
  Effect.flatMap(Schema.decodeUnknownEffect(Schema.fromJsonString(Viewer))),
  Effect.option,
  Effect.map(Option.getOrUndefined),
);
let viewer = Effect.runSync(readViewer);
const listeners = new Set<() => void>();
const setViewer = (next: Viewer | undefined) =>
  Effect.sync(() => {
    viewer = next;
    if (next) {
      localStorage.setItem(KEY, JSON.stringify(next));
    } else {
      localStorage.removeItem(KEY);
    }
    for (const listener of listeners) {
      listener();
    }
  });

/** Who signed in here last. Whether their server still agrees comes out when it is first asked for something. */
export const useViewer = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => viewer,
  );

/** Makes a thing once, for all who ask, and again only if that failed. */
const once = <A, E>(make: Effect.Effect<A, E>) => {
  const lock = Semaphore.makeUnsafe(1);
  let made: Option.Option<A> = Option.none();
  return lock.withPermit(
    Effect.suspend(() =>
      Option.isSome(made)
        ? Effect.succeed(made.value)
        : Effect.tap(make, (value) =>
            Effect.sync(() => {
              made = Option.some(value);
            }),
          ),
    ),
  );
};

/** Loaded when it is needed, as most visitors never sign in. */
const getClient: Effect.Effect<BrowserOAuthClient, Refused> = once(
  Effect.gen(function* () {
    const atproto = yield* attempt(() => import('@atproto/oauth-client-browser'));
    // A site on this computer cannot be asked for its metadata, so a server takes it from the client's name instead.
    const local = location.hostname === '127.0.0.1';
    const directory = local
      ? yield* attempt((signal) => fetch('/api/plc', { signal }).then((response) => response.text()))
      : undefined;
    return yield* Effect.try({
      try: () =>
        new atproto.BrowserOAuthClient({
          clientMetadata: local
            ? atproto.atprotoLoopbackClientMetadata(
                atproto.buildAtprotoLoopbackClientId({
                  scope: SCOPE,
                  redirect_uris: [`http://127.0.0.1:${location.port}${CALLBACK}`],
                }),
              )
            : siteMetadata,
          handleResolver: location.origin,
          responseMode: 'query',
          allowHttp: local,
          ...(directory ? { plcDirectoryUrl: directory } : {}),
        }),
      catch: refused,
    });
  }),
);

const Refusal = Schema.Struct({ message: Schema.String });

const call = Effect.fnUntraced(function* <S extends Schema.ConstraintDecoder<unknown>>(
  session: OAuthSession,
  schema: S,
  method: string,
  init?: RequestInit,
) {
  const response = yield* attempt((signal) => session.fetchHandler(`/xrpc/${method}`, { ...init, signal }));
  const body: unknown = yield* attempt(() => response.json()).pipe(Effect.orElseSucceed(() => ({})));
  if (!response.ok) {
    const refusal = Schema.decodeUnknownOption(Refusal)(body);
    return yield* new Refused({
      message: Option.match(refusal, {
        onNone: () => `Your account's server answered ${response.status}.`,
        onSome: ({ message }) => message,
      }),
    });
  }
  return yield* Schema.decodeUnknownEffect(schema)(body).pipe(Effect.mapError(refused));
});

const ask = <S extends Schema.ConstraintDecoder<unknown>>(session: OAuthSession, schema: S, method: string) =>
  call(session, schema, method, { headers: { 'atproto-proxy': APP_VIEW } });

/** Leaves for a server's own page, and comes back to this one. It only returns if that fails. */
const leaveFor = Effect.fnUntraced(function* (server: string, options: { prompt?: 'create' }) {
  const client = yield* getClient;
  yield* attempt((signal) =>
    client.signInRedirect(server, {
      ...options,
      scope: SCOPE,
      state: `${location.pathname}${location.search}${location.hash}`,
      signal,
    }),
  );
});

export const signIn = (account: string) => leaveFor(account.trim().replace(/^@/, ''), {});

/** Makes an account on Bluesky's server, and signs in with it. */
export const signUp = leaveFor('https://bsky.social', { prompt: 'create' });

const Profile = Schema.Struct({
  handle: Schema.String,
  displayName: Schema.optionalKey(Schema.String),
  avatar: Schema.optionalKey(Schema.String),
});

/** The other half of `signIn`, on the page that the account's server comes back to. Gives where to go on to. */
export const finishSignIn = Effect.gen(function* () {
  const client = yield* getClient;
  const { session, state } = yield* attempt(() => client.initCallback(new URLSearchParams(location.search)));
  const { did } = session;
  const profile = yield* ask(
    session,
    Profile,
    `app.bsky.actor.getProfile?${new URLSearchParams({ actor: did })}`,
  ).pipe(Effect.orElseSucceed((): typeof Profile.Type => ({ handle: did })));
  yield* setViewer({
    did,
    handle: profile.handle === 'handle.invalid' ? did : profile.handle,
    ...(profile.displayName ? { name: profile.displayName } : {}),
    ...(profile.avatar ? { avatar: profile.avatar } : {}),
  });
  // Only ever a page of this site.
  return state && /^\/(?![/\\])/.test(state) ? state : '/explore/';
});

export const signOut = Effect.gen(function* () {
  const { did } = viewer ?? {};
  yield* setViewer(undefined);
  if (did) {
    const client = yield* getClient;
    yield* attempt(() => client.revoke(did));
  }
}).pipe(Effect.ignore);

/** The client keeps it, and renews it when it is old. */
const getSession = Effect.gen(function* () {
  const { did } = viewer ?? {};
  if (!did) {
    return yield* new SignedOut();
  }
  const client = yield* getClient;
  const { isExpectedSessionError } = yield* attempt(() => import('@atproto/oauth-client-browser'));
  return yield* Effect.tryPromise({
    try: () => client.restore(did),
    // Their server may only be out of reach, and then they are still signed in.
    catch: (cause) => (isExpectedSessionError(cause) ? new SignedOut() : refused(cause)),
  }).pipe(Effect.tapErrorTag('SignedOut', () => setViewer(undefined)));
});

const Target = Schema.Struct({ uri: Schema.String, cid: Schema.String });
export type Target = typeof Target.Type;

const LIKE = 'app.bsky.feed.like';
const POST = 'app.bsky.feed.post';

const write = Effect.fnUntraced(function* <S extends Schema.ConstraintDecoder<unknown>>(
  schema: S,
  method: string,
  body: object,
) {
  const session = yield* getSession;
  return yield* call(session, schema, `com.atproto.repo.${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ repo: session.did, ...body }),
  });
});
const create = Effect.fnUntraced(function* (collection: string, record: object) {
  const createdAt = new Date(yield* Clock.currentTimeMillis).toISOString();
  return yield* write(Target, 'createRecord', {
    collection,
    record: { $type: collection, ...record, createdAt },
  });
});
const strong = ({ uri, cid }: Target) => ({ uri, cid });

/** Gives the like's own address, which taking it back needs. */
export const like = (target: Target) =>
  Effect.map(create(LIKE, { subject: strong(target) }), ({ uri }) => uri);

export const unlike = (uri: string) =>
  write(Schema.Struct({}), 'deleteRecord', { collection: LIKE, rkey: uri.split('/').at(-1) });

export const comment = (text: string, root: Target, parent: Target) =>
  create(POST, { text, reply: { root: strong(root), parent: strong(parent) } });

const Posts = Schema.Struct({
  posts: Schema.Array(
    Schema.Struct({
      uri: Schema.String,
      viewer: Schema.optionalKey(
        Schema.Struct({
          like: Schema.optionalKey(Schema.String),
          replyDisabled: Schema.optionalKey(Schema.Boolean),
        }),
      ),
    }),
  ),
});

export type Seen = { liked?: string; closed: boolean };

/** The most posts that one request may ask about. */
const PART = 25;

/** What the person signed in did with each post, and whether they may reply to it. */
export const seen = Effect.fn('seen')(function* (uris: ReadonlyArray<string>) {
  const session = yield* getSession;
  const parts = Array.from({ length: Math.ceil(uris.length / PART) }, (_, index) =>
    uris.slice(index * PART, (index + 1) * PART),
  );
  const answers = yield* Effect.forEach(
    parts,
    (part) =>
      ask(session, Posts, `app.bsky.feed.getPosts?${new URLSearchParams(part.map((uri) => ['uris', uri]))}`),
    { concurrency: 4 },
  );
  return new Map(
    answers.flatMap(({ posts }) =>
      posts.map(({ uri, viewer }): [string, Seen] => [
        uri,
        { ...(viewer?.like ? { liked: viewer.like } : {}), closed: viewer?.replyDisabled === true },
      ]),
    ),
  );
});

/** Asks our own server, whose answers need no checking. */
export const askSite = <A>(path: string) =>
  attempt(async (signal): Promise<A> => {
    const response = await fetch(path, { signal });
    if (!response.ok) {
      throw new Error(`the server answered ${response.status}`);
    }
    return response.json();
  });
