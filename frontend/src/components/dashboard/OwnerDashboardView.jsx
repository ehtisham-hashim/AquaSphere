import { Plus } from 'lucide-react';
import { useTenant } from '../../context/TenantContext';
import { useDashboard } from '../../hooks/useDashboard';
import { formatCurrency } from '../../utils/chartFormatters';
import DashboardLayout from './DashboardLayout';
import { DailyCloseBar, FigureList, MaterialsBar, OpenOrdersMeter } from './dashboardParts';
import { CASH_BANK, SALES_TREND, formatCount } from './dashboardText';
import { lowStockGroup, openOrdersGroup, overdueBillsGroup, remindToPay } from './workGroups';

const KEY_FIGURES = [
  { key: 'sales', label: 'Sales, without GST', isMoney: true },
  { key: 'received', label: 'Money received', isMoney: true },
  { key: 'expenses', label: 'Expenses', isMoney: true, lowerIsBetter: true },
  { key: 'profit', label: 'Estimated profit', isMoney: true }
];
const BREAKDOWNS = [
  { title: 'Money received', rows: 'receivedTrend', split: 'receivedSplit', series: CASH_BANK, format: formatCurrency, emptyText: 'No money came in during this period.' },
  { title: 'Top products by sales', items: 'topProducts', format: formatCurrency, emptyText: 'No products were sold during this period.' },
  { title: 'Top expenses by category', items: 'topExpenses', format: formatCurrency, emptyText: 'No expenses were logged during this period.' }
];

function Balances({ balances, unpricedMaterials }) {
  const isOne = unpricedMaterials.length === 1;
  return (
    <>
      <FigureList rows={[
        { label: 'Customers owe us', value: formatCurrency(balances.customersOwe) },
        { label: 'We owe suppliers', value: formatCurrency(balances.owedToSuppliers) },
        ...(balances.bottlesWithCustomers === null ? [] : [{ label: '19L bottles with customers', value: formatCount(balances.bottlesWithCustomers) }])
      ]} />
      {unpricedMaterials.length > 0 && (
        <p className="mt-auto border-t border-slate-200 pt-[12px] text-[12px] leading-[16px] text-slate-500">
          Profit is estimated too high: {isOne ? unpricedMaterials[0] : `${unpricedMaterials.length} recipe materials`} {isOne ? 'has' : 'have'} no purchase price, so {isOne ? 'its' : 'their'} cost counts as zero.
        </p>
      )}
    </>
  );
}

export default function OwnerDashboardView() {
  const { isWadaana } = useTenant();
  const dashboard = useDashboard('owner');

  return (
    <DashboardLayout
      dashboard={dashboard}
      subtitle="How the business is doing and what needs action"
      mainAction={{ label: 'New order', to: '/orders?new=1', icon: <Plus size={16} aria-hidden="true" /> }}
      keyFigures={KEY_FIGURES}
      trend={SALES_TREND}
      rightNow={(now) => (
        <>
          <OpenOrdersMeter openOrders={now.openOrders} />
          <MaterialsBar materials={now.materials} />
          <DailyCloseBar dailyClose={now.dailyClose} />
        </>
      )}
      breakdowns={BREAKDOWNS}
      workGroups={({ workList }) => [
        openOrdersGroup(workList.openOrders),
        overdueBillsGroup(workList.overdueBills, (customer) => remindToPay(customer, isWadaana)),
        lowStockGroup(workList.lowStock, true)
      ]}
      sidePanels={[{ title: 'Still to settle', rows: 3, render: (data) => <Balances {...data} /> }]}
    />
  );
}
