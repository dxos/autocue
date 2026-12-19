import * as Button from '@dxos/react-ui/Button';
import { useState } from 'react';

import type { BundledDemo, Manifest } from '../../../cli/src/Manifest.ts';
import { About, Downloads, Picker, Screen, useChosen, useDemo } from '../Demo.tsx';
import { Shortcuts } from '../Shortcuts.tsx';
import { age } from './age.ts';
import { Comments, LikeButton, type ThreadState, useThread } from './Comments.tsx';
import { OpenIn } from './OpenIn.tsx';
import { handleOf, nameOf, Portrait } from './Portrait.tsx';

type Published = { manifest: Manifest; did: string; handle: string; name: string };

/** A published demo, as a page of autocue.dev. */
export const DemoPage = (published: Published) => {
  const { manifest, did, name } = published;
  const { demo, startAt, key } = useChosen(manifest);
  // Kept out of the part below, which starts over for another demo of the same bundle.
  const state = useThread(did, name, manifest.post !== undefined);
  return <Layout key={key} {...published} demo={demo} startAt={startAt} state={state} />;
};

const Layout = ({
  manifest,
  did,
  handle,
  name,
  demo,
  startAt,
  state,
}: Published & { demo: BundledDemo; startAt: number; state: ThreadState }) => {
  const playing = useDemo(demo, startAt);
  // Shown under the title here, so not among the chapters as well.
  const { description, ...about } = demo;
  const { thread } = state;
  const author = thread?.author ?? { did, handle };
  return (
    <div className="grid grid-cols-1 gap-x-6 gap-y-5 lg:grid-cols-[minmax(0,1fr)_21rem]">
      <div className="min-w-0 overflow-hidden rounded-lg border border-separator">
        <Screen playing={playing} fill={false} />
      </div>
      {/* As tall as the video beside it, whatever is in it. */}
      <div className="relative max-lg:order-1">
        <About
          playing={{ ...playing, demo: about }}
          classNames="overflow-hidden rounded-lg border border-separator bg-base-surface max-lg:h-72 lg:absolute lg:inset-0"
        />
      </div>
      <div className="min-w-0">
        <Picker demos={manifest.demos} demo={demo} classNames="mb-4 w-full sm:w-80" />
        <h1 className="text-2xl leading-tight font-semibold tracking-tight">{manifest.title}</h1>
        <div className="mt-3 flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
          <OpenIn did={did}>
            <button
              type="button"
              className="flex max-w-full min-w-0 cursor-pointer items-center gap-3 rounded-sm text-start focus-visible:outline-2"
            >
              <Portrait account={author} />
              <span className="min-w-0">
                <span className="block truncate leading-tight font-medium">{nameOf(author)}</span>
                <span className="block truncate text-sm text-fg-muted">
                  {[author.name && handleOf(author), thread && age(thread.at)]
                    .filter(Boolean)
                    .join(' \u00b7 ')}
                </span>
              </span>
            </button>
          </OpenIn>
          <div className="flex shrink-0 gap-2">
            <LikeButton state={state} />
            <OpenIn did={did} post={thread?.uri} demo={name}>
              <Button.Root variant="outline" caretDown>
                Open in
              </Button.Root>
            </OpenIn>
            <CopyLink />
            <Downloads demo={demo} variant="outline" />
          </div>
        </div>
        {description && <p className="mt-4">{description}</p>}
      </div>
      <div className="min-w-0 max-lg:order-2 lg:col-start-1">
        <Comments state={state} />
      </div>
      <Shortcuts open={playing.help} onOpenChange={playing.setHelp} />
    </div>
  );
};

const CopyLink = () => {
  const [copied, setCopied] = useState(false);
  return (
    <Button.Root
      variant="outline"
      icon={copied ? 'ph--check--regular' : 'ph--link--regular'}
      label={copied ? 'Copied' : 'Copy link'}
      iconOnly
      classNames="m-0"
      onClick={() =>
        navigator.clipboard.writeText(location.href).then(
          () => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1_500);
          },
          () => {},
        )
      }
    />
  );
};
