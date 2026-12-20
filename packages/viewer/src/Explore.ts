import { DurableObject } from 'cloudflare:workers';
import { Cause, Clock, Effect, Schema } from 'effect';

import { Listed, type Listing, type Sort } from './Api.ts';
import { getPosts, isHidden, MAX_POSTS, type Post } from './AppView.ts';

/**
 * The demos that Explore lists, with the likes of their posts. A demo gets here when its page is first opened, which
 * `autocue publish` does. Nothing is here that cannot be read again from the demos and their posts.
 */

const MINUTE = 60_000;
const PAGE = 24;
/** How many demos one round asks about, of those it knows and again of new ones, so that neither holds up the other. */
const ROUND = 500;
/** How many new demos may wait for their post to be found. Anyone can add some whose post does not exist. */
const WAITING = 1_000;

export type Found = Pick<Listed, 'did' | 'name' | 'handle' | 'title' | 'seconds' | 'poster' | 'video'> & {
  readonly post: string;
};

const Due = Schema.Array(
  Schema.Struct({
    did: Schema.String,
    name: Schema.String,
    post: Schema.String,
    handle: Schema.String,
    found: Schema.Finite,
    shown: Schema.Int,
  }),
);

const decodeDue = Schema.decodeUnknownEffect(Due);
const decodeListed = Schema.decodeUnknownEffect(Schema.Array(Listed));

/** Whether a post links to a demo's page here, so that the likes of some other post do not count for it. */
const links = (
  { record }: Post,
  { accounts, name, local }: { accounts: ReadonlyArray<string>; name: string; local: boolean },
) =>
  (record.facets ?? []).some(({ features }) =>
    features.some(({ uri = '' }) => {
      if (!URL.canParse(uri)) {
        return false;
      }
      const { origin, hostname, pathname } = new URL(uri);
      const [, folder, account = '', demo] = pathname.split('/');
      return (
        (origin === 'https://autocue.dev' || (local && hostname === '127.0.0.1')) &&
        folder === 'demo' &&
        accounts.includes(account) &&
        demo === name
      );
    }),
  );

export class Explore extends DurableObject<{ APPVIEW_URL: string }> {
  readonly #sql = this.ctx.storage.sql;

  constructor(ctx: DurableObjectState, env: { APPVIEW_URL: string }) {
    super(ctx, env);
    this.#sql.exec(`
      CREATE TABLE IF NOT EXISTS demos (
        did TEXT NOT NULL,
        name TEXT NOT NULL,
        post TEXT NOT NULL,
        handle TEXT NOT NULL,
        title TEXT NOT NULL,
        seconds REAL NOT NULL,
        poster TEXT NOT NULL,
        video TEXT NOT NULL,
        found INTEGER NOT NULL,
        checked INTEGER NOT NULL DEFAULT 0,
        shown INTEGER NOT NULL DEFAULT 0,
        posted INTEGER NOT NULL DEFAULT 0,
        likes INTEGER NOT NULL DEFAULT 0,
        replies INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (did, name)
      );
      CREATE INDEX IF NOT EXISTS popular ON demos (shown, likes DESC, posted DESC);
      CREATE INDEX IF NOT EXISTS latest ON demos (shown, posted DESC);
      CREATE INDEX IF NOT EXISTS waiting ON demos (found) WHERE checked = 0;
    `);
  }

  /** Not shown until its post has been looked up. A name that was deleted and published again has another post. */
  add(found: Found) {
    return Effect.runPromise(this.#add(found));
  }

  remove(did: string, name: string) {
    return Effect.runPromise(
      Effect.sync(() => void this.#sql.exec('DELETE FROM demos WHERE did = ? AND name = ?', did, name)),
    );
  }

  /** Those whose title or author has every word of the search. */
  list(sort: Sort, search: string, from: number) {
    return Effect.runPromise(this.#list(sort, search, from));
  }

  /** New demos every five minutes, and others every hour. */
  override alarm() {
    return this.#refresh.pipe(
      Effect.catchCause((cause) => Effect.logError(Cause.pretty(cause))),
      Effect.andThen(this.#schedule),
      Effect.runPromise,
    );
  }

  readonly #add = Effect.fnUntraced(
    { self: this },
    function* ({ did, name, post, handle, title, seconds, poster, video }: Found) {
      const now = yield* Clock.currentTimeMillis;
      const { rowsWritten } = this.#sql.exec(
        `INSERT INTO demos (did, name, post, handle, title, seconds, poster, video, found)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT DO UPDATE SET post = excluded.post, title = excluded.title, seconds = excluded.seconds,
          poster = excluded.poster, video = excluded.video, found = excluded.found, checked = 0, shown = 0
        WHERE post <> excluded.post`,
        did,
        name,
        post,
        handle,
        title,
        seconds,
        poster,
        video,
        now,
      );
      if (rowsWritten > 0) {
        this.#sql.exec(
          `DELETE FROM demos WHERE checked = 0
            AND found < (SELECT found FROM demos WHERE checked = 0 ORDER BY found DESC LIMIT 1 OFFSET ?)`,
          WAITING - 1,
        );
        // Bluesky takes a moment to see a new post. One demo after another must not keep putting this off.
        const soon = now + 2_000;
        const next = yield* Effect.promise(() => this.ctx.storage.getAlarm());
        if (next === null || next > soon) {
          yield* Effect.promise(() => this.ctx.storage.setAlarm(soon));
        }
      }
    },
  );

  readonly #list = Effect.fnUntraced({ self: this }, function* (sort: Sort, search: string, from: number) {
    const order = { popular: 'likes DESC, posted DESC', latest: 'posted DESC' }[sort];
    const words = search.split(/\s+/).filter(Boolean);
    const rows = this.#sql
      .exec(
        `SELECT did, name, handle, title, seconds, poster, video, posted, likes, replies FROM demos
          WHERE shown = 1 ${"AND instr(lower(title || ' ' || handle), lower(?)) > 0 ".repeat(words.length)}ORDER BY ${order} LIMIT ? OFFSET ?`,
        ...words,
        PAGE + 1,
        from,
      )
      .toArray();
    const demos = yield* decodeListed(rows.slice(0, PAGE));
    const listing: Listing = { demos, ...(rows.length > PAGE ? { next: from + PAGE } : {}) };
    return listing;
  });

  /** Soon again while a post is not there yet, and never while there is nothing to look after. */
  readonly #schedule = Effect.gen({ self: this }, function* () {
    const now = yield* Clock.currentTimeMillis;
    const { total, waiting } = this.#sql
      .exec<{ total: number; waiting: number }>(
        'SELECT count(*) AS total, count(*) FILTER (WHERE checked = 0 AND found > ?) AS waiting FROM demos',
        now - MINUTE,
      )
      .one();
    if (total > 0) {
      yield* Effect.promise(() => this.ctx.storage.setAlarm(now + (waiting > 0 ? 5_000 : 5 * MINUTE)));
    }
  });

  readonly #refresh = Effect.gen({ self: this }, function* () {
    const now = yield* Clock.currentTimeMillis;
    const due = yield* decodeDue([
      ...this.#sql.exec(
        `SELECT did, name, post, handle, found, shown FROM demos
          WHERE checked = 0 ORDER BY found DESC LIMIT ?`,
        ROUND,
      ),
      ...this.#sql.exec(
        `SELECT did, name, post, handle, found, shown FROM demos
          WHERE checked > 0 AND (checked <= ? OR (checked <= ? AND (shown = 0 OR posted > ?)))
          ORDER BY checked LIMIT ?`,
        now - 60 * MINUTE,
        now - 4 * MINUTE,
        now - 48 * 60 * MINUTE,
        ROUND,
      ),
    ]);
    const local = this.env.APPVIEW_URL.startsWith('http://');
    const parts = Array.from({ length: Math.ceil(due.length / MAX_POSTS) }, (_, index) =>
      due.slice(index * MAX_POSTS, (index + 1) * MAX_POSTS),
    );
    yield* Effect.forEach(
      parts,
      (part) =>
        getPosts(
          this.env.APPVIEW_URL,
          part.map(({ post }) => post),
        ).pipe(
          Effect.map((posts) => {
            const byUri = new Map(posts.map((post) => [post.uri, post]));
            for (const { did, name, post: uri, handle, found, shown } of part) {
              const post = byUri.get(uri);
              // One that did link here still does, though its author may have another handle now.
              const own =
                post?.author.did === did &&
                (shown === 1 || links(post, { accounts: [did, handle, post.author.handle], name, local }));
              if (post && own) {
                this.#sql.exec(
                  `UPDATE demos SET checked = ?, shown = ?, posted = ?, likes = ?, replies = ?, handle = coalesce(?, handle)
                    WHERE did = ? AND name = ? AND post = ?`,
                  // When Bluesky first saw it, as a post can claim any date.
                  now,
                  isHidden(post) ? 0 : 1,
                  Date.parse(post.indexedAt),
                  post.likeCount ?? 0,
                  post.replyCount ?? 0,
                  post.author.handle === 'handle.invalid' ? null : post.author.handle,
                  did,
                  name,
                  uri,
                );
              } else if (post || found < now - 10 * MINUTE) {
                this.#sql.exec('DELETE FROM demos WHERE did = ? AND name = ? AND post = ?', did, name, uri);
              }
            }
          }),
          // The others are asked about all the same.
          Effect.catchCause((cause) => Effect.logError(Cause.pretty(cause))),
        ),
      { concurrency: 4, discard: true },
    );
  });
}
