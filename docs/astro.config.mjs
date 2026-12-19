import sitemap from '@astrojs/sitemap';
import starlight from '@astrojs/starlight';
import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://autocue.dev',
  redirects: { '/guides/by-hand': '/guides/sessions/' },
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
        SiteTitle: './src/components/SiteTitle.astro',
      },
      social: [{ icon: 'github', label: 'GitHub', href: 'https://github.com/dxos/autocue' }],
      sidebar: [
        {
          label: 'Start',
          items: ['start/install', 'start/first-demo', 'start/publish'],
        },
        {
          label: 'Guides',
          items: [
            'guides/your-app',
            'guides/trimming',
            'guides/captions',
            'guides/voice-over',
            'guides/side-by-side',
            'guides/sharing',
            'guides/ci',
            'guides/troubleshooting',
            {
              label: 'Drive it manually',
              items: ['guides/without-an-agent', 'guides/flows', 'guides/sessions', 'guides/record-yourself'],
            },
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
            'reference/how-it-works',
          ],
        },
      ],
    }),
  ],
});
