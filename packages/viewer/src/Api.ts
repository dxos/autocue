import { Schema } from 'effect';

/** What the site's own pages ask this Worker for. They import the types alone. */

/** A demo on Explore. */
export const Listed = Schema.Struct({
  did: Schema.String,
  name: Schema.String,
  handle: Schema.String,
  title: Schema.String,
  seconds: Schema.Finite,
  /** Paths within the demo. */
  poster: Schema.String,
  video: Schema.String,
  /** When it was posted, in milliseconds. */
  posted: Schema.Finite,
  likes: Schema.Int,
  replies: Schema.Int,
});
export type Listed = typeof Listed.Type;

export const SORTS = ['popular', 'latest'] as const;
export type Sort = (typeof SORTS)[number];

/** `next` is where the following ones start, if there are any. */
export type Listing = { readonly demos: ReadonlyArray<Listed>; readonly next?: number };

export const Author = Schema.Struct({
  did: Schema.String,
  handle: Schema.String,
  name: Schema.optionalKey(Schema.String),
  avatar: Schema.optionalKey(Schema.String),
});
export type Author = typeof Author.Type;

const post = { uri: Schema.String, cid: Schema.String, likes: Schema.Int };

/** A reply to a demo's post. */
export const Comment = Schema.Struct({
  ...post,
  author: Author,
  text: Schema.String,
  /** It has a picture, a video or a card that is not shown here. */
  media: Schema.Boolean,
  at: Schema.String,
  /** Every answer below it, as a single list. */
  answers: Schema.Array(Schema.suspend((): Schema.Codec<Comment> => Comment)),
});
export type Comment = {
  readonly uri: string;
  readonly cid: string;
  readonly likes: number;
  readonly author: Author;
  readonly text: string;
  readonly media: boolean;
  readonly at: string;
  readonly answers: ReadonlyArray<Comment>;
};

/** The post about a demo, and what was said under it. */
export const Thread = Schema.Struct({
  ...post,
  author: Author,
  at: Schema.String,
  replies: Schema.Int,
  comments: Schema.Array(Comment),
});
export type Thread = typeof Thread.Type;

/** In a demo's page, as JSON. */
export type PageData = {
  readonly manifest: unknown;
  readonly did: string;
  readonly handle: string;
  readonly name: string;
};
