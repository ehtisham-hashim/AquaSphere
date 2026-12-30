import { Router } from 'express';
import { getDailySummary } from '../controllers/analytics.controller.js';
import {
  getAccountsDashboard, getAdminDashboard, getMarketingDashboard, getOwnerDashboard, getProductionDashboard, getTransportDashboard
} from '../controllers/dashboard.controller.js';
import { verifyJWT } from '../middlewares/auth.middleware.js';
import { requireRoles } from '../middlewares/role.middleware.js';

const router = Router();

router.use(verifyJWT);
router.get('/owner-dashboard', requireRoles('OWNER'), getOwnerDashboard);
router.get('/admin-dashboard', requireRoles('ADMIN'), getAdminDashboard);
router.get('/accounts-dashboard', requireRoles('ACCOUNTANT'), getAccountsDashboard);
router.get('/production-dashboard', requireRoles('PRODUCTION_MANAGER'), getProductionDashboard);
router.get('/marketing-dashboard', requireRoles('MARKETING_MANAGER'), getMarketingDashboard);
router.get('/transport-dashboard', requireRoles('TRANSPORT_MANAGER'), getTransportDashboard);
router.get('/daily-summary', requireRoles('OWNER', 'ADMIN', 'ACCOUNTANT'), getDailySummary);

export default router;
