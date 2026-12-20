import sitemap from '@astrojs/sitemap';
import starlight from '@astrojs/starlight';
import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://autocue.dev',
  integrations: [
    // Neither is for finding: one waits for the server to fill it, and the other ends a sign-in.
    sitemap({ filter: (page) => !/\/(demo-page|signed-in)\/$/.test(page) }),
    starlight({
      title: 'Autocue',
      description: 'Describe a demo of your web app, and have your coding agent record it.',
      favicon: '/icon.svg',
      // For whatever cannot read an SVG, such as the links on a Bluesky profile.
      head: [{ tag: 'link', attrs: { rel: 'icon', type: 'image/png', sizes: '192x192', href: '/icon.png' } }],
      logo: {
        dark: './src/assets/logo-dark.svg',
        light: './src/assets/logo-light.svg',
        replacesTitle: true,
      },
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
