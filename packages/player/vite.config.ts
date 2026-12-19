import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { ThemePlugin } from '@dxos/ui-theme/plugin';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

import { licenses } from './licenses.ts';

const PHOSPHOR = join(import.meta.dirname, 'node_modules/@phosphor-icons/core/assets');
const ICONS = 'virtual:icons';
const PLACEHOLDER = '__ICON_SPRITE__';

/**
 * Collects every icon named in a module that reaches the page, React UI's own included, into one sprite. React UI would
 * otherwise ask the host for `/icons.svg`, which a bundle cannot count on.
 */
const iconSprite = (): Plugin => {
  const names = new Set<string>();
  const symbol = (icon: string) => {
    const [, name, weight = 'regular'] = icon.split('--');
    const file = join(PHOSPHOR, weight, `${name}${weight === 'regular' ? '' : `-${weight}`}.svg`);
    if (!existsSync(file)) {
      return [];
    }
    const body = readFileSync(file, 'utf8')
      .replace(/^[\s\S]*?<svg[^>]*>/, '')
      .replace(/<\/svg>\s*$/, '');
    return [`<symbol id="${icon}" viewBox="0 0 256 256" fill="currentColor">${body}</symbol>`];
  };
  return {
    name: 'icon-sprite',
    resolveId: (id) => (id === ICONS ? `\0${ICONS}` : undefined),
    load: (id) => (id === `\0${ICONS}` ? `export default ${JSON.stringify(PLACEHOLDER)};` : undefined),
    transform: (code) => {
      for (const [name] of code.matchAll(/ph--[a-z0-9-]+--(?:regular|bold|fill|light|thin|duotone)/g)) {
        names.add(name);
      }
      return undefined;
    },
    // Every module has been read by now.
    renderChunk: (code) => {
      const sprite = `<svg xmlns="http://www.w3.org/2000/svg"><defs>${[...names].toSorted().flatMap(symbol).join('')}</defs></svg>`;
      return code.replace(new RegExp(`(["'\`])${PLACEHOLDER}\\1`), () => JSON.stringify(sprite));
    },
  };
};

/** Folds the script and styles into the page, so that a bundle opens straight from a disk, where modules do not load. */
const singleFile = (): Plugin => ({
  name: 'single-file',
  enforce: 'post',
  generateBundle: (_, bundle) => {
    const page = bundle['index.html'];
    if (page?.type !== 'asset') {
      throw new Error('there is no index.html to fold into');
    }
    let html = String(page.source);
    for (const [name, file] of Object.entries(bundle)) {
      if (file.type === 'chunk') {
        html = html.replace(
          new RegExp(`<script[^>]*src="[^"]*${file.fileName}"[^>]*></script>`),
          // A function, as `$` in the code would otherwise mean something.
          () => `<script type="module">${file.code.replaceAll('</script', '<\\/script')}</script>`,
        );
        delete bundle[name];
      } else if (name.endsWith('.css')) {
        html = html.replace(
          new RegExp(`<link[^>]*href="[^"]*${file.fileName}"[^>]*>`),
          () => `<style>${String(file.source)}</style>`,
        );
        delete bundle[name];
      }
    }
    const left = Object.keys(bundle).filter((name) => !['index.html', 'licenses.md'].includes(name));
    if (left.length > 0) {
      throw new Error(`these are not in the page: ${left.join(', ')}`);
    }
    page.source = html;
  },
});

/** `--mode site` makes the part of autocue.dev that is not static, for the docs to load. Otherwise, a bundle's page. */
export default defineConfig(({ mode }) => {
  const site = mode === 'site';
  return {
    resolve: {
      // React UI's helpers import these Node modules, which its own packages stand in for in a browser.
      alias: [
        { find: /^(node:)?util$/, replacement: '@dxos/node-std/util' },
        { find: /^(node:)?crypto$/, replacement: '@dxos/node-std/crypto' },
      ],
    },
    // The site loads its files from where the docs put them.
    base: site ? '/app/' : '/',
    plugins: [react(), iconSprite(), ThemePlugin(), licenses(), ...(site ? [] : [singleFile()])],
    build: {
      outDir: site ? 'dist/site' : 'dist',
      emptyOutDir: site,
      // The first with `light-dark()`. For older ones it is rewritten in a way that loses React UI's colours.
      target: ['chrome123', 'edge123', 'firefox120', 'safari17.5'],
      modulePreload: false,
      cssCodeSplit: false,
      chunkSizeWarningLimit: 2_000,
      reportCompressedSize: false,
      ...(site
        ? {
            manifest: 'manifest.json',
            rolldownOptions: {
              input: 'src/site/main.tsx',
              output: {
                entryFileNames: '[name]-[hash].js',
                chunkFileNames: '[name]-[hash].js',
                assetFileNames: '[name]-[hash][extname]',
              },
            },
          }
        : {
            assetsInlineLimit: Number.MAX_SAFE_INTEGER,
            rolldownOptions: { output: { codeSplitting: false } },
          }),
    },
  };
});
