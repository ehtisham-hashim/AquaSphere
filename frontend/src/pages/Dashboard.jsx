import { useAuth } from '../context/AuthContext';
import { useTenant } from '../context/TenantContext';
import { API_URL } from '../utils/api';
import { useState, useEffect, useCallback } from 'react';
import { useLiveEvent } from '../context/SSEContext';
import {
  OwnerDashboardView,
  AccountantDashboardView,
  AdminDashboardView,
  MarketingDashboardView,
  ProductionDashboardView,
  TransportDashboardView
} from '../components/dashboard';

export default function Dashboard() {
  const { user } = useAuth();
  const { tenant } = useTenant();
  const [data, setData] = useState({
    sales: 0,
    cash: 0,
    expenses: 0,
    credit: 0,
    bottlesSold: 0,
    todaysPurchases: 0,
    todaysPurchasesCount: 0,
    monthlyPurchases: 0,
    pendingVendorPayables: 0,
    lowStockMaterialsCount: 0,
    lowStockMaterialsList: []
  });

  const [dashboardLoading, setDashboardLoading] = useState(true);

  const fetchDashboard = useCallback(async () => {
    const role = user?.role;
    if (!['ACCOUNTANT', 'MARKETING_MANAGER'].includes(role)) {
      setDashboardLoading(false);
      return;
    }
    try {
      const res = await fetch(`${API_URL}/analytics/dashboard?tenant=${tenant}`, {
        headers: { 'x-tenant': tenant },
        credentials: 'include'
      });
      const json = await res.json();
      if (json.success && json.data) {
        setData(json.data);
      }
    } catch (err) {
      console.error('Error fetching dashboard REST analytics:', err);
    } finally {
      setDashboardLoading(false);
    }
  }, [tenant, user?.role]);

  // Initial REST Dashboard Fetch on mount or tenant switch
  useEffect(() => {
    setDashboardLoading(true);
    setData({
      sales: 0,
      cash: 0,
      expenses: 0,
      credit: 0,
      bottlesSold: 0,
      todaysPurchases: 0,
      todaysPurchasesCount: 0,
      monthlyPurchases: 0,
      pendingVendorPayables: 0,
      lowStockMaterialsCount: 0,
      lowStockMaterialsList: []
    });
    fetchDashboard();
  }, [tenant, fetchDashboard]);

  useLiveEvent([
    'ORDER_UPDATED',
    'COUNTER_SALE_CREATED',
    'PRODUCTION_UPDATED',
    'EXPENSE_LOGGED',
    'DAILY_CLOSE_CHANGED',
    'PURCHASE_CREATED',
    'INVENTORY_CHANGED'
  ], fetchDashboard);

  const role = user?.role;

  // Role-Based Modular Dashboard Router
  switch (role) {
    case 'PRODUCTION_MANAGER':
      return <ProductionDashboardView />;
    case 'ACCOUNTANT':
      return <AccountantDashboardView data={data} loading={dashboardLoading} />;
    case 'ADMIN':
      return <AdminDashboardView data={data} loading={dashboardLoading} />;
    case 'MARKETING_MANAGER':
      return <MarketingDashboardView data={data} loading={dashboardLoading} />;
    case 'TRANSPORT_MANAGER':
      return <TransportDashboardView />;
    case 'OWNER':
    default:
      return <OwnerDashboardView />;
  }
}
