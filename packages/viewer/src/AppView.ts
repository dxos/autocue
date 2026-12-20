import { Effect, Schema } from 'effect';

import type { Author, Comment, Thread } from './Api.ts';
import { get, readText, unanswered } from './Atproto.ts';

/** Asks Bluesky's public API about posts. It needs no key. */

const Label = Schema.Struct({ val: Schema.String, neg: Schema.optionalKey(Schema.Boolean) });
const Profile = Schema.Struct({
  did: Schema.String,
  handle: Schema.String,
  displayName: Schema.optionalKey(Schema.String),
  avatar: Schema.optionalKey(Schema.String),
  labels: Schema.optionalKey(Schema.Array(Label)),
});
const Facet = Schema.Struct({
  features: Schema.Array(Schema.Struct({ uri: Schema.optionalKey(Schema.String) })),
});
const Post = Schema.Struct({
  uri: Schema.String,
  cid: Schema.String,
  author: Profile,
  record: Schema.Struct({
    text: Schema.String,
    createdAt: Schema.String,
    facets: Schema.optionalKey(Schema.Array(Facet)),
  }),
  embed: Schema.optionalKey(Schema.Unknown),
  likeCount: Schema.optionalKey(Schema.Int),
  replyCount: Schema.optionalKey(Schema.Int),
  indexedAt: Schema.String,
  labels: Schema.optionalKey(Schema.Array(Label)),
});
export type Post = typeof Post.Type;

/** The most that one request may ask about. */
export const MAX_POSTS = 25;

const Posts = Schema.fromJsonString(Schema.Struct({ posts: Schema.Array(Schema.Unknown) }));

const askPosts = Effect.fn('askPosts')(function* (appView: string, uris: ReadonlyArray<string>) {
  const query = new URLSearchParams(uris.map((uri) => ['uris', uri]));
  const response = yield* get(`${appView}/xrpc/app.bsky.feed.getPosts?${query}`);
  if (!response.ok) {
    return yield* unanswered(`${appView} answered ${response.status}`);
  }
  const { posts } = yield* Schema.decodeUnknownEffect(Posts)(yield* readText(response)).pipe(
    Effect.mapError(unanswered),
  );
  return posts;
});

/** The posts that are still there. One that does not read as a post is left out, like one that is gone. */
export const getPosts = (appView: string, uris: ReadonlyArray<string>) =>
  Effect.map(askPosts(appView, uris), (posts) => posts.filter(Schema.is(Post)));

/** Bluesky's moderation labels for what should not be shown to everyone. */
const HIDING = new Set([
  '!hide',
  '!takedown',
  '!warn',
  'engagement-farming',
  'extremist',
  'graphic-media',
  'illicit',
  'impersonation',
  'inauthentic',
  'intolerant',
  'misinformation',
  'misleading',
  'nudity',
  'porn',
  'rude',
  'scam',
  'security',
  'self-harm',
  'sensitive',
  'sexual',
  'spam',
  'threat',
  'unsafe-link',
]);
/** Whether Bluesky's moderators, or the author, marked it as something not to show to everyone. */
export const isHidden = ({ labels = [], author }: typeof Labelled.Type) =>
  [...labels, ...(author.labels ?? [])].some(({ val, neg }) => !neg && HIDING.has(val));

/** Whether the author asked, in Bluesky's settings, to be shown only to people who are signed in. Anyone can read here. */
const isForMembers = ({ author }: Post) =>
  (author.labels ?? []).some(({ val, neg }) => !neg && val === '!no-unauthenticated');

const Labelled = Schema.Struct({
  author: Schema.Struct({ labels: Schema.optionalKey(Schema.Array(Label)) }),
  labels: Schema.optionalKey(Schema.Array(Label)),
});

/** Whether a post is hidden, or undefined if Bluesky does not have it. */
export const isPostHidden = Effect.fn('isPostHidden')(function* (appView: string, uri: string) {
  const [post] = yield* askPosts(appView, [uri]);
  return post === undefined
    ? undefined
    : isHidden(yield* Schema.decodeUnknownEffect(Labelled)(post).pipe(Effect.mapError(unanswered)));
});

/** One with a post that is gone or blocked has no `post`. */
type Node = { readonly post?: Post; readonly replies?: ReadonlyArray<Node> };
const Node = Schema.Struct({
  post: Schema.optionalKey(Post),
  replies: Schema.optionalKey(Schema.Array(Schema.suspend((): Schema.Codec<Node> => Node))),
});
const Reply = Schema.fromJsonString(
  Schema.Struct({
    thread: Node,
    threadgate: Schema.optionalKey(
      Schema.Struct({
        record: Schema.optionalKey(
          Schema.Struct({ hiddenReplies: Schema.optionalKey(Schema.Array(Schema.String)) }),
        ),
      }),
    ),
  }),
);

const authorOf = ({ did, handle, displayName, avatar }: typeof Profile.Type): Author => ({
  did,
  handle: handle === 'handle.invalid' ? did : handle,
  ...(displayName ? { name: displayName } : {}),
  ...(avatar ? { avatar } : {}),
});

const Actors = Schema.fromJsonString(Schema.Struct({ actors: Schema.Array(Profile) }));

/** The accounts whose handle or name starts like this. */
export const findAccounts = Effect.fn('findAccounts')(function* (appView: string, query: string) {
  const search = new URLSearchParams({ q: query, limit: '5' });
  const response = yield* get(`${appView}/xrpc/app.bsky.actor.searchActorsTypeahead?${search}`);
  if (!response.ok) {
    return yield* unanswered(`${appView} answered ${response.status}`);
  }
  const { actors } = yield* Schema.decodeUnknownEffect(Actors)(yield* readText(response)).pipe(
    Effect.mapError(unanswered),
  );
  return actors.filter(({ handle }) => handle !== 'handle.invalid').map(authorOf);
});

/** How many levels of answers to read. Deeper ones are for whoever opens the post itself. */
const DEPTH = 6;

/** A post and its replies, or undefined if it is gone. A busy thread is close to a megabyte, so most of it is dropped. */
export const getThread = Effect.fn('getThread')(function* (appView: string, uri: string) {
  const query = new URLSearchParams({ uri, depth: String(DEPTH), parentHeight: '0' });
  const response = yield* get(`${appView}/xrpc/app.bsky.feed.getPostThread?${query}`);
  if (response.status === 400 || response.status === 404) {
    return undefined;
  }
  if (!response.ok) {
    return yield* unanswered(`${appView} answered ${response.status}`);
  }
  const { thread, threadgate } = yield* Schema.decodeUnknownEffect(Reply)(yield* readText(response)).pipe(
    Effect.mapError(unanswered),
  );
  const { post } = thread;
  if (!post) {
    return undefined;
  }
  const hidden = new Set(threadgate?.record?.hiddenReplies);
  const below = ({ replies = [] }: Node): ReadonlyArray<{ reply: Post; node: Node }> =>
    replies.flatMap((node) =>
      node.post && !hidden.has(node.post.uri) && !isHidden(node.post) && !isForMembers(node.post)
        ? [{ reply: node.post, node }]
        : [],
    );
  const comment = (reply: Post, answers: ReadonlyArray<Comment>): Comment => ({
    uri: reply.uri,
    cid: reply.cid,
    likes: reply.likeCount ?? 0,
    author: authorOf(reply.author),
    text: reply.record.text,
    media: reply.embed !== undefined,
    at: reply.record.createdAt,
    answers,
  });
  const answers = (node: Node): ReadonlyArray<Comment> =>
    below(node).flatMap(({ reply, node }) => [comment(reply, []), ...answers(node)]);
  const found: Thread = {
    uri: post.uri,
    cid: post.cid,
    likes: post.likeCount ?? 0,
    replies: post.replyCount ?? 0,
    author: authorOf(post.author),
    at: post.record.createdAt,
    comments: below(thread)
      .map(({ reply, node }) =>
        comment(
          reply,
          answers(node).toSorted((a, b) => a.at.localeCompare(b.at)),
        ),
      )
      .toSorted((a, b) => b.likes - a.likes || a.at.localeCompare(b.at)),
  };
  return found;
});
