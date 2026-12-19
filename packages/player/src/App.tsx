import type { ComponentChildren } from 'preact';
import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';

import type { BundledDemo, Manifest } from '../../cli/src/Manifest.ts';
import { Icon } from './Icon.tsx';
import { Player, type Seek } from './Player.tsx';
import { chapterAt, clock, parseHash } from './time.ts';

const Copy = ({ text }: { text: string }) => {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    const timer = copied ? setTimeout(() => setCopied(false), 1_500) : undefined;
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <button
      type="button"
      class="copy"
      onClick={() => navigator.clipboard.writeText(text).then(() => setCopied(true))}
    >
      {copied ? 'Copied' : 'Copy'}
    </button>
  );
};

type ViewProps = { demo: BundledDemo; chapter: number; seek: Seek };

const Chapters = ({ demo, chapter, seek }: ViewProps) => (
  <ol class="chapters">
    {demo.chapters.map(({ at, title }, index) => (
      <li key={at}>
        <button type="button" aria-current={index === chapter ? 'step' : undefined} onClick={() => seek(at)}>
          <span>{title}</span>
          <time>{clock(at)}</time>
        </button>
      </li>
    ))}
  </ol>
);

/** A path that links to the file where the host is known. */
const Path = ({
  path,
  url,
  children,
}: {
  path: string;
  url: string | undefined;
  children?: ComponentChildren;
}) => (
  <p class="path">
    {url ? <a href={url}>{path}</a> : <code>{path}</code>}
    {children}
  </p>
);

const Spec = ({ demo, chapter, seek }: ViewProps) => {
  const { spec } = demo;
  const active = useRef<HTMLButtonElement>(null);
  useEffect(() => active.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), [chapter]);
  if (!spec) {
    return null;
  }
  const { steps, lines, path, section, url, line } = spec;
  return (
    <>
      <Path path={path} url={url && `${url}#L${line}`}>
        {section && ` \u203a ${section}`}
      </Path>
      <div class="code">
        {lines.map((text, index) => {
          const step = steps.find(({ start, end }) => index >= start && index <= end);
          const at = step?.chapter === undefined ? undefined : demo.chapters[step.chapter]?.at;
          const current = step?.chapter === chapter;
          return at === undefined ? (
            <div key={index}>{text || ' '}</div>
          ) : (
            <button
              key={index}
              type="button"
              ref={current && step?.start === index ? active : undefined}
              aria-current={current ? 'step' : undefined}
              onClick={() => seek(at)}
            >
              {text || ' '}
            </button>
          );
        })}
      </div>
    </>
  );
};

const Recording = ({ demo }: ViewProps) => {
  const { recording } = demo;
  const { app, services, details, repository, branch, commit } = recording;
  const rows: ReadonlyArray<readonly [string, string | undefined]> = [
    [
      'Recorded',
      new Date(recording.at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }),
    ],
    ['App', [app?.name, app?.version].filter(Boolean).join(' ') || undefined],
    ['Environment', app?.environment],
    ['Address', recording.url],
    ...Object.entries(services ?? {}),
    ...Object.entries(details ?? {}),
    ['Repository', repository],
    ['Branch', branch],
    ['Commit', commit?.slice(0, 9)],
    ['Browser', `${recording.browser}, ${recording.platform}`],
    ['Screen', `${recording.viewport}, ${recording.theme}`],
    ['Autocue', recording.autocue],
  ];
  return (
    <dl class="facts">
      {rows
        .filter(([, value]) => value)
        .map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value?.startsWith('https://') ? <a href={value}>{value}</a> : value}</dd>
          </div>
        ))}
    </dl>
  );
};

const Script = ({ demo }: ViewProps) =>
  demo.script ? (
    <>
      <Path path={demo.script.path} url={demo.script.url}>
        <Copy text={demo.script.source} />
      </Path>
      <pre class="code">{demo.script.source}</pre>
    </>
  ) : null;

const Prompt = ({ demo }: ViewProps) =>
  demo.prompt ? (
    <>
      <p class="path">
        Give this to an agent to record the demo again.
        <Copy text={demo.prompt} />
      </p>
      <pre class="code">{demo.prompt}</pre>
    </>
  ) : null;

const Demo = ({
  demo,
  archive,
  startAt,
}: {
  demo: BundledDemo;
  archive: string | undefined;
  startAt: number;
}) => {
  const [time, setTime] = useState(startAt);
  const seekRef = useRef<Seek | undefined>(undefined);
  const seek = useCallback<Seek>((to) => seekRef.current?.(to), []);
  const tabs = useMemo(
    () => [
      { name: 'Chapters', View: Chapters },
      ...(demo.spec ? [{ name: 'Spec', View: Spec }] : []),
      { name: 'Recording', View: Recording },
      ...(demo.script ? [{ name: 'Script', View: Script }] : []),
      ...(demo.prompt ? [{ name: 'Prompt', View: Prompt }] : []),
    ],
    [demo],
  );
  const [tab, setTab] = useState('Chapters');
  const active = tabs.find(({ name }) => name === tab) ?? tabs[0];

  const onTabKey = (event: KeyboardEvent) => {
    const move = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    const next =
      tabs[(tabs.findIndex(({ name }) => name === active?.name) + move + tabs.length) % tabs.length];
    if (move && next) {
      event.stopPropagation();
      event.preventDefault();
      setTab(next.name);
      document.getElementById(`tab-${next.name}`)?.focus();
    }
  };

  return (
    <main>
      <section>
        <Player demo={demo} startAt={startAt} onTime={setTime} seekRef={seekRef} />
        <h1>{demo.title}</h1>
        {demo.description && <p>{demo.description}</p>}
        <p class="downloads">
          {demo.videos.map(({ src }) => (
            <a key={src} href={src} download>
              <Icon name="download" />
              {src.split('.').at(-1)?.toUpperCase()}
            </a>
          ))}
          {archive && (
            <a href={archive} download>
              <Icon name="download" />
              Everything
            </a>
          )}
        </p>
      </section>
      <aside>
        <div role="tablist" onKeyDown={onTabKey}>
          {tabs.map(({ name }) => (
            <button
              key={name}
              id={`tab-${name}`}
              type="button"
              role="tab"
              aria-selected={name === active?.name}
              aria-controls="panel"
              tabIndex={name === active?.name ? 0 : -1}
              onClick={() => setTab(name)}
            >
              {name}
            </button>
          ))}
        </div>
        <div id="panel" role="tabpanel" aria-labelledby={`tab-${active?.name}`}>
          {active && <active.View demo={demo} chapter={chapterAt(demo.chapters, time)} seek={seek} />}
        </div>
      </aside>
    </main>
  );
};

export const App = ({ manifest }: { manifest: Manifest }) => {
  const [place, setPlace] = useState(() => parseHash(location.hash));
  useEffect(() => {
    const onHash = () => setPlace(parseHash(location.hash));
    addEventListener('hashchange', onHash);
    return () => removeEventListener('hashchange', onHash);
  }, []);
  const { demos } = manifest;
  const demo = demos.find(({ id }) => id === place.id) ?? demos[0];
  return (
    <>
      {demos.length > 1 && (
        <nav>
          <strong>{manifest.title}</strong>
          {demos.map(({ id, title }) => (
            <a key={id} href={`#${id}`} aria-current={id === demo.id ? 'page' : undefined}>
              {title}
            </a>
          ))}
        </nav>
      )}
      <Demo key={`${demo.id}:${place.at}`} demo={demo} archive={manifest.archive} startAt={place.at ?? 0} />
    </>
  );
};
