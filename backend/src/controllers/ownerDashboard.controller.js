import { prisma } from '../config/db.js';
import { getOwnerDashboardData } from '../services/ownerDashboard.service.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { DASHBOARD_PERIODS } from '../utils/businessTime.js';
import { sendSuccess } from '../utils/response.js';
import { getTenantPrefix } from '../utils/tenant.js';

/** Owner dashboard: totals, comparison, trends, current state and work lists for one period */
export const getOwnerDashboard = asyncHandler(async (req, res) => {
  const period = String(req.query.period || 'month').toLowerCase();
  if (!DASHBOARD_PERIODS.includes(period)) {
    throw new ApiError(400, `Period must be one of: ${DASHBOARD_PERIODS.join(', ')}`);
  }
  return sendSuccess(res, await getOwnerDashboardData(prisma, getTenantPrefix(req), period));
});
