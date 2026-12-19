import starlight from '@astrojs/starlight';
import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://autocue.dev',
  integrations: [
    starlight({
      title: 'Autocue',
      description: 'Describe a demo of your web app, and have your coding agent record it.',
      customCss: ['./src/styles/custom.css'],
      components: { Footer: './src/components/Footer.astro', SiteTitle: './src/components/SiteTitle.astro' },
      social: [{ icon: 'github', label: 'GitHub', href: 'https://github.com/dxos/autocue' }],
      sidebar: [
        {
          label: 'Start',
          items: ['start/install', 'start/first-demo', 'start/by-hand', 'start/your-app'],
        },
        {
          label: 'Guides',
          items: [
            'guides/agents',
            'guides/flows',
            'guides/by-hand',
            'guides/trimming',
            'guides/captions',
            'guides/voice-over',
            'guides/side-by-side',
            'guides/record-yourself',
            'guides/sharing',
            'guides/ci',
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
            'reference/how-it-works',
          ],
        },
      ],
    }),
  ],
});
