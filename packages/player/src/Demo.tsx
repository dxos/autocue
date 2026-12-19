import * as Button from '@dxos/react-ui/Button';
import * as Layout from '@dxos/react-ui/Layout';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import * as Tabs from '@dxos/react-ui/Tabs';
import { type CSSProperties, type ReactNode, useCallback, useRef, useState } from 'react';

import type { BundledDemo } from '../../cli/src/Manifest.ts';
import { Captions } from './Captions.tsx';
import { Shortcuts, useShortcuts } from './Shortcuts.tsx';
import { useStored } from './storage.ts';
import { Timeline } from './Timeline.tsx';
import { Transport } from './Transport.tsx';
import { usePlayback } from './usePlayback.ts';
import { ChaptersView, PromptView, RecordingView, ScriptView, SpecView } from './views.tsx';

type DemoProps = { demo: BundledDemo; startAt: number; header: (actions: ReactNode) => ReactNode };

/** One demo: the video and its controls, beside what is known about it. */
export const Demo = ({ demo, startAt, header }: DemoProps) => {
  const playback = usePlayback(demo, startAt);
  const screen = useRef<HTMLDivElement>(null);
  const [captions, setCaptions] = useStored('captions', 'on');
  const [tab, setTab] = useState('Chapters');
  const [help, setHelp] = useState(false);
  const { videoRef, seek, play } = playback;

  const toggleCaptions = () => setCaptions(captions === 'on' ? 'off' : 'on');
  const toggleFullscreen = useCallback(() => {
    const change = document.fullscreenElement
      ? document.exitFullscreen()
      : screen.current?.requestFullscreen();
    // Refused where the page is embedded without leave to fill the screen.
    change?.catch(() => {});
  }, []);
  useShortcuts({ playback, toggleCaptions, toggleFullscreen, showHelp: () => setHelp(true) });

  const tabs = [
    { name: 'Chapters', View: ChaptersView },
    ...(demo.spec ? [{ name: 'Spec', View: SpecView }] : []),
    { name: 'Recording', View: RecordingView },
    ...(demo.script ? [{ name: 'Script', View: ScriptView }] : []),
    ...(demo.prompt ? [{ name: 'Prompt', View: PromptView }] : []),
  ];
  const seekAndPlay = (to: number) => {
    seek(to);
    play();
  };

  const shape: CSSProperties & Record<'--shape', string> = {
    '--shape': `${demo.width} / ${demo.height}`,
    containerType: 'size',
  };

  return (
    <div className="grid min-h-dvh grid-cols-1 content-start bg-base-surface text-fg lg:h-dvh lg:content-stretch lg:grid-cols-[minmax(0,1fr)_26rem]">
      <main className="flex min-h-0 min-w-0 flex-col">
        {header(
          <Button.Root
            variant="ghost"
            icon="ph--keyboard--regular"
            label="Keyboard shortcuts"
            iconOnly
            onClick={() => setHelp(true)}
          />,
        )}
        <div ref={screen} className="flex min-h-0 flex-1 flex-col bg-base-surface">
          <div
            className="grid min-h-0 place-items-center bg-black max-lg:[aspect-ratio:var(--shape)] lg:flex-1"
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
                ref={videoRef}
                poster={demo.poster}
                playsInline
                preload="metadata"
                className="size-full"
                onClick={playback.toggle}
              >
                {demo.videos.map(({ src, type }) => (
                  <source key={src} src={src} type={type} />
                ))}
                {/* For a phone's own full-screen player, which shows none of this page. */}
                {demo.captions && (
                  <track kind="captions" label="English" srcLang="en" src={demo.captions.file} />
                )}
              </video>
              {captions === 'on' && <Captions captions={demo.captions} time={playback.time} />}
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
              captions={captions === 'on'}
              onCaptions={toggleCaptions}
              onFullscreen={toggleFullscreen}
            />
          </div>
        </div>
      </main>
      <Tabs.Root
        value={tab}
        onValueChange={setTab}
        classNames="flex min-h-0 min-w-0 flex-col border-separator max-lg:border-t lg:border-s"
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
            <ScrollArea.Root orientation="vertical">
              <ScrollArea.Viewport>
                <View demo={demo} chapter={playback.chapter} seek={seekAndPlay} />
              </ScrollArea.Viewport>
            </ScrollArea.Root>
          </Tabs.Content>
        ))}
      </Tabs.Root>
      <Shortcuts open={help} onOpenChange={setHelp} />
    </div>
  );
};
