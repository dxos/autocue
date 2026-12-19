import * as Button from '@dxos/react-ui/Button';
import * as Combobox from '@dxos/react-ui/Combobox';
import * as Dialog from '@dxos/react-ui/Dialog';
import * as Field from '@dxos/react-ui/Field';
import * as Icon from '@dxos/react-ui/Icon';
import { Effect } from 'effect';
import { createContext, type ReactNode, useContext, useEffect, useState } from 'react';

import type { Author } from '../../../viewer/src/Api.ts';
// Bluesky's own file, which its brand guidelines say to leave as it is.
import butterfly from './apps/bluesky-butterfly-white.svg';
import { nameOf, Portrait } from './Portrait.tsx';
import { askSite, signIn, signUp } from './session.ts';
import { Toggle } from './Toggle.tsx';

const Ask = createContext<() => void>(() => {});
/** Opens the dialog that signs someone in. */
export const useAskToSignIn = () => useContext(Ask);

/** The accounts that what is typed may mean. */
const useSuggestions = (typed: string) => {
  const [accounts, setAccounts] = useState<ReadonlyArray<Author>>([]);
  useEffect(() => {
    const query = typed.trim().replace(/^@/, '');
    if (query.length < 2) {
      setAccounts([]);
      return;
    }
    // The next letter stops this, so that it asks only once someone pauses.
    const stop = Effect.runCallback(
      Effect.sleep('200 millis').pipe(
        Effect.andThen(askSite<ReadonlyArray<Author>>(`/api/accounts?${new URLSearchParams({ q: query })}`)),
        Effect.match({ onSuccess: setAccounts, onFailure: () => setAccounts([]) }),
      ),
    );
    return () => stop();
  }, [typed]);
  return accounts;
};

const PARTIAL = 'Enter it in full, like alice.bsky.social.';
const UNKNOWN = 'Could not find that account.';
const NO_ANSWER = 'Bluesky did not answer. Try again in a moment.';

/** The field that a handle goes in. Choosing a suggestion signs in with it, and Enter chooses the first. */
const SignInForm = () => {
  const [typed, setTyped] = useState('');
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [problem, setProblem] = useState<string>();
  const accounts = useSuggestions(typed);

  const go = (account: string) => {
    setOpen(false);
    if (!/[.:]/.test(account)) {
      setProblem(PARTIAL);
      return;
    }
    setProblem(undefined);
    setLeaving(true);
    Effect.runFork(
      Effect.tapError(signIn(account), () =>
        Effect.sync(() => {
          setLeaving(false);
          setProblem(UNKNOWN);
        }),
      ),
    );
  };

  return (
    <form
      className="-mt-0.5"
      onSubmit={(event) => {
        event.preventDefault();
        go(typed);
      }}
    >
      <Field.Root {...(problem ? { validationValence: 'error' } : {})}>
        <Combobox.Root
          items={accounts.map(({ handle }) => ({ value: handle, label: handle }))}
          filter={null}
          inputBehavior="autohighlight"
          allowCustomValue
          openOnClick={false}
          open={open && accounts.length > 0}
          onOpenChange={(details) => setOpen(details.open)}
          inputValue={typed}
          onInputValueChange={({ inputValue, reason }) => {
            setTyped(inputValue);
            if (reason === 'input-change') {
              setProblem(undefined);
              setOpen(true);
            }
          }}
          value={[]}
          onValueChange={({ value: [handle] }) => {
            if (handle) {
              setTyped(handle);
              go(handle);
            }
          }}
          positioning={{ sameWidth: true }}
          disabled={leaving}
        >
          <Combobox.Label classNames="sr-only">Your handle</Combobox.Label>
          <Combobox.Control classNames="h-10 border border-separator">
            <Icon.Icon icon="ph--at--regular" classNames="ms-2 me-1.5 shrink-0 text-fg-muted" />
            <Combobox.Input
              placeholder="alice.bsky.social"
              inputMode="url"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              data-autofocus
              required
            />
            <Button.Root
              type="submit"
              variant="ghost"
              icon={leaving ? 'ph--spinner-gap--regular' : 'ph--arrow-right--regular'}
              label="Continue"
              iconOnly
              disabled={leaving}
            />
          </Combobox.Control>
          <Combobox.Content>
            {accounts.map((account) => (
              <Combobox.Item
                key={account.did}
                item={{ value: account.handle, label: account.handle }}
                classNames="h-auto py-1"
              >
                <span className="flex min-w-0 items-center gap-3">
                  <Portrait account={account} />
                  <span className="flex min-w-0 flex-col leading-snug">
                    <span className="truncate font-medium">{nameOf(account)}</span>
                    <span className="truncate text-sm text-fg-muted">{account.handle}</span>
                  </span>
                </span>
              </Combobox.Item>
            ))}
          </Combobox.Content>
        </Combobox.Root>
        <Field.ErrorText>{problem}</Field.ErrorText>
      </Field.Root>
    </form>
  );
};

const SignUp = () => {
  const [state, setState] = useState<'idle' | 'leaving' | 'failed'>('idle');
  return (
    <>
      <Button.Root
        variant="primary"
        classNames="h-10 w-full"
        disabled={state === 'leaving'}
        onClick={() => {
          setState('leaving');
          Effect.runFork(Effect.tapError(signUp, () => Effect.sync(() => setState('failed'))));
        }}
      >
        {/* The space beside it is its own width, as the guidelines ask. */}
        <img src={butterfly} alt="" className="me-2 w-4" />
        Sign up on Bluesky
      </Button.Root>
      {state === 'failed' && (
        <p role="alert" className="mt-2 text-sm">
          {NO_ANSWER}
        </p>
      )}
    </>
  );
};

type Mode = 'in' | 'up';

/** Both sides lie on top of each other, so that the dialog is as tall as the taller one whichever shows. */
const Side = ({ shown, title, children }: { shown: boolean; title: string; children: ReactNode }) => (
  <section inert={!shown} className={`col-start-1 row-start-1 flex flex-col ${shown ? '' : 'invisible'}`}>
    <h2 className="text-lg leading-snug font-semibold">{title}</h2>
    <a
      href="https://atmosphereaccount.com"
      target="_blank"
      rel="noopener"
      className="dx-focus-ring mt-0.5 mb-4 self-start rounded-sm text-sm text-accent-text hover:underline"
    >
      What&apos;s the Atmosphere?
    </a>
    {children}
  </section>
);

export const SignInProvider = ({ children }: { children: ReactNode }) => {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>('in');
  return (
    <Ask.Provider
      value={() => {
        setMode('in');
        setOpen(true);
      }}
    >
      {children}
      <Dialog.Root open={open} onOpenChange={(details) => setOpen(details.open)}>
        <Dialog.Content classNames="w-96 max-w-[calc(100vw-2rem)]">
          <Dialog.Header>
            <Dialog.Title srOnly>{mode === 'in' ? 'Log in' : 'Sign up'}</Dialog.Title>
            <Toggle
              label="Log in or sign up"
              options={[
                ['in', 'Log in'],
                ['up', 'Sign up'],
              ]}
              value={mode}
              onChange={setMode}
              classNames="flex-1 [&>*]:flex-1"
            />
            <Dialog.CloseTrigger />
          </Dialog.Header>
          <Dialog.Body>
            {/* Room for a line under the field, so that saying what is wrong does not move anything. */}
            <div className="grid min-h-36 pt-4">
              <Side shown={mode === 'in'} title="Log in with your Atmosphere account">
                <SignInForm />
              </Side>
              <Side shown={mode === 'up'} title="Get an Atmosphere account">
                <SignUp />
              </Side>
            </div>
          </Dialog.Body>
        </Dialog.Content>
      </Dialog.Root>
    </Ask.Provider>
  );
};
