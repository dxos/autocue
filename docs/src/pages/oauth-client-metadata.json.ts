import type { APIRoute } from 'astro';

import { clientMetadata } from '../../../packages/cli/src/ClientMetadata.ts';

/** An atproto server reads this when someone runs `autocue login`. Its address is the CLI's `client_id`. */
export const GET: APIRoute = () => Response.json(clientMetadata);
