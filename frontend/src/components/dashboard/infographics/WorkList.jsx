import { useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { EmptyNote, LoadError, Placeholder } from './Panel';

const FIRST_ROWS = 6;
const ACTION_CLASS = 'btn-secondary relative z-10 min-h-[36px] min-w-[72px] shrink-0 text-[13px]';

function RowAction({ action, title }) {
  const props = { className: ACTION_CLASS, 'aria-label': `${action.label}: ${title}` };
  if (action.to) return <Link to={action.to} {...props}>{action.label}</Link>;
  if (action.href) return <a href={action.href} target="_blank" rel="noreferrer" {...props}>{action.label}</a>;
  return <button type="button" onClick={action.onClick} {...props}>{action.label}</button>;
}

/**
 * Two-line row that opens its details.
 * Row: { id, to, title, alert, detail, actions, isPlain }. An action is { label } plus `to`, `href` or `onClick`.
 * Without actions the row shows "Open", unless it is plain.
 */
function WorkRow({ row }) {
  return (
    <li className="relative flex min-h-[60px] flex-wrap items-center gap-x-[12px] gap-y-[8px] border-b border-slate-100 px-[16px] py-[8px] last:border-b-0 hover:bg-slate-50">
      <div className="min-w-0 flex-1 basis-[190px]">
        <Link
          to={row.to}
          title={row.title}
          className="block truncate text-[13px] font-semibold leading-[20px] text-slate-900 after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-brand"
        >
          {row.title}{row.alert && <span className="text-rose-700"> · {row.alert}</span>}
        </Link>
        <p className="truncate text-[12px] leading-[16px] text-slate-500 tabular-nums" title={row.detail}>{row.detail}</p>
      </div>
      {!row.isPlain && (
        <div className="flex shrink-0 gap-[8px]">
          {row.actions?.length > 0
            ? row.actions.map((action) => <RowAction key={action.label} action={action} title={row.title} />)
            // The whole row is the link, so this only shows what a click does
            : <span aria-hidden="true" className="btn-ghost pointer-events-none min-h-[36px] min-w-[72px] text-[13px]">Open</span>}
        </div>
      )}
    </li>
  );
}

/** Plain list of rows, for small panels */
export function RowList({ rows }) {
  return <ul>{rows.map((row) => <WorkRow key={row.id} row={row} />)}</ul>;
}

/**
 * Tabbed list of work that needs action. Each group is { key, label, total, rows, emptyText, ofPeriod }.
 * While `isLoading` the tabs show their names only, so the list keeps its height.
 * Groups marked `ofPeriod` follow the chosen period: faded while `isStale`, and hidden when that period failed.
 */
export default function WorkList({ title, groups, isLoading, isStale, failed, onRetry }) {
  const [activeKey, setActiveKey] = useState(null);
  const [expanded, setExpanded] = useState(false);
  const tabRefs = useRef({});
  const id = useId();
  const active = groups.find((g) => g.key === activeKey) || groups[0];
  const isActiveStale = Boolean(active.ofPeriod && isStale);
  const isFailed = failed && (isLoading || isActiveStale);
  const rows = isLoading || isFailed ? null : active.rows;

  const select = (key) => {
    setActiveKey(key);
    setExpanded(false);
  };
  const moveFocus = (event) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const index = groups.findIndex((g) => g.key === active.key);
    const next = groups[(index + step + groups.length) % groups.length].key;
    select(next);
    tabRefs.current[next]?.focus();
  };

  return (
    <section aria-label={title} className="flex min-w-0 flex-col rounded-[12px] border border-slate-200 bg-white">
      <header className="flex min-h-[48px] flex-wrap items-center justify-between gap-x-[16px] border-b border-slate-200 px-[16px]">
        <h2 className="py-[10px] text-[15px] font-semibold leading-[20px] text-slate-900">{title}</h2>
        <div role="tablist" aria-label={title} className="-mb-px flex flex-wrap gap-x-[16px]" onKeyDown={moveFocus}>
          {groups.map((g) => {
            const isActive = g.key === active.key;
            return (
              <button
                key={g.key}
                ref={(node) => { tabRefs.current[g.key] = node; }}
                type="button"
                role="tab"
                id={`${id}-${g.key}`}
                aria-selected={isActive}
                aria-controls={`${id}-panel`}
                tabIndex={isActive ? 0 : -1}
                onClick={() => select(g.key)}
                className={`min-h-[44px] border-b-2 text-[13px] ${isActive ? 'border-brand font-semibold text-slate-900' : 'border-transparent text-slate-600 hover:text-slate-900'}`}
              >
                {g.label}{' '}
                {isLoading
                  ? <span aria-hidden="true" className="invisible tabular-nums">00</span>
                  : <span className={`tabular-nums ${g.ofPeriod && isStale ? 'opacity-50' : ''}`}>{g.total.toLocaleString('en-US')}</span>}
              </button>
            );
          })}
        </div>
      </header>

      <div
        className={`flex min-h-[412px] flex-1 flex-col transition-opacity ${isActiveStale && !failed ? 'opacity-50' : ''}`}
        role="tabpanel"
        id={`${id}-panel`}
        aria-labelledby={`${id}-${active.key}`}
      >
        {isFailed && <LoadError onRetry={onRetry} />}
        {isLoading && !failed && Array.from({ length: FIRST_ROWS }, (_, i) => (
          <div key={i} className="flex min-h-[60px] flex-col justify-center gap-[8px] border-b border-slate-100 px-[16px]">
            <Placeholder className="h-[13px] w-1/3" /><Placeholder className="h-[12px] w-1/2" />
          </div>
        ))}
        {rows?.length === 0 && <EmptyNote>{active.emptyText}</EmptyNote>}
        {rows?.length > 0 && <RowList rows={expanded ? rows : rows.slice(0, FIRST_ROWS)} />}
        {rows?.length > FIRST_ROWS && (
          <div className="mt-auto flex min-h-[52px] items-center gap-[12px] border-t border-slate-200 px-[16px]">
            <button type="button" aria-expanded={expanded} onClick={() => setExpanded((open) => !open)} className="btn-ghost -ml-[8px] min-h-[36px] text-[13px]">
              {expanded ? `Show first ${FIRST_ROWS}` : 'Show all'}
            </button>
            {expanded && active.total > rows.length && (
              <p className="text-[12px] text-slate-500">Showing the first {rows.length} of {active.total.toLocaleString('en-US')}</p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
