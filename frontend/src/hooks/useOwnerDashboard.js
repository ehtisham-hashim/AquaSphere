import { useCallback, useEffect, useRef, useState } from 'react';
import { useLiveEvent } from '../context/SSEContext';
import { API_URL } from '../utils/api';

const LIVE_EVENTS = [
  'ORDER_UPDATED',
  'COUNTER_SALE_CREATED',
  'CUSTOMER_UPDATED',
  'EXPENSE_LOGGED',
  'DAILY_CLOSE_CHANGED',
  'PURCHASE_CREATED',
  'VENDOR_UPDATED',
  'INVENTORY_CHANGED',
  'PRODUCTION_UPDATED'
];
// One action often sends several events; wait for the burst to end before reloading
const RELOAD_DELAY_MS = 500;

/**
 * Loads the Owner dashboard for a tenant and period. The last loaded numbers stay available while
 * another period loads, and `isStale` marks them as belonging to the earlier period.
 */
export function useOwnerDashboard(tenant, period) {
  const [state, setState] = useState({ tenant: null, data: null, failed: false });
  const requestRef = useRef(null);
  const timerRef = useRef(null);

  const load = useCallback(async () => {
    requestRef.current?.abort();
    const request = new AbortController();
    requestRef.current = request;
    try {
      const res = await fetch(`${API_URL}/analytics/owner-dashboard?period=${period}`, {
        headers: { 'x-tenant': tenant },
        credentials: 'include',
        cache: 'no-store',
        signal: request.signal
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.message || 'Owner dashboard request failed');
      if (!request.signal.aborted) setState({ tenant, data: json.data, failed: false });
    } catch (err) {
      if (request.signal.aborted) return;
      console.error('Error loading the owner dashboard:', err);
      setState((prev) => ({ tenant, data: prev.tenant === tenant ? prev.data : null, failed: true }));
    }
  }, [tenant, period]);

  useEffect(() => {
    setState((prev) => ({ ...prev, failed: false }));
    load();
    return () => {
      requestRef.current?.abort();
      clearTimeout(timerRef.current);
    };
  }, [load]);

  useLiveEvent(LIVE_EVENTS, () => {
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(load, RELOAD_DELAY_MS);
  });

  const retry = () => {
    setState((prev) => ({ ...prev, failed: false }));
    load();
  };

  const data = state.tenant === tenant ? state.data : null;
  return { data, isStale: Boolean(data) && data.period !== period, failed: state.failed, retry };
}
