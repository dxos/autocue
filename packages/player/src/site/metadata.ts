import type { OAuthClientMetadataInput } from '@atproto/oauth-client-browser';

/** What autocue.dev tells an account's server about itself when someone signs in there. */

export const APP_VIEW = 'did:web:api.bsky.app#bsky_appview';

/** Liking, commenting, and seeing what one has already liked. */
export const SCOPE = [
  'atproto',
  'repo:app.bsky.feed.like?action=create&action=delete',
  'repo:app.bsky.feed.post?action=create',
  `rpc?lxm=app.bsky.actor.getProfile&lxm=app.bsky.feed.getPosts&aud=${encodeURIComponent(APP_VIEW)}`,
].join(' ');

export const CALLBACK = '/signed-in/';

/** The site serves this at `client_id`. */
export const siteMetadata: OAuthClientMetadataInput = {
  client_id: 'https://autocue.dev/site-client-metadata.json',
  client_name: 'Autocue',
  client_uri: 'https://autocue.dev',
  redirect_uris: [`https://autocue.dev${CALLBACK}`],
  response_types: ['code'],
  grant_types: ['authorization_code', 'refresh_token'],
  scope: SCOPE,
  token_endpoint_auth_method: 'none',
  application_type: 'web',
  dpop_bound_access_tokens: true,
};
