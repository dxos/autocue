import '@dxos-theme';
import '@dxos/react-ui/theme.css';
import * as Theme from '@dxos/react-ui/Theme';
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import sprite from 'virtual:icons';

import type { Manifest } from '../../cli/src/Manifest.ts';
import { App } from './App.tsx';

// React UI asks the site's root for its icons, which a bundle in a folder does not have. The page answers for itself.
const fetchFromNetwork = globalThis.fetch.bind(globalThis);
globalThis.fetch = (input, init) =>
  String(input) === '/icons.svg'
    ? Promise.resolve(new Response(sprite, { headers: { 'content-type': 'image/svg+xml' } }))
    : fetchFromNetwork(input, init);

const Root = ({ manifest }: { manifest: Manifest }) => {
  const [dark, setDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(() => {
    const query = matchMedia('(prefers-color-scheme: dark)');
    const update = () => setDark(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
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
