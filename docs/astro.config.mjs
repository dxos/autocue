import starlight from '@astrojs/starlight';
import { defineConfig } from 'astro/config';

export default defineConfig({
  // A host sets these, as the docs have no address of their own yet.
  site: process.env.SITE_URL,
  base: process.env.BASE_PATH,
  integrations: [
    starlight({
      title: 'Autocue',
      description: 'Record demos of any web app from a script.',
      customCss: ['./src/styles/custom.css'],
      components: { SiteTitle: './src/components/SiteTitle.astro' },
      sidebar: [
        {
          label: 'Start',
          items: ['start/install', 'start/first-demo', 'start/your-app'],
        },
        {
          label: 'Guides',
          items: [
            'guides/flows',
            'guides/by-hand',
            'guides/agents',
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
