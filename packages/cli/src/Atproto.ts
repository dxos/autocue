import type {
  LoopbackRedirectURI,
  NodeSavedSession,
  NodeSavedState,
  OAuthSession,
} from '@atproto/oauth-client-node';
import { Config, Console, Deferred, Effect, FileSystem, Path, Predicate, Schema } from 'effect';
import { HttpServer, HttpServerRequest, HttpServerResponse } from 'effect/http';

import { fail, failedTo } from './AutocueError.ts';
import { POST_COLLECTION } from './Bluesky.ts';
import { BLUESKY_SCOPE, clientMetadata, SCOPE } from './ClientMetadata.ts';
import { configDirectory } from './Directories.ts';
import { exec } from './Exec.ts';
import { localPort, localServer } from './LocalServer.ts';
import { readJson } from './Timeline.ts';
import { COLLECTION } from './Wisp.ts';

/**
 * Signs in to the person's own Atmosphere account, over OAuth. The password goes to their server's page, never through
 * here. What the server grants is kept in a file that only they can read.
 */

/** What the OAuth library saves. Only it reads the parts. */
const SavedSession = Schema.declare(
  (value): value is NodeSavedSession =>
    Predicate.hasProperty(value, 'dpopJwk') && Predicate.hasProperty(value, 'tokenSet'),
);
const Account = Schema.Struct({
  did: Schema.String,
  handle: Schema.optional(Schema.String),
  session: SavedSession,
});
type Account = typeof Account.Type;

const accountFile = Effect.gen(function* () {
  const path = yield* Path.Path;
  return path.join(yield* configDirectory, 'account.json');
});

const readAccount = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const file = yield* accountFile;
  const exists = yield* fs.exists(file).pipe(Effect.mapError(failedTo('read your sign-in')));
  return exists ? yield* readJson(Account, file) : undefined;
});

const writeAccount = Effect.fnUntraced(function* (account: Account) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const file = yield* accountFile;
  // Beside it and then renamed, so that stopping halfway cannot lose a token the server has already replaced.
  const next = `${file}.${process.pid}`;
  yield* Effect.gen(function* () {
    yield* fs.makeDirectory(path.dirname(file), { recursive: true, mode: 0o700 });
    yield* fs.writeFileString(next, JSON.stringify(account), { mode: 0o600 });
    yield* fs.chmod(next, 0o600);
    yield* fs.rename(next, file);
  }).pipe(Effect.mapError(failedTo('save your sign-in')));
});

const deleteAccount = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  yield* fs.remove(yield* accountFile, { force: true }).pipe(Effect.mapError(failedTo('sign out')));
});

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
  // The library calls these itself. They are not tied to who called it, so that a token it was given is always saved.
  const run = Effect.runPromiseWith(yield* Effect.context<FileSystem.FileSystem | Path.Path>());
  // Loaded here because nothing else needs it, and it is slow to load.
  const atproto = yield* Effect.tryPromise({
    try: () => import('@atproto/oauth-client-node'),
    catch: failedTo('set up signing in'),
  });
  const states = new Map<string, NodeSavedState>();
  return yield* Effect.try({
    try: () => {
      const metadata = local
        ? atproto.atprotoLoopbackClientMetadata(
            atproto.buildAtprotoLoopbackClientId({
              scope: BLUESKY_SCOPE,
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
          get: (did) =>
            run(Effect.map(readAccount, (account) => (account?.did === did ? account.session : undefined))),
          set: (did, session) =>
            run(
              Effect.flatMap(readAccount, (account) =>
                writeAccount({ did, handle: account?.did === did ? account.handle : undefined, session }),
              ),
            ),
          del: () => run(deleteAccount),
        },
      });
    },
    catch: failedTo('set up signing in'),
  });
});

const page = (text: string) =>
  `<!doctype html><meta charset="utf-8"><title>Autocue</title><style>:root{color-scheme:light dark}body{font:1.1rem system-ui;display:grid;place-items:center;min-height:90vh}</style><p>${text}</p>`;

/** Waits on this computer for the browser to come back from the account's server, and shows it `reply`. */
const listen = Effect.gen(function* () {
  const callback = yield* Deferred.make<URLSearchParams>();
  const reply = yield* Deferred.make<string>();
  const answer = Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest;
    const url = new URL(request.url, 'http://127.0.0.1');
    if (url.pathname !== '/callback') {
      return HttpServerResponse.empty({ status: 404 });
    }
    yield* Deferred.succeed(callback, url.searchParams);
    return HttpServerResponse.html(page(yield* Deferred.await(reply))).pipe(
      HttpServerResponse.setHeader('connection', 'close'),
    );
  });
  yield* HttpServer.serveEffect(Effect.interruptible(answer));
  return {
    port: yield* localPort,
    callback: Deferred.await(callback),
    reply: (text: string) => Deferred.succeed(reply, text),
  };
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

export type Permission = { collection: string; action: 'create' | 'delete' };

/** Whether a granted scope covers this. A sign-in keeps the scope it was given, and autocue has asked for more since. */
export const grants = (scope: string, { collection, action }: Permission) => {
  const granted = scope.split(' ');
  return (
    granted.some((each) => each.startsWith('blob')) &&
    granted.some((each) => {
      const [resource = '', query = ''] = each.split('?');
      const actions = new URLSearchParams(query).getAll('action');
      // With no actions named, all of them are allowed.
      return resource === `repo:${collection}` && (actions.length === 0 || actions.includes(action));
    })
  );
};

export const allows = (session: OAuthSession, permission: Permission) =>
  Effect.tryPromise({
    try: () => session.getTokenInfo(false),
    catch: failedTo('see what your sign-in allows'),
  }).pipe(Effect.map(({ scope }) => grants(scope, permission)));

const name = ({ did, handle }: { did: string; handle?: string | undefined }) => handle ?? did;

export const login = Effect.fn('login')(
  function* (options: { account: string; browser: boolean; bluesky: boolean }) {
    const { port, callback, reply } = yield* listen;
    const client = yield* makeClient(port);
    const account = options.account.replace(/^@/, '');
    const attempt = <A>(run: (signal: AbortSignal) => Promise<A>) =>
      Effect.tryPromise({ try: run, catch: failedTo(`sign in as ${account}`) });
    const scope = options.bluesky ? BLUESKY_SCOPE : SCOPE;
    const url = yield* attempt((signal) => client.authorize(account, { scope, signal }));
    yield* Console.error(`Sign in on your account's own page:\n${url}`);
    if (options.browser) {
      yield* openBrowser(url.href);
    }
    const params = yield* callback.pipe(
      Effect.timeoutOrElse({
        duration: '10 minutes',
        orElse: () => Effect.fail(fail('nobody signed in within 10 minutes')),
      }),
    );
    return yield* Effect.gen(function* () {
      if (params.get('error') === 'access_denied') {
        return yield* fail('the sign-in was declined');
      }
      const { session } = yield* attempt(() => client.callback(params));
      const needed: ReadonlyArray<Permission> = [
        { collection: COLLECTION, action: 'delete' },
        ...(options.bluesky ? [{ collection: POST_COLLECTION, action: 'create' } as const] : []),
      ];
      for (const permission of needed) {
        if (!(yield* allows(session, permission))) {
          yield* Effect.ignore(attempt(() => session.signOut()));
          return yield* fail(
            `could not sign in as ${account}: the server did not allow autocue to write ${permission.collection} records`,
          );
        }
      }
      const { handle } = yield* attempt(() => client.identityResolver.resolve(session.did));
      const saved = yield* readAccount;
      if (!saved) {
        return yield* fail(`could not sign in as ${account}: the session was not saved`);
      }
      const known: string | undefined = handle === 'handle.invalid' ? undefined : handle;
      yield* writeAccount({ ...saved, handle: known });
      const did: string = session.did;
      return { did, handle: known };
    }).pipe(
      Effect.tap((account) => reply(`Signed in as ${name(account)}. You can close this page.`)),
      Effect.tapError(() => reply('Autocue could not sign in. The terminal says why.')),
    );
  },
  Effect.scoped,
  Effect.provide(localServer),
  Effect.catchTag('ServeError', (error) => Effect.fail(failedTo('wait for the browser')(error.cause))),
);

export type SignedIn = { did: string; name: string; session: OAuthSession };

/** The account that `login` left, with its tokens renewed if they were old. */
export const signedIn = Effect.gen(function* () {
  const account = yield* readAccount;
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
  const account = yield* readAccount;
  if (!account) {
    return undefined;
  }
  const client = yield* makeClient();
  yield* Effect.tryPromise(() => client.revoke(account.did)).pipe(Effect.ignore);
  yield* deleteAccount;
  return name(account);
});
