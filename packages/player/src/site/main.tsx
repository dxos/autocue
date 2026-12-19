import '@dxos-theme';
import '@dxos/react-ui/theme.css';
import * as Theme from '@dxos/react-ui/Theme';
import { Effect } from 'effect';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { createRoot } from 'react-dom/client';

import type { Manifest } from '../../../cli/src/Manifest.ts';
import { useDarkClass } from '../dark.ts';
import { serveIcons } from '../icons.ts';
import { Account } from './Account.tsx';
import { DemoPage } from './DemoPage.tsx';
import { Explore } from './Explore.tsx';
import { finishSignIn } from './session.ts';
import { SignInProvider } from './SignIn.tsx';

/** The parts of autocue.dev that are not static: Explore, a published demo, and who is signed in. */

serveIcons();

/** Follows the site's own switch between light and dark. */
const useDark = () =>
  useSyncExternalStore(
    (listener) => {
      const observer = new MutationObserver(listener);
      observer.observe(document.documentElement, { attributeFilter: ['data-theme'] });
      return () => observer.disconnect();
    },
    () => document.documentElement.dataset.theme === 'dark',
  );

const SignedIn = () => {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    Effect.runFork(
      Effect.match(finishSignIn, {
        onSuccess: (next) => location.replace(next),
        onFailure: () => setFailed(true),
      }),
    );
  }, []);
  return failed ? (
    <p>
      You are not signed in. <a href="/explore/">Go back to Explore</a> to try again.
    </p>
  ) : (
    <p>Signing you in…</p>
  );
};

const Page = ({ kind }: { kind: string | undefined }) => {
  switch (kind) {
    case 'explore':
      return <Explore />;
    case 'demo': {
      // Our own server wrote this from a manifest it had already checked.
      const data: { manifest: Manifest; did: string; handle: string; name: string } = JSON.parse(
        document.querySelector('#data')?.textContent ?? '',
      );
      return <DemoPage {...data} />;
    }
    default:
      return <SignedIn />;
  }
};

const App = ({ kind }: { kind: string | undefined }) => {
  const dark = useDark();
  useDarkClass(dark);
  const account = document.querySelector('#account');
  return (
    <Theme.Provider tx={Theme.defaultTx} themeMode={dark ? 'dark' : 'light'}>
      <SignInProvider>
        <Page kind={kind} />
        {account && createPortal(<Account />, account)}
      </SignInProvider>
    </Theme.Provider>
  );
};

const root = document.querySelector<HTMLElement>('#app');
if (root) {
  createRoot(root).render(<App kind={root.dataset.page} />);
}
