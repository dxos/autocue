import * as Button from '@dxos/react-ui/Button';
import * as Menu from '@dxos/react-ui/Menu';
import * as Select from '@dxos/react-ui/Select';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import { useEffect, useState } from 'react';

import icon from '../../../docs/public/icon.svg?inline';
import logoDark from '../../../docs/src/assets/logo-dark.svg?inline';
import logoLight from '../../../docs/src/assets/logo-light.svg?inline';
import type { Manifest } from '../../cli/src/Manifest.ts';
import { Demo } from './Demo.tsx';
import { parseHash } from './time.ts';

const download = (href: string) => {
  const link = document.createElement('a');
  link.href = href;
  link.download = '';
  link.click();
};

const Logo = () => (
  <a
    href="https://autocue.dev"
    target="_blank"
    rel="noopener"
    className="relative mx-2 shrink-0 rounded-sm outline-offset-4 focus-visible:outline-2 sm:-top-px"
  >
    <picture>
      <source media="(width < 40rem)" srcSet={icon} />
      <source media="(prefers-color-scheme: dark)" srcSet={logoDark} />
      <img src={logoLight} alt="Autocue" className="h-4 w-auto" />
    </picture>
  </a>
);

export const App = ({ manifest }: { manifest: Manifest }) => {
  const { demos, archive } = manifest;
  const [place, setPlace] = useState(() => parseHash(location.hash));
  useEffect(() => {
    const onHash = () => setPlace(parseHash(location.hash));
    addEventListener('hashchange', onHash);
    return () => removeEventListener('hashchange', onHash);
  }, []);
  const demo = demos.find(({ id }) => id === place.id) ?? demos[0];

  const items: Array<Select.Option> = demos.map(({ id, title }) => ({ value: id, label: title }));
  const downloads = [
    ...demo.videos.map(({ src }) => ({ href: src, label: `Video, ${src.split('.').at(-1)?.toUpperCase()}` })),
    ...(demo.captions?.burned ? [{ href: demo.captions.burned, label: 'Video with captions drawn in' }] : []),
    ...(demo.captions ? [{ href: demo.captions.file, label: 'Captions' }] : []),
    ...(archive ? [{ href: archive, label: 'Everything' }] : []),
  ];

  return (
    <Demo
      key={`${demo.id}:${place.at}`}
      demo={demo}
      startAt={place.at ?? 0}
      header={(actions) => (
        <Toolbar.Root aria-label="Demo" classNames="h-10 shrink-0 border-b border-separator px-1">
          <Logo />
          <h1 className="ms-1 min-w-0 truncate border-s border-separator ps-3 font-medium">
            {manifest.title}
          </h1>
          {manifest.publisher && (
            <span className="mx-2 min-w-0 truncate text-fg-muted">by {manifest.publisher}</span>
          )}
          {demos.length > 1 && (
            <Select.Root
              items={items}
              value={[demo.id]}
              onValueChange={({ value }) => value[0] && (location.hash = value[0])}
            >
              <Select.Trigger aria-label="Choose a demo" classNames="w-60" />
              <Select.Content>
                {items.map((item) => (
                  <Select.Item key={item.value} item={item} />
                ))}
              </Select.Content>
            </Select.Root>
          )}
          <Toolbar.Separator variant="gap" />
          <Menu.Root onSelect={({ value }) => download(value)}>
            <Menu.Trigger asChild>
              <Button.Root variant="ghost" icon="ph--download-simple--regular" label="Download" />
            </Menu.Trigger>
            <Menu.Content>
              {downloads.map(({ href, label }) => (
                <Menu.Item key={href} item={{ value: href, label }} />
              ))}
            </Menu.Content>
          </Menu.Root>
          {actions}
        </Toolbar.Root>
      )}
    />
  );
};
