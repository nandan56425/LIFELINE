import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileText,
  Info,
  Loader2,
  Pencil,
  PiggyBank,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  Trash2,
  TrendingDown,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import type { Budget, FinanceData, Transaction } from '../../shared/types';
import { Donut, GroupedBars, CHART_COLORS } from '../components/charts/Charts';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { useToast } from '../context/ToastContext';
import { api } from '../lib/api';
import { formatShortDate, monthKey, monthTitle, nextMonth, prevMonth, todayISO } from '../lib/dates';
import { cn, errorMessage, EXPENSE_CATEGORIES, formatMoney, formatMoneyExact, INCOME_CATEGORIES } from '../lib/format';

type DeleteTarget = { kind: 'transaction'; tx: Transaction } | { kind: 'budget'; budget: Budget };

function isValidMonth(value: string | null): value is string {
  return Boolean(value && /^\d{4}-(0[1-9]|1[0-2])$/.test(value));
}

function currencySymbol(currency: string): string {
  try {
    const locale = currency === 'INR' ? 'en-IN' : 'en-US';
    return new Intl.NumberFormat(locale, { style: 'currency', currency }).formatToParts(0).find((p) => p.type === 'currency')?.value || currency;
  } catch {
    return currency === 'INR' ? '₹' : currency;
  }
}

function TransactionModal({
  open,
  transaction,
  defaultDate,
  currency,
  onClose,
  onSaved,
}: {
  open: boolean;
  transaction: Transaction | null;
  defaultDate: string;
  currency: string;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const { toast } = useToast();
  const [type, setType] = useState<'expense' | 'income'>('expense');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('Food');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState(defaultDate);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    if (transaction) {
      setType(transaction.type);
      setAmount((transaction.amountCents / 100).toFixed(2));
      setCategory(transaction.category);
      setDescription(transaction.description);
      setDate(transaction.date);
    } else {
      setType('expense');
      setAmount('');
      setCategory('Food');
      setDescription('');
      setDate(defaultDate);
    }
    setError('');
    setSaving(false);
  }, [open, transaction, defaultDate]);

  const categories = type === 'expense' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;

  const changeType = (next: 'expense' | 'income') => {
    setType(next);
    const nextCategories = next === 'expense' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;
    if (!nextCategories.includes(category)) setCategory(next === 'expense' ? 'Food' : 'Salary');
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) {
      setError('Enter an amount greater than zero.');
      return;
    }
    if (value > 1_000_000_000) {
      setError('That amount is too large.');
      return;
    }
    if (!category.trim()) {
      setError('Choose or type a category.');
      return;
    }
    if (!date) {
      setError('Choose a date.');
      return;
    }
    const payload = {
      type,
      amountCents: Math.round(value * 100),
      category: category.trim(),
      description: description.trim(),
      date,
    };
    setSaving(true);
    try {
      if (transaction) {
        await api.put(`/transactions/${transaction.id}`, payload);
        onSaved('Transaction updated.');
      } else {
        await api.post('/transactions', payload);
        onSaved('Transaction added.');
      }
      toast(transaction ? 'Transaction updated.' : 'Transaction added.', 'success');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const symbol = currencySymbol(currency);

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!saving) onClose();
      }}
      title={transaction ? 'Edit transaction' : 'Add transaction'}
      description="Record income or an expense. Nothing connects to a bank account; this is a manual ledger."
      size="md"
    >
      <form onSubmit={submit} noValidate className="space-y-4">
        {error && (
          <div className="flex items-start gap-2.5 rounded-xl border border-danger/25 bg-danger-soft px-3.5 py-3 text-[12.5px] leading-relaxed text-danger" role="alert">
            <AlertTriangle size={15} className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div>
          <span className="label">Type</span>
          <div className="grid grid-cols-2 gap-2" role="group" aria-label="Transaction type">
            <button
              type="button"
              onClick={() => changeType('expense')}
              aria-pressed={type === 'expense'}
              className={cn(
                'flex h-11 items-center justify-center gap-2 rounded-xl border text-[13px] font-semibold transition',
                type === 'expense' ? 'border-coral/40 bg-coral-soft text-coral' : 'border-line bg-surface2 text-muted hover:text-text',
              )}
            >
              <TrendingDown size={15} /> Expense
            </button>
            <button
              type="button"
              onClick={() => changeType('income')}
              aria-pressed={type === 'income'}
              className={cn(
                'flex h-11 items-center justify-center gap-2 rounded-xl border text-[13px] font-semibold transition',
                type === 'income' ? 'border-success/40 bg-success-soft text-success' : 'border-line bg-surface2 text-muted hover:text-text',
              )}
            >
              <TrendingUp size={15} /> Income
            </button>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="tx-amount" className="label">Amount</label>
            <div className="relative">
              <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[13px] font-semibold text-muted">{symbol}</span>
              <input
                id="tx-amount"
                type="number"
                inputMode="decimal"
                min="0.01"
                step="0.01"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                placeholder="0.00"
                className="input !pl-9 tabular-nums"
                autoFocus
                disabled={saving}
              />
            </div>
          </div>
          <div>
            <label htmlFor="tx-date" className="label">Date</label>
            <input id="tx-date" type="date" value={date} onChange={(event) => setDate(event.target.value)} className="input" disabled={saving} />
          </div>
        </div>

        <div>
          <label htmlFor="tx-category" className="label">Category</label>
          <input
            id="tx-category"
            type="text"
            list="tx-category-list"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
            placeholder={type === 'expense' ? 'Food' : 'Salary'}
            className="input"
            maxLength={40}
            disabled={saving}
          />
          <datalist id="tx-category-list">
            {categories.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          <p className="field-hint">Pick a suggested category or type your own.</p>
        </div>

        <div>
          <label htmlFor="tx-description" className="label">
            Description <span className="font-medium text-faint">(optional)</span>
          </label>
          <input
            id="tx-description"
            type="text"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder={type === 'expense' ? 'e.g. Weekly groceries' : 'e.g. Freelance invoice'}
            className="input"
            maxLength={160}
            disabled={saving}
          />
        </div>

        <div className="flex justify-end gap-2 border-t border-line pt-4">
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving && <Loader2 size={15} className="spin" />}
            {transaction ? 'Save changes' : 'Add transaction'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function BudgetModal({
  open,
  budget,
  currency,
  onClose,
  onSaved,
}: {
  open: boolean;
  budget: Budget | null;
  currency: string;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const { toast } = useToast();
  const [category, setCategory] = useState('Food');
  const [limit, setLimit] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setCategory(budget?.category ?? 'Food');
    setLimit(budget ? String(budget.monthlyLimitCents / 100) : '');
    setError('');
    setSaving(false);
  }, [open, budget]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    const value = Number(limit);
    if (!category.trim()) return setError('Choose a category for this budget.');
    if (!Number.isFinite(value) || value <= 0) return setError('Enter a monthly limit greater than zero.');
    if (value > 1_000_000_000) return setError('That limit is too large.');
    setSaving(true);
    try {
      await api.post('/budgets', { category: category.trim(), monthlyLimitCents: Math.round(value * 100) });
      onSaved(`Budget saved for ${category.trim()}.`);
      toast(`Budget saved for ${category.trim()}.`, 'success');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const symbol = currencySymbol(currency);

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!saving) onClose();
      }}
      title={budget ? 'Edit budget' : 'Set a monthly budget'}
      description="Budgets are monthly spending limits for one category. LIFELINE warns you at 80% and when you go over."
      size="sm"
    >
      <form onSubmit={submit} noValidate className="space-y-4">
        {error && (
          <div className="flex items-start gap-2.5 rounded-xl border border-danger/25 bg-danger-soft px-3.5 py-3 text-[12.5px] leading-relaxed text-danger" role="alert">
            <AlertTriangle size={15} className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        <div>
          <label htmlFor="budget-category" className="label">Category</label>
          <input
            id="budget-category"
            type="text"
            list="budget-category-list"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
            className="input"
            maxLength={40}
            disabled={saving}
          />
          <datalist id="budget-category-list">
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          <p className="field-hint">If a budget already exists for this category, its limit is updated.</p>
        </div>
        <div>
          <label htmlFor="budget-limit" className="label">Monthly limit</label>
          <div className="relative">
            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[13px] font-semibold text-muted">{symbol}</span>
            <input
              id="budget-limit"
              type="number"
              inputMode="decimal"
              min="0.01"
              step="0.01"
              value={limit}
              onChange={(event) => setLimit(event.target.value)}
              placeholder="0.00"
              className="input !pl-9 tabular-nums"
              autoFocus
              disabled={saving}
            />
          </div>
        </div>
        <div className="flex justify-end gap-2 border-t border-line pt-4">
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving && <Loader2 size={15} className="spin" />}
            Save budget
          </button>
        </div>
      </form>
    </Modal>
  );
}

function FinanceSkeleton() {
  return (
    <div className="page">
      <div className="mb-7 space-y-3">
        <div className="skeleton h-3 w-24" />
        <div className="skeleton h-9 w-44" />
        <div className="skeleton h-4 w-[430px] max-w-full" />
      </div>
      <div className="mb-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="skeleton h-[104px] rounded-[20px]" />
        ))}
      </div>
      <div className="grid gap-5 xl:grid-cols-12">
        <div className="space-y-5 xl:col-span-8">
          <div className="grid gap-5 md:grid-cols-2">
            <div className="skeleton h-[290px] rounded-[20px]" />
            <div className="skeleton h-[290px] rounded-[20px]" />
          </div>
          <div className="skeleton h-[360px] rounded-[20px]" />
        </div>
        <div className="space-y-5 xl:col-span-4">
          <div className="skeleton h-[290px] rounded-[20px]" />
          <div className="skeleton h-[260px] rounded-[20px]" />
        </div>
      </div>
    </div>
  );
}

export function FinancePage() {
  const { toast } = useToast();
  const today = useMemo(() => todayISO(), []);
  const currentMonth = useMemo(() => monthKey(today), [today]);
  const [searchParams, setSearchParams] = useSearchParams();
  const [month, setMonth] = useState(() => {
    const m = searchParams.get('month');
    return isValidMonth(m) ? m : currentMonth;
  });
  const [finance, setFinance] = useState<FinanceData | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const [editingBudget, setEditingBudget] = useState<Budget | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [txType, setTxType] = useState<'all' | 'income' | 'expense'>('all');
  const [txCategory, setTxCategory] = useState('all');
  const [txSearch, setTxSearch] = useState('');
  const handledTx = useRef('');

  const load = useCallback(
    async (targetMonth: string, showLoader = true) => {
      if (showLoader) setLoading(true);
      try {
        const [fin, tx] = await Promise.all([
          api.get<FinanceData>(`/finance?month=${targetMonth}`),
          api.get<{ transactions: Transaction[] }>(`/transactions?month=${targetMonth}`),
        ]);
        setFinance(fin);
        setTransactions(tx.transactions);
        setError('');
      } catch (err) {
        if (showLoader) setError(errorMessage(err));
        else toast(errorMessage(err), 'error');
      } finally {
        if (showLoader) setLoading(false);
      }
    },
    [toast],
  );

  useEffect(() => {
    void load(month, true);
  }, [month, load]);

  // Handle month and transaction deep links from global search.
  useEffect(() => {
    const m = searchParams.get('month');
    if (isValidMonth(m) && m !== month) setMonth(m);
  }, [searchParams, month]);

  useEffect(() => {
    if (loading) return;
    const paramMonth = searchParams.get('month');
    if (isValidMonth(paramMonth) && paramMonth !== month) return;
    const txId = searchParams.get('tx');
    if (!txId) {
      handledTx.current = '';
      return;
    }
    if (handledTx.current === txId) return;
    handledTx.current = txId;
    const found = transactions.find((t) => t.id === txId);
    if (found) {
      setEditingTx(found);
      setTxModalOpen(true);
    } else {
      toast('That transaction is not in this month’s history. It may have been deleted.', 'error');
    }
    const next = new URLSearchParams(searchParams);
    next.delete('tx');
    setSearchParams(next, { replace: true });
  }, [loading, transactions, searchParams, month, setSearchParams, toast]);

  const categoriesInMonth = useMemo(() => [...new Set(transactions.map((t) => t.category))].sort((a, b) => a.localeCompare(b)), [transactions]);

  const filteredTransactions = useMemo(() => {
    const q = txSearch.trim().toLowerCase();
    return transactions.filter((t) => {
      if (txType !== 'all' && t.type !== txType) return false;
      if (txCategory !== 'all' && t.category !== txCategory) return false;
      if (q && !`${t.description} ${t.category}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [transactions, txType, txCategory, txSearch]);

  const hasTxFilters = txType !== 'all' || txCategory !== 'all' || txSearch.trim() !== '';
  const currency = finance?.currency ?? 'INR';
  const defaultTxDate = month === currentMonth ? today : `${month}-15`;

  const resetTxFilters = () => {
    setTxType('all');
    setTxCategory('all');
    setTxSearch('');
  };

  const openAddTransaction = () => {
    setEditingTx(null);
    setTxModalOpen(true);
  };

  const openEditTransaction = (tx: Transaction) => {
    setEditingTx(tx);
    setTxModalOpen(true);
  };

  const openAddBudget = () => {
    setEditingBudget(null);
    setBudgetModalOpen(true);
  };

  const openEditBudget = (budget: FinanceData['budgets'][number]) => {
    setEditingBudget({ id: budget.id, category: budget.category, monthlyLimitCents: budget.monthlyLimitCents });
    setBudgetModalOpen(true);
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      if (deleteTarget.kind === 'transaction') {
        await api.delete(`/transactions/${deleteTarget.tx.id}`);
        toast('Transaction deleted.', 'success');
      } else {
        await api.delete(`/budgets/${deleteTarget.budget.id}`);
        toast('Budget deleted.', 'success');
      }
      setDeleteTarget(null);
      await load(month, false);
      window.dispatchEvent(new Event('lifeline:notifications-changed'));
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setDeleting(false);
    }
  };

  const afterSave = async (close: () => void) => {
    close();
    await load(month, false);
    window.dispatchEvent(new Event('lifeline:notifications-changed'));
  };

  if (loading && !finance) return <FinanceSkeleton />;

  if (error && !finance) {
    return (
      <div className="page">
        <div className="card mx-auto mt-16 max-w-md p-7 text-center">
          <div className="icon-tile icon-tile-danger mx-auto mb-4">
            <AlertTriangle size={19} />
          </div>
          <h1 className="text-[18px] font-bold text-text">Could not load your finances</h1>
          <p className="mt-2 text-[13px] leading-relaxed text-muted">{error}</p>
          <button type="button" className="btn btn-primary mt-5" onClick={() => void load(month, true)}>
            <RefreshCw size={15} /> Try again
          </button>
        </div>
      </div>
    );
  }

  if (!finance) return null;
  const { summary } = finance;
  const expenseTotal = summary.expenseCents;

  const statTiles = [
    {
      label: 'Income',
      value: formatMoneyExact(summary.incomeCents, currency),
      hint: `${transactions.filter((t) => t.type === 'income').length} entr${transactions.filter((t) => t.type === 'income').length === 1 ? 'y' : 'ies'} this month`,
      icon: TrendingUp,
      tile: 'icon-tile-success',
    },
    {
      label: 'Expenses',
      value: formatMoneyExact(summary.expenseCents, currency),
      hint: `${finance.categories.length} spending categor${finance.categories.length === 1 ? 'y' : 'ies'}`,
      icon: TrendingDown,
      tile: 'icon-tile-coral',
    },
    {
      label: 'Net cash flow',
      value: `${summary.netCents < 0 ? '−' : ''}${formatMoneyExact(Math.abs(summary.netCents), currency)}`,
      hint: summary.netCents >= 0 ? 'Income minus expenses' : 'Spending is above income',
      icon: Wallet,
      tile: summary.netCents >= 0 ? 'icon-tile-accent' : 'icon-tile-danger',
    },
    {
      label: 'Savings rate',
      value: summary.incomeCents > 0 ? `${summary.savingsRate}%` : '—',
      hint: summary.incomeCents > 0 ? 'Of income not spent' : 'Add income to calculate',
      icon: PiggyBank,
      tile: 'icon-tile-info',
    },
  ];

  return (
    <div className="page">
      <PageHeader
        eyebrow="Life · Money"
        title="Finance"
        description="A clear view of income, spending and monthly budgets. Everything is entered by hand — LIFELINE does not connect to bank accounts and does not provide financial advice."
        actions={
          <>
            <button type="button" className="btn btn-secondary" onClick={openAddBudget}>
              <PiggyBank size={15} /> Set budget
            </button>
            <button type="button" className="btn btn-primary" onClick={openAddTransaction}>
              <Plus size={16} /> Add transaction
            </button>
          </>
        }
      />

      {/* Month bar */}
      <div className="card mb-5 flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
        <div className="flex items-center gap-2.5">
          <span className="icon-tile !h-9 !w-9 !rounded-[10px]">
            <CalendarDays size={16} />
          </span>
          <div>
            <div className="text-[10px] font-bold uppercase tracking-[0.12em] text-faint">Viewing</div>
            <div className="text-[14px] font-bold text-text">{monthTitle(month)}</div>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button type="button" className="btn btn-secondary btn-icon" onClick={() => setMonth(prevMonth(month))} aria-label="Previous month">
            <ChevronLeft size={16} />
          </button>
          {month !== currentMonth && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setMonth(currentMonth)}>
              This month
            </button>
          )}
          <button type="button" className="btn btn-secondary btn-icon" onClick={() => setMonth(nextMonth(month))} aria-label="Next month">
            <ChevronRight size={16} />
          </button>
        </div>
      </div>

      {/* Stat tiles */}
      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {statTiles.map((tile) => {
          const Icon = tile.icon;
          return (
            <div key={tile.label} className="card flex items-start gap-3.5 p-4 sm:p-5">
              <span className={cn('icon-tile !h-11 !w-11 !rounded-xl', tile.tile)}>
                <Icon size={19} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-[11.5px] font-semibold text-muted">{tile.label}</div>
                <div className="mt-0.5 truncate text-[22px] font-extrabold leading-tight tracking-[-0.04em] text-text">{tile.value}</div>
                <div className="mt-1 truncate text-[11px] text-muted">{tile.hint}</div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid gap-5 xl:grid-cols-12">
        <div className="space-y-5 xl:col-span-8">
          <div className="grid gap-5 md:grid-cols-2">
            {/* Spending breakdown */}
            <section className="card p-5" aria-labelledby="spending-title">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 id="spending-title" className="section-title">Spending by category</h2>
                  <p className="mt-1 text-[11.5px] text-muted">{monthTitle(month)}</p>
                </div>
                <span className="badge badge-neutral">{finance.categories.length} categories</span>
              </div>
              {finance.categories.length === 0 ? (
                <div className="mt-5 flex flex-col items-center justify-center rounded-xl border border-dashed border-line px-4 py-10 text-center">
                  <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-surface2 text-muted">
                    <Receipt size={18} />
                  </div>
                  <p className="text-[12.5px] font-semibold text-text">No expenses logged yet</p>
                  <p className="mt-1 text-[11.5px] text-muted">Add an expense to see where your money goes.</p>
                  <button type="button" className="btn btn-secondary btn-sm mt-4" onClick={openAddTransaction}>
                    <Plus size={14} /> Add expense
                  </button>
                </div>
              ) : (
                <div className="mt-4 flex flex-col items-center gap-5 sm:flex-row">
                  <Donut
                    data={finance.categories.map((c) => ({ label: c.category, value: c.amountCents }))}
                    size={164}
                    thickness={19}
                    centerValue={formatMoney(expenseTotal, currency)}
                    centerLabel="Spent"
                  />
                  <div className="max-h-[196px] w-full min-w-0 flex-1 space-y-2.5 overflow-y-auto pr-1">
                    {finance.categories.map((c, index) => (
                      <div key={c.category} className="flex items-center gap-2.5">
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: CHART_COLORS[index % CHART_COLORS.length] }} />
                        <span className="min-w-0 flex-1 truncate text-[12px] font-semibold text-text2">{c.category}</span>
                        <span className="shrink-0 text-[11px] tabular-nums text-muted">{c.pct}%</span>
                        <span className="w-[74px] shrink-0 text-right text-[12px] font-bold tabular-nums text-text">{formatMoney(c.amountCents, currency)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* Monthly trend */}
            <section className="card p-5" aria-labelledby="trend-title">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 id="trend-title" className="section-title">Income vs expenses</h2>
                  <p className="mt-1 text-[11.5px] text-muted">Last 6 months</p>
                </div>
                <div className="flex items-center gap-3 text-[10.5px] font-semibold text-muted">
                  <span className="inline-flex items-center gap-1.5"><span className="dot bg-accent-fill" /> Income</span>
                  <span className="inline-flex items-center gap-1.5"><span className="dot bg-coral" /> Expenses</span>
                </div>
              </div>
              <div className="mt-6">
                <GroupedBars data={finance.monthly} height={160} currency={currency} />
              </div>
              <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-relaxed text-muted">
                <Info size={12} className="mt-0.5 shrink-0" />
                Totals come from transactions dated in each calendar month. Bars use the same scale.
              </p>
            </section>
          </div>

          {/* Transactions */}
          <section className="card overflow-hidden" aria-labelledby="transactions-title">
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 pb-3 pt-5 sm:px-6">
              <div className="flex items-center gap-2.5">
                <h2 id="transactions-title" className="section-title">Transactions</h2>
                <span className="badge badge-neutral">{filteredTransactions.length}</span>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={openAddTransaction}>
                <Plus size={14} /> Add
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 px-5 pb-4 sm:px-6">
              <div className="relative w-full sm:w-[210px]">
                <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
                <input
                  type="text"
                  value={txSearch}
                  onChange={(event) => setTxSearch(event.target.value)}
                  placeholder="Search transactions…"
                  className="input !h-[36px] !pl-9 !pr-8 !text-[12px]"
                  aria-label="Search transactions"
                />
                {txSearch && (
                  <button type="button" onClick={() => setTxSearch('')} className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-faint hover:bg-surface3 hover:text-text" aria-label="Clear transaction search">
                    <X size={12} />
                  </button>
                )}
              </div>
              <select value={txType} onChange={(event) => setTxType(event.target.value as 'all' | 'income' | 'expense')} className="select !h-[36px] !w-auto !text-[12px]" aria-label="Filter by transaction type">
                <option value="all">All types</option>
                <option value="expense">Expenses</option>
                <option value="income">Income</option>
              </select>
              <select value={txCategory} onChange={(event) => setTxCategory(event.target.value)} className="select !h-[36px] !w-auto !text-[12px]" aria-label="Filter by transaction category">
                <option value="all">All categories</option>
                {categoriesInMonth.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              {hasTxFilters && (
                <button type="button" className="btn btn-ghost btn-sm !h-8 !text-[11.5px]" onClick={resetTxFilters}>
                  <X size={12} /> Reset
                </button>
              )}
            </div>

            {transactions.length === 0 ? (
              <div className="px-5 pb-5 sm:px-6 sm:pb-6">
                <EmptyState
                  compact
                  icon={Receipt}
                  title="No transactions this month"
                  description="Add your first income or expense to start building a clear picture of the month."
                  action={
                    <button type="button" className="btn btn-primary btn-sm" onClick={openAddTransaction}>
                      <Plus size={14} /> Add transaction
                    </button>
                  }
                />
              </div>
            ) : filteredTransactions.length === 0 ? (
              <div className="px-5 pb-6 sm:px-6">
                <EmptyState
                  compact
                  icon={Search}
                  title="No transactions match these filters"
                  description="Try a broader search or clear the filters to see the full history for this month."
                  action={
                    <button type="button" className="btn btn-secondary btn-sm" onClick={resetTxFilters}>
                      Clear filters
                    </button>
                  }
                />
              </div>
            ) : (
              <ul className="max-h-[480px] divide-y divide-line overflow-y-auto border-t border-line">
                {filteredTransactions.map((tx) => {
                  const income = tx.type === 'income';
                  const dayNum = tx.date.slice(8, 10);
                  const mon = formatShortDate(tx.date).split(' ')[0];
                  return (
                    <li key={tx.id} className="group flex items-center gap-3 px-4 py-3 transition hover:bg-surface2 sm:px-6">
                      <span className={cn('flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-[10px] border', income ? 'border-success/20 bg-success-soft text-success' : 'border-line bg-surface2 text-text2')}>
                        <span className="text-[9px] font-bold uppercase leading-none tracking-[0.06em] opacity-75">{mon}</span>
                        <span className="mt-0.5 text-[13px] font-extrabold leading-none">{dayNum}</span>
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[13px] font-semibold text-text">{tx.description || tx.category}</div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
                          <span className="rounded-md border border-line bg-surface2 px-1.5 py-0.5 font-semibold">{tx.category}</span>
                          <span className="capitalize">{tx.type}</span>
                        </div>
                      </div>
                      <div className={cn('shrink-0 text-right text-[13.5px] font-extrabold tabular-nums', income ? 'text-success' : 'text-text')}>
                        {income ? '+' : '−'}{formatMoneyExact(tx.amountCents, currency)}
                      </div>
                      <div className="flex shrink-0 items-center gap-0.5 sm:opacity-70 sm:transition sm:group-hover:opacity-100">
                        <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => openEditTransaction(tx)} aria-label={`Edit transaction: ${tx.description || tx.category}`} title="Edit transaction">
                          <Pencil size={13} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-icon btn-sm hover:!bg-danger-soft hover:!text-danger"
                          onClick={() => setDeleteTarget({ kind: 'transaction', tx })}
                          aria-label={`Delete transaction: ${tx.description || tx.category}`}
                          title="Delete transaction"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>

        {/* Right rail */}
        <div className="space-y-5 xl:col-span-4">
          <section className="card p-5" aria-labelledby="budgets-title">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 id="budgets-title" className="section-title">Monthly budgets</h2>
                <p className="mt-1 text-[11.5px] text-muted">
                  {finance.budgets.length === 0
                    ? 'No budgets set yet'
                    : `${finance.summary.budgetUsedPct}% of budgeted categories spent in ${monthTitle(month).split(' ')[0]}`}
                </p>
              </div>
              <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={openAddBudget} aria-label="Set a budget" title="Set a budget">
                <Plus size={16} />
              </button>
            </div>

            {finance.warnings.length > 0 && (
              <div className="mt-4 space-y-2">
                {finance.warnings.map((warning) => (
                  <div key={warning} className="flex items-start gap-2 rounded-xl border border-warning/25 bg-warning-soft px-3 py-2.5 text-[11.5px] leading-relaxed text-warning">
                    <AlertTriangle size={13} className="mt-0.5 shrink-0" />
                    <span>{warning}</span>
                  </div>
                ))}
              </div>
            )}

            {finance.budgets.length === 0 ? (
              <EmptyState
                compact
                className="mt-4"
                icon={PiggyBank}
                title="Give your spending a guardrail"
                description="Set a monthly limit for one category. We warn you at 80% and when you go over."
                action={
                  <button type="button" className="btn btn-primary btn-sm" onClick={openAddBudget}>
                    <Plus size={14} /> Set your first budget
                  </button>
                }
              />
            ) : (
              <ul className="mt-4 space-y-4">
                {finance.budgets.map((b) => (
                  <li key={b.id} className="group">
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="truncate text-[12.5px] font-semibold text-text">{b.category}</span>
                        {b.status === 'over' && <span className="badge badge-danger !h-[19px] !px-1.5 !text-[9.5px]">Over</span>}
                        {b.status === 'warning' && <span className="badge badge-warning !h-[19px] !px-1.5 !text-[9.5px]">{b.pct}%</span>}
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <span className="text-[11px] tabular-nums text-muted">
                          <span className={cn('font-bold', b.status === 'over' ? 'text-danger' : 'text-text2')}>{formatMoney(b.spentCents, currency)}</span> / {formatMoney(b.monthlyLimitCents, currency)}
                        </span>
                        <button type="button" onClick={() => openEditBudget(b)} className="flex h-6 w-6 items-center justify-center rounded-md text-faint opacity-0 transition hover:bg-surface2 hover:text-text focus-visible:opacity-100 group-hover:opacity-100" aria-label={`Edit ${b.category} budget`} title="Edit budget">
                          <Pencil size={11} />
                        </button>
                        <button type="button" onClick={() => setDeleteTarget({ kind: 'budget', budget: { id: b.id, category: b.category, monthlyLimitCents: b.monthlyLimitCents } })} className="flex h-6 w-6 items-center justify-center rounded-md text-faint opacity-0 transition hover:bg-danger-soft hover:text-danger focus-visible:opacity-100 group-hover:opacity-100" aria-label={`Delete ${b.category} budget`} title="Delete budget">
                          <Trash2 size={11} />
                        </button>
                      </div>
                    </div>
                    <div className="progress-track !h-1.5">
                      <div
                        className={cn('h-full rounded-full transition-all duration-500', b.status === 'over' ? 'bg-danger' : b.status === 'warning' ? 'bg-warning' : 'bg-accent-fill')}
                        style={{ width: `${Math.min(100, Math.max(0, b.pct))}%` }}
                      />
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[10.5px] text-muted">
                      <span>{b.pct}% used</span>
                      <span>{b.status === 'over' ? `${formatMoney(b.spentCents - b.monthlyLimitCents, currency)} over` : `${formatMoney(b.monthlyLimitCents - b.spentCents, currency)} left`}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {finance.budgets.length > 0 && (
              <p className="mt-4 border-t border-line pt-3 text-[10.5px] leading-relaxed text-muted">
                Only categories with budgets are counted in the percentage. Housing and other unbudgeted spending still appears in your totals.
              </p>
            )}
          </section>

          <section className="card relative overflow-hidden p-5" aria-labelledby="report-title">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-info-soft text-info">
                  <FileText size={15} />
                </span>
                <div>
                  <h2 id="report-title" className="text-[14px] font-bold text-text">Monthly report</h2>
                  <p className="text-[10.5px] text-muted">From your entries · not financial advice</p>
                </div>
              </div>
              <span className="badge badge-neutral">Local</span>
            </div>
            <p className="mt-4 text-[12.5px] leading-[1.75] text-text2">{finance.report}</p>
            {finance.categories.length > 0 && finance.budgets.length === 0 && (
              <div className="mt-4 flex items-start gap-2 rounded-xl border border-line bg-surface2 px-3.5 py-3 text-[11.5px] leading-relaxed text-muted">
                <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-accent" />
                Set a budget for your largest spending category to get a warning before it gets away from you.
              </div>
            )}
          </section>
        </div>
      </div>

      <TransactionModal
        open={txModalOpen}
        transaction={editingTx}
        defaultDate={defaultTxDate}
        currency={currency}
        onClose={() => {
          setTxModalOpen(false);
          setEditingTx(null);
        }}
        onSaved={() => {
          void afterSave(() => {
            setTxModalOpen(false);
            setEditingTx(null);
          });
        }}
      />

      <BudgetModal
        open={budgetModalOpen}
        budget={editingBudget}
        currency={currency}
        onClose={() => {
          setBudgetModalOpen(false);
          setEditingBudget(null);
        }}
        onSaved={() => {
          void afterSave(() => {
            setBudgetModalOpen(false);
            setEditingBudget(null);
          });
        }}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        title={deleteTarget?.kind === 'budget' ? 'Delete this budget?' : 'Delete this transaction?'}
        description={
          deleteTarget?.kind === 'budget'
            ? `The monthly limit for ${deleteTarget.budget.category} will be removed. Your transactions stay.`
            : `“${deleteTarget?.kind === 'transaction' ? deleteTarget.tx.description || deleteTarget.tx.category : ''}” will be removed from your ledger. This cannot be undone.`
        }
        confirmLabel={deleteTarget?.kind === 'budget' ? 'Delete budget' : 'Delete transaction'}
        loading={deleting}
        onConfirm={() => void handleDelete()}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
