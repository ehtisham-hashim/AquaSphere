/** Infographic 4: one total, one segmented bar, one row per stage. A stage may carry a `detail`, such as its amount. */
export function SegmentedTotal({ total, unit, warning, stages }) {
  return (
    <div>
      <p className="flex flex-wrap items-baseline gap-x-[8px] text-[13px] text-slate-600">
        <span className="text-[48px] font-semibold leading-[52px] tracking-tight text-slate-900">{total.toLocaleString('en-US')}</span>
        <span>{unit}</span>
        {warning && <span className="ml-auto font-semibold text-rose-700">{warning}</span>}
      </p>
      <div aria-hidden="true" className="mt-[8px] flex h-[8px] gap-[2px] overflow-hidden rounded-full bg-slate-100">
        {total > 0 && stages.filter((s) => s.count > 0).map((s) => (
          <div key={s.name} className={s.colorClass} style={{ flex: `${s.count} 0 0` }} />
        ))}
      </div>
      <ul className="mt-[12px] space-y-[6px]">
        {stages.map((s) => (
          <li key={s.name} className="flex items-center gap-[8px] text-[13px] leading-[18px] text-slate-700">
            <span aria-hidden="true" className={`size-[10px] shrink-0 rounded-[2px] ${s.colorClass}`} />
            <span className="flex-1">{s.name}</span>
            {s.detail && <span className="text-[12px] tabular-nums text-slate-500">{s.detail}</span>}
            <span className="min-w-[32px] text-right font-semibold tabular-nums text-slate-900">{s.count.toLocaleString('en-US')}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Infographic 5: how much of a limit is reached */
export function LimitBar({ label, value, limit, note }) {
  return (
    <div>
      <p className="text-[13px] leading-[18px] text-slate-700">
        {label}: <span className="font-semibold tabular-nums text-slate-900">{value} of {limit}</span>
      </p>
      <div aria-hidden="true" className="mt-[6px] h-[8px] overflow-hidden rounded-full bg-slate-100">
        <div className="h-full rounded-full bg-brand" style={{ width: `${limit > 0 ? (value / limit) * 100 : 0}%` }} />
      </div>
      {note && <p className="mt-[4px] text-[12px] leading-[16px] text-slate-500">{note}</p>}
    </div>
  );
}
