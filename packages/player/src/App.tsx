import * as Button from '@dxos/react-ui/Button';
import * as Toolbar from '@dxos/react-ui/Toolbar';

import icon from '../../../docs/public/icon.svg?inline';
import logoDark from '../../../docs/src/assets/logo-dark.svg?inline';
import logoLight from '../../../docs/src/assets/logo-light.svg?inline';
import type { BundledDemo, Manifest } from '../../cli/src/Manifest.ts';
import { About, Downloads, Picker, Screen, useChosen, useDemo } from './Demo.tsx';
import { Shortcuts } from './Shortcuts.tsx';

const Logo = () => (
  <a
    href="https://autocue.dev"
    target="_blank"
    rel="noopener"
    className="relative mx-2 shrink-0 rounded-sm outline-offset-4 focus-visible:outline-2 lg:-top-px"
  >
    <picture>
      <source media="(width < 64rem)" srcSet={icon} />
      <source media="(prefers-color-scheme: dark)" srcSet={logoDark} />
      <img src={logoLight} alt="Autocue" className="h-4 w-auto max-lg:h-7" />
    </picture>
  </a>
);

/** The page inside a bundle, which fills the window. */
export const App = ({ manifest }: { manifest: Manifest }) => {
  const { demo, startAt, key } = useChosen(manifest);
  return <DemoPage key={key} manifest={manifest} demo={demo} startAt={startAt} />;
};

const DemoPage = ({
  manifest,
  demo,
  startAt,
}: {
  manifest: Manifest;
  demo: BundledDemo;
  startAt: number;
}) => {
  const playing = useDemo(demo, startAt);
  return (
    <div className="grid min-h-dvh grid-cols-1 content-start bg-base-surface text-fg lg:h-dvh lg:content-stretch lg:grid-cols-[minmax(0,1fr)_26rem]">
      <main className="flex min-h-0 min-w-0 flex-col">
        <Toolbar.Root
          aria-label="Demo"
          classNames="shrink-0 border-b border-separator px-1 max-lg:py-0.5 max-sm:flex-wrap lg:h-10"
        >
          <Logo />
          <div className="ms-1 flex min-w-0 border-s border-separator ps-3 max-lg:flex-col max-lg:leading-tight max-sm:flex-1 lg:items-baseline lg:gap-2">
            <h1 className="truncate font-medium max-lg:text-sm/tight">{manifest.title}</h1>
            {manifest.author && (
              <p className="truncate text-fg-muted max-lg:text-xs/tight">by {manifest.author}</p>
            )}
          </div>
          <Picker
            demos={manifest.demos}
            demo={demo}
            classNames="w-60 max-sm:order-last max-sm:w-auto max-sm:basis-full sm:shrink-0"
          />
          <Toolbar.Separator variant="gap" classNames="max-sm:hidden" />
          <Downloads demo={demo} archive={manifest.archive} variant="ghost" />
          <Button.Root
            variant="ghost"
            icon="ph--keyboard--regular"
            label="Keyboard shortcuts"
            iconOnly
            classNames="pointer-coarse:hidden"
            onClick={() => playing.setHelp(true)}
          />
        </Toolbar.Root>
        <Screen playing={playing} fill />
      </main>
      <About playing={playing} classNames="border-separator max-lg:border-t lg:border-s" />
      <Shortcuts open={playing.help} onOpenChange={playing.setHelp} />
    </div>
  );
};
