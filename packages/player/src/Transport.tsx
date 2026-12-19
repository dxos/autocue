import * as Button from '@dxos/react-ui/Button';
import * as Input from '@dxos/react-ui/Input';
import * as Select from '@dxos/react-ui/Select';
import * as Toolbar from '@dxos/react-ui/Toolbar';

import type { BundledDemo } from '../../cli/src/Manifest.ts';
import { clock } from './time.ts';
import { type Playback, RATES } from './usePlayback.ts';

const RATE_ITEMS: Array<Select.Option> = RATES.map((rate) => ({
  value: String(rate),
  label: `${rate}\u00d7`,
}));

type TransportProps = {
  demo: BundledDemo;
  playback: Playback;
  captions: boolean;
  onCaptions: () => void;
  onFullscreen: () => void;
};

export const Transport = ({ demo, playback, captions, onCaptions, onFullscreen }: TransportProps) => (
  <Toolbar.Root aria-label="Playback">
    <Button.Root
      variant="ghost"
      icon="ph--skip-back--regular"
      label="Previous chapter"
      iconOnly
      onClick={playback.previousChapter}
    />
    <Button.Root
      variant="primary"
      icon={playback.playing ? 'ph--pause--fill' : 'ph--play--fill'}
      label={playback.playing ? 'Pause' : 'Play'}
      iconOnly
      onClick={playback.toggle}
    />
    <Button.Root
      variant="ghost"
      icon="ph--skip-forward--regular"
      label="Next chapter"
      iconOnly
      onClick={playback.nextChapter}
    />
    <span className="shrink-0 px-1 font-mono text-sm whitespace-nowrap tabular-nums">
      {clock(playback.time)}
      <span className="text-fg-muted"> / {clock(demo.seconds)}</span>
    </span>
    <Toolbar.Text classNames="min-w-0 flex-1 truncate font-medium max-sm:invisible">
      {demo.chapters[playback.chapter]?.title}
    </Toolbar.Text>
    {demo.voice && (
      <>
        <Button.Root
          variant="ghost"
          icon={playback.muted ? 'ph--speaker-x--regular' : 'ph--speaker-high--regular'}
          label={playback.muted ? 'Unmute' : 'Mute'}
          iconOnly
          onClick={playback.toggleMute}
        />
        <Input.Slider
          classNames="hidden w-20 md:flex"
          min={0}
          max={1}
          step={0.05}
          value={[playback.muted ? 0 : playback.volume]}
          onValueChange={([volume = 0]) => playback.setVolume(volume)}
          aria-label="Volume"
        />
      </>
    )}
    {demo.captions && (
      <Button.Root
        variant={captions ? 'default' : 'ghost'}
        icon={captions ? 'ph--closed-captioning--fill' : 'ph--closed-captioning--regular'}
        label="Captions"
        iconOnly
        aria-pressed={captions}
        onClick={onCaptions}
      />
    )}
    <Select.Root
      items={RATE_ITEMS}
      value={[String(playback.rate)]}
      onValueChange={({ value }) => value[0] && playback.setRate(Number(value[0]))}
    >
      <Select.Trigger aria-label="Speed" classNames="w-20 shrink-0 font-mono max-sm:hidden" />
      <Select.Content>
        {RATE_ITEMS.map((item) => (
          <Select.Item key={item.value} item={item} />
        ))}
      </Select.Content>
    </Select.Root>
    <Button.Root
      variant="ghost"
      icon="ph--corners-out--regular"
      label="Full screen"
      iconOnly
      onClick={onFullscreen}
    />
  </Toolbar.Root>
);
