import preact from '@preact/preset-vite';
import { defineConfig, type Plugin } from 'vite';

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
    if (/(src|href)="[^"]*assets\//.test(html)) {
      throw new Error('the page still refers to a separate file');
    }
    page.source = html;
  },
});

export default defineConfig({
  plugins: [preact(), singleFile()],
  build: { target: 'es2022', modulePreload: false, assetsInlineLimit: Number.MAX_SAFE_INTEGER },
});
