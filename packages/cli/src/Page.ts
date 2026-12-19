import type { Manifest } from './Manifest.ts';

/** JSON that can sit inside a script element, which the first `</script` in it would otherwise end. */
const embed = (value: unknown) => JSON.stringify(value).replaceAll('<', '\\u003c');

const escapeHtml = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

/** The page's own meta tags, for a page with an address. Link previews need absolute ones. */
export type Address = { url: string; image: string };

export const renderPage = (template: string, manifest: Manifest, address?: Address) => {
  const meta = address
    ? [
        ['property="og:type"', 'video.other'],
        ['property="og:url"', address.url],
        ['property="og:image"', address.image],
        ['name="twitter:card"', 'summary_large_image'],
      ]
    : [];
  const values: Record<string, string> = {
    DESCRIPTION: escapeHtml(manifest.demos[0].description ?? ''),
    MANIFEST: embed(manifest),
    META: meta
      .map(([name, content = '']) => `<meta ${name} content="${escapeHtml(content)}" />`)
      .join('\n    '),
    TITLE: escapeHtml(manifest.title),
  };
  return template.replace(
    /\{\{(DESCRIPTION|MANIFEST|META|TITLE)\}\}/g,
    (_, name: string) => values[name] ?? '',
  );
};
