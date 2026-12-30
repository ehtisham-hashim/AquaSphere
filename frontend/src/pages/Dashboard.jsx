import { useAuth } from '../context/AuthContext';
import {
  AccountantDashboardView, AdminDashboardView, MarketingDashboardView, OwnerDashboardView, ProductionDashboardView, TransportDashboardView
} from '../components/dashboard';

const DASHBOARDS = {
  OWNER: OwnerDashboardView,
  ADMIN: AdminDashboardView,
  ACCOUNTANT: AccountantDashboardView,
  PRODUCTION_MANAGER: ProductionDashboardView,
  MARKETING_MANAGER: MarketingDashboardView,
  TRANSPORT_MANAGER: TransportDashboardView
};

export default function Dashboard() {
  const { user } = useAuth();
  const RoleDashboard = DASHBOARDS[user?.role];
  return RoleDashboard ? <RoleDashboard /> : null;
}
