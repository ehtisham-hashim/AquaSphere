import { useState } from 'react';
import { useDashboard } from '../../hooks/useDashboard';
import { formatCurrency } from '../../utils/chartFormatters';
import SettleCustomerDebtModal from '../customer/SettleCustomerDebtModal';
import DashboardLayout from './DashboardLayout';
import { DailyCloseBar, FigureList } from './dashboardParts';
import { CASH_BANK, SALES_TREND } from './dashboardText';
import { SegmentedTotal } from './infographics';
import { expensesGroup, overdueBillsGroup, supplierInvoicesGroup } from './workGroups';

const KEY_FIGURES = [
  { key: 'sales', label: 'Sales, without GST', isMoney: true },
  { key: 'received', label: 'Money received', isMoney: true },
  { key: 'paidOut', label: 'Money paid out', isMoney: true, lowerIsBetter: true },
  { key: 'netCash', label: 'Net cash, received minus paid out', isMoney: true }
];
const BREAKDOWNS = [
  { title: 'Money received', rows: 'receivedTrend', split: 'receivedSplit', series: CASH_BANK, format: formatCurrency, emptyText: 'No money came in during this period.' },
  { title: 'Money received by method', items: 'receivedByMethod', format: formatCurrency, emptyText: 'No money came in during this period.' },
  { title: 'Money paid out by category', items: 'paidOutByCategory', format: formatCurrency, emptyText: 'No money was paid out during this period.' }
];

function UnpaidBills({ bills }) {
  const stage = (name, group, colorClass) => ({ name, count: group.count, detail: formatCurrency(group.amount), colorClass });
  return (
    <SegmentedTotal
      total={bills.total}
      unit={`unpaid bill${bills.total === 1 ? '' : 's'}`}
      warning={bills.overdue > 0 && `${bills.overdue.toLocaleString('en-US')} overdue`}
      stages={[
        stage('Up to 7 days old', bills.recent, 'bg-slate-400'),
        stage('8 to 30 days old', bills.late, 'bg-amber-500'),
        stage('Over 30 days old', bills.old, 'bg-rose-600')
      ]}
    />
  );
}

export default function AccountantDashboardView() {
  const dashboard = useDashboard('accounts');
  const [customerToPay, setCustomerToPay] = useState(null);

  return (
    <>
      <DashboardLayout
        dashboard={dashboard}
        subtitle="Money in, money out and bills to settle"
        mainAction={{ label: 'Daily close', to: '/daily-close' }}
        keyFigures={KEY_FIGURES}
        trend={SALES_TREND}
        rightNow={(now) => (
          <>
            <UnpaidBills bills={now.unpaidBills} />
            <FigureList rows={[{
              label: 'Cash expected in the drawer today',
              value: formatCurrency(now.drawerCash),
              note: now.drawerCash < 0 && 'More cash went out than came in today'
            }]} />
            <DailyCloseBar dailyClose={now.dailyClose} />
          </>
        )}
        breakdowns={BREAKDOWNS}
        workTitle="Work list"
        workGroups={({ workList }) => [
          overdueBillsGroup(workList.overdueBills, (customer) => [{ label: 'Pay', onClick: () => setCustomerToPay(customer) }]),
          supplierInvoicesGroup(workList.supplierInvoices),
          expensesGroup(workList.expenses, { label: 'Expenses', page: '/expenses', emptyText: 'No expenses were logged during this period.' })
        ]}
        sidePanels={[
          {
            title: 'Still to settle',
            rows: 2,
            render: ({ balances }) => (
              <FigureList rows={[
                { label: 'Customers owe us', value: formatCurrency(balances.customersOwe) },
                { label: 'We owe suppliers', value: formatCurrency(balances.owedToSuppliers) }
              ]} />
            )
          },
          {
            title: 'Also in this period',
            ofPeriod: true,
            rows: 2,
            render: ({ balances }) => (
              <FigureList rows={[
                { label: 'Materials bought', value: formatCurrency(balances.purchases) },
                { label: 'GST billed to customers', value: formatCurrency(balances.gstBilled) }
              ]} />
            )
          }
        ]}
      />
      {customerToPay && (
        <SettleCustomerDebtModal customer={customerToPay} onClose={() => setCustomerToPay(null)} onSuccess={dashboard.reload} />
      )}
    </>
  );
}
