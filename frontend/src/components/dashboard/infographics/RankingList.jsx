/** Infographic 6: top items, each bar sized against the largest one. `describe` adds a small line under the bar. */
export default function RankingList({ items, format, describe }) {
  const largest = items[0]?.amount || 1;
  return (
    <ol className="space-y-[14px]">
      {items.map((item) => (
        <li key={item.name}>
          <div className="flex items-baseline justify-between gap-[12px] text-[13px] leading-[18px]">
            <span className="min-w-0 truncate text-slate-700" title={item.name}>{item.name}</span>
            <span className="shrink-0 font-semibold tabular-nums text-slate-900">{format(item.amount)}</span>
          </div>
          <div aria-hidden="true" className="mt-[6px] h-[8px] rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-brand" style={{ width: `${(item.amount / largest) * 100}%` }} />
          </div>
          {describe && <p className="mt-[4px] text-[12px] leading-[16px] text-slate-500 tabular-nums">{describe(item)}</p>}
        </li>
      ))}
    </ol>
  );
}
