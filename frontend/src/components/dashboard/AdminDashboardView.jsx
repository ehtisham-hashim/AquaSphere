import { useState } from 'react';
import { useTenant } from '../../context/TenantContext';
import { useDashboard } from '../../hooks/useDashboard';
import { formatCurrency } from '../../utils/chartFormatters';
import SettleCustomerDebtModal from '../customer/SettleCustomerDebtModal';
import DashboardLayout from './DashboardLayout';
import { DailyCloseBar, FigureList, MaterialsBar, OpenOrdersMeter } from './dashboardParts';
import { SALES_TREND, formatCount, formatDate, productGroups } from './dashboardText';
import { RowList } from './infographics';
import { describeProducts, inactiveCustomersGroup, lowStockGroup, openOrdersGroup, overdueBillsGroup } from './workGroups';

const KEY_FIGURES = [
  { key: 'orders', label: 'Orders placed' },
  { key: 'sales', label: 'Sales, without GST', isMoney: true },
  { key: 'received', label: 'Money received', isMoney: true },
  { key: 'unitsMade', label: 'Units made' }
];

const batchRow = (batch) => ({
  id: batch.id,
  isPlain: true,
  to: '/production',
  title: describeProducts(batch.products),
  detail: `${formatDate(batch.date)}${batch.status === 'PENDING' ? ' · waiting to be completed' : ''}`
});

export default function AdminDashboardView() {
  const { isWadaana } = useTenant();
  const dashboard = useDashboard('admin');
  const [customerToPay, setCustomerToPay] = useState(null);
  const groups = productGroups(isWadaana);

  return (
    <>
      <DashboardLayout
        dashboard={dashboard}
        subtitle="Orders, money and stock of the business"
        mainAction={{ label: 'Daily close', to: '/daily-close' }}
        keyFigures={KEY_FIGURES}
        trend={SALES_TREND}
        rightNow={(now) => (
          <>
            <OpenOrdersMeter openOrders={now.openOrders} />
            <MaterialsBar materials={now.materials} />
            <DailyCloseBar dailyClose={now.dailyClose} />
          </>
        )}
        breakdowns={[
          {
            title: 'Units made',
            rows: 'unitsMadeTrend',
            split: 'unitsMadeSplit',
            series: [{ key: 'main', name: groups.main }, { key: 'other', name: groups.other }],
            format: formatCount,
            wholeOnly: true,
            emptyText: 'Nothing was produced during this period.'
          },
          { title: 'Money received by method', items: 'receivedByMethod', format: formatCurrency, emptyText: 'No money came in during this period.' },
          { title: 'Top products by sales', items: 'topProducts', format: formatCurrency, emptyText: 'No products were sold during this period.' }
        ]}
        workGroups={({ workList }) => [
          openOrdersGroup(workList.openOrders),
          overdueBillsGroup(workList.overdueBills, (customer) => [{ label: 'Pay', onClick: () => setCustomerToPay(customer) }]),
          lowStockGroup(workList.lowStock, true),
          inactiveCustomersGroup(workList.inactiveCustomers, isWadaana)
        ]}
        sidePanels={[
          {
            title: 'Still to settle',
            rows: 1,
            render: (data) => <FigureList rows={[{ label: 'Customers owe us', value: formatCurrency(data.customersOwe) }]} />
          },
          // Wadaana has no counter, so there all money comes from orders
          ...(isWadaana ? [] : [{
            title: 'Where the money came from',
            ofPeriod: true,
            rows: 2,
            render: ({ receivedFrom }) => (
              <FigureList rows={[
                { label: 'Orders', value: formatCurrency(receivedFrom.orders) },
                { label: 'Counter sales', value: formatCurrency(receivedFrom.counter) }
              ]} />
            )
          }]),
          {
            title: 'Latest batches',
            ofPeriod: true,
            rows: 3,
            isEmpty: (data) => data.latestBatches.length === 0,
            emptyText: 'No batches were logged during this period.',
            flush: true,
            render: (data) => <RowList rows={data.latestBatches.map(batchRow)} />
          }
        ]}
      />
      {customerToPay && (
        <SettleCustomerDebtModal customer={customerToPay} onClose={() => setCustomerToPay(null)} onSuccess={dashboard.reload} />
      )}
    </>
  );
}
