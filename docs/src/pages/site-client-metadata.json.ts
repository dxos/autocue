import type { APIRoute } from 'astro';

import { siteMetadata } from '../../../packages/player/src/site/metadata.ts';

/** An atproto server reads this when someone signs in on this site. Its address is the site's `client_id`. */
export const GET: APIRoute = () => Response.json(siteMetadata);
