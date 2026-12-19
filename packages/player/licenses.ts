import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';

import type { Plugin } from 'vite';

const MODULES = join(import.meta.dirname, 'node_modules');

/** The folder of the installed package that a file belongs to. */
const packageOf = (file: string): string | undefined => {
  const match = /^\0?(.*\/node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(file);
  return match?.[1] && existsSync(join(match[1], 'package.json')) ? match[1] : undefined;
};

/** Fonts and styles come in through CSS, which leaves no trace of the package they were in. */
const stylePackages = (css: string) => {
  const theme = dirname(dirname(realpathSync(join(MODULES, '@dxos/ui-theme'))));
  const fonts = ['@fontsource', '@fontsource-variable'].flatMap((scope) =>
    readdirSync(join(theme, scope))
      .filter((name) => new RegExp(`font-family:\\s*["']?${name.replaceAll('-', ' ')}`, 'i').test(css))
      .map((name) => join(theme, scope, name)),
  );
  return [join(theme, 'tailwindcss'), ...fonts];
};

const describe = (directory: string) => {
  const { name, version, license }: { name: string; version: string; license?: string } = JSON.parse(
    readFileSync(join(directory, 'package.json'), 'utf8'),
  );
  const file = readdirSync(directory).find((entry) => /^licen[cs]e/i.test(entry));
  const text = file ? readFileSync(join(directory, file), 'utf8').trim() : '';
  if (!text && !license) {
    throw new Error(`${name} says nothing about its license`);
  }
  return {
    name: `${name} ${version}`,
    entry: [`## ${name} ${version}`, license, text].filter(Boolean).join('\n\n'),
  };
};

/** Writes `licenses.md`, with the license of everything that ends up in the page. */
export const licenses = (): Plugin => ({
  name: 'licenses',
  // After Vite has written the stylesheet.
  enforce: 'post',
  generateBundle(_, bundle) {
    const files = Object.values(bundle);
    const scripts = files.flatMap((file) => (file.type === 'chunk' ? file.moduleIds : []));
    const css = files
      .map((file) => (file.type === 'asset' && file.fileName.endsWith('.css') ? String(file.source) : ''))
      .join('');
    const packages = new Set([
      ...scripts.flatMap((id) => packageOf(id) ?? []),
      join(MODULES, '@phosphor-icons/core'),
      ...stylePackages(css),
    ]);
    const entries = new Map([...packages].map(describe).map(({ name, entry }) => [name, entry]));
    const source = [
      '# Licenses\n\nThe demo page has code, fonts and icons from these packages.',
      ...[...entries].toSorted(([left], [right]) => left.localeCompare(right)).map(([, entry]) => entry),
    ].join('\n\n');
    this.emitFile({ type: 'asset', fileName: 'licenses.md', source: `${source}\n` });
  },
});
