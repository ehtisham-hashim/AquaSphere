import { Area, AreaChart, Bar, BarChart, BarStack, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatShortNumber } from '../../../utils/chartFormatters';

const NEUTRAL = '#94a3b8';
const TICK = { fontSize: 12, fill: '#64748b' };
const X_AXIS = { dataKey: 'label', tick: TICK, tickLine: false, axisLine: false, minTickGap: 24, interval: 'equidistantPreserveStart', tickMargin: 8 };
const Y_AXIS = { tick: TICK, tickLine: false, axisLine: false, tickCount: 4, width: 44, tickFormatter: formatShortNumber, domain: [0, 'auto'] };
const MARGIN = { top: 8, right: 8, bottom: 0, left: 0 };

// First series in the strong colour, second in the neutral one
const SPLIT_COLORS = ['var(--brand)', NEUTRAL];

function ExactTooltip({ active, payload, series, format }) {
  const row = active && payload?.[0]?.payload;
  if (!row) return null;
  return (
    <div className="rounded-[8px] border border-slate-200 bg-white px-[12px] py-[8px] text-[12px] leading-[18px] text-slate-600">
      <p className="font-semibold text-slate-900">{row.fullLabel}</p>
      {series.map((s) => (
        <p key={s.key} className="flex items-center gap-[6px]">
          <span aria-hidden="true" className="size-[8px] rounded-[2px]" style={{ backgroundColor: s.color }} />
          {s.name}: <span className="font-semibold tabular-nums text-slate-900">{format(row[s.key])}</span>
        </p>
      ))}
    </div>
  );
}

function HiddenTable({ caption, rows, series, format }) {
  return (
    <div className="sr-only">
      <table>
        <caption>{caption}</caption>
        <thead><tr><th scope="col">Period</th>{series.map((s) => <th key={s.key} scope="col">{s.name}</th>)}</tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}><th scope="row">{r.fullLabel}</th>{series.map((s) => <td key={s.key}>{format(r[s.key])}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Infographic 2: trend over time. `wholeOnly` keeps halves off the axis of counted things. */
export function TrendArea({ rows, seriesKey, name, caption, height, format, wholeOnly }) {
  const series = [{ key: seriesKey, name, color: 'var(--brand)' }];
  return (
    <div className="relative">
      <ResponsiveContainer width="100%" height={height}>
        <AreaChart data={rows} margin={MARGIN} title={caption}>
          <CartesianGrid vertical={false} stroke="#e2e8f0" />
          <XAxis {...X_AXIS} />
          <YAxis {...Y_AXIS} allowDecimals={!wholeOnly} />
          <Tooltip content={<ExactTooltip series={series} format={format} />} cursor={{ stroke: NEUTRAL }} isAnimationActive={false} />
          <Area
            dataKey={seriesKey}
            name={name}
            type="linear"
            stroke="var(--brand)"
            strokeWidth={2}
            fill="var(--brand)"
            fillOpacity={0.1}
            dot={rows.length === 1 ? { r: 4, fill: 'var(--brand)', fillOpacity: 1 } : false}
            activeDot={{ r: 4 }}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
      <HiddenTable caption={caption} rows={rows} series={series} format={format} />
    </div>
  );
}

/** Infographic 3: amount per hour, day or month, split in two. `split` holds the total of each series. */
export function StackedBars({ rows, series: names, split, caption, height, format, wholeOnly }) {
  const series = names.map((s, i) => ({ ...s, color: SPLIT_COLORS[i] }));
  return (
    <div className="relative">
      <ul className="mb-[8px] flex flex-wrap gap-x-[16px] gap-y-[4px] text-[12px] leading-[16px] text-slate-600">
        {series.map((s) => (
          <li key={s.key} className="flex items-center gap-[6px]">
            <span aria-hidden="true" className="size-[10px] rounded-[2px]" style={{ backgroundColor: s.color }} />
            {s.name} <span className="font-semibold tabular-nums text-slate-900">{format(split[s.key])}</span>
          </li>
        ))}
      </ul>
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={rows} margin={MARGIN} title={caption}>
          <CartesianGrid vertical={false} stroke="#e2e8f0" />
          <XAxis {...X_AXIS} />
          <YAxis {...Y_AXIS} allowDecimals={!wholeOnly} />
          <Tooltip content={<ExactTooltip series={series} format={format} />} cursor={{ fill: '#f1f5f9' }} isAnimationActive={false} />
          <BarStack radius={[4, 4, 0, 0]}>
            {series.map((s) => (
              <Bar key={s.key} dataKey={s.key} name={s.name} fill={s.color} maxBarSize={20} isAnimationActive={false} />
            ))}
          </BarStack>
        </BarChart>
      </ResponsiveContainer>
      <HiddenTable caption={caption} rows={rows} series={series} format={format} />
    </div>
  );
}
