import { Router } from 'express';
import { verifyJWT } from '../middlewares/auth.middleware.js';
import { getNotificationAlerts, syncShrinkWrap } from '../controllers/adminDashboard.controller.js';

const router = Router();

// All admin routes require authentication
router.use(verifyJWT);

// Middleware: restrict to ADMIN, OWNER, ACCOUNTANT, and MARKETING_MANAGER
const adminOnly = (req, res, next) => {
  if (!['ADMIN', 'OWNER', 'ACCOUNTANT', 'MARKETING_MANAGER'].includes(req.user.role)) {
    return res.status(403).json({ success: false, message: 'Forbidden: Admin access required' });
  }
  next();
};

router.use(adminOnly);

// Notification Bar Alerts (Customer create, Stock low, Unpaid, Inactive)
router.get('/notification-alerts', getNotificationAlerts);

// Shrink Wrap Sync (Separates 0.5L and 1.5L shrink wrap in DB)
router.post('/sync-shrink-wrap', syncShrinkWrap);

export default router;
