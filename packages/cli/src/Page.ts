import type { Manifest } from './Manifest.ts';

/** JSON that can sit inside a script element, which the first `</script` in it would otherwise end. */
const embed = (value: unknown) => JSON.stringify(value).replaceAll('<', '\\u003c');

const escapeHtml = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

export const renderPage = (template: string, manifest: Manifest) => {
  const values: Record<string, string> = {
    DESCRIPTION: escapeHtml(manifest.demos[0].description ?? ''),
    MANIFEST: embed(manifest),
    TITLE: escapeHtml(manifest.title),
  };
  return template.replace(/\{\{(DESCRIPTION|MANIFEST|TITLE)\}\}/g, (_, name: string) => values[name] ?? '');
};
