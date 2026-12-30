import { prisma } from '../config/db.js';
import { getAccountsDashboardData } from '../services/accountsDashboard.service.js';
import { getAdminDashboardData } from '../services/adminDashboard.service.js';
import { getMarketingDashboardData } from '../services/marketingDashboard.service.js';
import { getOwnerDashboardData } from '../services/ownerDashboard.service.js';
import { getProductionDashboardData } from '../services/productionDashboard.service.js';
import { getTransportDashboardData } from '../services/transportDashboard.service.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { DASHBOARD_PERIODS } from '../utils/businessTime.js';
import { sendSuccess } from '../utils/response.js';
import { getTenantPrefix } from '../utils/tenant.js';

/** Serves one role's dashboard: totals, comparison, trends, current state and work lists for one period */
const serveDashboard = (loadDashboard) => asyncHandler(async (req, res) => {
  const period = String(req.query.period || 'month').toLowerCase();
  if (!DASHBOARD_PERIODS.includes(period)) {
    throw new ApiError(400, `Period must be one of: ${DASHBOARD_PERIODS.join(', ')}`);
  }
  return sendSuccess(res, await loadDashboard(prisma, getTenantPrefix(req), period));
});

export const getOwnerDashboard = serveDashboard(getOwnerDashboardData);
export const getAdminDashboard = serveDashboard(getAdminDashboardData);
export const getAccountsDashboard = serveDashboard(getAccountsDashboardData);
export const getProductionDashboard = serveDashboard(getProductionDashboardData);
export const getMarketingDashboard = serveDashboard(getMarketingDashboardData);
export const getTransportDashboard = serveDashboard(getTransportDashboardData);
