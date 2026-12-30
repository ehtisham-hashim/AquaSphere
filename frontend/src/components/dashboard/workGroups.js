import { formatCurrency } from '../../utils/chartFormatters';
import { openWhatsAppWeb, WhatsAppTemplates } from '../../utils/whatsapp';
import { formatCount, formatDate, plural } from './dashboardText';

// Until the data is in, a tab shows its name without a count
const NOT_LOADED = { total: null, rows: [] };

const customerPage = (id) => `/customers?id=${id}`;
const joinDetails = (...parts) => parts.filter(Boolean).join(' · ');

export const describeProducts = (products) => products.map((p) => `${formatCount(p.quantity)} x ${p.name}`).join(', ') || 'No products recorded';

/** WhatsApp buttons for one customer; none without a phone number */
const whatsApp = (label, { phone }, text) => (phone ? [{ label, onClick: () => openWhatsAppWeb(phone, text) }] : []);

export const remindToPay = (customer, isWadaana) =>
  whatsApp('Remind', customer, WhatsAppTemplates.overdueBillReminder({ name: customer.name, unpaidAmount: customer.amount }, isWadaana));

const deliver = (order) => ({ label: 'Deliver', to: `/orders?deliver=${order.id}` });

export const openOrdersGroup = ({ total, rows } = NOT_LOADED, action = deliver) => ({
  key: 'orders',
  label: 'Open orders',
  total,
  emptyText: 'No orders are waiting for delivery.',
  rows: rows.map((o) => ({
    id: o.id,
    to: `/orders?orderId=${o.id}`,
    title: o.customerName,
    alert: o.daysLate > 0 && `${plural(o.daysLate, 'day')} late`,
    detail: joinDetails(o.dueDate ? `Due ${formatDate(o.dueDate)}` : 'No delivery date', o.items),
    actions: [action(o)]
  }))
});

/** @param {(customer: object) => Array<object>} actions - Buttons for one customer. */
export const overdueBillsGroup = ({ total, rows } = NOT_LOADED, actions) => ({
  key: 'bills',
  label: 'Overdue bills',
  total,
  emptyText: 'No customer has a bill older than 7 days.',
  rows: rows.map((c) => ({
    id: c.id,
    to: customerPage(c.id),
    title: `${c.name} owes ${formatCurrency(c.amount)}`,
    detail: joinDetails(plural(c.billCount, 'overdue bill'), `oldest is ${plural(c.oldestDays, 'day')} old`),
    actions: actions(c)
  }))
});

/** `canBuy` adds the button that starts a purchase, for roles that may open Purchases */
export const lowStockGroup = ({ total, rows } = NOT_LOADED, canBuy) => ({
  key: 'stock',
  label: 'Low stock',
  total,
  emptyText: 'No material is below its reorder level.',
  rows: rows.map((m) => ({
    id: m.id,
    to: '/raw-materials',
    title: m.name,
    alert: m.quantity <= 0 && 'out of stock',
    detail: joinDetails(`${m.quantity.toLocaleString('en-US')} ${m.unit} left`, `reorder below ${m.reorderLevel.toLocaleString('en-US')} ${m.unit}`),
    actions: canBuy ? [{ label: 'Buy', to: `/purchases?buy=${m.id}` }] : []
  }))
});

export const inactiveCustomersGroup = ({ total, rows } = NOT_LOADED, isWadaana) => ({
  key: 'inactive',
  label: 'Inactive customers',
  total,
  emptyText: 'Every customer ordered or got a delivery in the last 7 days.',
  rows: rows.map((c) => ({
    id: c.id,
    to: customerPage(c.id),
    title: c.name,
    detail: c.daysInactive === null ? 'No order or delivery yet' : `Last order or delivery ${plural(c.daysInactive, 'day')} ago`,
    actions: whatsApp('WhatsApp', c, WhatsAppTemplates.inactivityReengagement(c, isWadaana))
  }))
});

export const bottlesGroup = ({ total, rows } = NOT_LOADED, isWadaana, onRecordReturn) => ({
  key: 'bottles',
  label: 'Bottles to collect',
  total,
  emptyText: 'No customer is holding 19L bottles.',
  rows: rows.map((c) => ({
    id: c.id,
    to: customerPage(c.id),
    title: `${c.name} has ${plural(c.bottles, 'bottle')}`,
    detail: c.daysSinceDelivery === null ? 'No delivery recorded' : `Last delivery ${plural(c.daysSinceDelivery, 'day')} ago`,
    actions: [
      { label: 'Returned', onClick: () => onRecordReturn(c) },
      ...whatsApp('Remind', c, WhatsAppTemplates.bottleReturnReminder(c, isWadaana))
    ]
  }))
});

export const followUpsGroup = ({ total, rows } = NOT_LOADED) => ({
  key: 'followUps',
  label: 'Follow-ups',
  total,
  emptyText: 'No customer has a note.',
  rows: rows.map((c) => ({
    id: c.id,
    to: customerPage(c.id),
    title: c.name,
    detail: c.remarks,
    actions: whatsApp('WhatsApp', c, WhatsAppTemplates.followUp(c))
  }))
});

export const supplierInvoicesGroup = ({ total, rows } = NOT_LOADED) => ({
  key: 'invoices',
  label: 'Supplier invoices',
  total,
  emptyText: 'Every supplier invoice is paid.',
  rows: rows.map((p) => ({
    id: p.id,
    to: `/purchases?id=${p.id}`,
    title: `${p.vendorName}: ${formatCurrency(p.due)} to pay`,
    detail: joinDetails(p.invoiceNo ? `Invoice ${p.invoiceNo}` : 'No invoice number', formatDate(p.date), p.due < p.total && `total ${formatCurrency(p.total)}`),
    actions: [{ label: 'Pay', to: `/purchases?pay=${p.id}` }]
  }))
});

/** Expenses of the chosen period. `page` is where the role finds its expenses. */
export const expensesGroup = ({ total, rows } = NOT_LOADED, { label, page, emptyText, showReceipt }) => ({
  key: 'expenses',
  label,
  total,
  emptyText,
  ofPeriod: true,
  rows: rows.map((e) => ({
    id: e.id,
    to: page,
    title: `${e.category}: ${formatCurrency(e.amount)}`,
    detail: joinDetails(formatDate(e.date), e.vehicleName, e.remarks),
    actions: showReceipt && e.receiptUrl ? [{ label: 'Receipt', href: e.receiptUrl }] : []
  }))
});

const batchRow = (batch, actions) => ({
  id: batch.id,
  to: '/production',
  title: describeProducts(batch.products),
  detail: joinDetails(
    formatDate(batch.date),
    batch.status === 'PENDING' && 'waiting to be completed',
    batch.broken > 0 && `${formatCount(batch.broken)} broken`,
    batch.loggedBy && `logged by ${batch.loggedBy}`
  ),
  actions
});

export const waitingBatchesGroup = ({ total, rows } = NOT_LOADED) => ({
  key: 'waiting',
  label: 'Waiting batches',
  total,
  emptyText: 'No batch is waiting to be completed.',
  rows: rows.map((b) => batchRow(b, [{ label: 'Complete', to: `/production?complete=${b.id}` }]))
});

export const recentBatchesGroup = ({ total, rows } = NOT_LOADED) => ({
  key: 'recent',
  label: 'Recent batches',
  total,
  emptyText: 'No batches were logged during this period.',
  ofPeriod: true,
  rows: rows.map((b) => batchRow(b))
});

export const vehiclesGroup = ({ total, rows } = NOT_LOADED) => ({
  key: 'vehicles',
  label: 'Vehicles',
  total,
  emptyText: 'No vehicle has been added yet.',
  ofPeriod: true,
  rows: rows.map((v) => ({
    id: v.id,
    to: '/transport?tab=fleet',
    title: `${v.name} (${v.plateNumber})`,
    detail: joinDetails(v.isActive ? 'In use' : 'Not in use', `${formatCurrency(v.cost)} spent in this period`)
  }))
});
