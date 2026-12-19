import {
  CompositeDidDocumentResolver,
  CompositeHandleResolver,
  DohJsonHandleResolver,
  LocalActorResolver,
  PlcDidDocumentResolver,
  WebDidDocumentResolver,
  WellKnownHandleResolver,
} from '@atcute/identity-resolver';
import { isActorIdentifier } from '@atcute/lexicons/syntax';
import { Schema } from 'effect';

import { type Blob, COLLECTION, Site } from '../../cli/src/Wisp.ts';

/** Reads public records and files from the server of whoever published them. */

export class NotFound extends Error {}

export type Publisher = { did: string; handle: string; pds: string };

const TIMEOUT = 10_000;
const MAX_JSON = 4_000_000;

/** Reads a whole reply, unless it is longer than any that autocue writes. */
export const readText = async (response: Response, limit = MAX_JSON) => {
  const { body } = response;
  if (!body) {
    return '';
  }
  const decoder = new TextDecoder();
  let text = '';
  let size = 0;
  for await (const chunk of body) {
    size += chunk.byteLength;
    if (size > limit) {
      throw new NotFound('it is too large');
    }
    text += decoder.decode(chunk, { stream: true });
  }
  return text + decoder.decode();
};

/** Finds the account by handle or DID, and checks that each names the other. */
export const findPublisher = async (actor: string, plcUrl: string): Promise<Publisher> => {
  if (!isActorIdentifier(actor)) {
    throw new NotFound(`${actor} is not a handle`);
  }
  const resolver = new LocalActorResolver({
    handleResolver: new CompositeHandleResolver({
      methods: {
        dns: new DohJsonHandleResolver({ dohUrl: 'https://cloudflare-dns.com/dns-query' }),
        http: new WellKnownHandleResolver(),
      },
    }),
    didDocumentResolver: new CompositeDidDocumentResolver({
      methods: { plc: new PlcDidDocumentResolver({ apiUrl: plcUrl }), web: new WebDidDocumentResolver() },
    }),
  });
  const { did, handle, pds } = await resolver
    .resolve(actor, { signal: AbortSignal.timeout(TIMEOUT) })
    .catch(() => {
      throw new NotFound(`there is no account ${actor}`);
    });
  const { protocol, origin } = new URL(pds);
  // Only a directory on this computer, in a test, may point at a server without TLS.
  if (protocol !== 'https:' && !plcUrl.startsWith('http://')) {
    throw new NotFound(`the server of ${actor} is not secure`);
  }
  return { did, handle, pds: origin };
};

const Record = Schema.Struct({ value: Site });

export const readSite = async ({ did, pds }: Publisher, name: string): Promise<Site> => {
  const query = new URLSearchParams({ repo: did, collection: COLLECTION, rkey: name });
  const response = await fetch(`${pds}/xrpc/com.atproto.repo.getRecord?${query}`, {
    signal: AbortSignal.timeout(TIMEOUT),
  });
  // A server answers 400 for a record that is not there.
  if (response.status === 400 || response.status === 404) {
    throw new NotFound(`there is no demo named ${name}`);
  }
  if (!response.ok) {
    throw new Error(`${pds} answered ${response.status}`);
  }
  const body = JSON.parse(await readText(response));
  try {
    return Schema.decodeUnknownSync(Record)(body).value;
  } catch {
    throw new NotFound(`${name} is not a demo`);
  }
};

export const readBlob = async ({ did, pds }: Publisher, { ref }: Blob): Promise<Response> => {
  const query = new URLSearchParams({ did, cid: ref.$link });
  const response = await fetch(`${pds}/xrpc/com.atproto.sync.getBlob?${query}`);
  if (!response.ok) {
    throw new Error(`${pds} answered ${response.status} for a file`);
  }
  return response;
};
