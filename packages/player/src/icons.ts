import sprite from 'virtual:icons';

/** React UI asks the site's root for its icons, which no host here has. The page answers for itself. */
export const serveIcons = () => {
  const fetchFromNetwork = globalThis.fetch.bind(globalThis);
  globalThis.fetch = (input, init) =>
    String(input) === '/icons.svg'
      ? Promise.resolve(new Response(sprite, { headers: { 'content-type': 'image/svg+xml' } }))
      : fetchFromNetwork(input, init);
};
