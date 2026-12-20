import * as Button from '@dxos/react-ui/Button';
import * as Menu from '@dxos/react-ui/Menu';
import { Effect } from 'effect';

import { handleOf, nameOf, Portrait } from './Portrait.tsx';
import { signOut, useViewer } from './session.ts';
import { useAskToSignIn } from './SignIn.tsx';

/** In the site's header. */
export const Account = () => {
  const viewer = useViewer();
  const ask = useAskToSignIn();
  return viewer ? (
    <Menu.Root onSelect={() => void Effect.runFork(signOut)}>
      <Menu.Trigger aria-label={`Signed in as ${nameOf(viewer)}`} className="flex rounded-full">
        <Portrait account={viewer} />
      </Menu.Trigger>
      <Menu.Content>
        <Menu.ItemGroup>
          <Menu.ItemGroupLabel>{handleOf(viewer) ?? nameOf(viewer)}</Menu.ItemGroupLabel>
          <Menu.Item item={{ value: 'sign-out', label: 'Sign out' }} />
        </Menu.ItemGroup>
      </Menu.Content>
    </Menu.Root>
  ) : (
    <Button.Root variant="primary" onClick={ask}>
      Log in
    </Button.Root>
  );
};
