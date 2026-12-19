import type { OAuthClientMetadataInput } from '@atproto/oauth-client-node';

/** What autocue tells an atproto server about itself when someone signs in. autocue.dev serves it at `client_id`. */

/** Enough to add and delete demos, the posts about them, and their files. */
export const SCOPE =
  'atproto repo:place.wisp.fs?action=create&action=delete repo:app.bsky.feed.post?action=create&action=delete blob:*/*';

/** What 0.3.0 asks for, whose sign-in a server would refuse if this were not listed too. */
const SCOPE_0_3 =
  'repo:place.wisp.fs?action=create&action=update&action=delete repo:app.bsky.feed.post?action=create';

export const CLIENT_ID = 'https://autocue.dev/oauth-client-metadata.json';

export const clientMetadata: OAuthClientMetadataInput = {
  client_id: CLIENT_ID,
  client_name: 'Autocue',
  client_uri: 'https://autocue.dev',
  // A server takes any port here, as the CLI listens on whichever is free.
  redirect_uris: ['http://127.0.0.1/callback'],
  response_types: ['code'],
  grant_types: ['authorization_code', 'refresh_token'],
  scope: `${SCOPE} ${SCOPE_0_3}`,
  token_endpoint_auth_method: 'none',
  application_type: 'native',
  dpop_bound_access_tokens: true,
};
