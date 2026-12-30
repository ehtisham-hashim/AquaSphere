import { plural } from './dashboardText';
import { LimitBar, SegmentedTotal } from './infographics';

/** Open orders by due date */
export function OpenOrdersMeter({ openOrders }) {
  return (
    <SegmentedTotal
      total={openOrders.total}
      unit={`open order${openOrders.total === 1 ? '' : 's'}`}
      warning={openOrders.mostDaysLate > 0 && `Up to ${plural(openOrders.mostDaysLate, 'day')} late`}
      stages={[
        { name: 'Late', count: openOrders.late, colorClass: 'bg-rose-600' },
        { name: 'Due today', count: openOrders.dueToday, colorClass: 'bg-brand' },
        { name: 'Due later or no date', count: openOrders.dueLater, colorClass: 'bg-slate-400' }
      ]}
    />
  );
}

export function MaterialsBar({ materials }) {
  return (
    <LimitBar
      label="Materials above reorder level"
      value={materials.available}
      limit={materials.total}
      note={materials.total === 0 && 'No material has a reorder level yet'}
    />
  );
}

export function DailyCloseBar({ dailyClose }) {
  return (
    <LimitBar
      label="Daily close steps done"
      value={dailyClose.confirmed}
      limit={dailyClose.total}
      note={dailyClose.waitingFor.length > 0 ? `Waiting for ${dailyClose.waitingFor.join(', ')}` : 'Today is closed'}
    />
  );
}

/** Plain numbers: rows of { label, value, note } */
export function FigureList({ rows }) {
  return (
    <dl className="divide-y divide-slate-100">
      {rows.map(({ label, value, note }) => (
        <div key={label} className="grid grid-cols-[1fr_auto] items-baseline gap-x-[12px] py-[12px] first:pt-0 last:pb-0">
          <dt className="min-w-0 text-[13px] leading-[18px] text-slate-700">{label}</dt>
          <dd className="text-[15px] font-semibold tabular-nums text-slate-900">{value}</dd>
          {note && <dd className="col-span-2 text-[12px] leading-[16px] text-slate-500">{note}</dd>}
        </div>
      ))}
    </dl>
  );
}
