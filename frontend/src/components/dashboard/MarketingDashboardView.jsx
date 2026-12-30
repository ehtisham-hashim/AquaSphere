import { useState } from 'react';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { useTenant } from '../../context/TenantContext';
import { useDashboard } from '../../hooks/useDashboard';
import { API_URL } from '../../utils/api';
import BottleAdjustmentModal from '../customer/BottleAdjustmentModal';
import SettleCustomerDebtModal from '../customer/SettleCustomerDebtModal';
import DashboardLayout from './DashboardLayout';
import { DailyCloseBar, FigureList, OpenOrdersMeter } from './dashboardParts';
import { formatCount } from './dashboardText';
import { RowList } from './infographics';
import {
  bottlesGroup, followUpsGroup, inactiveCustomersGroup, openOrdersGroup, overdueBillsGroup, remindToPay
} from './workGroups';

const KEY_FIGURES = [
  { key: 'orders', label: 'Orders placed' },
  { key: 'delivered', label: 'Orders delivered' },
  { key: 'unitsSold', label: 'Units sold' },
  { key: 'customers', label: 'Customers who ordered' }
];
const TREND = {
  title: 'Units sold',
  rows: 'unitsSoldTrend',
  series: { key: 'units', name: 'Units sold' },
  format: formatCount,
  wholeOnly: true,
  emptyText: 'No products were sold during this period.'
};
const BREAKDOWNS = [
  {
    title: 'Orders placed',
    rows: 'ordersTrend',
    split: 'ordersSplit',
    series: [{ key: 'delivered', name: 'Now delivered' }, { key: 'open', name: 'Still open' }],
    format: formatCount,
    wholeOnly: true,
    emptyText: 'No orders came in during this period.'
  },
  { title: 'Top products by units', items: 'topProducts', format: formatCount, emptyText: 'No products were sold during this period.' },
  { title: 'Top customers by units', items: 'topCustomers', format: formatCount, emptyText: 'No customer bought anything during this period.' }
];
const COUNTER_SALE = { id: 'counter', to: '/counter-sales', title: 'Counter sale', detail: 'Record a sale at the counter' };
const DAILY_CLOSE = { id: 'close', to: '/daily-close', title: 'Daily close', detail: 'Confirm the sales numbers of today' };

export default function MarketingDashboardView() {
  const { tenant, isWadaana } = useTenant();
  const dashboard = useDashboard('marketing');
  const [customerToPay, setCustomerToPay] = useState(null);
  const [bottleHolder, setBottleHolder] = useState(null);

  // The form limits a return to what the customer holds of each bottle type, so it needs the full customer
  const openReturnForm = async ({ id }) => {
    try {
      const res = await fetch(`${API_URL}/customers/${id}`, { headers: { 'x-tenant': tenant }, credentials: 'include', cache: 'no-store' });
      const json = await res.json();
      if (!json.success) throw new Error(json.message);
      setBottleHolder(json.data);
    } catch (err) {
      console.error('Error loading the customer for a bottle return:', err);
      toast.error('Could not load this customer. Try again.');
    }
  };

  return (
    <>
      <DashboardLayout
        dashboard={dashboard}
        subtitle="Orders, customers and who to contact"
        mainAction={{ label: 'New order', to: '/orders?new=1', icon: <Plus size={16} aria-hidden="true" /> }}
        keyFigures={KEY_FIGURES}
        trend={TREND}
        rightNow={(now) => (
          <>
            <OpenOrdersMeter openOrders={now.openOrders} />
            {now.bottlesWithCustomers !== null && (
              <FigureList rows={[{ label: '19L bottles with customers', value: formatCount(now.bottlesWithCustomers) }]} />
            )}
            <DailyCloseBar dailyClose={now.dailyClose} />
          </>
        )}
        breakdowns={BREAKDOWNS}
        workGroups={({ workList }) => [
          openOrdersGroup(workList.openOrders),
          overdueBillsGroup(workList.overdueBills, (customer) => [
            { label: 'Pay', onClick: () => setCustomerToPay(customer) },
            ...remindToPay(customer, isWadaana)
          ]),
          ...(isWadaana ? [] : [bottlesGroup(workList.bottlesToCollect, isWadaana, openReturnForm)]),
          inactiveCustomersGroup(workList.inactiveCustomers, isWadaana),
          followUpsGroup(workList.followUps)
        ]}
        sidePanels={[{
          title: 'Tools',
          rows: 2,
          flush: true,
          fitsContent: true,
          render: () => <RowList rows={isWadaana ? [DAILY_CLOSE] : [COUNTER_SALE, DAILY_CLOSE]} />
        }]}
      />
      {customerToPay && (
        <SettleCustomerDebtModal customer={customerToPay} onClose={() => setCustomerToPay(null)} onSuccess={dashboard.reload} />
      )}
      {bottleHolder && (
        <BottleAdjustmentModal customer={bottleHolder} onClose={() => setBottleHolder(null)} onSuccess={dashboard.reload} />
      )}
    </>
  );
}
