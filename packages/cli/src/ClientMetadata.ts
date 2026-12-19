import type { OAuthClientMetadataInput } from '@atproto/oauth-client-node';

/** What autocue tells an atproto server about itself when someone signs in. autocue.dev serves it at `client_id`. */

/** Enough to add, replace and delete `place.wisp.fs` records and their files, and nothing else in the account. */
export const SCOPE = 'atproto repo:place.wisp.fs?action=create&action=update&action=delete blob:*/*';

export const CLIENT_ID = 'https://autocue.dev/oauth-client-metadata.json';

export const clientMetadata: OAuthClientMetadataInput = {
  client_id: CLIENT_ID,
  client_name: 'Autocue',
  client_uri: 'https://autocue.dev',
  // A server takes any port here, as the CLI listens on whichever is free.
  redirect_uris: ['http://127.0.0.1/callback'],
  response_types: ['code'],
  grant_types: ['authorization_code', 'refresh_token'],
  scope: SCOPE,
  token_endpoint_auth_method: 'none',
  application_type: 'native',
  dpop_bound_access_tokens: true,
};
