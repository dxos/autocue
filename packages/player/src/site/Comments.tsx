import * as Button from '@dxos/react-ui/Button';
import * as Icon from '@dxos/react-ui/Icon';
import * as Input from '@dxos/react-ui/Input';
import { mx } from '@dxos/ui-theme';
import { Clock, Effect } from 'effect';
import { useEffect, useMemo, useState } from 'react';

import type { Comment, Thread } from '../../../viewer/src/Api.ts';
import { age } from './age.ts';
import { OpenIn } from './OpenIn.tsx';
import { handleOf, nameOf, Portrait } from './Portrait.tsx';
import {
  askSite,
  comment as sendComment,
  like,
  type Refused,
  type Seen,
  seen,
  type SignedOut,
  type Target,
  unlike,
  useViewer,
  type Viewer,
} from './session.ts';
import { useAskToSignIn } from './SignIn.tsx';

/** In place of a like's address until the server has given it. */
const PENDING = 'pending';

const MAX_CHARACTERS = 300;
const segmenter = new Intl.Segmenter();
/** As Bluesky counts them: an emoji is one, however many code points it has. */
const lengthOf = (text: string) => [...segmenter.segment(text)].length;

/** The post about a demo: its likes and replies, and what the person signed in did with them. */
export const useThread = (did: string, name: string, has: boolean) => {
  const viewer = useViewer();
  const ask = useAskToSignIn();
  const [thread, setThread] = useState<Thread>();
  const [status, setStatus] = useState<'loading' | 'ready' | 'none' | 'failed'>(has ? 'loading' : 'none');
  const [mine, setMine] = useState<ReadonlyMap<string, Seen>>(new Map());
  const [problem, setProblem] = useState<string>();

  useEffect(() => {
    if (!has) {
      return;
    }
    const load = askSite<{ thread?: Thread }>(`/api/comments/${did}/${encodeURIComponent(name)}`).pipe(
      Effect.match({
        onSuccess: ({ thread }) => {
          setThread(thread);
          setStatus(thread ? 'ready' : 'none');
        },
        onFailure: () => setStatus('failed'),
      }),
    );
    const stop = Effect.runCallback(load);
    return () => stop();
  }, [did, name, has]);

  // Asked again when someone signs in, and not for each comment that is added here.
  const loaded = thread?.uri;
  const viewerDid = viewer?.did;
  useEffect(() => {
    if (!thread || !viewerDid) {
      setMine(new Map());
      return;
    }
    const uris = [
      thread.uri,
      ...thread.comments.flatMap(({ uri, answers }) => [uri, ...answers.map(({ uri }) => uri)]),
    ];
    // Without an answer the page still works: a like is then only known once it is made here.
    const stop = Effect.runCallback(
      seen(uris).pipe(
        Effect.tap((found) => Effect.sync(() => setMine(found))),
        Effect.ignore,
      ),
    );
    return () => stop();
    // oxlint-disable-next-line react/exhaustive-deps
  }, [loaded, viewerDid]);

  /** Does it, and says whether that worked. Someone whose sign-in ended is asked to sign in again. */
  const attempt = (doing: string, effect: Effect.Effect<void, Refused | SignedOut>) =>
    Effect.sync(() => setProblem(undefined)).pipe(
      Effect.andThen(effect),
      Effect.as(true),
      Effect.catchTags({
        SignedOut: () => Effect.as(Effect.sync(ask), false),
        Refused: ({ message }) =>
          Effect.as(
            Effect.sync(() => setProblem(`Could not ${doing}. ${message}`)),
            false,
          ),
      }),
    );

  const setLike = (uri: string, liked: string | undefined, by: number) => {
    setMine((known) =>
      new Map(known).set(uri, { closed: known.get(uri)?.closed ?? false, ...(liked ? { liked } : {}) }),
    );
    const count = <T extends { uri: string; likes: number }>(post: T): T =>
      post.uri === uri ? { ...post, likes: Math.max(0, post.likes + by) } : post;
    setThread(
      (known) =>
        known && {
          ...count(known),
          comments: known.comments.map((each) => ({
            ...count(each),
            answers: each.answers.map(count),
          })),
        },
    );
  };
  const toggleLike = (target: Target) => {
    if (!viewer) {
      ask();
      return;
    }
    const before = mine.get(target.uri)?.liked;
    if (before === PENDING) {
      return;
    }
    // Shown at once, and put back if the server refuses.
    setLike(target.uri, before ? undefined : PENDING, before ? -1 : 1);
    const change = before
      ? attempt('take back the like', Effect.asVoid(unlike(before)))
      : attempt(
          'like it',
          Effect.map(like(target), (uri) => setLike(target.uri, uri, 0)),
        );
    Effect.runFork(
      Effect.map(change, (done) => {
        if (!done) {
          setLike(target.uri, before, before ? 1 : -1);
        }
      }),
    );
  };

  const send = (viewer: Viewer, text: string, root: Thread, to?: Comment) =>
    attempt(
      'post the comment',
      Effect.gen(function* () {
        const target = yield* sendComment(text, root, to ?? root);
        const { did, handle, name, avatar } = viewer;
        const added: Comment = {
          ...target,
          likes: 0,
          author: { did, handle, ...(name ? { name } : {}), ...(avatar ? { avatar } : {}) },
          text,
          media: false,
          at: new Date(yield* Clock.currentTimeMillis).toISOString(),
          answers: [],
        };
        setThread(
          (known) =>
            known && {
              ...known,
              comments: to
                ? known.comments.map((each) =>
                    each.uri === to.uri || each.answers.some(({ uri }) => uri === to.uri)
                      ? { ...each, answers: [...each.answers, added] }
                      : each,
                  )
                : [added, ...known.comments],
            },
        );
      }),
    );

  return { thread, status, mine, problem, viewer, toggleLike, send };
};
export type ThreadState = ReturnType<typeof useThread>;

export const LikeButton = ({ state }: { state: ThreadState }) => {
  const { thread, mine, toggleLike } = state;
  const liked = thread && mine.get(thread.uri)?.liked !== undefined;
  return (
    thread && (
      <Button.Root
        variant="outline"
        icon={liked ? 'ph--heart--fill' : 'ph--heart--regular'}
        aria-pressed={liked}
        onClick={() => toggleLike(thread)}
        classNames={liked ? 'bg-transparent! text-[#e11d48]! dark:text-[#fb7185]!' : ''}
      >
        <span className="sr-only">Like</span>{' '}
        <span className="tabular-nums">{thread.likes.toLocaleString('en')}</span>
      </Button.Root>
    )
  );
};

const Write = ({
  viewer,
  label,
  onSend,
  autoFocus = false,
}: {
  viewer: Viewer;
  label: string;
  /** Gives whether it was posted. */
  onSend: (text: string) => Effect.Effect<boolean>;
  autoFocus?: boolean;
}) => {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const left = MAX_CHARACTERS - lengthOf(text.trim());
  return (
    <form
      className="flex items-start gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        setSending(true);
        Effect.runFork(
          Effect.map(onSend(text.trim()), (sent) => {
            if (sent) {
              setText('');
            }
            setSending(false);
          }),
        );
      }}
    >
      {/* As tall as the box with one line in it, so the two line up however long the comment gets. */}
      <div className="box-content flex h-[1lh] items-center border-y border-transparent py-2 max-sm:hidden">
        <Portrait account={viewer} />
      </div>
      <div className="min-w-0 flex-1">
        <Input.Textarea
          aria-label={label}
          placeholder={label}
          value={text}
          variant="plain"
          rows={1}
          autoResize
          classNames="block w-full rounded-md border border-separator px-3 py-2"
          // oxlint-disable-next-line jsx-a11y/no-autofocus -- Opened by the button just pressed.
          autoFocus={autoFocus}
          onChange={(event) => setText(event.target.value)}
        />
        {text.trim() && (
          <div className="mt-2 flex items-center justify-end gap-3">
            <span className={mx('text-sm tabular-nums', left < 0 ? 'text-error-text' : 'text-fg-muted')}>
              {left}
            </span>
            <Button.Root type="submit" variant="primary" disabled={sending || left < 0}>
              {sending ? 'Posting\u2026' : 'Post'}
            </Button.Root>
          </div>
        )}
      </div>
    </form>
  );
};

const Entry = ({
  comment,
  state,
  nested = false,
}: {
  comment: Comment;
  state: ThreadState;
  nested?: boolean;
}) => {
  const { thread, viewer, mine, toggleLike, send } = state;
  const ask = useAskToSignIn();
  const [answering, setAnswering] = useState(false);
  const { author } = comment;
  const { liked, closed = false } = mine.get(comment.uri) ?? {};
  return (
    <li className={mx('flex gap-3 py-3', nested && 'ms-11 pt-0')}>
      <Portrait account={author} />
      <div className="min-w-0 flex-1">
        <p className="flex min-w-0 gap-x-1.5 text-sm text-fg-muted">
          <OpenIn did={author.did}>
            <button
              type="button"
              className="min-w-0 cursor-pointer truncate text-start hover:underline focus-visible:outline-2"
            >
              <span className="font-medium text-fg">{nameOf(author)}</span>
              {author.name && ` ${handleOf(author) ?? ''}`}
            </button>
          </OpenIn>
          <span aria-hidden>·</span>
          <span className="shrink-0">{age(comment.at)}</span>
        </p>
        {comment.text && <p className="break-words whitespace-pre-wrap">{comment.text}</p>}
        {comment.media && (
          <OpenIn did={author.did} post={comment.uri}>
            <button type="button" className="cursor-pointer text-sm text-fg-muted underline">
              Has something attached
            </button>
          </OpenIn>
        )}
        <div className="mt-1 flex gap-4 text-sm text-fg-muted">
          <button
            type="button"
            aria-pressed={liked !== undefined}
            aria-label={`Like this comment, ${comment.likes}`}
            className={mx(
              'flex cursor-pointer items-center gap-1 tabular-nums hover:text-fg',
              liked && 'text-[#e11d48] dark:text-[#fb7185]',
            )}
            onClick={() => toggleLike(comment)}
          >
            <Icon.Icon icon={liked ? 'ph--heart--fill' : 'ph--heart--regular'} classNames="size-4" />
            {comment.likes}
          </button>
          {!closed && (
            <button
              type="button"
              className="cursor-pointer hover:text-fg"
              aria-expanded={answering}
              onClick={() => (viewer ? setAnswering(!answering) : ask())}
            >
              Reply
            </button>
          )}
        </div>
        {answering && viewer && thread && (
          <div className="mt-2">
            <Write
              viewer={viewer}
              label={`Reply to ${nameOf(author)}`}
              autoFocus
              onSend={(text) =>
                Effect.tap(send(viewer, text, thread, comment), (sent) =>
                  Effect.sync(() => setAnswering(!sent)),
                )
              }
            />
          </div>
        )}
      </div>
    </li>
  );
};

export const Comments = ({ state }: { state: ThreadState }) => {
  const { thread, status, problem, viewer, mine, send } = state;
  const ask = useAskToSignIn();
  const total = useMemo(
    () => thread?.comments.reduce((sum, { answers }) => sum + 1 + answers.length, 0) ?? 0,
    [thread],
  );
  if (status === 'none') {
    return null;
  }
  const closed = thread !== undefined && mine.get(thread.uri)?.closed === true;
  return (
    <section aria-label="Comments" className="border-t border-separator pt-5">
      <h2 className="text-lg font-semibold">
        {thread ? `${total} ${total === 1 ? 'comment' : 'comments'}` : 'Comments'}
      </h2>
      {status === 'failed' && <p className="mt-3 text-fg-muted">The comments did not load.</p>}
      {thread && (
        <>
          <div className="mt-3">
            {closed ? (
              <p className="text-fg-muted">{nameOf(thread.author)} limits who can comment.</p>
            ) : viewer ? (
              <Write viewer={viewer} label="Add a comment" onSend={(text) => send(viewer, text, thread)} />
            ) : (
              <Button.Root variant="outline" onClick={ask}>
                Log in to comment
              </Button.Root>
            )}
          </div>
          {problem && (
            <p role="alert" className="mt-3 text-error-text">
              {problem}
            </p>
          )}
          <ul className="mt-3">
            {thread.comments.map((each) => (
              <li key={each.uri}>
                <ul>
                  <Entry comment={each} state={state} />
                  {each.answers.map((answer) => (
                    <Entry key={answer.uri} comment={answer} state={state} nested />
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
};
