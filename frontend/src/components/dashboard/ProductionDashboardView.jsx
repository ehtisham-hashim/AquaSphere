import { Plus } from 'lucide-react';
import { useTenant } from '../../context/TenantContext';
import { useDashboard } from '../../hooks/useDashboard';
import DashboardLayout from './DashboardLayout';
import { DailyCloseBar, FigureList } from './dashboardParts';
import { formatCount, productGroups } from './dashboardText';
import { RowList, SegmentedTotal } from './infographics';
import { lowStockGroup, recentBatchesGroup, waitingBatchesGroup } from './workGroups';

const TREND = {
  title: 'Units made',
  rows: 'unitsMadeTrend',
  series: { key: 'units', name: 'Units made' },
  format: formatCount,
  wholeOnly: true,
  emptyText: 'Nothing was produced during this period.'
};
const BREAKDOWNS = [
  {
    title: 'Broken bottles',
    rows: 'brokenTrend',
    split: 'brokenSplit',
    series: [{ key: 'small', name: '0.5L' }, { key: 'other', name: 'Other sizes' }],
    format: formatCount,
    wholeOnly: true,
    emptyText: 'No bottles were broken during this period.'
  },
  { title: 'Most made products', items: 'mostMade', format: formatCount, emptyText: 'Nothing was produced during this period.' },
  {
    title: 'Finished stock now',
    items: 'finishedStock',
    format: formatCount,
    describe: (item) => `${formatCount(item.factory)} at the factory, ${formatCount(item.warehouse)} in the warehouse`,
    emptyText: 'No finished products are in stock.'
  }
];
const TOOLS = [
  { id: 'transfer', to: '/inventory?transfer=1', title: 'Transfer stock', detail: 'Between factory and warehouse' },
  { id: 'close', to: '/daily-close', title: 'Daily close', detail: 'Confirm the production numbers of today' }
];

export default function ProductionDashboardView() {
  const { isWadaana } = useTenant();
  const dashboard = useDashboard('production');
  const groups = productGroups(isWadaana);

  return (
    <DashboardLayout
      dashboard={dashboard}
      subtitle="What was made and which materials run low"
      mainAction={{ label: 'Log batch', to: '/production?new=1', icon: <Plus size={16} aria-hidden="true" /> }}
      keyFigures={[
        { key: 'main', label: `${groups.main} made` },
        { key: 'other', label: `${groups.other} made` },
        { key: 'batches', label: 'Batches logged' },
        { key: 'broken', label: 'Broken bottles', lowerIsBetter: true }
      ]}
      trend={TREND}
      rightNow={({ materials, mineralLitres, dailyClose }) => (
        <>
          <SegmentedTotal
            total={materials.total}
            unit={`material${materials.total === 1 ? '' : 's'}`}
            warning={materials.low + materials.out > 0 && `${formatCount(materials.low + materials.out)} to reorder`}
            stages={[
              { name: 'Out of stock', count: materials.out, colorClass: 'bg-rose-600' },
              { name: 'Below reorder level', count: materials.low, colorClass: 'bg-amber-500' },
              { name: 'Enough', count: materials.available, colorClass: 'bg-slate-400' }
            ]}
          />
          {mineralLitres !== null && (
            <FigureList rows={[{ label: 'Minerals in stock are enough for', value: `${formatCount(mineralLitres)} litres` }]} />
          )}
          <DailyCloseBar dailyClose={dailyClose} />
        </>
      )}
      breakdowns={BREAKDOWNS}
      breakdownHeight={348}
      workTitle="Work list"
      workGroups={({ workList }) => [
        lowStockGroup(workList.lowStock, false),
        waitingBatchesGroup(workList.waitingBatches),
        recentBatchesGroup(workList.recentBatches)
      ]}
      sidePanels={[
        { title: 'Tools', rows: 2, flush: true, render: () => <RowList rows={TOOLS} /> },
        {
          title: 'Materials lost in production',
          ofPeriod: true,
          rows: 5,
          isEmpty: (data) => data.materialsLost.total === 0,
          emptyText: 'No material was lost during this period.',
          render: ({ materialsLost: { total, rows } }) => (
            <>
              <FigureList rows={rows.map((m) => ({ label: m.name, value: `${formatCount(m.quantity)} ${m.unit}` }))} />
              {total > rows.length && <p className="mt-auto pt-[12px] text-[12px] leading-[16px] text-slate-500">The {rows.length} largest of {total} materials</p>}
            </>
          )
        }
      ]}
    />
  );
}
