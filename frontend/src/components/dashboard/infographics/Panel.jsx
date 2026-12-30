/** Shared surface for every dashboard panel: one border, one title row, one height in every state */
export function Panel({ title, note, action, className = '', bodyClassName = '', bodyStyle, children }) {
  return (
    <section aria-label={title} className={`flex min-w-0 flex-col rounded-[12px] border border-slate-200 bg-white ${className}`}>
      <header className="flex min-h-[48px] flex-wrap items-center justify-between gap-x-[12px] gap-y-[4px] border-b border-slate-200 px-[16px] py-[10px]">
        <h2 className="text-[15px] font-semibold leading-[20px] text-slate-900">{title}</h2>
        {note && <p className="text-[12px] leading-[16px] text-slate-500">{note}</p>}
        {action}
      </header>
      <div className={`flex min-w-0 flex-1 flex-col p-[16px] ${bodyClassName}`} style={bodyStyle}>{children}</div>
    </section>
  );
}

export function Placeholder({ className = '' }) {
  return <div aria-hidden="true" className={`rounded-[4px] bg-slate-100 motion-safe:animate-pulse ${className}`} />;
}

export function EmptyNote({ children }) {
  return <p className="flex flex-1 items-center justify-center py-[16px] text-center text-[13px] text-slate-500">{children}</p>;
}

export function LoadError({ onRetry }) {
  return (
    <div role="alert" className="flex flex-1 items-center justify-center gap-[12px] text-[13px] text-slate-700">
      <p>Could not load</p>
      {onRetry && <button type="button" onClick={onRetry} className="btn-secondary min-h-[36px] text-[13px]">Try again</button>}
    </div>
  );
}
