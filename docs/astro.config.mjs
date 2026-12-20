import { createHash } from 'node:crypto';
import { appendFileSync, globSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import sitemap from '@astrojs/sitemap';
import starlight from '@astrojs/starlight';
import { defineConfig } from 'astro/config';

/**
 * Lets every page run the site's own scripts and Cloudflare's statistics, and nothing else. It also keeps other sites
 * from framing one. A sign-in is kept in the browser's storage, which all pages share. The Worker gives a demo's page
 * the same policy.
 */
const policy = {
  name: 'policy',
  hooks: {
    'astro:build:done': ({ dir }) => {
      const root = fileURLToPath(dir);
      const scripts = globSync('**/*.html', { cwd: root }).flatMap((page) =>
        Array.from(
          readFileSync(`${root}/${page}`, 'utf8').matchAll(
            /<script(?![^>]*(?:\ssrc=|type="application\/json"))[^>]*>([\s\S]*?)<\/script>/g,
          ),
          ([, script]) => `'sha256-${createHash('sha256').update(script).digest('base64')}'`,
        ),
      );
      const rules = [
        "default-src 'none'",
        // WebAssembly is for the search. Cloudflare adds its script for visitor statistics to each page it serves.
        `script-src 'self' 'wasm-unsafe-eval' https://static.cloudflareinsights.com/beacon.min.js/ ${[...new Set(scripts)].sort().join(' ')}`,
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: https://cdn.bsky.app",
        "media-src 'self' data: blob:",
        "font-src 'self' data:",
        "worker-src 'self'",
        // Signing in and liking go to the server of whoever does, which can be anywhere, and on this computer in a test.
        "connect-src 'self' https: http://127.0.0.1:* http://localhost:*",
        "base-uri 'none'",
        "form-action 'self'",
        "frame-ancestors 'none'",
      ];
      const header = `  Content-Security-Policy: ${rules.join('; ')}`;
      if (header.length > 2_000) {
        throw new Error(
          `Cloudflare drops a header line over 2000 characters, and the policy has ${header.length}`,
        );
      }
      appendFileSync(`${root}/_headers`, `/*\n${header}\n`);
    },
  },
};

export default defineConfig({
  site: 'https://autocue.dev',
  integrations: [
    policy,
    // Neither is for finding: one waits for the server to fill it, and the other ends a sign-in.
    sitemap({ filter: (page) => !/\/(demo-page|signed-in)\/$/.test(page) }),
    starlight({
      title: 'Autocue',
      description: 'Describe a demo of your web app, and have your coding agent record it.',
      favicon: '/icon.svg',
      // For whatever cannot read an SVG, such as the links on a Bluesky profile.
      head: [{ tag: 'link', attrs: { rel: 'icon', type: 'image/png', sizes: '192x192', href: '/icon.png' } }],
      customCss: ['./src/styles/custom.css'],
      components: {
        Footer: './src/components/Footer.astro',
        Header: './src/components/Header.astro',
        Search: './src/components/Search.astro',
        SiteTitle: './src/components/SiteTitle.astro',
      },
      social: [
        { icon: 'blueSky', label: 'Bluesky', href: 'https://bsky.app/profile/autocue.dev' },
        { icon: 'github', label: 'GitHub', href: 'https://github.com/dxos/autocue' },
      ],
      sidebar: [
        {
          label: 'Start',
          items: ['start/install', 'start/first-demo', 'start/publish'],
        },
        {
          label: 'Guides',
          items: [
            'guides/how-it-works',
            'guides/prompts',
            'guides/your-app',
            'guides/flows',
            'guides/trimming',
            'guides/captions',
            'guides/voice-over',
            'guides/side-by-side',
            'guides/sharing',
            'guides/ci',
            {
              label: 'Without an agent',
              items: ['guides/without-an-agent', 'guides/sessions', 'guides/record-yourself'],
            },
            'guides/troubleshooting',
          ],
        },
        {
          label: 'Reference',
          items: [
            'reference/commands',
            'reference/config',
            'reference/flow',
            'reference/gestures',
            'reference/files',
          ],
        },
      ],
    }),
  ],
});
