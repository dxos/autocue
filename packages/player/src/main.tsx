import { render } from 'preact';

import type { Manifest } from '../../cli/src/Manifest.ts';
import { App } from './App.tsx';

import './style.css';

// `autocue pack` wrote this from a manifest it had already checked.
const manifest: Manifest = JSON.parse(document.querySelector('#manifest')?.textContent ?? '');
render(<App manifest={manifest} />, document.body);
