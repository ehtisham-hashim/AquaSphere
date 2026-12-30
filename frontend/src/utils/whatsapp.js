/**
 * Centralized WhatsApp automation and dispatch utilities for AquaSphere & Wadaana ERP.
 */
import { formatItemUnitTag, formatOrderItemsSummary } from './unitFormat';

/**
 * Normalizes phone numbers to standard international format without symbols or spaces (e.g. 923001234567).
 * Handles Pakistan local formats (0300..., +92300..., 92300...).
 */
export function normalizeWhatsAppPhone(phone) {
  if (!phone) return '';
  const cleanStr = String(phone).split('_archived_')[0];
  const digits = cleanStr.replace(/\D/g, '');
  if (!digits) return '';

  if (digits.startsWith('0092')) {
    return `92${digits.slice(4)}`;
  }
  if (digits.startsWith('0')) {
    return `92${digits.slice(1)}`;
  }
  if (digits.startsWith('92')) {
    return digits;
  }
  if (digits.length === 10 && digits.startsWith('3')) {
    return `92${digits}`;
  }
  return digits;
}

/**
 * Gets currently configured dispatch mode ('app', 'web', or 'auto'). Defaults to 'app'.
 */
export function getWhatsAppMode() {
  try {
    return localStorage.getItem('aquasphere_whatsapp_mode') || 'app';
  } catch {
    return 'app';
  }
}

/**
 * Sets dispatch mode preference ('app', 'web', or 'auto').
 */
export function setWhatsAppMode(mode) {
  try {
    const valid = ['auto', 'app', 'web'].includes(mode) ? mode : 'app';
    localStorage.setItem('aquasphere_whatsapp_mode', valid);
  } catch {
    // ignore local storage errors
  }
}

/**
 * Cleanly sanitizes or generates Google Maps URL.
 */
export function sanitizeMapUrl(mapLink, address) {
  if (mapLink && typeof mapLink === 'string' && mapLink.trim()) {
    const trimmed = mapLink.trim();
    return trimmed.startsWith('http') ? trimmed : `https://${trimmed}`;
  }
  if (address && typeof address === 'string' && address.trim()) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address.trim())}`;
  }
  return null;
}

// Persistent named tab reference to prevent tab explosion
let activeWhatsAppTab = null;

/**
 * Synchronously navigates or focuses the single reusable WhatsApp Web tab.
 */
function navigateWhatsAppWeb(webUrl) {
  try {
    if (activeWhatsAppTab && !activeWhatsAppTab.closed) {
      activeWhatsAppTab.location.href = webUrl;
      activeWhatsAppTab.focus();
      return activeWhatsAppTab;
    }
  } catch (_e) {
    // Cross-origin access fallback
  }
  activeWhatsAppTab = window.open(webUrl, 'AquaSphereWhatsAppTab');
  if (activeWhatsAppTab && activeWhatsAppTab.focus) {
    activeWhatsAppTab.focus();
  }
  return activeWhatsAppTab;
}

/**
 * Reliably launches a desktop protocol handler (e.g. whatsapp://) via anchor click
 * without cancelling ongoing async tasks or triggering navigation errors in the tab.
 */
function launchDesktopProtocol(appUrl) {
  try {
    const link = document.createElement('a');
    link.href = appUrl;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    setTimeout(() => {
      try {
        if (link.parentNode) link.parentNode.removeChild(link);
      } catch (_cleanupErr) {
        // Ignore node already removed
      }
    }, 1000);
  } catch (_e) {
    window.location.assign(appUrl);
  }
}

/**
 * Opens WhatsApp Desktop App (or Web if explicitly chosen), ensuring the customer chat opens directly.
 * Preserves clipboard image when requested for seamless Ctrl+V sending.
 */
export function openWhatsAppWeb(phone, text = '', options = {}) {
  const mode = options.mode || getWhatsAppMode();
  const normPhone = normalizeWhatsAppPhone(phone);
  const encodedText = text ? encodeURIComponent(text) : '';

  // 1. Pre-copy text to clipboard for instant 1-click fallback (unless preserving clipboard image)
  if (!options.preserveClipboard && text && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).catch(() => {});
  }

  const appUrl = normPhone
    ? `whatsapp://send?phone=${normPhone}${encodedText ? `&text=${encodedText}` : ''}`
    : `whatsapp://send?text=${encodedText}`;

  const webUrl = normPhone
    ? `https://web.whatsapp.com/send?phone=${normPhone}${encodedText ? `&text=${encodedText}` : ''}`
    : `https://web.whatsapp.com/send?text=${encodedText}`;

  // Mode: Web Only (Single Reused Tab)
  if (mode === 'web') {
    navigateWhatsAppWeb(webUrl);
    return;
  }

  // Default / Mode 'app' / Mode 'auto': Launch Desktop App directly
  launchDesktopProtocol(appUrl);
}

/**
 * Alias for openWhatsAppWeb with automatic mode resolution.
 */
export const openWhatsApp = openWhatsAppWeb;

/**
 * Direct WhatsApp URL builder for public customer-facing links.
 * Bypasses the api.whatsapp.com intermediate splash screen ("Open app / Continue to WhatsApp Web")
 * by directing desktop browsers directly to web.whatsapp.com, while routing mobile devices via wa.me / native app.
 */
export function getDirectWhatsAppUrl(phone, text = '') {
  const normPhone = normalizeWhatsAppPhone(phone) || '923015072233';
  const encoded = text ? encodeURIComponent(text) : '';

  if (typeof navigator !== 'undefined') {
    const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) ||
      (typeof window !== 'undefined' && window.innerWidth < 768);
    if (isMobile) {
      return `https://wa.me/${normPhone}${encoded ? `?text=${encoded}` : ''}`;
    }
  }

  return `https://web.whatsapp.com/send?phone=${normPhone}${encoded ? `&text=${encoded}` : ''}`;
}

/**
 * Universal smart auto-detecting WhatsApp opener.
 * Intelligently opens:
 * - On Mobile: Native WhatsApp mobile application directly with prefilled message
 * - On Desktop: WhatsApp Desktop application (via protocol) with automatic fallback to WhatsApp Web tab
 */
export function openAutoWhatsApp(phone, text = '') {
  const normPhone = normalizeWhatsAppPhone(phone) || '923015072233';
  const encodedText = text ? encodeURIComponent(text) : '';

  const isMobile = typeof navigator !== 'undefined' && (
    /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) ||
    (typeof window !== 'undefined' && window.innerWidth < 768)
  );

  if (isMobile) {
    // Direct mobile app protocol with fallback to wa.me
    window.location.href = `whatsapp://send?phone=${normPhone}${encodedText ? `&text=${encodedText}` : ''}`;
    setTimeout(() => {
      window.open(`https://wa.me/${normPhone}${encodedText ? `?text=${encodedText}` : ''}`, '_blank');
    }, 750);
    return;
  }

  // Desktop: Try Desktop App first, fallback to Web if app not present
  const appUrl = `whatsapp://send?phone=${normPhone}${encodedText ? `&text=${encodedText}` : ''}`;
  const webUrl = `https://web.whatsapp.com/send?phone=${normPhone}${encodedText ? `&text=${encodedText}` : ''}`;

  let appFocused = false;
  const onBlur = () => { appFocused = true; };
  window.addEventListener('blur', onBlur, { once: true });

  launchDesktopProtocol(appUrl);

  setTimeout(() => {
    window.removeEventListener('blur', onBlur);
    if (!appFocused) {
      navigateWhatsAppWeb(webUrl);
    }
  }, 1200);
}


/**
 * Standardized message templates for customers, drivers, and sales operations.
 */
export const WhatsAppTemplates = {
  /**
   * Full customer profile and delivery card for driver/staff dispatch.
   */
  customerProfile: (customer, isWadaana = false) => {
    if (!customer) return '';
    const brand = isWadaana ? 'Wadaana Water & Beverages' : 'AquaSphere Pure Water';
    const custId = customer.id ? customer.id.slice(0, 8).toUpperCase() : 'N/A';
    const mapUrl = sanitizeMapUrl(customer.mapLink, customer.address);
    const balance = Number(customer.currentBalance || 0);
    const bottleBal = Number(customer.cachedBottleBalance ?? customer.bottleBalance ?? 0);

    // Products buying badges/summary
    const products = [];
    if (customer.buysPure19L || customer.customPricePure19L) {
      products.push(`19L Pure (${customer.customPricePure19L ? `Rs. ${customer.customPricePure19L}` : 'Std'})`);
    }
    if (customer.buysPure05L) products.push('0.5L Pure');
    if (customer.buysPure15L) products.push('1.5L Pure');
    if (customer.buysMix05L) products.push('0.5L Mix');
    if (customer.buysMix15L) products.push('1.5L Mix');

    return [
      `📋 *CUSTOMER PROFILE — ${brand.toUpperCase()}*`,
      `🆔 Customer ID: #${custId}`,
      `👤 Name: ${customer.name || 'N/A'}`,
      `📞 Phone: ${customer.phone || 'N/A'}`,
      customer.address ? `📍 Address: ${customer.address}` : null,
      mapUrl ? `🗺️ Location: ${mapUrl}` : null,
      customer.homePictureUrl ? `📸 House Photo: ${customer.homePictureUrl}` : null,
      ``,
      `💰 *FINANCIAL & STOCK STATUS:*`,
      `Outstanding Debt: Rs. ${balance.toLocaleString()}`,
      !isWadaana ? `Empty Bottles with Customer: ${bottleBal}` : null,
      products.length > 0 ? `📦 Products: ${products.join(', ')}` : null,
      customer.remarks || customer.notes ? `\n📝 Notes: ${customer.remarks || customer.notes}` : null
    ].filter(Boolean).join('\n');
  },

  /**
   * Full order delivery dispatch message for drivers.
   */
  orderDispatch: (order, isWadaana = false) => {
    if (!order) return '';
    const brand = isWadaana ? 'WADAANA' : 'AQUASPHERE';
    const orderNo = order.id ? order.id.slice(0, 8).toUpperCase() : 'N/A';
    const cust = order.customer || {};
    const mapUrl = sanitizeMapUrl(cust.mapLink, cust.address);

    const items = Array.isArray(order.items) ? order.items : [];
    const itemsList = items.map((i) => {
      const name = i.item?.name || i.name || 'Item';
      const qty = i.quantity || 0;
      const rate = Number(i.price || 0);
      return `  • ${name}: ${qty} ${formatItemUnitTag(i.item, qty)} @ Rs. ${rate.toLocaleString()}`;
    }).join('\n');

    const grandTotal = Number(order.totalAmount || 0);
    const totalPaid = Number(order.paidAmount || 0);
    const balanceDue = grandTotal - totalPaid;
    const targetDate = order.deliveryDate 
      ? new Date(order.deliveryDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
      : (order.createdAt ? new Date(order.createdAt).toLocaleDateString('en-GB') : 'Immediate');

    return [
      `📦 *DELIVERY ORDER DISPATCH — ${brand}*`,
      `🆔 Order: #${orderNo}`,
      `📅 Target Delivery: ${targetDate}`,
      ``,
      `👤 *CUSTOMER DETAILS:*`,
      `Name: ${cust.name || 'N/A'}`,
      `Phone: ${cust.phone || 'N/A'}`,
      cust.address ? `Address: ${cust.address}` : null,
      mapUrl ? `Maps Location: ${mapUrl}` : null,
      cust.homePictureUrl ? `House Picture: ${cust.homePictureUrl}` : null,
      ``,
      `🛍️ *ITEMS TO DELIVER:*`,
      itemsList || '  • No items specified',
      `Summary: ${formatOrderItemsSummary(items)}`,
      ``,
      `💰 *PAYMENT / BILL:*`,
      `Total Bill: Rs. ${grandTotal.toLocaleString()}`,
      `Paid: Rs. ${totalPaid.toLocaleString()}`,
      `To Collect: Rs. ${balanceDue > 0 ? balanceDue.toLocaleString() : '0 (Already Paid)'}`,
      `Payment Status: ${order.paymentStatus || 'UNPAID'}`,
      order.remarks ? `\n📝 Notes: ${order.remarks}` : null
    ].filter(Boolean).join('\n');
  },

  /**
   * Invoice summary message.
   */
  invoiceSummary: (order, grandTotal, balanceDue, isWadaana = false, withGst = false) => {
    const brand = withGst 
      ? (isWadaana ? 'Wadaana Water & Beverages' : 'AquaSphere Pure Water') 
      : 'Customer Care';
    const orderNo = order.id ? order.id.substring(0, 8).toUpperCase() : 'N/A';
    const thanksMsg = withGst 
      ? `Thank you for choosing ${isWadaana ? 'Wadaana' : 'AquaSphere'}!` 
      : 'Thanks for choosing us';
    return [
      `*${brand} — Order Invoice #${orderNo}*`,
      `Customer: ${order.customer?.name || 'Valued Customer'}`,
      `Total Amount: Rs. ${Number(grandTotal).toLocaleString()}`,
      `Balance Due: Rs. ${Number(balanceDue).toLocaleString()}`,
      `Delivery Status: ${order.deliveryStatus || 'Pending'}`,
      ``,
      `Your digital invoice image is ready. ${thanksMsg}`,
      `Helpline: 051-5454438 | 0300-9149143`
    ].join('\n');
  },

  /**
   * Outstanding debt reminder message.
   */
  overdueBillReminder: (customer, isWadaana = false) => {
    const brand = isWadaana ? 'Wadaana Water & Beverages' : 'AquaSphere Pure Water';
    const balance = Number(customer.currentBalance || customer.unpaidAmount || 0).toLocaleString();
    return [
      `*Notice: Outstanding Bill Reminder — ${brand}*`,
      `Dear ${customer.name || 'Customer'},`,
      ``,
      `This is a friendly reminder that you have an outstanding balance of *Rs. ${balance}* on your account.`,
      `Kindly arrange payment at your earliest convenience to maintain uninterrupted delivery service.`,
      ``,
      `If you have already paid, please ignore this notice.`,
      `Queries: 051-5454438 | 0300-9149143`
    ].join('\n');
  },

  /**
   * Reminder to hand back empty 19L bottles on the next delivery.
   */
  bottleReturnReminder: (customer, isWadaana = false) => {
    const brand = isWadaana ? 'Wadaana Water & Beverages' : 'AquaSphere Pure Water';
    const deposit = Number(customer.deposit || 0);
    return [
      `Assalam-o-Alaikum *${customer.name}*,`,
      `This is a friendly reminder from *${brand}* regarding *${customer.bottles} unreturned 19L empty bottles* under your account.${deposit > 0 ? ` (Security Deposit on record: Rs. ${deposit.toLocaleString()})` : ''}`,
      ``,
      `Please have the empty bottles ready for our retrieval vehicle on our next delivery run. Thank you!`
    ].join('\n');
  },

  /**
   * Opening line for a customer with a note; the note says what it is about.
   */
  followUp: (customer) => `Assalam-o-Alaikum ${customer.name}, following up regarding: ${customer.remarks || ''}`,

  /**
   * Friendly re-engagement message for inactive accounts.
   */
  inactivityReengagement: (customer, isWadaana = false) => {
    const brand = isWadaana ? 'Wadaana Water & Beverages' : 'AquaSphere Pure Water';
    return [
      `*Greetings from ${brand}!*`,
      `Dear ${customer.name || 'Customer'},`,
      ``,
      `We noticed it has been a while since your last pure water delivery. We'd love to refill your stock today!`,
      `Reply to this message or call us to schedule your fresh supply.`,
      ``,
      `Orders & Delivery: 051-5454438 | 0300-9149143`
    ].join('\n');
  }
};
