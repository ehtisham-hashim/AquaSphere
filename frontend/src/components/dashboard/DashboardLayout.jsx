import { Link } from 'react-router-dom';
import {
  EmptyNote, KeyFigureCard, LoadError, Panel, Placeholder, RankingList, StackedBars, TrendArea, WorkList
} from './infographics';

const PERIODS = [
  { key: 'today', label: 'Today' },
  { key: 'week', label: 'Week' },
  { key: 'month', label: 'Month' },
  { key: 'all', label: 'All time' }
];
const BUCKET_WORDS = { hour: 'per hour', day: 'per day', month: 'per month' };
const NOT_LOADED = { workList: {} };
const TREND_HEIGHT = 280;
const LEGEND_HEIGHT = 32;
// Sizes that keep side panels as high while loading as with content
const PADDING = 16;
const ROW_HEIGHT = 60;
const RETRY_HEIGHT = 36;
const listHeight = (rows) => Math.max(rows * 46 - 14, RETRY_HEIGHT);

const hasAmount = (rows, series) => rows.some((row) => series.some((s) => row[s.key] > 0));

function PeriodFilter({ value, onChange }) {
  return (
    <div role="group" aria-label="Period" className="flex rounded-[8px] border border-slate-200 bg-white p-[2px]">
      {PERIODS.map((p) => (
        <button
          key={p.key}
          type="button"
          aria-pressed={value === p.key}
          onClick={() => onChange(p.key)}
          className={`min-h-[36px] whitespace-nowrap rounded-[6px] px-[12px] text-[13px] ${value === p.key ? 'bg-slate-900 font-semibold text-white' : 'text-slate-600 hover:text-slate-900'}`}
        >
          {p.label}
        </button>
      ))}
    </div>
  );
}

function ListPlaceholder({ rows }) {
  return (
    <div className="space-y-[14px]">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="space-y-[6px]"><Placeholder className="h-[18px] w-2/3" /><Placeholder className="h-[8px]" /></div>
      ))}
    </div>
  );
}

/** Chooses between loading, error, empty and loaded content without changing the panel height */
function PanelBody({ data, failed, onRetry, isEmpty, emptyText, placeholder, children }) {
  if (!data) return failed ? <LoadError onRetry={onRetry} /> : placeholder;
  return isEmpty?.(data) ? <EmptyNote>{emptyText}</EmptyNote> : children(data);
}

/** Infographic 3 or 6 of the breakdown row */
function Breakdown({ panel, data, per, height }) {
  return panel.series
    ? <StackedBars
        rows={data[panel.rows]}
        series={panel.series}
        split={data[panel.split]}
        caption={`${panel.title} ${per}`}
        height={height - LEGEND_HEIGHT}
        format={panel.format}
        wholeOnly={panel.wholeOnly}
      />
    : <RankingList items={data[panel.items]} format={panel.format} describe={panel.describe} />;
}

/**
 * Shared page of every role dashboard: header, key figures, trend, right now, breakdowns, work list and side panels.
 *
 * @param {object} props
 * @param {ReturnType<import('../../hooks/useDashboard').useDashboard>} props.dashboard - Loaded numbers and period.
 * @param {string} props.subtitle
 * @param {{ label: string, to: string, icon?: import('react').ReactNode }} props.mainAction
 * @param {Array<{ key: string, label: string, isMoney?: boolean, lowerIsBetter?: boolean, missingText?: string }>} props.keyFigures
 * @param {object} props.trend - { title, rows, series, format, note, wholeOnly, emptyText }: `rows` names the list in the data.
 * @param {(rightNow: object) => import('react').ReactNode} props.rightNow
 * @param {Array<object>} props.breakdowns - Bars { title, rows, series, split, ... } or rankings { title, items, describe, ... }.
 * @param {number} [props.breakdownHeight] - Height of the breakdown panels, for rankings that need more than the usual one.
 * @param {string} [props.workTitle]
 * @param {({ workList }) => Array<object>} props.workGroups - Tabs of the work list, see WorkList. `workList` is empty until loaded.
 * @param {Array<object>} props.sidePanels - { title, ofPeriod, rows, isEmpty, emptyText, flush, fitsContent, render }: `rows` is how
 *   many rows it usually shows, `flush` panels hold a RowList. The last panel fills the column unless it `fitsContent`.
 */
export default function DashboardLayout({
  dashboard, subtitle, mainAction, keyFigures, trend, rightNow, breakdowns, breakdownHeight = 288,
  workTitle = 'Needs action', workGroups, sidePanels
}) {
  const { period, setPeriod, data, isStale, failed, reload } = dashboard;

  // Period figures are only shown for the chosen period: faded while it loads, never after it failed
  const periodData = failed && isStale ? null : data;
  const fade = `transition-opacity ${isStale ? 'opacity-50' : ''}`;
  const per = BUCKET_WORDS[periodData?.bucket] || BUCKET_WORDS.day;
  const state = { failed, onRetry: reload };

  return (
    <div className="@container pb-[24px]">
      {/* The shared PageHeader follows the screen width; this one follows the content width */}
      <header className="mb-[16px] flex flex-col gap-[12px] @min-[672px]:flex-row @min-[672px]:items-center @min-[672px]:justify-between">
        <div className="min-w-0">
          <h1 className="text-[24px] font-bold leading-[32px] tracking-tight text-slate-900">Dashboard</h1>
          <p className="text-[13px] leading-[20px] text-slate-500">{subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-[12px]">
          <PeriodFilter value={period} onChange={setPeriod} />
          <Link to={mainAction.to} className="btn-primary min-h-[40px] text-[13px]">{mainAction.icon} {mainAction.label}</Link>
        </div>
      </header>

      {failed && data && !isStale && (
        <p role="alert" className="mb-[16px] flex flex-wrap items-center gap-[12px] text-[13px] text-slate-700">
          Could not load the latest numbers. These are from the last update.
          <button type="button" onClick={reload} className="btn-secondary min-h-[36px] text-[13px]">Try again</button>
        </p>
      )}

      <div aria-busy={isStale || (!data && !failed)} className="grid grid-cols-2 gap-[16px] @min-[960px]:grid-cols-12">
        {keyFigures.map(({ key, ...card }) => (
          <div key={key} className={`grid min-w-0 @min-[960px]:col-span-3 ${fade}`}>
            <KeyFigureCard {...card} figure={periodData?.figures[key]} comparisonLabel={periodData?.comparisonLabel} failed={failed} />
          </div>
        ))}

        <Panel title={`${trend.title} ${per}`} className={`col-span-2 @min-[960px]:col-span-8 ${fade}`} bodyClassName="min-h-[324px] justify-center">
          <PanelBody
            {...state}
            data={periodData}
            isEmpty={(d) => !hasAmount(d[trend.rows], [trend.series])}
            emptyText={trend.emptyText}
            placeholder={<Placeholder className="h-[280px]" />}
          >
            {(d) => (
              <TrendArea
                rows={d[trend.rows]}
                seriesKey={trend.series.key}
                name={trend.series.name}
                caption={[`${trend.title} ${per}`, trend.note].filter(Boolean).join(', ')}
                height={TREND_HEIGHT}
                format={trend.format}
                wholeOnly={trend.wholeOnly}
              />
            )}
          </PanelBody>
        </Panel>

        <Panel title="Right now" className="col-span-2 @min-[672px]:col-span-1 @min-[960px]:col-span-4" bodyClassName="min-h-[324px]">
          <PanelBody {...state} data={data} placeholder={<ListPlaceholder rows={6} />}>
            {(d) => <div className="flex flex-1 flex-col gap-[20px]">{rightNow(d.rightNow)}</div>}
          </PanelBody>
        </Panel>

        {breakdowns.map((panel) => (
          <Panel
            key={panel.title}
            title={panel.series ? `${panel.title} ${per}` : panel.title}
            className={`col-span-2 @min-[672px]:col-span-1 @min-[960px]:col-span-4 ${fade}`}
            bodyStyle={{ minHeight: breakdownHeight }}
          >
            <PanelBody
              {...state}
              data={periodData}
              isEmpty={(d) => (panel.series ? !hasAmount(d[panel.rows], panel.series) : d[panel.items].length === 0)}
              emptyText={panel.emptyText}
              placeholder={panel.series ? <Placeholder className="flex-1" /> : <ListPlaceholder rows={5} />}
            >
              {(d) => <Breakdown panel={panel} data={d} per={per} height={breakdownHeight - 2 * PADDING} />}
            </PanelBody>
          </Panel>
        ))}

        <div className="col-span-2 grid min-w-0 @min-[960px]:col-span-8">
          <WorkList title={workTitle} groups={workGroups(data || NOT_LOADED)} isLoading={!data} isStale={isStale} failed={failed} onRetry={reload} />
        </div>

        <div className="col-span-2 flex min-w-0 flex-col gap-[16px] @min-[960px]:col-span-4">
          {sidePanels.map((panel) => (
            <Panel
              key={panel.title}
              title={panel.title}
              className={`${panel.fitsContent ? '' : 'last:flex-1'} ${panel.ofPeriod ? fade : ''}`}
              bodyClassName={panel.flush ? '!p-0' : ''}
              bodyStyle={{ minHeight: panel.flush ? panel.rows * ROW_HEIGHT : listHeight(panel.rows) + 2 * PADDING }}
            >
              <PanelBody
                {...state}
                data={panel.ofPeriod ? periodData : data}
                isEmpty={panel.isEmpty}
                emptyText={panel.emptyText}
                placeholder={<div className={panel.flush ? 'p-[16px]' : ''}><ListPlaceholder rows={panel.rows} /></div>}
              >
                {panel.render}
              </PanelBody>
            </Panel>
          ))}
        </div>
      </div>
    </div>
  );
}
