import '@dxos-theme';
import '@dxos/react-ui/theme.css';
import * as Theme from '@dxos/react-ui/Theme';
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';

import type { Manifest } from '../../cli/src/Manifest.ts';
import { App } from './App.tsx';
import { useDarkClass } from './dark.ts';
import { serveIcons } from './icons.ts';

serveIcons();

const Root = ({ manifest }: { manifest: Manifest }) => {
  const [dark, setDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(() => {
    const query = matchMedia('(prefers-color-scheme: dark)');
    const update = () => setDark(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  useDarkClass(dark);
  return (
    <Theme.Provider tx={Theme.defaultTx} themeMode={dark ? 'dark' : 'light'}>
      <App manifest={manifest} />
    </Theme.Provider>
  );
};

// `autocue pack` wrote this from a manifest it had already checked.
const manifest: Manifest = JSON.parse(document.querySelector('#manifest')?.textContent ?? '');
const root = document.querySelector('#root');
if (root) {
  createRoot(root).render(<Root manifest={manifest} />);
}
