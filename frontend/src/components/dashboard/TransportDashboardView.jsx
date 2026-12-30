import { Plus } from 'lucide-react';
import { useTenant } from '../../context/TenantContext';
import { useDashboard } from '../../hooks/useDashboard';
import { formatCurrency } from '../../utils/chartFormatters';
import { openWhatsAppWeb, WhatsAppTemplates } from '../../utils/whatsapp';
import DashboardLayout from './DashboardLayout';
import { DailyCloseBar, OpenOrdersMeter } from './dashboardParts';
import { formatCount } from './dashboardText';
import { LimitBar, RowList } from './infographics';
import { expensesGroup, openOrdersGroup, vehiclesGroup } from './workGroups';

const TREND = {
  title: 'Units delivered',
  rows: 'unitsDeliveredTrend',
  series: { key: 'units', name: 'Units delivered' },
  format: formatCount,
  wholeOnly: true,
  emptyText: 'Nothing was delivered during this period.'
};
const BREAKDOWNS = [
  {
    title: 'Orders delivered',
    rows: 'deliveriesTrend',
    split: 'deliveriesSplit',
    series: [{ key: 'onTime', name: 'On time' }, { key: 'late', name: 'Late' }],
    format: formatCount,
    wholeOnly: true,
    emptyText: 'Nothing was delivered during this period.'
  },
  { title: 'Costs by vehicle', items: 'costsByVehicle', format: formatCurrency, emptyText: 'No vehicle costs were logged during this period.' },
  { title: 'Costs by category', items: 'costsByCategory', format: formatCurrency, emptyText: 'No vehicle costs were logged during this period.' }
];
const TOOLS = [
  { id: 'vehicles', to: '/transport?tab=fleet', title: 'Manage vehicles', detail: 'Add a vehicle or change its details' },
  { id: 'close', to: '/daily-close', title: 'Daily close', detail: 'Confirm the vehicle costs of today' }
];

export default function TransportDashboardView() {
  const { isWadaana } = useTenant();
  const dashboard = useDashboard('transport');

  // Transport may not record deliveries, so their open orders go to the driver instead
  const sendToDriver = (order) => ({
    label: 'Send to driver',
    onClick: () => openWhatsAppWeb('', WhatsAppTemplates.orderDispatch(order.dispatch, isWadaana))
  });

  return (
    <DashboardLayout
      dashboard={dashboard}
      subtitle="Deliveries, vehicles and what they cost"
      mainAction={{ label: 'Add vehicle expense', to: '/transport?new=1', icon: <Plus size={16} aria-hidden="true" /> }}
      keyFigures={[
        { key: 'delivered', label: 'Orders delivered' },
        isWadaana ? { key: 'unitsDelivered', label: 'Units delivered' } : { key: 'bottlesReturned', label: 'Empty bottles returned' },
        { key: 'costs', label: 'Vehicle costs', isMoney: true, lowerIsBetter: true },
        { key: 'costPerDelivery', label: 'Cost per delivered order', isMoney: true, lowerIsBetter: true, missingText: 'No deliveries in this period' }
      ]}
      trend={TREND}
      rightNow={({ openOrders, vehicles, dailyClose }) => (
        <>
          <OpenOrdersMeter openOrders={openOrders} />
          <LimitBar
            label="Vehicles in use"
            value={vehicles.active}
            limit={vehicles.total}
            note={vehicles.total === 0 && 'No vehicle has been added yet'}
          />
          <DailyCloseBar dailyClose={dailyClose} />
        </>
      )}
      breakdowns={BREAKDOWNS}
      workTitle="Work list"
      workGroups={({ workList }) => [
        openOrdersGroup(workList.openOrders, sendToDriver),
        vehiclesGroup(workList.vehicles),
        expensesGroup(workList.expenses, {
          label: 'Vehicle expenses',
          page: '/transport',
          emptyText: 'No vehicle costs were logged during this period.',
          showReceipt: true
        })
      ]}
      sidePanels={[{ title: 'Tools', rows: 2, flush: true, fitsContent: true, render: () => <RowList rows={TOOLS} /> }]}
    />
  );
}
