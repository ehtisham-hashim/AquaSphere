import { useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { EmptyNote, LoadError, Placeholder } from './Panel';

const FIRST_ROWS = 6;
const ACTION_CLASS = 'btn-secondary relative z-10 min-h-[36px] min-w-[72px] shrink-0 text-[13px]';

function WorkRow({ row }) {
  return (
    <li className="relative flex min-h-[60px] items-center gap-[12px] border-b border-slate-100 px-[16px] py-[8px] last:border-b-0 hover:bg-slate-50">
      <div className="min-w-0 flex-1">
        <Link
          to={row.to}
          className="block truncate text-[13px] font-semibold leading-[20px] text-slate-900 after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-brand"
        >
          {row.title}{row.alert && <span className="text-rose-700"> · {row.alert}</span>}
        </Link>
        <p className="truncate text-[12px] leading-[16px] text-slate-500 tabular-nums" title={row.detail}>{row.detail}</p>
      </div>
      {row.action.to
        ? <Link to={row.action.to} className={ACTION_CLASS} aria-label={`${row.action.label}: ${row.title}`}>{row.action.label}</Link>
        : <button type="button" onClick={row.action.onClick} className={ACTION_CLASS} aria-label={`${row.action.label}: ${row.title}`}>{row.action.label}</button>}
    </li>
  );
}

/** Tabbed list of work that needs action. Each group is { key, label, total, rows, emptyText }. */
export default function WorkList({ title, groups, failed, onRetry }) {
  const [activeKey, setActiveKey] = useState(null);
  const [expanded, setExpanded] = useState(false);
  const tabRefs = useRef({});
  const id = useId();
  const active = groups?.find((g) => g.key === activeKey) || groups?.[0];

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
        {groups && (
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
                  {g.label} <span className="tabular-nums">{g.total.toLocaleString('en-US')}</span>
                </button>
              );
            })}
          </div>
        )}
      </header>

      <div
        className="flex min-h-[412px] flex-1 flex-col"
        {...(groups && { role: 'tabpanel', id: `${id}-panel`, 'aria-labelledby': `${id}-${active.key}` })}
      >
        {!groups && failed && <LoadError onRetry={onRetry} />}
        {!groups && !failed && Array.from({ length: FIRST_ROWS }, (_, i) => (
          <div key={i} className="flex min-h-[60px] flex-col justify-center gap-[8px] border-b border-slate-100 px-[16px]">
            <Placeholder className="h-[13px] w-1/3" /><Placeholder className="h-[12px] w-1/2" />
          </div>
        ))}
        {groups && active.rows.length === 0 && <EmptyNote>{active.emptyText}</EmptyNote>}
        {groups && active.rows.length > 0 && (
          <ul>{(expanded ? active.rows : active.rows.slice(0, FIRST_ROWS)).map((row) => <WorkRow key={row.id} row={row} />)}</ul>
        )}
        {groups && active.rows.length > FIRST_ROWS && (
          <div className="mt-auto flex min-h-[52px] items-center gap-[12px] border-t border-slate-200 px-[16px]">
            <button type="button" aria-expanded={expanded} onClick={() => setExpanded((open) => !open)} className="btn-ghost -ml-[8px] min-h-[36px] text-[13px]">
              {expanded ? `Show first ${FIRST_ROWS}` : 'Show all'}
            </button>
            {expanded && active.total > active.rows.length && (
              <p className="text-[12px] text-slate-500">Showing the first {active.rows.length} of {active.total.toLocaleString('en-US')}</p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
