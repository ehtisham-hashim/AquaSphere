import { prisma } from '../config/db.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { getTenantPrefix } from '../utils/tenant.js';
import { loadInactiveCustomers } from '../services/dashboardData.service.js';
import { OVERDUE_AFTER_DAYS, groupOverdueBills, loadOpenBills } from '../services/finance.service.js';

const getPrefix = getTenantPrefix;

/**
 * Feature: Notification Bar Alerts
 * Returns strictly the 4 operational alert categories for TopNav:
 * 1. Customer create (new customer registrations from audit logs)
 * 2. Stock low (raw materials & finished goods below reorder level)
 * 3. Customer who didn't pay yet (unpaid balance / bills older than 7 days)
 * 4. Customer who didn't repeat to buy (inactive customers with no repeat order in 7+ days)
 *
 * Excludes noisy activity: order create, order deliver, payment settlements, production batches.
 *
 * @param {import('express').Request} req - Express request object.
 * @param {import('express').Response} res - Express response object.
 * @returns {Promise<void>}
 */
export const getNotificationAlerts = asyncHandler(async (req, res) => {
  const prefix = getPrefix(req);

  // Consolidated parallel fetch across multi-tenant models
  const [customerLogs, items, allCustomers, inactiveCustomers, openBills] = await Promise.all([
    prisma[`${prefix}AuditLog`].findMany({
      where: {
        action: { in: ['CUSTOMER_ADDED', 'CUSTOMER_CREATED'] }
      },
      orderBy: { createdAt: 'desc' },
      take: 20
    }),
    prisma[`${prefix}Item`].findMany({
      where: { archivedAt: null },
      select: { id: true, name: true, unit: true, cachedQty: true, reorderLevel: true, updatedAt: true }
    }),
    prisma[`${prefix}Customer`].findMany({
      where: { archivedAt: null },
      select: { id: true, name: true, currentBalance: true }
    }),
    loadInactiveCustomers(prisma, prefix, new Date(), 20),
    loadOpenBills(prisma, prefix)
  ]);

  // Extract user names for audit logs
  const userIds = [...new Set(customerLogs.map(l => l.performedBy).filter(Boolean))];
  const userMap = {};
  if (userIds.length > 0) {
    try {
      const users = await prisma[`${prefix}User`].findMany({
        where: { id: { in: userIds } },
        select: { id: true, name: true, role: true }
      });
      users.forEach(u => {
        userMap[u.id] = `${u.name} (${u.role.replace('_', ' ')})`;
      });
    } catch {
      // Ignore user lookup error
    }
  }

  // 1. Customer Create Alerts
  const customerCreateAlerts = customerLogs.map(l => ({
    id: `cust-create-${l.id}`,
    action: 'CUSTOMER_CREATED',
    entityId: l.entityId,
    performedBy: userMap[l.performedBy] || l.performedBy || 'System',
    details: l.details,
    createdAt: l.createdAt
  }));

  // 2. Stock Low Alerts (raw materials and finished goods where reorderLevel > 0 and cachedQty < reorderLevel)
  const lowStockAlerts = items
    .filter(i => Number(i.reorderLevel || 0) > 0 && Number(i.cachedQty || 0) < Number(i.reorderLevel || 0))
    .map(i => ({
      id: `low-stock-${i.id}`,
      action: 'STOCK_LOW',
      entityId: i.id,
      performedBy: 'Inventory Monitor',
      details: `${i.name} stock is low: ${Number(i.cachedQty || 0).toLocaleString()} ${i.unit} (Reorder threshold: ${i.reorderLevel} ${i.unit})`,
      createdAt: i.updatedAt || new Date().toISOString()
    }));

  // 3. Customer Unpaid & Dues Pending Alerts (custom creditDuration per customer, default 7 days)
  const creditDays = (customer) => (Number(customer.creditDuration) > 0 ? Number(customer.creditDuration) : OVERDUE_AFTER_DAYS);
  const overdueByCustomer = new Map(
    groupOverdueBills(openBills, new Date(), creditDays).map((entry) => [entry.customer.id, entry])
  );
  const unpaidAlerts = [];
  allCustomers.forEach(c => {
    const overdue = overdueByCustomer.get(c.id);
    const balance = Number(c.currentBalance || 0);
    if (!overdue && balance <= 0) return;

    unpaidAlerts.push({
      id: `unpaid-${c.id}`,
      action: 'CUSTOMER_UNPAID',
      entityId: c.id,
      performedBy: 'Accounts Monitor',
      details: overdue
        ? `Customer "${c.name}" has overdue bills of Rs. ${overdue.amount.toNumber().toLocaleString()} (oldest ${overdue.oldestDays} days old, limit: ${creditDays(overdue.customer)} days)`
        : `Customer "${c.name}" has pending dues of Rs. ${balance.toLocaleString()}`,
      createdAt: overdue?.oldestAt || new Date().toISOString()
    });
  });

  // 4. Inactive / No Repeat Purchase in 7+ days
  const inactiveAlerts = inactiveCustomers.rows.map(c => ({
    id: `inactive-${c.id}`,
    action: 'CUSTOMER_INACTIVE',
    entityId: c.id,
    performedBy: 'CRM Monitor',
    details: `Customer "${c.name}" has not repeated order in ${c.daysInactive ?? '7+'} days`,
    createdAt: c.lastActiveAt || c.createdAt
  }));

  // Combine and sort by createdAt descending
  const allNotificationAlerts = [
    ...customerCreateAlerts,
    ...lowStockAlerts,
    ...unpaidAlerts,
    ...inactiveAlerts
  ].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  res.status(200).json(new ApiResponse(200, allNotificationAlerts, 'Notification alerts retrieved successfully'));
});

/**
 * On-demand sync endpoint for shrink wrap materials and recipes
 */
export const syncShrinkWrap = asyncHandler(async (_req, res) => {
  const { ensureShrinkWrapMaterials } = await import('../utils/autoMigrations.js');
  await ensureShrinkWrapMaterials();
  res.status(200).json(new ApiResponse(200, null, 'Shrink wrap materials synchronized successfully'));
});

