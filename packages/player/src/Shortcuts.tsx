import * as Dialog from '@dxos/react-ui/Dialog';
import * as Layout from '@dxos/react-ui/Layout';
import { Fragment, useEffect } from 'react';

import { type Playback, RATES } from './usePlayback.ts';

const SHORTCUTS: ReadonlyArray<readonly [ReadonlyArray<string>, string]> = [
  [['Space', 'K'], 'Play or pause'],
  [['\u2190', '\u2192'], 'Back or forward 5 seconds'],
  [['J', 'L'], 'Back or forward 10 seconds'],
  [['[', ']'], 'Previous or next chapter'],
  [['<', '>'], 'Slower or faster'],
  [['M'], 'Mute'],
  [['C'], 'Captions'],
  [['F'], 'Full screen'],
  [['?'], 'This list'],
];

export const Shortcuts = ({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) => (
  <Dialog.Root open={open} onOpenChange={(details) => onOpenChange(details.open)}>
    <Dialog.Content>
      <Dialog.Header>
        <Dialog.Title>Keyboard shortcuts</Dialog.Title>
        <Dialog.CloseTrigger />
      </Dialog.Header>
      <Dialog.Body>
        <Layout.Grid cols={['max', 'fill']} gap="sm" align="center" grow={false}>
          {SHORTCUTS.map(([keys, what]) => (
            <Fragment key={what}>
              <Layout.Flex gap="xs">
                {keys.map((key) => (
                  <kbd
                    key={key}
                    className="rounded-xs border border-separator bg-input-surface px-1.5 font-mono text-xs"
                  >
                    {key}
                  </kbd>
                ))}
              </Layout.Flex>
              <span>{what}</span>
            </Fragment>
          ))}
        </Layout.Grid>
      </Dialog.Body>
    </Dialog.Content>
  </Dialog.Root>
);

type Actions = {
  playback: Playback;
  toggleCaptions: () => void;
  toggleFullscreen: () => void;
  showHelp: () => void;
};

/** The keys, wherever focus is, except where a control wants them for itself. */
export const useShortcuts = ({ playback, toggleCaptions, toggleFullscreen, showHelp }: Actions) => {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const { target, key } = event;
      const within = (selector: string) => target instanceof Element && target.closest(selector) !== null;
      if (
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        within('input, textarea, [role=dialog], [role=listbox], [role=combobox]') ||
        (key === ' ' && within('button, a')) ||
        (key.startsWith('Arrow') && within('[role=slider], [role=tablist], [role=toolbar]'))
      ) {
        return;
      }
      const { rate } = playback;
      const action = {
        ' ': playback.toggle,
        '<': () => playback.setRate(RATES.findLast((each) => each < rate) ?? rate),
        '>': () => playback.setRate(RATES.find((each) => each > rate) ?? rate),
        '?': showHelp,
        '[': playback.previousChapter,
        ']': playback.nextChapter,
        arrowleft: () => playback.skip(-5),
        arrowright: () => playback.skip(5),
        c: toggleCaptions,
        f: toggleFullscreen,
        j: () => playback.skip(-10),
        k: playback.toggle,
        l: () => playback.skip(10),
        m: playback.toggleMute,
      }[key.toLowerCase()];
      if (action) {
        event.preventDefault();
        action();
      }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  });
};
