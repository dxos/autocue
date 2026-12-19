import * as Avatar from '@dxos/react-ui/Avatar';

/** An account's handle, or nothing for one whose handle does not work, which only has its ID. */
export const handleOf = ({ handle }: { handle: string }) => (handle.startsWith('did:') ? undefined : handle);
/** What to call an account. */
export const nameOf = (account: { handle: string; name?: string }) =>
  account.name ?? handleOf(account) ?? 'Unknown handle';

const HUES = ['blue', 'cyan', 'emerald', 'amber', 'rose', 'purple', 'indigo', 'orange'] as const;
/** Always the same for an account, to tell those without a picture apart. */
const hueOf = (did: string) =>
  HUES[[...did].reduce((sum, character) => sum + character.charCodeAt(0), 0) % HUES.length];

export const Portrait = ({
  account,
  classNames,
}: {
  account: { did: string; handle: string; name?: string; avatar?: string };
  classNames?: string;
}) => (
  <Avatar.Root
    src={account.avatar}
    fallback={nameOf(account).slice(0, 1)}
    hue={hueOf(account.did)}
    aria-hidden
    classNames={classNames}
  />
);
