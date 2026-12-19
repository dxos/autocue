import * as Button from '@dxos/react-ui/Button';
import * as Icon from '@dxos/react-ui/Icon';
import { Effect } from 'effect';
import { useEffect, useRef, useState } from 'react';

import type { Listed, Listing, Sort } from '../../../viewer/src/Api.ts';
import { clock } from '../time.ts';
import { age } from './age.ts';
import { handleOf } from './Portrait.tsx';
import { askSite } from './session.ts';
import { Toggle } from './Toggle.tsx';

const Card = ({ demo }: { demo: Listed }) => {
  const { did, name, handle, title, seconds, poster, video, posted, likes, replies } = demo;
  const [playing, setPlaying] = useState(false);
  /** Whole seconds left of the video that is playing. */
  const [left, setLeft] = useState<number>();
  const files = `/demo/${did}/${name}/`;
  const still = useRef(matchMedia('(prefers-reduced-motion: reduce)').matches);
  return (
    <a
      href={`/demo/${handle}/${name}/`}
      className="group block min-w-0 rounded-lg outline-offset-4 focus-visible:outline-2"
      // A finger has no hover, and its tap opens the demo. React misses the enter event of a card that appears under the mouse.
      onPointerOver={({ pointerType }) => setPlaying(pointerType === 'mouse' && !still.current)}
      onPointerLeave={() => {
        setPlaying(false);
        setLeft(undefined);
      }}
    >
      <div className="relative aspect-[16/10] overflow-hidden rounded-lg border border-separator bg-black">
        <img src={`${files}${poster}`} alt="" loading="lazy" className="size-full object-cover" />
        {playing && (
          <video
            src={`${files}${video}`}
            autoPlay
            muted
            loop
            playsInline
            onTimeUpdate={({ currentTarget: { currentTime, duration } }) =>
              setLeft(Math.ceil(duration - currentTime))
            }
            className="absolute inset-0 size-full object-cover"
          />
        )}
        <span className="absolute end-2 bottom-2 rounded-sm bg-black/75 px-1.5 text-sm text-white tabular-nums">
          {clock(Math.min(left ?? seconds, seconds))}
        </span>
      </div>
      <h2 className="mt-3 truncate font-medium group-hover:underline">{title}</h2>
      <p className="flex gap-x-3 text-sm text-fg-muted">
        {handleOf(demo) && <span className="truncate">{handle}</span>}
        <span className="shrink-0">{age(posted)}</span>
        <Count icon="ph--heart--regular" label="likes" value={likes} />
        <Count icon="ph--chat-circle--regular" label="comments" value={replies} />
      </p>
    </a>
  );
};

const Count = ({ icon, label, value }: { icon: string; label: string; value: number }) => (
  <span className="flex shrink-0 items-center gap-1 tabular-nums">
    <Icon.Icon icon={icon} classNames="size-4" />
    {value.toLocaleString('en')}
    <span className="sr-only"> {label}</span>
  </span>
);

const readSort = (): Sort =>
  new URLSearchParams(location.search).get('sort') === 'latest' ? 'latest' : 'popular';

/** The demos people have published, as cards. */
export const Explore = () => {
  const [sort, setSort] = useState(readSort);
  const [demos, setDemos] = useState<ReadonlyArray<Listed>>();
  const [next, setNext] = useState<number>();
  const [failed, setFailed] = useState(false);

  const load = (sort: Sort, from: number) =>
    askSite<Listing>(`/api/explore?sort=${sort}&from=${from}`).pipe(
      Effect.match({
        onSuccess: (listing) => {
          setDemos((shown = []) => (from === 0 ? listing.demos : [...shown, ...listing.demos]));
          setNext(listing.next);
          setFailed(false);
        },
        onFailure: () => {
          // What is there is in the other order.
          if (from === 0) {
            setDemos(undefined);
            setNext(undefined);
          }
          setFailed(true);
        },
      }),
    );
  const run = (effect: Effect.Effect<void>) => void Effect.runFork(effect);
  useEffect(() => {
    // Stops the request if the order changes before it is answered.
    const stop = Effect.runCallback(load(sort, 0));
    return () => stop();
  }, [sort]);

  const choose = (value: Sort) => {
    history.replaceState(null, '', value === 'latest' ? '?sort=latest' : location.pathname);
    setSort(value);
  };

  return (
    <>
      <Toggle
        label="Order"
        options={[
          ['popular', 'Popular'],
          ['latest', 'Latest'],
        ]}
        value={sort}
        onChange={choose}
        classNames="w-fit"
      />
      {failed && (
        <p role="alert" className="mt-8">
          The demos did not load.{' '}
          <button type="button" className="underline" onClick={() => run(load(sort, demos?.length ?? 0))}>
            Try again
          </button>
        </p>
      )}
      {demos?.length === 0 && <p className="mt-8 text-fg-muted">There are no demos here yet.</p>}
      <div className="mt-6 grid min-h-64 grid-cols-1 content-start gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
        {demos?.map((demo) => (
          <Card key={`${demo.did}/${demo.name}`} demo={demo} />
        ))}
      </div>
      {next !== undefined && (
        <div className="mt-8 flex justify-center">
          <Button.Root onClick={() => run(load(sort, next))}>Show more</Button.Root>
        </div>
      )}
    </>
  );
};
