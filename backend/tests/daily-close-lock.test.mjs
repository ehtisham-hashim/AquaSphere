// backend/tests/daily-close-lock.test.mjs
import '../src/config/timezone.js';
import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';

// Never a real database: the two lookups the lock makes are replaced below
process.env.DATABASE_URL = 'postgresql://unused:unused@127.0.0.1:1/unused';
const { prisma } = await import('../src/config/db.js');
const { checkDailyCloseLock, invalidateDailyCloseLockCache } = await import('../src/middlewares/dailyClose.middleware.js');

const dayKey = (daysAgo) => new Date(Date.now() - daysAgo * 86400000).toISOString().slice(0, 10);
const [TODAY, YESTERDAY, TWO_DAYS_AGO] = [dayKey(0), dayKey(1), dayKey(2)];

let closedDays;
let server;
let base;

before(async () => {
  prisma.aquasphereDailyClose = {
    findFirst: async ({ where }) => (closedDays.has(where.date.toISOString().slice(0, 10)) ? { id: 'closed' } : null)
  };
  // Every order and purchase in these tests was made yesterday
  const madeYesterday = { findUnique: async () => ({ createdAt: new Date(`${YESTERDAY}T08:00:00Z`) }) };
  prisma.aquasphereOrder = madeYesterday;
  prisma.aquaspherePurchase = madeYesterday;

  // Real Express routers, mounted as in src/index.js: the lock depends on how Express fills in the request
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => { req.user = { role: req.headers['x-role'] }; next(); });
  const ok = (req, res) => res.sendStatus(200);
  const mount = (path, routes) => {
    const router = express.Router().put('/:id', checkDailyCloseLock, ok);
    for (const route of [routes].flat()) router.post(route, checkDailyCloseLock, ok);
    app.use(path, router);
  };
  mount('/api/v1/vendors', '/:id/payments');
  mount('/api/v1/purchases', '/:id/payment');
  mount('/api/v1/orders', ['/:id/payment', '/:id/deliver']);
  mount('/api/v1/customers', '/:id/payment');
  app.use((err, req, res, _next) => res.sendStatus(err.statusCode || 500));
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}/api/v1`;
});

after(() => server.close());

beforeEach(() => {
  closedDays = new Set([YESTERDAY]);
  invalidateDailyCloseLockCache('aquasphere');
});

const send = async (path, body = {}, { role = 'ACCOUNTANT', method = 'POST' } = {}) => {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', 'x-role': role },
    body: JSON.stringify(body)
  });
  return res.status;
};

test('a supplier payment is checked on its own date', async () => {
  for (const path of ['/vendors/v/payments', '/purchases/p/payment', '/PURCHASES/p/PAYMENT/']) {
    assert.equal(await send(path, { paymentDate: YESTERDAY }), 403, `${path} on a closed day`);
    assert.equal(await send(path, { paymentDate: TODAY }), 200, `${path} today, for a purchase from a closed day`);
    assert.equal(await send(path), 200, `${path} without a date counts as today`);
  }
});

test('an order from a closed day can still be paid and delivered today', async () => {
  assert.equal(await send('/orders/o/payment'), 200);
  assert.equal(await send('/orders/o/deliver'), 200);
});

test('nothing can be delivered once today is closed, even for an order from an open day', async () => {
  closedDays = new Set([TODAY]);
  assert.equal(await send('/orders/o/deliver'), 403);
  assert.equal(await send('/orders/o/deliver', {}, { role: 'OWNER' }), 200);
});

test('deliveries, order and customer payments are stored today, so a date in the request cannot get past the lock', async () => {
  closedDays.add(TODAY);
  for (const path of ['/orders/o/payment', '/orders/o/deliver', '/customers/c/payment']) {
    assert.equal(await send(path), 403, path);
    assert.equal(await send(path, { paymentDate: TWO_DAYS_AGO, date: TWO_DAYS_AGO }), 403, `${path} with an open date`);
  }
  // Supplier payments ignore "date" too: only paymentDate is stored
  assert.equal(await send('/purchases/p/payment', { date: TWO_DAYS_AGO }), 403);
  assert.equal(await send('/purchases/p/payment', { paymentDate: TWO_DAYS_AGO }), 200);
});

test('editing an order or purchase from a closed day stays locked, and the Owner is never locked', async () => {
  for (const path of ['/orders/o', '/purchases/p', '/ORDERS/o']) {
    assert.equal(await send(path, {}, { method: 'PUT' }), 403, path);
  }
  assert.equal(await send('/vendors/v/payments', { paymentDate: YESTERDAY }, { role: 'OWNER' }), 200);
});
