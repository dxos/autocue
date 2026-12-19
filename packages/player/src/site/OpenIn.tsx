import * as Menu from '@dxos/react-ui/Menu';
import type { ReactNode } from 'react';

// Each app's own icon, from its site.
import blacksky from './apps/blacksky.png';
import bluesky from './apps/bluesky.png';
import deer from './apps/deer.png';
import mu from './apps/mu.png';
import redDwarf from './apps/red-dwarf.png';
import wisp from './apps/wisp.png';
import witchsky from './apps/witchsky.png';

/** The apps that show Bluesky posts, and take an address of the same form. */
const CLIENTS: ReadonlyArray<readonly [name: string, host: string, icon: string]> = [
  ['Bluesky', 'bsky.app', bluesky],
  ['Blacksky', 'blacksky.community', blacksky],
  ['Deer', 'deer.social', deer],
  ['Mu', 'mu.social', mu],
  ['Red Dwarf', 'reddwarf.app', redDwarf],
  ['Witchsky', 'witchsky.app', witchsky],
];

const Place = ({ label, icon, url }: { label: string; icon: string; url: string }) => (
  <Menu.Item item={{ value: url, label }}>
    <img src={icon} alt="" className="size-5 shrink-0 rounded-sm" />
    <Menu.ItemText>{label}</Menu.ItemText>
    <Menu.ItemIcon icon="ph--arrow-up-right--regular" />
  </Menu.Item>
);

/** Offers every app that can show an account, or a post of theirs, or the demo's files. */
export const OpenIn = ({
  did,
  post,
  demo,
  children,
}: {
  did: string;
  /** The post's at:// address. The account itself without one. */
  post?: string | undefined;
  /** The demo's name, to offer its own copy of the page too. */
  demo?: string;
  /** The trigger. */
  children: ReactNode;
}) => {
  const social = demo === undefined || post !== undefined;
  const path = `profile/${did}${post ? `/post/${post.split('/').at(-1)}` : ''}`;
  return (
    <Menu.Root onSelect={({ value }) => open(value, '_blank', 'noopener')}>
      <Menu.Trigger asChild>{children}</Menu.Trigger>
      <Menu.Content>
        {social &&
          CLIENTS.map(([label, host, icon]) => (
            <Place key={host} label={label} icon={icon} url={`https://${host}/${path}`} />
          ))}
        {demo !== undefined && (
          <>
            {social && <Menu.Separator />}
            <Place label="wisp.place" icon={wisp} url={`https://sites.wisp.place/${did}/${demo}/`} />
          </>
        )}
      </Menu.Content>
    </Menu.Root>
  );
};
