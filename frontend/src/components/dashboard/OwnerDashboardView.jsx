import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { useTenant } from '../../context/TenantContext';
import { useOwnerDashboard } from '../../hooks/useOwnerDashboard';
import { formatCurrency } from '../../utils/chartFormatters';
import { openWhatsAppWeb, WhatsAppTemplates } from '../../utils/whatsapp';
import {
  EmptyNote, KeyFigureCard, LimitBar, LoadError, Panel, Placeholder, RankingList, ReceivedBars, SegmentedTotal, TrendArea, WorkList
} from './infographics';

const PERIODS = [
  { key: 'today', label: 'Today' },
  { key: 'week', label: 'Week' },
  { key: 'month', label: 'Month' },
  { key: 'all', label: 'All time' }
];
const KEY_FIGURES = [
  { key: 'sales', label: 'Sales, without GST' },
  { key: 'received', label: 'Money received' },
  { key: 'expenses', label: 'Expenses', lowerIsBetter: true },
  { key: 'profit', label: 'Estimated profit' }
];
const BUCKET_WORDS = { hour: 'per hour', day: 'per day', month: 'per month' };
const TREND_HEIGHT = 280;
const BARS_HEIGHT = 224;

const plural = (count, word) => `${count.toLocaleString('en-US')} ${word}${count === 1 ? '' : 's'}`;
const formatDate = (key) => new Date(`${key}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

const buildGroups = ({ openOrders, overdueBills, lowStock }, isWadaana) => [
  {
    key: 'orders',
    label: 'Open orders',
    total: openOrders.total,
    emptyText: 'No orders are waiting for delivery.',
    rows: openOrders.rows.map((o) => ({
      id: o.id,
      to: `/orders?orderId=${o.id}`,
      title: o.customerName,
      alert: o.daysLate > 0 && `${plural(o.daysLate, 'day')} late`,
      detail: [o.dueDate ? `Due ${formatDate(o.dueDate)}` : 'No delivery date', o.items].join(' · '),
      action: { label: 'Deliver', to: `/orders?deliver=${o.id}` }
    }))
  },
  {
    key: 'bills',
    label: 'Overdue bills',
    total: overdueBills.total,
    emptyText: 'No customer has a bill older than 7 days.',
    rows: overdueBills.rows.map((c) => ({
      id: c.id,
      to: `/customers?id=${c.id}`,
      title: `${c.name} owes ${formatCurrency(c.amount)}`,
      detail: `${plural(c.billCount, 'overdue bill')} · oldest is ${plural(c.oldestDays, 'day')} old`,
      action: {
        label: 'Remind',
        onClick: () => openWhatsAppWeb(c.phone, WhatsAppTemplates.overdueBillReminder({ name: c.name, unpaidAmount: c.amount }, isWadaana))
      }
    }))
  },
  {
    key: 'stock',
    label: 'Low stock',
    total: lowStock.total,
    emptyText: 'No material is below its reorder level.',
    rows: lowStock.rows.map((m) => ({
      id: m.id,
      to: '/raw-materials',
      title: m.name,
      alert: m.quantity <= 0 && 'out of stock',
      detail: `${m.quantity.toLocaleString('en-US')} ${m.unit} left · reorder below ${m.reorderLevel.toLocaleString('en-US')} ${m.unit}`,
      action: { label: 'Buy', to: `/purchases?buy=${m.id}` }
    }))
  }
];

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

/** Chooses between loading, error, empty and loaded content without changing the panel height */
function PanelBody({ ready, failed, onRetry, empty, emptyText, placeholder, children }) {
  if (!ready) return failed ? <LoadError onRetry={onRetry} /> : placeholder;
  return empty ? <EmptyNote>{emptyText}</EmptyNote> : children();
}

const listPlaceholder = (rows) => (
  <div className="space-y-[14px]">
    {Array.from({ length: rows }, (_, i) => (
      <div key={i} className="space-y-[6px]"><Placeholder className="h-[18px] w-2/3" /><Placeholder className="h-[8px]" /></div>
    ))}
  </div>
);

function RightNow({ data }) {
  const { openOrders, materials, dailyClose } = data;
  return (
    <div className="flex flex-1 flex-col gap-[20px]">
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
      <LimitBar
        label="Materials above reorder level"
        value={materials.available}
        limit={materials.total}
        note={materials.total === 0 && 'No material has a reorder level yet'}
      />
      <LimitBar
        label="Daily close steps done"
        value={dailyClose.confirmed}
        limit={dailyClose.total}
        note={dailyClose.waitingFor.length > 0 ? `Waiting for ${dailyClose.waitingFor.join(', ')}` : 'Today is closed'}
      />
    </div>
  );
}

function Balances({ balances, unpricedMaterials }) {
  const rows = [
    ['Customers owe us', formatCurrency(balances.customersOwe)],
    ['We owe suppliers', formatCurrency(balances.owedToSuppliers)],
    balances.bottlesWithCustomers !== null && ['19L bottles with customers', balances.bottlesWithCustomers.toLocaleString('en-US')]
  ].filter(Boolean);
  return (
    <>
      <dl className="divide-y divide-slate-100">
        {rows.map(([label, value]) => (
          <div key={label} className="flex items-baseline justify-between gap-[12px] py-[12px] first:pt-0">
            <dt className="text-[13px] text-slate-700">{label}</dt>
            <dd className="text-[15px] font-semibold tabular-nums text-slate-900">{value}</dd>
          </div>
        ))}
      </dl>
      {unpricedMaterials.length > 0 && (
        <p className="mt-auto border-t border-slate-200 pt-[12px] text-[12px] leading-[16px] text-slate-500">
          Profit is estimated too high: {unpricedMaterials.length === 1 ? unpricedMaterials[0] : `${unpricedMaterials.length} recipe materials`} {unpricedMaterials.length === 1 ? 'has' : 'have'} no purchase price, so {unpricedMaterials.length === 1 ? 'its' : 'their'} cost counts as zero.
        </p>
      )}
    </>
  );
}

export default function OwnerDashboardView() {
  const { tenant, isWadaana } = useTenant();
  const [period, setPeriod] = useState('month');
  const { data, isStale, failed, retry } = useOwnerDashboard(tenant, period);

  // Period figures are only shown for the chosen period: faded while it loads, never after it failed
  const periodData = failed && isStale ? null : data;
  const fade = `transition-opacity ${isStale ? 'opacity-50' : ''}`;
  const per = BUCKET_WORDS[periodData?.bucket] || BUCKET_WORDS.day;
  const state = { ready: Boolean(periodData), failed, onRetry: retry };

  return (
    <div className="@container pb-[24px]">
      {/* The shared PageHeader follows the screen width; this one follows the content width */}
      <header className="mb-[16px] flex flex-col gap-[12px] @min-[672px]:flex-row @min-[672px]:items-center @min-[672px]:justify-between">
        <div className="min-w-0">
          <h1 className="text-[24px] font-bold leading-[32px] tracking-tight text-slate-900">Dashboard</h1>
          <p className="text-[13px] leading-[20px] text-slate-500">How the business is doing and what needs action</p>
        </div>
        <div className="flex flex-wrap items-center gap-[12px]">
          <PeriodFilter value={period} onChange={setPeriod} />
          <Link to="/orders?new=1" className="btn-primary min-h-[40px] text-[13px]"><Plus size={16} aria-hidden="true" /> New order</Link>
        </div>
      </header>

      {failed && data && !isStale && (
        <p role="alert" className="mb-[16px] flex flex-wrap items-center gap-[12px] text-[13px] text-slate-700">
          Could not load the latest numbers. These are from the last update.
          <button type="button" onClick={retry} className="btn-secondary min-h-[36px] text-[13px]">Try again</button>
        </p>
      )}

      <div aria-busy={isStale || (!data && !failed)} className="grid grid-cols-2 gap-[16px] @min-[960px]:grid-cols-12">
        {KEY_FIGURES.map((f) => (
          <div key={f.key} className={`grid min-w-0 @min-[960px]:col-span-3 ${fade}`}>
            <KeyFigureCard
              label={f.label}
              figure={periodData?.figures[f.key]}
              comparisonLabel={periodData?.comparisonLabel}
              lowerIsBetter={f.lowerIsBetter}
              failed={failed}
            />
          </div>
        ))}

        <Panel title={`Sales ${per}`} className={`col-span-2 @min-[960px]:col-span-8 ${fade}`} bodyClassName="min-h-[324px] justify-center">
          <PanelBody
            {...state}
            empty={!periodData?.salesTrend.some((b) => b.sales > 0)}
            emptyText="No sales came in during this period."
            placeholder={<Placeholder className="h-[280px]" />}
          >
            {() => <TrendArea rows={periodData.salesTrend} seriesKey="sales" name="Sales" caption={`Sales ${per}, without GST`} height={TREND_HEIGHT} />}
          </PanelBody>
        </Panel>

        <Panel title="Right now" className="col-span-2 @min-[672px]:col-span-1 @min-[960px]:col-span-4" bodyClassName="min-h-[324px]">
          <PanelBody ready={Boolean(data)} failed={failed} onRetry={retry} placeholder={listPlaceholder(6)}>
            {() => <RightNow data={data.rightNow} />}
          </PanelBody>
        </Panel>

        <Panel title={`Money received ${per}`} className={`col-span-2 @min-[672px]:col-span-1 @min-[960px]:col-span-4 ${fade}`} bodyClassName="min-h-[288px]">
          <PanelBody
            {...state}
            empty={!periodData?.receivedTrend.some((b) => b.cash > 0 || b.bank > 0)}
            emptyText="No money came in during this period."
            placeholder={<Placeholder className="h-[256px]" />}
          >
            {() => <ReceivedBars rows={periodData.receivedTrend} split={periodData.receivedSplit} caption={`Money received ${per}`} height={BARS_HEIGHT} />}
          </PanelBody>
        </Panel>

        <Panel title="Top products by sales" className={`col-span-2 @min-[672px]:col-span-1 @min-[960px]:col-span-4 ${fade}`} bodyClassName="min-h-[288px]">
          <PanelBody {...state} empty={periodData?.topProducts.length === 0} emptyText="No products were sold during this period." placeholder={listPlaceholder(5)}>
            {() => <RankingList items={periodData.topProducts} />}
          </PanelBody>
        </Panel>

        <Panel title="Top expenses by category" className={`col-span-2 @min-[672px]:col-span-1 @min-[960px]:col-span-4 ${fade}`} bodyClassName="min-h-[288px]">
          <PanelBody {...state} empty={periodData?.topExpenses.length === 0} emptyText="No expenses were logged during this period." placeholder={listPlaceholder(5)}>
            {() => <RankingList items={periodData.topExpenses} />}
          </PanelBody>
        </Panel>

        <div className="col-span-2 grid min-w-0 @min-[960px]:col-span-8">
          <WorkList title="Needs action" groups={data && buildGroups(data.workList, isWadaana)} failed={failed} onRetry={retry} />
        </div>

        <Panel title="Still to settle" className="col-span-2 @min-[960px]:col-span-4" bodyClassName="min-h-[160px]">
          <PanelBody ready={Boolean(data)} failed={failed} onRetry={retry} placeholder={listPlaceholder(3)}>
            {() => <Balances balances={data.balances} unpricedMaterials={data.unpricedMaterials} />}
          </PanelBody>
        </Panel>
      </div>
    </div>
  );
}
