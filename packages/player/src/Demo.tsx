import * as Button from '@dxos/react-ui/Button';
import * as Layout from '@dxos/react-ui/Layout';
import * as Menu from '@dxos/react-ui/Menu';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import * as Select from '@dxos/react-ui/Select';
import * as Tabs from '@dxos/react-ui/Tabs';
import { mx } from '@dxos/ui-theme';
import { type CSSProperties, useEffect, useRef, useState } from 'react';

import type { BundledDemo, Manifest } from '../../cli/src/Manifest.ts';
import { Captions } from './Captions.tsx';
import { useShortcuts } from './Shortcuts.tsx';
import { useStored } from './storage.ts';
import { parseHash } from './time.ts';
import { Timeline } from './Timeline.tsx';
import { Transport } from './Transport.tsx';
import { useFullscreen } from './useFullscreen.ts';
import { usePlayback } from './usePlayback.ts';
import { ChaptersView, PromptView, RecordingView, ScriptView, SpecView } from './views.tsx';

/** The parts of a demo's page. A bundle's own page and autocue.dev each lay them out. */

/** The demo that the address names, and where in it to start. */
export const useChosen = ({ demos }: Manifest) => {
  const [place, setPlace] = useState(() => parseHash(location.hash));
  useEffect(() => {
    const onHash = () => setPlace(parseHash(location.hash));
    addEventListener('hashchange', onHash);
    return () => removeEventListener('hashchange', onHash);
  }, []);
  const demo = demos.find(({ id }) => id === place.id) ?? demos[0];
  return { demo, startAt: place.at ?? 0, key: `${demo.id}:${place.at}` };
};

/** Plays a demo, with the keys for it. */
export const useDemo = (demo: BundledDemo, startAt: number) => {
  const playback = usePlayback(demo, startAt);
  const screen = useRef<HTMLDivElement>(null);
  const [captions, setCaptions] = useStored('captions', 'on');
  const [help, setHelp] = useState(false);
  const toggleCaptions = () => setCaptions(captions === 'on' ? 'off' : 'on');
  const toggleFullscreen = useFullscreen(screen, playback.videoRef, captions === 'on');
  useShortcuts({ playback, toggleCaptions, toggleFullscreen, showHelp: () => setHelp(true) });
  return {
    demo,
    playback,
    screen,
    captions: captions === 'on',
    help,
    setHelp,
    toggleCaptions,
    toggleFullscreen,
  };
};
type PlayingDemo = ReturnType<typeof useDemo>;

/** The video and its controls. With `fill` it takes the height it is given, once there is room beside it. */
export const Screen = ({ playing, fill }: { playing: PlayingDemo; fill: boolean }) => {
  const { demo, playback, screen, captions, toggleCaptions, toggleFullscreen } = playing;
  const shape: CSSProperties & Record<'--shape', string> = {
    '--shape': `${demo.width} / ${demo.height}`,
    containerType: 'size',
  };
  return (
    <div ref={screen} className={mx('flex min-h-0 flex-col bg-base-surface', fill && 'flex-1')}>
      <div
        className={mx(
          'grid min-h-0 w-full place-items-center',
          fill
            ? 'bg-black max-lg:[aspect-ratio:var(--shape)] lg:flex-1'
            : // On a phone held sideways, no taller than leaves room for the controls.
              '[aspect-ratio:var(--shape)] [@media(max-height:30rem)]:max-h-[calc(100lvh-5rem)] [@media(max-height:30rem)]:bg-black [:fullscreen>&]:max-h-none [:fullscreen>&]:flex-1 [:fullscreen>&]:bg-black [:fullscreen>&]:[aspect-ratio:auto]',
        )}
        style={shape}
      >
        {/* As large as the picture fits, so that captions sit on the picture and not on the bars beside it. */}
        <div
          className="relative"
          style={{
            width: `min(100cqw, 100cqh * ${demo.width / demo.height})`,
            aspectRatio: `${demo.width} / ${demo.height}`,
            containerType: 'size',
          }}
        >
          <video
            ref={playback.videoRef}
            poster={demo.poster}
            playsInline
            preload="metadata"
            className="size-full"
            // With the browser's own controls a tap shows those.
            onClick={({ currentTarget }) => currentTarget.controls || playback.toggle()}
          >
            {demo.videos.map(({ src, type }) => (
              <source key={src} src={src} type={type} />
            ))}
            {/* For a phone's own full-screen player, which shows none of this page. */}
            {demo.captions && <track kind="captions" label="English" srcLang="en" src={demo.captions.file} />}
          </video>
          {captions && <Captions captions={demo.captions} time={playback.time} />}
          {!playback.playing && playback.time === 0 && (
            <Layout.Flex center classNames="pointer-events-none absolute inset-0">
              <Button.Root
                variant="primary"
                size="lg"
                icon="ph--play--fill"
                label="Play the demo"
                iconOnly
                onClick={playback.toggle}
                classNames="pointer-events-auto rounded-full"
              />
            </Layout.Flex>
          )}
        </div>
      </div>
      <div className="border-t border-separator px-3">
        <Timeline demo={demo} playback={playback} />
      </div>
      <div className="px-1 pb-1">
        <Transport
          demo={demo}
          playback={playback}
          captions={captions}
          onCaptions={toggleCaptions}
          onFullscreen={toggleFullscreen}
        />
      </div>
    </div>
  );
};

/** What is known about a demo, under tabs. */
export const About = ({ playing, classNames }: { playing: PlayingDemo; classNames: string }) => {
  const { demo, playback } = playing;
  const [tab, setTab] = useState('Chapters');
  const tabs = [
    { name: 'Chapters', View: ChaptersView },
    ...(demo.spec ? [{ name: 'Spec', View: SpecView }] : []),
    { name: 'Recording', View: RecordingView },
    ...(demo.script ? [{ name: 'Script', View: ScriptView }] : []),
    ...(demo.prompt ? [{ name: 'Prompt', View: PromptView }] : []),
  ];
  const seekAndPlay = (to: number) => {
    playback.seek(to);
    playback.play();
  };
  return (
    <Tabs.Root
      value={tab}
      onValueChange={setTab}
      classNames={mx('flex min-h-0 min-w-0 flex-col', classNames)}
    >
      <Tabs.List
        aria-label="About this demo"
        classNames="h-10 shrink-0 items-center border-b border-separator px-1"
      >
        {tabs.map(({ name }) => (
          <Tabs.Trigger key={name} value={name} label={name} />
        ))}
        <Tabs.Indicator />
      </Tabs.List>
      {tabs.map(({ name, View }) => (
        <Tabs.Content key={name} value={name} classNames="min-h-0 flex-1 p-0">
          <ScrollArea.Root orientation="vertical" classNames="h-full">
            <ScrollArea.Viewport>
              <View demo={demo} chapter={playback.chapter} seek={seekAndPlay} />
            </ScrollArea.Viewport>
          </ScrollArea.Root>
        </Tabs.Content>
      ))}
    </Tabs.Root>
  );
};

/** Chooses between the demos of a bundle that has several. */
export const Picker = ({
  demos,
  demo,
  classNames,
}: {
  demos: Manifest['demos'];
  demo: BundledDemo;
  classNames: string;
}) => {
  const items: Array<Select.Option> = demos.map(({ id, title }) => ({ value: id, label: title }));
  return (
    items.length > 1 && (
      <Select.Root
        items={items}
        value={[demo.id]}
        onValueChange={({ value }) => value[0] && (location.hash = value[0])}
      >
        <Select.Trigger aria-label="Choose a demo" classNames={classNames} />
        <Select.Content>
          {items.map((item) => (
            <Select.Item key={item.value} item={item} />
          ))}
        </Select.Content>
      </Select.Root>
    )
  );
};

const download = (href: string) => {
  const link = document.createElement('a');
  link.href = href;
  link.download = '';
  link.click();
};

export const Downloads = ({
  demo,
  archive,
  variant,
}: {
  demo: BundledDemo;
  archive?: string | undefined;
  variant: 'outline' | 'ghost';
}) => {
  const files = [
    ...demo.videos.map(({ src }) => ({ href: src, label: `Video, ${src.split('.').at(-1)?.toUpperCase()}` })),
    ...(demo.captions?.burned ? [{ href: demo.captions.burned, label: 'Video with captions drawn in' }] : []),
    ...(demo.captions ? [{ href: demo.captions.file, label: 'Captions' }] : []),
    ...(archive ? [{ href: archive, label: 'Everything' }] : []),
  ];
  return (
    <Menu.Root onSelect={({ value }) => download(value)}>
      <Menu.Trigger asChild>
        {variant === 'outline' ? (
          <Button.Root
            variant="outline"
            icon="ph--download-simple--regular"
            label="Download"
            iconOnly
            classNames="m-0"
          />
        ) : (
          <Button.Root variant="ghost" icon="ph--download-simple--regular">
            <span className="max-sm:sr-only">Download</span>
          </Button.Root>
        )}
      </Menu.Trigger>
      <Menu.Content>
        {files.map(({ href, label }) => (
          <Menu.Item key={href} item={{ value: href, label }} />
        ))}
      </Menu.Content>
    </Menu.Root>
  );
};
