import { chmod, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

import type {
  LoopbackRedirectURI,
  NodeSavedSession,
  NodeSavedState,
  OAuthSession,
} from '@atproto/oauth-client-node';
import { Config, Console, Deferred, Effect } from 'effect';

import { AutocueError, fail, failedTo } from './AutocueError.ts';
import { clientMetadata, SCOPE } from './ClientMetadata.ts';
import { exec } from './Exec.ts';
import { COLLECTION } from './Wisp.ts';

/**
 * Signs in to the person's own Atmosphere account, over OAuth. The password goes to their server's page, never through
 * here. What the server grants is kept in a file that only they can read.
 */

type Account = { did: string; handle?: string | undefined; session: NodeSavedSession };

const accountFile = () => {
  const { XDG_CONFIG_HOME, APPDATA } = process.env;
  const home = XDG_CONFIG_HOME || (process.platform === 'win32' && APPDATA) || join(homedir(), '.config');
  return join(home, 'autocue', 'account.json');
};

const readAccount = async (): Promise<Account | undefined> => {
  const text = await readFile(accountFile(), 'utf8').catch(() => undefined);
  return text === undefined ? undefined : JSON.parse(text);
};

const writeAccount = async (account: Account) => {
  const file = accountFile();
  await mkdir(dirname(file), { recursive: true, mode: 0o700 });
  // Beside it and then renamed, so that stopping halfway cannot lose a token the server has already replaced.
  const next = `${file}.${process.pid}`;
  await writeFile(next, JSON.stringify(account), { mode: 0o600 });
  await chmod(next, 0o600);
  await rename(next, file);
};

const deleteAccount = () => rm(accountFile(), { force: true });

/** `port` is where a sign-in is being waited for. */
const makeClient = Effect.fnUntraced(function* (port?: number) {
  const redirect: LoopbackRedirectURI = port
    ? `http://127.0.0.1:${port}/callback`
    : 'http://127.0.0.1/callback';
  const directory = yield* Config.String('AUTOCUE_PLC_URL').pipe(
    Config.withDefault('https://plc.directory'),
    Effect.mapError(failedTo('read AUTOCUE_PLC_URL')),
  );
  // A directory on this computer means servers on this computer, which cannot read autocue.dev's metadata.
  const local = directory.startsWith('http://');
  return yield* Effect.tryPromise({
    try: async () => {
      // Loaded here because nothing else needs it, and it is slow to load.
      const atproto = await import('@atproto/oauth-client-node');
      const states = new Map<string, NodeSavedState>();
      const metadata = local
        ? atproto.atprotoLoopbackClientMetadata(
            atproto.buildAtprotoLoopbackClientId({
              scope: SCOPE,
              redirect_uris: ['http://127.0.0.1/callback'],
            }),
          )
        : clientMetadata;
      return new atproto.NodeOAuthClient({
        clientMetadata: { ...metadata, redirect_uris: [redirect] },
        plcDirectoryUrl: directory,
        allowHttp: local,
        requestLock: atproto.requestLocalLock,
        stateStore: {
          get: (key) => states.get(key),
          set: (key, value) => void states.set(key, value),
          del: (key) => void states.delete(key),
        },
        sessionStore: {
          get: async (did) => {
            const account = await readAccount();
            return account?.did === did ? account.session : undefined;
          },
          set: async (did, session) => {
            const account = await readAccount();
            await writeAccount({ did, handle: account?.did === did ? account.handle : undefined, session });
          },
          del: deleteAccount,
        },
      });
    },
    catch: failedTo('set up signing in'),
  });
});

const page = (text: string) =>
  `<!doctype html><meta charset="utf-8"><title>Autocue</title><style>:root{color-scheme:light dark}body{font:1.1rem system-ui;display:grid;place-items:center;min-height:90vh}</style><p>${text}</p>`;

type Callback = { params: URLSearchParams; answer: (text: string) => void };

/** Waits on this computer for the browser to come back from the account's server. */
const listen = Effect.gen(function* () {
  const callback = yield* Deferred.make<Callback>();
  const server = yield* Effect.acquireRelease(
    Effect.callback<ReturnType<typeof createServer>, AutocueError>((resume) => {
      const server = createServer((request, response) => {
        const url = new URL(request.url ?? '/', 'http://127.0.0.1');
        if (url.pathname !== '/callback') {
          response.writeHead(404).end();
          return;
        }
        const answer = (text: string) =>
          response
            .writeHead(200, { 'content-type': 'text/html; charset=utf-8', connection: 'close' })
            .end(page(text));
        Effect.runSync(Deferred.succeed(callback, { params: url.searchParams, answer }));
      });
      server.once('error', (error) => resume(Effect.fail(failedTo('wait for the browser')(error))));
      server.listen(0, '127.0.0.1', () => resume(Effect.succeed(server)));
    }),
    (server) => Effect.sync(() => server.close()),
  );
  const address = server.address();
  if (typeof address !== 'object' || !address) {
    return yield* fail('could not wait for the browser');
  }
  return { port: address.port, callback: Deferred.await(callback) };
});

const openBrowser = (url: string) => {
  const open = {
    darwin: exec('open', [url]),
    win32: exec('rundll32', ['url.dll,FileProtocolHandler', url]),
    linux: exec('xdg-open', [url]),
  };
  // The address is printed as well, for when there is no browser to open.
  const { platform } = process;
  return (platform === 'darwin' || platform === 'win32' ? open[platform] : open.linux).pipe(Effect.ignore);
};

/** Whether a granted scope covers this on published demos. Sign-ins from before autocue could delete do not. */
export const grants = (scope: string, action: 'create' | 'delete') => {
  const granted = scope.split(' ');
  return (
    granted.some((each) => each.startsWith('blob')) &&
    granted.some((each) => {
      const [resource = '', query = ''] = each.split('?');
      const actions = new URLSearchParams(query).getAll('action');
      // With no actions named, all of them are allowed.
      return resource === `repo:${COLLECTION}` && (actions.length === 0 || actions.includes(action));
    })
  );
};

export const allows = async (session: OAuthSession, action: 'create' | 'delete') =>
  grants((await session.getTokenInfo(false)).scope, action);

const name = ({ did, handle }: { did: string; handle?: string | undefined }) => handle ?? did;

export const login = Effect.fn('login')(function* (options: { account: string; browser: boolean }) {
  const { port, callback } = yield* listen;
  const client = yield* makeClient(port);
  const account = options.account.replace(/^@/, '');
  const url = yield* Effect.tryPromise({
    try: (signal) => client.authorize(account, { scope: SCOPE, signal }),
    catch: failedTo(`sign in as ${account}`),
  });
  yield* Console.error(`Sign in on your account's own page:\n${url}`);
  if (options.browser) {
    yield* openBrowser(url.href);
  }
  const { params, answer } = yield* callback.pipe(
    Effect.timeoutOrElse({
      duration: '10 minutes',
      orElse: () => Effect.fail(fail('nobody signed in within 10 minutes')),
    }),
  );
  return yield* Effect.tryPromise({
    try: async () => {
      const { session } = await client.callback(params);
      if (!(await allows(session, 'delete'))) {
        await session.signOut();
        throw new Error(`the server did not allow autocue to write ${COLLECTION} records`);
      }
      const { handle } = await client.identityResolver.resolve(session.did);
      const saved = await readAccount();
      if (!saved) {
        throw new Error('the session was not saved');
      }
      const known: string | undefined = handle === 'handle.invalid' ? undefined : handle;
      await writeAccount({ ...saved, handle: known });
      const did: string = session.did;
      return { did, handle: known };
    },
    catch: (cause) =>
      params.get('error') === 'access_denied'
        ? fail('the sign-in was declined')
        : failedTo(`sign in as ${account}`)(cause),
  }).pipe(
    Effect.tap((account) =>
      Effect.sync(() => answer(`Signed in as ${name(account)}. You can close this page.`)),
    ),
    Effect.tapError(() => Effect.sync(() => answer('Autocue could not sign in. The terminal says why.'))),
  );
}, Effect.scoped);

const saved = Effect.tryPromise({ try: readAccount, catch: failedTo('read your sign-in') });

export type SignedIn = { did: string; name: string; session: OAuthSession };

/** The account that `login` left, with its tokens renewed if they were old. */
export const signedIn = Effect.gen(function* () {
  const account = yield* saved;
  if (!account) {
    return yield* fail('sign in first: autocue login <your handle>');
  }
  const client = yield* makeClient();
  const session = yield* Effect.tryPromise({
    try: () => client.restore(account.did),
    catch: (cause) =>
      fail(
        `${failedTo(`use your sign-in as ${name(account)}`)(cause).message}. Run \`autocue login\` again.`,
      ),
  });
  const result: SignedIn = { did: account.did, name: name(account), session };
  return result;
});

/** Forgets the account here, and asks its server to end the session. */
export const logout = Effect.gen(function* () {
  const account = yield* saved;
  if (!account) {
    return undefined;
  }
  const client = yield* makeClient();
  yield* Effect.tryPromise(() => client.revoke(account.did)).pipe(Effect.ignore);
  yield* Effect.tryPromise({ try: deleteAccount, catch: failedTo('sign out') });
  return name(account);
});
