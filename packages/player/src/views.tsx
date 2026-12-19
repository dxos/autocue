import * as Button from '@dxos/react-ui/Button';
import * as Layout from '@dxos/react-ui/Layout';
import * as Listbox from '@dxos/react-ui/Listbox';
import { mx } from '@dxos/ui-theme';
import { Fragment, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';

import type { BundledDemo } from '../../cli/src/Manifest.ts';
import { clock } from './time.ts';

/** The tabs beside the video. */
export type ViewProps = { demo: BundledDemo; chapter: number; seek: (seconds: number) => void };

/** A manifest can come from a stranger, so only web addresses become links. */
const Link = ({ href, children }: { href: string | undefined; children: ReactNode }) =>
  href?.startsWith('https://') ? (
    <a
      href={href}
      target="_blank"
      rel="noopener"
      className="dx-focus-ring underline decoration-separator underline-offset-2 hover:decoration-accent-text"
    >
      {children}
    </a>
  ) : (
    children
  );

const Heading = ({ children, copy }: { children: ReactNode; copy?: string }) => {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    const timer = copied ? setTimeout(() => setCopied(false), 1_500) : undefined;
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <div className="flex min-h-10 items-center gap-2 px-3 py-1 text-sm text-fg-muted">
      <div className="min-w-0 flex-1 break-words">{children}</div>
      {copy !== undefined && (
        <Button.Root
          variant="ghost"
          icon={copied ? 'ph--check--regular' : 'ph--copy--regular'}
          label={copied ? 'Copied' : 'Copy'}
          onClick={() =>
            navigator.clipboard.writeText(copy).then(
              () => setCopied(true),
              () => {},
            )
          }
        />
      )}
    </div>
  );
};

const Code = ({ children }: { children: string }) => (
  <pre className="mx-3 mb-3 rounded-sm bg-input-surface p-3 font-mono text-xs leading-5 break-words whitespace-pre-wrap">
    {children}
  </pre>
);

export const ChaptersView = ({ demo, chapter, seek }: ViewProps) => {
  const items = useMemo<Array<Listbox.Option>>(
    () => demo.chapters.map(({ title }, index) => ({ value: String(index), label: title })),
    [demo],
  );
  return (
    <>
      {demo.description && <p className="px-3 pt-3 pb-1 text-sm text-fg-muted">{demo.description}</p>}
      <Listbox.Root
        aria-label="Chapters"
        items={items}
        value={[String(chapter)]}
        onValueChange={([index]) => seek(demo.chapters[Number(index)]?.at ?? 0)}
      >
        <Listbox.Content>
          {items.map((item, index) => (
            <Listbox.Item key={item.value} item={item} current={index === chapter} highlightOnHover>
              <Listbox.ItemIcon classNames="font-mono text-sm text-fg-muted tabular-nums">
                {index + 1}
              </Listbox.ItemIcon>
              <Listbox.ItemText />
              <span className="flex h-(--dx-block-size) items-center pe-2 font-mono text-sm text-fg-muted tabular-nums">
                {clock(demo.chapters[index]?.at ?? 0)}
              </span>
            </Listbox.Item>
          ))}
        </Listbox.Content>
      </Listbox.Root>
    </>
  );
};

/** The spec's own words. A step that was recorded goes to its chapter. */
export const SpecView = ({ demo, chapter, seek }: ViewProps) => {
  const { spec } = demo;
  const current = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // Chromium returns a promise, which React would take for a cleanup.
    void current.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [chapter]);
  if (!spec) {
    return null;
  }
  const blocks: Array<{ lines: ReadonlyArray<string>; chapter?: number | undefined }> = [];
  let next = 0;
  for (const step of spec.steps) {
    blocks.push(
      { lines: spec.lines.slice(next, step.start) },
      { lines: spec.lines.slice(step.start, step.end + 1), chapter: step.chapter },
    );
    next = step.end + 1;
  }
  blocks.push({ lines: spec.lines.slice(next) });
  return (
    <>
      <Heading>
        <Link href={spec.url && `${spec.url}#L${spec.line}`}>
          <span className="font-mono">{spec.path}</span>
        </Link>
        {spec.section && ` \u203a ${spec.section}`}
      </Heading>
      <div className="flex flex-col pb-3 font-mono text-xs leading-5 break-words whitespace-pre-wrap">
        {blocks.map(({ lines, chapter: shows }, index) => {
          const at = shows === undefined ? undefined : demo.chapters[shows]?.at;
          const isCurrent = at !== undefined && shows === chapter;
          const classNames = mx(
            'w-full border-s-2 px-3 text-start',
            isCurrent ? 'border-accent-text bg-current-surface' : 'border-transparent',
          );
          const text = lines.map((line) => line || ' ').join('\n');
          if (lines.length === 0) {
            return null;
          }
          return at === undefined ? (
            <div key={index} className={mx(classNames, 'text-fg-muted')}>
              {text}
            </div>
          ) : (
            <button
              key={index}
              type="button"
              ref={isCurrent ? current : undefined}
              aria-current={isCurrent ? 'step' : undefined}
              onClick={() => seek(at)}
              className={mx(
                classNames,
                'dx-focus-ring cursor-pointer py-1',
                !isCurrent && 'hover:border-separator hover:bg-hover-surface',
              )}
            >
              {text}
            </button>
          );
        })}
      </div>
    </>
  );
};

export const RecordingView = ({ demo }: ViewProps) => {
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
    <Layout.Grid cols={['max', 'fill']} gap="sm" align="baseline" grow={false} classNames="p-3 text-sm">
      {rows
        .filter(([, value]) => value)
        .map(([name, value]) => (
          <Fragment key={name}>
            <span className="text-fg-muted">{name}</span>
            <span className="min-w-0 break-words">
              <Link href={value}>{value}</Link>
            </span>
          </Fragment>
        ))}
    </Layout.Grid>
  );
};

export const ScriptView = ({ demo: { script } }: ViewProps) =>
  script && (
    <>
      <Heading copy={script.source}>
        <Link href={script.url}>
          <span className="font-mono">{script.path}</span>
        </Link>
      </Heading>
      <Code>{script.source}</Code>
    </>
  );

export const PromptView = ({ demo: { prompt } }: ViewProps) =>
  prompt && (
    <>
      <Heading copy={prompt}>Give this to an agent to record the demo again.</Heading>
      <Code>{prompt}</Code>
    </>
  );
