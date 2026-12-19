/**
 * Answers for the demo's files, which Cloudflare's static files do only in whole. Safari plays a video only from a server
 * that gives the parts it asks for. Everything else on the site is served without this Worker.
 */

type Env = { ASSETS: Fetcher };

export default {
  fetch: async (request, env) => {
    const response = await env.ASSETS.fetch(request);
    const [, from = '', to = ''] = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range') ?? '') ?? [];
    if (response.status !== 200 || (!from && !to)) {
      return response;
    }
    const bytes = await response.arrayBuffer();
    const size = bytes.byteLength;
    // `bytes=-100` is the last hundred.
    const start = from ? Number(from) : Math.max(0, size - Number(to));
    const end = from && to ? Math.min(Number(to), size - 1) : size - 1;
    const headers = new Headers(response.headers);
    if (start > end) {
      headers.set('content-range', `bytes */${size}`);
      return new Response(null, { status: 416, headers });
    }
    headers.set('content-range', `bytes ${start}-${end}/${size}`);
    headers.set('content-length', String(end - start + 1));
    return new Response(bytes.slice(start, end + 1), { status: 206, headers });
  },
} satisfies ExportedHandler<Env>;
