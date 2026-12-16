import { prettyJson } from './entry-detail.js';
import { humanBytes } from './inertia-badge.js';

/**
 * The detail body for an `inertia` entry. Renders the rendered component, the
 * partial-reload decision, prop classification, deferred groups, the resolved
 * props tree, history flags and response size. Every field is read defensively
 * — the content may have been redacted/clipped by the Recorder, and an older
 * producer may omit fields — so nothing is assumed beyond `component`.
 */
export function InertiaBody({ content }: { content: unknown }): React.JSX.Element {
  const record =
    typeof content === 'object' && content !== null ? (content as Record<string, unknown>) : {};

  const component = typeof record.component === 'string' ? record.component : '';
  const method = typeof record.method === 'string' ? record.method : '';
  const url = typeof record.url === 'string' ? record.url : '';
  const statusCode = typeof record.statusCode === 'number' ? record.statusCode : null;
  const isPartial = record.isPartial === true;
  const versionMismatch = record.versionMismatch === true;
  const assetVersion = typeof record.assetVersion === 'string' ? record.assetVersion : null;
  const clientVersion = typeof record.clientVersion === 'string' ? record.clientVersion : null;
  const encryptHistory = record.encryptHistory === true;
  const clearHistory = record.clearHistory === true;
  const pageBytes = typeof record.pageBytes === 'number' ? record.pageBytes : 0;
  const ssr = record.ssr === true;

  const partial = readPartial(record.partial);
  const props = readProps(record.props);
  const excluded = unique([...partial.except, ...props.excludedKeys]);

  const propRows: {
    label: string;
    keys: string[];
    accent: string;
    annotations?: Record<string, string>;
  }[] = [
    { label: 'Shared', keys: props.sharedKeys, accent: 'text-info' },
    { label: 'Final', keys: props.finalKeys, accent: 'text-foreground' },
    { label: 'Optional', keys: props.optionalKeys, accent: 'text-violet' },
    { label: 'Once', keys: props.onceKeys, accent: 'text-brand' },
    { label: 'Merge', keys: props.merge, accent: 'text-teal', annotations: props.matchPropsOn },
    {
      label: 'Deep-merge',
      keys: props.deepMerge,
      accent: 'text-teal',
      annotations: props.matchPropsOn,
    },
    {
      label: 'Prepend',
      keys: props.prepend,
      accent: 'text-teal',
      annotations: props.matchPropsOn,
    },
    { label: 'Rescued', keys: props.rescued, accent: 'text-bad' },
  ];

  return (
    <div>
      {/* 1. Header */}
      <h3 className="mb-2 flex flex-wrap items-center gap-2 font-mono text-sm text-info">
        {method ? (
          <span className="rounded bg-panel px-1.5 py-0.5 text-[10px] uppercase">{method}</span>
        ) : null}
        {url ? <span className="text-muted-foreground">{url}</span> : null}
        <span className="text-muted-foreground">→</span>
        <span className="text-foreground">{component}</span>
        {statusCode !== null ? (
          <span
            className={`rounded bg-panel px-1.5 py-0.5 text-[10px] ${
              statusCode === 409 ? 'text-bad' : 'text-muted-foreground'
            }`}
          >
            {statusCode}
          </span>
        ) : null}
        {isPartial ? (
          <span className="rounded bg-panel px-1.5 py-0.5 text-[10px] text-warn">partial</span>
        ) : null}
        {assetVersion ? (
          <span className="rounded bg-panel px-1.5 py-0.5 text-[10px] text-muted-foreground">
            asset {assetVersion}
          </span>
        ) : null}
      </h3>

      {versionMismatch ? (
        <div className="mb-4 rounded border border-bad tint-bad p-3 text-xs text-bad">
          Version mismatch: client <code className="font-mono">{clientVersion ?? 'unknown'}</code> ≠
          server <code className="font-mono">{assetVersion ?? 'unknown'}</code> → 409 forced full
          reload.
        </div>
      ) : null}

      {/* 2. Partial-reload panel */}
      {isPartial ? (
        <div className="mb-4">
          <h3 className="mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-faint">
            Partial reload
          </h3>
          <div className="grid grid-cols-2 gap-3">
            <KeyColumn label="Kept" keys={partial.only} accent="text-brand" />
            <KeyColumn label="Excluded" keys={excluded} accent="text-bad" />
          </div>
          {partial.reset.length > 0 ||
          partial.resetOnce.length > 0 ||
          partial.exceptOnce.length > 0 ? (
            <div className="mt-2 flex flex-wrap gap-3">
              <ChipRow label="reset" keys={partial.reset} accent="text-warn" />
              <ChipRow label="reset-once" keys={partial.resetOnce} accent="text-warn" />
              <ChipRow label="except-once" keys={partial.exceptOnce} accent="text-warn" />
            </div>
          ) : null}
        </div>
      ) : null}

      {/* 3. Prop classification */}
      <div className="mb-4">
        <h3 className="mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-faint">
          Props
        </h3>
        <div className="flex flex-col gap-1.5">
          {propRows.map((r) => (
            <ChipRow {...r} key={r.label} />
          ))}
        </div>
      </div>

      {/* 4. Deferred groups */}
      {Object.keys(props.deferred).length > 0 ? (
        <div className="mb-4">
          <h3 className="mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-faint">
            Deferred
          </h3>
          <div className="flex flex-col gap-1.5">
            {Object.entries(props.deferred).map(([group, paths]) => (
              <div key={group} className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono text-[11px] text-violet">{group}:</span>
                {paths.map((path) => (
                  <span
                    key={path}
                    className="rounded bg-panel px-1.5 py-0.5 font-mono text-[10px] text-foreground"
                  >
                    {path}
                  </span>
                ))}
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* 4b. Once props cache metadata */}
      {Object.keys(props.once).length > 0 ? (
        <div className="mb-4">
          <h3 className="mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-faint">
            Once cache
          </h3>
          <div className="flex flex-col gap-1.5">
            {Object.entries(props.once).map(([cacheKey, meta]) => (
              <div key={cacheKey} className="flex flex-wrap items-center gap-1.5">
                <span className="rounded bg-panel px-1.5 py-0.5 font-mono text-[10px] text-brand">
                  {cacheKey}
                </span>
                <span className="text-[10px] text-muted-foreground">→ {meta.prop}</span>
                <span className="text-[10px] text-muted-foreground">
                  {meta.expiresAt == null ? 'no expiry' : `expires ${meta.expiresAt}`}
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* 4c. Infinite-scroll cursors */}
      {Object.keys(props.scroll).length > 0 ? (
        <div className="mb-4">
          <h3 className="mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-faint">
            Scroll
          </h3>
          <div className="flex flex-col gap-1.5">
            {Object.entries(props.scroll).map(([path, cursor]) => (
              <div key={path} className="flex flex-wrap items-center gap-1.5">
                <span className="rounded bg-panel px-1.5 py-0.5 font-mono text-[10px] text-teal">
                  {path}
                </span>
                <span className="text-[10px] text-muted-foreground">page «{cursor.pageName}»</span>
                <span className="text-[10px] text-muted-foreground">
                  {fmtCursor(cursor.previousPage)} ← {fmtCursor(cursor.currentPage)} →{' '}
                  {fmtCursor(cursor.nextPage)}
                </span>
                {cursor.reset ? (
                  <span className="rounded bg-panel px-1.5 py-0.5 text-[10px] text-warn">
                    reset
                  </span>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* 5. Resolved props tree */}
      <div className="mb-4">
        <h3 className="mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-faint">
          Resolved props
        </h3>
        <pre className="overflow-auto rounded bg-panel p-3 text-xs text-foreground">
          {prettyJson(record.resolvedProps)}
        </pre>
      </div>

      {/* 6 + 7. History flags & response */}
      <div className="flex flex-wrap items-center gap-1.5">
        <FlagChip label="encryptHistory" on={encryptHistory} />
        <FlagChip label="clearHistory" on={clearHistory} />
        <span className="rounded bg-panel px-1.5 py-0.5 text-[10px] text-muted-foreground">
          {humanBytes(pageBytes)}
        </span>
        <span className="rounded bg-panel px-1.5 py-0.5 text-[10px] text-muted-foreground">
          SSR: {ssr ? 'yes' : 'no'}
        </span>
      </div>
    </div>
  );
}

interface PartialDecision {
  only: string[];
  except: string[];
  reset: string[];
  resetOnce: string[];
  exceptOnce: string[];
}

function readPartial(value: unknown): PartialDecision {
  const record =
    typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  return {
    only: strArray(record.only),
    except: strArray(record.except),
    reset: strArray(record.reset),
    resetOnce: strArray(record.resetOnce),
    exceptOnce: strArray(record.exceptOnce),
  };
}

interface OnceMeta {
  prop: string;
  expiresAt: number | null;
}
interface ScrollCursor {
  pageName: string;
  currentPage: unknown;
  nextPage: unknown;
  previousPage: unknown;
  reset: boolean;
}

interface PropClassification {
  sharedKeys: string[];
  finalKeys: string[];
  deferred: Record<string, string[]>;
  merge: string[];
  deepMerge: string[];
  prepend: string[];
  matchPropsOn: Record<string, string>;
  optionalKeys: string[];
  onceKeys: string[];
  once: Record<string, OnceMeta>;
  scroll: Record<string, ScrollCursor>;
  rescued: string[];
  excludedKeys: string[];
}

function readProps(value: unknown): PropClassification {
  const record =
    typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  const deferred =
    typeof record.deferred === 'object' && record.deferred !== null
      ? (record.deferred as Record<string, string[]>)
      : {};
  // matchPropsOn values may be a string or string[] on the wire — normalize to a
  // display string so it can annotate the merge/prepend chips.
  const matchPropsOn: Record<string, string> = {};
  if (typeof record.matchPropsOn === 'object' && record.matchPropsOn !== null) {
    for (const [k, v] of Object.entries(record.matchPropsOn as Record<string, unknown>)) {
      matchPropsOn[k] = Array.isArray(v) ? v.join(', ') : String(v);
    }
  }
  const once =
    typeof record.once === 'object' && record.once !== null
      ? (record.once as Record<string, OnceMeta>)
      : {};
  const scroll =
    typeof record.scroll === 'object' && record.scroll !== null
      ? (record.scroll as Record<string, ScrollCursor>)
      : {};
  return {
    sharedKeys: strArray(record.sharedKeys),
    finalKeys: strArray(record.finalKeys),
    deferred,
    merge: strArray(record.merge),
    deepMerge: strArray(record.deepMerge),
    prepend: strArray(record.prepend),
    matchPropsOn,
    optionalKeys: strArray(record.optionalKeys),
    onceKeys: strArray(record.onceKeys),
    once,
    scroll,
    rescued: strArray(record.rescued),
    excludedKeys: strArray(record.excludedKeys),
  };
}

function strArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}

/** Render a scroll cursor page identifier (number, opaque string, or absent). */
function fmtCursor(value: unknown): string {
  if (value === null || value === undefined) return '∅';
  return String(value);
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

/** A labelled inline row of key chips; renders nothing when there are no keys. */
function ChipRow({
  label,
  keys,
  accent,
  annotations,
}: {
  label: string;
  keys: string[];
  accent: string;
  annotations?: Record<string, string>;
}): React.JSX.Element | null {
  if (keys.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="w-20 shrink-0 text-[11px] text-muted-foreground">{label}</span>
      {keys.map((key) => {
        const match = annotations?.[key];
        return (
          <span
            key={key}
            className={`rounded bg-panel px-1.5 py-0.5 font-mono text-[10px] ${accent}`}
          >
            {key}
            {match ? <span className="text-muted-foreground"> · {match}</span> : null}
          </span>
        );
      })}
    </div>
  );
}

/** A labelled column of key chips for the partial-reload Kept/Excluded panels. */
function KeyColumn({
  label,
  keys,
  accent,
}: {
  label: string;
  keys: string[];
  accent: string;
}): React.JSX.Element {
  return (
    <div className="rounded bg-panel p-2">
      <div className="mb-1.5 text-[10px] uppercase tracking-[0.12em] text-faint">{label}</div>
      {keys.length > 0 ? (
        <div className="flex flex-wrap gap-1">
          {keys.map((key) => (
            <span key={key} className={`font-mono text-[10px] ${accent}`}>
              {key}
            </span>
          ))}
        </div>
      ) : (
        <span className="text-[10px] text-muted-foreground">—</span>
      )}
    </div>
  );
}

/** A boolean flag chip: green when on, neutral when off. */
function FlagChip({ label, on }: { label: string; on: boolean }): React.JSX.Element {
  return (
    <span
      className={`rounded bg-panel px-1.5 py-0.5 text-[10px] ${
        on ? 'text-brand' : 'text-muted-foreground'
      }`}
    >
      {label}: {on ? 'on' : 'off'}
    </span>
  );
}
