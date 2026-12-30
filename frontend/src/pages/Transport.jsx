import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { 
  Car, 
  Fuel, 
  Plus, 
  Download
} from 'lucide-react';
import { API_URL } from '../utils/api';
import { peekCachedData } from '../utils/apiCache';
import { PageHeader, DeleteConfirmationModal } from '../components/ui';
import { useTenant } from '../context/TenantContext';
import { useAuth } from '../context/AuthContext';
import { useLiveEvent } from '../context/SSEContext';
import {
  CarsTable,
  AddEditCarModal,
  VehicleDetailPanel
} from '../components/transport';
import {
  ExpensesSummaryCards,
  ExpensesTable,
  LogExpenseModal
} from '../components/expenses';
import { TRANSPORT_EXPENSE_CATEGORIES } from '../constants/expenses';

// ponytail: unified transport page - tab 1 fleet, tab 2 vehicle expenses
export default function Transport() {
  const { user } = useAuth();
  const { tenant, isWadaana } = useTenant();
  const [searchParams, setSearchParams] = useSearchParams();

  // Active tab state ('expenses' | 'fleet') - Vehicle Expenses shown first by default for all roles
  const initialTab = searchParams.get('tab') === 'fleet' ? 'fleet' : 'expenses';
  const [activeTab, setActiveTab] = useState(initialTab);

  // Sync tab change to URL search params
  const handleTabChange = (tab) => {
    setActiveTab(tab);
    setSearchParams(tab === 'expenses' ? {} : { tab });
  };

  /* ------------------- Tab 1: Fleet State ------------------- */
  const [vehicles, setVehicles] = useState(() => {
    const cached = peekCachedData(`${API_URL}/vehicles`, { headers: { 'x-tenant': tenant } });
    return (cached?.success && Array.isArray(cached.data)) ? cached.data : [];
  });
  const [loadingVehicles, setLoadingVehicles] = useState(() => {
    const cached = peekCachedData(`${API_URL}/vehicles`, { headers: { 'x-tenant': tenant } });
    return !(cached?.success && Array.isArray(cached.data));
  });
  const [vehicleSearch, setVehicleSearch] = useState('');
  const [selectedVehicle, setSelectedVehicle] = useState(null);
  const [isCarModalOpen, setIsCarModalOpen] = useState(false);
  const [editingVehicle, setEditingVehicle] = useState(null);
  const hasVehiclesLoadedRef = useRef(!loadingVehicles);

  const fetchVehicles = useCallback(async (isBackground = false) => {
    if (!isBackground && !hasVehiclesLoadedRef.current) setLoadingVehicles(true);
    try {
      const res = await fetch(`${API_URL}/vehicles`, {
        headers: { 'x-tenant': tenant },
        credentials: 'include'
      });
      const json = await res.json();
      if (json.success) {
        setVehicles(json.data || []);
      } else {
        toast.error(json.message || 'Failed to load vehicles');
      }
    } catch (err) {
      toast.error('Network error loading vehicles');
    } finally {
      hasVehiclesLoadedRef.current = true;
      if (!isBackground) setLoadingVehicles(false);
    }
  }, [tenant]);

  const filteredVehicles = useMemo(() => {
    if (!vehicleSearch.trim()) return vehicles;
    const q = vehicleSearch.toLowerCase();
    return vehicles.filter(
      (v) =>
        v.name?.toLowerCase().includes(q) ||
        v.plateNumber?.toLowerCase().includes(q) ||
        v.model?.toLowerCase().includes(q)
    );
  }, [vehicles, vehicleSearch]);

  const handleToggleVehicleStatus = async (vehicle) => {
    const newStatus = !vehicle.isActive;
    try {
      const res = await fetch(`${API_URL}/vehicles/${vehicle.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-tenant': tenant
        },
        credentials: 'include',
        body: JSON.stringify({ isActive: newStatus })
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || 'Failed to update vehicle status');
      }
      toast.success(`Vehicle marked as ${newStatus ? 'Active' : 'Inactive'}`);
      fetchVehicles();
    } catch (err) {
      toast.error(err.message || 'Error updating status');
    }
  };

  const [expenses, setExpenses] = useState(() => {
    const cached = peekCachedData(`${API_URL}/expenses?limit=500`, { headers: { 'x-tenant': tenant } });
    const raw = cached?.data?.expenses || cached?.data || [];
    return Array.isArray(raw) ? raw : [];
  });
  const [loadingExpenses, setLoadingExpenses] = useState(() => {
    const cached = peekCachedData(`${API_URL}/expenses?limit=500`, { headers: { 'x-tenant': tenant } });
    return !(cached?.success && (Array.isArray(cached.data) || Array.isArray(cached.data?.expenses)));
  });
  const [expenseSearch, setExpenseSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [timeRange, setTimeRange] = useState('MONTHLY');
  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);
  const [expenseToDelete, setExpenseToDelete] = useState(null);
  const [isDeletingExpense, setIsDeletingExpense] = useState(false);
  const hasExpensesLoadedRef = useRef(!loadingExpenses);

  // Dashboard shortcut: ?new=1 opens the vehicle expense form
  const isNewParam = searchParams.has('new');
  useEffect(() => {
    if (!isNewParam) return;
    setActiveTab('expenses');
    setIsExpenseModalOpen(true);
    setSearchParams({}, { replace: true });
  }, [isNewParam, setSearchParams]);

  const handleConfirmDeleteExpense = async () => {
    if (!expenseToDelete) return;
    setIsDeletingExpense(true);
    try {
      const res = await fetch(`${API_URL}/expenses/${expenseToDelete.id}`, {
        method: 'DELETE',
        headers: { 'x-tenant': tenant },
        credentials: 'include'
      });
      const data = await res.json();
      if (res.ok && data.success) {
        toast.success('Vehicle expense deleted successfully');
        setExpenseToDelete(null);
        fetchExpenses();
      } else {
        toast.error(data.message || 'Failed to delete vehicle expense');
      }
    } catch (err) {
      console.error('Failed to delete expense:', err);
      toast.error('Failed to delete expense');
    } finally {
      setIsDeletingExpense(false);
    }
  };

  const fetchExpenses = useCallback(async (isBackground = false) => {
    if (!isBackground && !hasExpensesLoadedRef.current) setLoadingExpenses(true);
    try {
      const res = await fetch(`${API_URL}/expenses?limit=500`, {
        headers: { 'x-tenant': tenant },
        credentials: 'include'
      });
      const json = await res.json();
      if (json.success) {
        const raw = json.data?.expenses || json.data || [];
        setExpenses(Array.isArray(raw) ? raw : []);
      }
    } catch (err) {
      console.error('Failed to fetch transport expenses:', err);
    } finally {
      hasExpensesLoadedRef.current = true;
      if (!isBackground) setLoadingExpenses(false);
    }
  }, [tenant]);

  useEffect(() => {
    fetchVehicles();
    fetchExpenses();
  }, [fetchVehicles, fetchExpenses]);

  useLiveEvent(['EXPENSE_LOGGED', 'VEHICLE_UPDATED'], () => {
    fetchVehicles(true);
    fetchExpenses(true);
  });

  // Filter transport-related expenses (strictly fuel, maintenance, and vehicle repairs)
  const transportExpenses = useMemo(() => {
    const TRANSPORT_CATS = ['Fuel / Transport', 'Fuel', 'Vehicle Repairs', 'Vehicle Repair', 'Maintenance'];
    return expenses.filter(ex => {
      return TRANSPORT_CATS.includes(ex.category) || Boolean(ex.vehicleId);
    });
  }, [expenses]);

  const filteredTransportExpenses = useMemo(() => {
    return transportExpenses.filter(ex => {
      const categoryStr = String(ex?.category || ex?.type || 'MISC');
      const matchesCategory = selectedCategory === 'ALL' || categoryStr === selectedCategory;
      const q = expenseSearch.toLowerCase();
      const matchesSearch =
        categoryStr.toLowerCase().includes(q) ||
        (ex?.remarks && String(ex.remarks).toLowerCase().includes(q)) ||
        (ex?.vehicle?.name && String(ex.vehicle.name).toLowerCase().includes(q)) ||
        (ex?.vehicle?.plateNumber && String(ex.vehicle.plateNumber).toLowerCase().includes(q));

      const exDate = new Date(ex.createdAt);
      const now = new Date();

      const matchesTime = timeRange === 'DAILY' ? exDate.toDateString() === now.toDateString()
        : timeRange === 'YESTERDAY' ? exDate.toDateString() === new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1).toDateString()
        : timeRange === 'LAST3DAYS' ? exDate >= new Date(now.getFullYear(), now.getMonth(), now.getDate() - 2, 0, 0, 0, 0)
        : timeRange === 'WEEKLY' ? exDate >= new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay(), 0, 0, 0, 0)
        : timeRange === 'MONTHLY' ? exDate >= new Date(now.getFullYear(), now.getMonth(), 1)
        : timeRange === 'QUARTERLY' ? exDate >= new Date(now.getFullYear(), Math.floor(now.getMonth() / 3) * 3, 1)
        : timeRange === 'YEARLY' ? exDate >= new Date(now.getFullYear(), 0, 1)
        : true;

      return matchesCategory && matchesSearch && matchesTime;
    });
  }, [transportExpenses, selectedCategory, expenseSearch, timeRange]);

  const handleExportCSV = () => {
    if (filteredTransportExpenses.length === 0) {
      toast.error('No expenses to export');
      return;
    }
    const headers = ['Date', 'Vehicle', 'Plate Number', 'Category', 'Amount (Rs)', 'Description', 'Receipt URL', 'Logged By'];
    const rows = filteredTransportExpenses.map(ex => [
      new Date(ex.createdAt).toLocaleDateString(),
      `"${(ex.vehicle?.name || 'General').replace(/"/g, '""')}"`,
      `"${(ex.vehicle?.plateNumber || '').replace(/"/g, '""')}"`,
      `"${String(ex?.category || ex?.type || 'MISC').replace(/"/g, '""')}"`,
      Math.round(Number(ex.amount)),
      `"${(ex.remarks || '').replace(/"/g, '""')}"`,
      `"${ex.receiptUrl || ''}"`,
      `"${(ex.createdBy?.name || user?.name || 'System').replace(/"/g, '""')}"`
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Vehicle_Expenses_${timeRange}_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const canManageCars = ['OWNER', 'ADMIN', 'TRANSPORT_MANAGER'].includes((user?.role || '').toUpperCase());

  return (
    <div className="space-y-4 min-w-0 max-w-full overflow-x-hidden">
      {/* Top Header & Tab Navigation */}
      <PageHeader
        title="Fleet & Transport"
        actions={
          <div className="flex items-center gap-1 bg-slate-100/90 p-0.5 rounded-lg border border-slate-200/80 shrink-0">
            <button
              onClick={() => handleTabChange('expenses')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-all ${
                activeTab === 'expenses'
                  ? 'bg-white text-slate-900 shadow-2xs font-bold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Fuel size={13} /> Vehicle Expenses
            </button>
            <button
              onClick={() => handleTabChange('fleet')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-all ${
                activeTab === 'fleet'
                  ? 'bg-white text-slate-900 shadow-2xs font-bold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Car size={13} /> Fleet & Vehicles
            </button>
          </div>
        }
      />

      {/* ------------------- Tab 1: Fleet & Vehicles ------------------- */}
      {activeTab === 'fleet' && (
        <div className="space-y-4">
          {selectedVehicle ? (
            <VehicleDetailPanel
              vehicle={selectedVehicle}
              onClose={() => {
                setSelectedVehicle(null);
                fetchVehicles();
                fetchExpenses();
              }}
              isWadaana={isWadaana}
            />
          ) : (
            <>
              <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-3">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-600">
                    Total Vehicles: {vehicles.length}
                  </span>
                  <span className="text-xs text-slate-400">•</span>
                  <span className="text-xs font-bold text-emerald-600">
                    {vehicles.filter(v => v.isActive).length} Operational
                  </span>
                </div>

                {canManageCars && (
                  <button
                    onClick={() => {
                      setEditingVehicle(null);
                      setIsCarModalOpen(true);
                    }}
                    className="btn-primary flex items-center gap-1.5 text-xs font-bold py-2 px-3.5 self-start sm:self-auto"
                  >
                    <Plus size={16} /> Add Vehicle
                  </button>
                )}
              </div>

              <CarsTable
                vehicles={filteredVehicles}
                loading={loadingVehicles}
                onSelectVehicle={(v) => setSelectedVehicle(v)}
                onEditVehicle={(v) => {
                  setEditingVehicle(v);
                  setIsCarModalOpen(true);
                }}
                onToggleStatus={handleToggleVehicleStatus}
                search={vehicleSearch}
                setSearch={setVehicleSearch}
                isWadaana={isWadaana}
              />
            </>
          )}

          {/* Add / Edit Vehicle Modal */}
          {isCarModalOpen && (
            <AddEditCarModal
              isOpen={isCarModalOpen}
              onClose={() => setIsCarModalOpen(false)}
              onSuccess={() => fetchVehicles()}
              vehicle={editingVehicle}
              isWadaana={isWadaana}
            />
          )}
        </div>
      )}

      {/* ------------------- Tab 2: Vehicle Expenses ------------------- */}
      {activeTab === 'expenses' && (
        <div className="space-y-4">
          {/* Sub Header for Expenses */}
          <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-3">
            <div className="flex items-center gap-2 min-w-0 max-w-full">
              <span className="text-xs font-bold text-slate-600 shrink-0">Time Horizon:</span>
              <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-lg p-0.5 overflow-x-auto max-w-full scrollbar-none shrink-0">
                {['YESTERDAY', 'LAST3DAYS', 'DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY', 'LIFETIME'].map((r) => (
                  <button
                    key={r}
                    onClick={() => setTimeRange(r)}
                    className={`px-2.5 py-1 rounded text-[11px] font-bold transition-all shrink-0 ${
                      timeRange === r
                        ? 'bg-brand text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {r === 'LAST3DAYS' ? 'Last 3 Days' : r.charAt(0) + r.slice(1).toLowerCase()}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={handleExportCSV}
                className="btn-secondary text-xs py-2 px-3 flex items-center gap-1.5"
                title="Export CSV"
              >
                <Download size={14} /> Export CSV
              </button>

              <button
                onClick={() => setIsExpenseModalOpen(true)}
                className="btn-primary text-xs py-2 px-3.5 flex items-center gap-1.5"
              >
                <Plus size={16} /> Log Expense
              </button>
            </div>
          </div>

          {/* Transport Summary Cards */}
          <ExpensesSummaryCards
            expenses={transportExpenses}
            filteredExpenses={filteredTransportExpenses}
            timeRange={timeRange}
          />

          {/* Main Expenses Table */}
          <ExpensesTable
            filteredExpenses={filteredTransportExpenses}
            loading={loadingExpenses}
            selectedCategory={selectedCategory}
            setSelectedCategory={setSelectedCategory}
            search={expenseSearch}
            setSearch={setExpenseSearch}
            userName={user?.name}
            categories={TRANSPORT_EXPENSE_CATEGORIES}
            onDeleteExpense={setExpenseToDelete}
            canDelete={user?.role === 'OWNER' || user?.role === 'TRANSPORT_MANAGER'}
          />

          {/* Log Expense Modal (Transport-only categories) */}
          {isExpenseModalOpen && (
            <LogExpenseModal
              isOpen={isExpenseModalOpen}
              transportOnly={true}
              onClose={() => setIsExpenseModalOpen(false)}
              onSuccess={() => {
                fetchExpenses();
                setIsExpenseModalOpen(false);
              }}
            />
          )}

          <DeleteConfirmationModal
            isOpen={!!expenseToDelete}
            onClose={() => setExpenseToDelete(null)}
            onConfirm={handleConfirmDeleteExpense}
            loading={isDeletingExpense}
            title="Delete Vehicle Expense"
            message={`Are you sure you want to delete this vehicle expense of Rs. ${Math.round(Number(expenseToDelete?.amount || 0)).toLocaleString()} (${expenseToDelete?.category})?`}
            confirmText="Delete Expense"
          />
        </div>
      )}
    </div>
  );
}
