import { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { 
  AlertTriangle, 
  Plus, 
  RefreshCw 
} from 'lucide-react';
import { toast } from 'sonner';
import { useTenant } from '../context/TenantContext';
import { API_URL } from '../utils/api';
import { peekCachedData } from '../utils/apiCache';
import { useAuth } from '../context/AuthContext';
import DeleteConfirmationModal from '../components/ui/DeleteConfirmationModal';
import { PageHeader } from '../components/ui';
import ProductionBatchTable from '../components/production/ProductionBatchTable';
import CreateBatchModal from '../components/production/CreateBatchModal';
import CompleteBatchModal from '../components/production/CompleteBatchModal';
import PreformConsumptionSummary from '../components/production/PreformConsumptionSummary';
import { useLiveEvent } from '../context/SSEContext';

const API = API_URL;

export default function Production() {
  const { tenant, isWadaana } = useTenant();
  const { user } = useAuth();
  const isOwner = user?.role === 'OWNER';
  const canLogBatch = isOwner || user?.role === 'PRODUCTION_MANAGER';
  const [searchParams, setSearchParams] = useSearchParams();

  const [batches, setBatches] = useState(() => {
    const cached = peekCachedData(`${API}/production`, { headers: { 'x-tenant': tenant } });
    return (cached?.success && Array.isArray(cached.data)) ? cached.data : [];
  });
  const [items, setItems] = useState(() => {
    const cached = peekCachedData(`${API}/items`, { headers: { 'x-tenant': tenant } });
    return (cached?.success && Array.isArray(cached.data)) ? cached.data : [];
  });
  const [loading, setLoading] = useState(() => {
    const cached = peekCachedData(`${API}/production`, { headers: { 'x-tenant': tenant } });
    return !(cached?.success && Array.isArray(cached.data));
  });
  const hasLoadedRef = useRef(!loading);
  // True once the list came from the server; the cached list may miss new batches
  const isFreshRef = useRef(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Complete Batch Modal State
  const [isCompleteModalOpen, setIsCompleteModalOpen] = useState(false);
  const [completingBatchId, setCompletingBatchId] = useState(null);

  // Delete Batch Modal State
  const [batchToDelete, setBatchToDelete] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const fetchData = async (isBackground = false) => {
    if (!isBackground && !hasLoadedRef.current) {
      setLoading(true);
    }
    try {
      const [itemsRes, batchesRes] = await Promise.all([
        fetch(`${API}/items`, { headers: { 'x-tenant': tenant }, credentials: 'include' }),
        fetch(`${API}/production`, { headers: { 'x-tenant': tenant }, credentials: 'include' })
      ]);

      const [itemsData, batchesData] = await Promise.all([itemsRes.json(), batchesRes.json()]);

      if (itemsData.success) setItems(itemsData.data || []);
      if (batchesData.success) {
        isFreshRef.current = true;
        setBatches(batchesData.data || []);
        hasLoadedRef.current = true;
      }
    } catch (err) {
      console.error('Error fetching PM production data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenant]);

  useLiveEvent(['PRODUCTION_UPDATED', 'INVENTORY_CHANGED'], () => fetchData(true));

  // Dashboard shortcuts: ?new=1 opens the batch form, ?complete=<id> opens the form that completes one batch
  const isNewParam = searchParams.has('new');
  const completeParam = searchParams.get('complete');
  useEffect(() => {
    if (!canLogBatch) return;
    if (isNewParam) {
      setIsModalOpen(true);
    } else if (completeParam && isFreshRef.current) {
      if (batches.some(b => b.id === completeParam && b.status === 'PENDING')) {
        setCompletingBatchId(completeParam);
        setIsCompleteModalOpen(true);
      } else {
        toast.error('This batch is no longer waiting');
      }
    } else {
      return;
    }
    setSearchParams({}, { replace: true });
  }, [canLogBatch, isNewParam, completeParam, batches, setSearchParams]);

  const handleLogBatch = async (payload) => {
    setSubmitting(true);
    try {
      const res = await fetch(`${API}/production`, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'x-tenant': tenant 
        },
        credentials: 'include',
        body: JSON.stringify(payload)
      });

      const data = await res.json();
      if (data.success) {
        toast.success('Production Batch Recorded (Pending Verification)');
        setIsModalOpen(false);
        fetchData();
      } else {
        toast.error(data.message || 'Failed to log batch');
      }
    } catch (err) {
      console.error(err);
      toast.error('Server error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCompleteBatch = async (bodyData) => {
    setSubmitting(true);
    try {
      const res = await fetch(`${API}/production/${completingBatchId}/complete`, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'x-tenant': tenant 
        },
        credentials: 'include',
        body: JSON.stringify(bodyData)
      });

      const data = await res.json();
      if (data.success) {
        toast.success('Batch Completed & Inventory Updated');
        setIsCompleteModalOpen(false);
        setCompletingBatchId(null);
        fetchData();
      } else {
        toast.error(data.message || 'Failed to complete batch');
      }
    } catch (err) {
      console.error(err);
      toast.error('Server error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDeleteBatch = async () => {
    if (!batchToDelete) return;
    if (!isOwner) {
      toast.error('Only Owner can delete production batches.');
      return;
    }

    setIsDeleting(true);
    try {
      const res = await fetch(`${API}/production/${batchToDelete.id}`, {
        method: 'DELETE',
        headers: { 'x-tenant': tenant },
        credentials: 'include'
      });
      const json = await res.json();
      if (!json.success) {
        toast.error(json.message || 'Failed to delete production batch');
        return;
      }
      toast.success('Production batch deleted successfully.');
      setBatchToDelete(null);
      fetchData();
    } catch (err) {
      toast.error('Error deleting production batch');
    } finally {
      setIsDeleting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="flex flex-col items-center gap-3">
          <RefreshCw className={`w-8 h-8 ${isWadaana ? 'text-[#0ea5e9]' : 'text-emerald-600'} animate-spin`} />
          <p className="text-sm text-slate-500 font-medium">Loading Production Management...</p>
        </div>
      </div>
    );
  }

  const batchToComplete = batches.find(b => b.id === completingBatchId);
  const lowItems = items.filter(i => 
    !i.archivedAt && 
    Number(i.reorderLevel) > 0 && 
    Number(i.cachedQty || 0) <= Number(i.reorderLevel)
  );

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <PageHeader
        title="Production Batches"
        actions={
          canLogBatch && (
            <button
              onClick={() => setIsModalOpen(true)}
              className="btn-primary"
            >
              <Plus size={14} />
              <span>Log Production Batch</span>
            </button>
          )
        }
      />

      {/* Production Inventory & Stock Alerts Banner */}
      {lowItems.length > 0 && (
        <div className="bg-amber-50/90 border border-amber-200 rounded-2xl p-4 shadow-sm space-y-2">
          <div className="flex items-center gap-2 text-amber-900 font-bold text-sm">
            <AlertTriangle className="w-5 h-5 text-amber-600 flex-shrink-0" />
            <span>Production Inventory & Low Stock Alerts ({lowItems.length})</span>
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            {lowItems.map(item => {
              const stock = Number(item.cachedQty || 0);
              const packSize = Number(item.packSize || 1);
              const isPack = !isWadaana && item.type === 'FINISHED_GOOD' && packSize > 1;
              const fullPacks = isPack ? Math.floor(stock / packSize) : 0;
              const loose = isPack ? Math.round(stock % packSize) : 0;

              return (
                <span key={item.id} className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-rose-100 text-rose-800 border border-rose-200 flex items-center gap-1.5 shadow-xs">
                  <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse"></span>
                  {item.name}: {stock.toLocaleString()} {item.unit || 'units'} {isPack && `(${fullPacks} packs${loose > 0 ? ` + ${loose} loose` : ''})`} remaining
                </span>
              );
            })}
          </div>
        </div>
      )}

      {/* Preform Consumption Summary (Wadaana Only) */}
      {isWadaana && <PreformConsumptionSummary batches={batches} isWadaana={isWadaana} />}

      {/* Production History & Batch Audit Trail Table */}
      <ProductionBatchTable
        batches={batches}
        isWadaana={isWadaana}
        isOwner={isOwner}
        user={user}
        onComplete={(id) => {
          setCompletingBatchId(id);
          setIsCompleteModalOpen(true);
        }}
        onDelete={(b) => setBatchToDelete(b)}
      />

      {/* Create Batch Modal */}
      {isModalOpen && (
        <CreateBatchModal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          onSubmit={handleLogBatch}
          isWadaana={isWadaana}
          items={items}
          batchesCount={batches.length}
          submitting={submitting}
        />
      )}

      {/* Complete Batch Modal */}
      {isCompleteModalOpen && (
        <CompleteBatchModal
          isOpen={isCompleteModalOpen}
          onClose={() => {
            setIsCompleteModalOpen(false);
            setCompletingBatchId(null);
          }}
          onSubmit={handleCompleteBatch}
          batchToComplete={batchToComplete}
          items={items}
          isWadaana={isWadaana}
          submitting={submitting}
        />
      )}

      {/* Delete Confirmation Modal */}
      <DeleteConfirmationModal
        isOpen={Boolean(batchToDelete)}
        title="Delete Production Batch"
        message={`Are you sure you want to delete Production Batch #${batchToDelete?.id?.substring(0, 8).toUpperCase()}? This will revert any associated inventory additions and raw material consumptions.`}
        confirmText="Delete Batch"
        cancelText="Cancel"
        loading={isDeleting}
        onConfirm={handleConfirmDeleteBatch}
        onClose={() => setBatchToDelete(null)}
      />
    </div>
  );
}
