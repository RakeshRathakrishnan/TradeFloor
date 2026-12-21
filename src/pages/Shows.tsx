import React, { useEffect, useState } from "react";
import {
  CalendarRange,
  Plus,
  Trash2,
  CheckCircle2,
  MapPin,
  Banknote,
  CreditCard,
  Smartphone,
  ArrowLeftRight,
  Receipt,
  Sparkles,
  X,
} from "lucide-react";
import { api } from "../lib/api";
import { useApp } from "../context/AppContext";
import { convertDisplayToCad, formatMoney, formatMoneyExact } from "../lib/format";
import type { ShowSession } from "../types";

const EXPENSE_CATEGORIES = ["Table", "Supplies", "Travel", "Hotel", "Food", "Other"] as const;

export const Shows: React.FC = () => {
  const { currency, usdToCadRate, dataVersion, bumpData, toast, setActiveTab } = useApp();
  const [shows, setShows] = useState<ShowSession[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  // New show form
  const [newShow, setNewShow] = useState({
    name: "",
    location: "",
    start_date: new Date().toISOString().slice(0, 10),
    end_date: new Date().toISOString().slice(0, 10),
    table_fee: "300",
    notes: "",
  });

  // New expense form
  const [expCategory, setExpCategory] = useState<string>("Supplies");
  const [expDesc, setExpDesc] = useState("");
  const [expAmount, setExpAmount] = useState("");
  const [savingExp, setSavingExp] = useState(false);

  useEffect(() => {
    api.getShows().then((res) => {
      setShows(res.shows);
      setSelectedId((prev) => {
        if (prev && res.shows.some((s) => s.id === prev)) return prev;
        return res.activeShow?.id ?? res.shows[0]?.id ?? null;
      });
    }).catch(() => {});
  }, [dataVersion]);

  const selected = shows.find((s) => s.id === selectedId) ?? shows[0] ?? null;

  async function handleCreateShow(e: React.FormEvent) {
    e.preventDefault();
    if (!newShow.name.trim()) return;
    try {
      const { show } = await api.createShow({
        name: newShow.name.trim(),
        location: newShow.location.trim(),
        start_date: newShow.start_date,
        end_date: newShow.end_date || newShow.start_date,
        table_fee: convertDisplayToCad(Number(newShow.table_fee || 0), currency, usdToCadRate),
        notes: newShow.notes.trim(),
        is_active: true,
      });
      setSelectedId(show.id);
      setCreateOpen(false);
      setNewShow({
        name: "",
        location: "",
        start_date: new Date().toISOString().slice(0, 10),
        end_date: new Date().toISOString().slice(0, 10),
        table_fee: "300",
        notes: "",
      });
      bumpData();
      toast(`Activated show session: ${show.name}`);
    } catch (err: any) {
      toast(err.message || "Could not create show", "error");
    }
  }

  async function handleActivate(id: number) {
    try {
      const { show } = await api.activateShow(id);
      setSelectedId(show.id);
      bumpData();
      toast(`Active show switched to ${show.name}`);
    } catch (err: any) {
      toast(err.message || "Could not activate show", "error");
    }
  }

  async function handleAddExpense(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || !Number(expAmount)) return;
    setSavingExp(true);
    try {
      await api.addShowExpense(selected.id, {
        category: expCategory,
        description: expDesc.trim() || expCategory,
        amount: convertDisplayToCad(Number(expAmount), currency, usdToCadRate),
      });
      setExpDesc("");
      setExpAmount("");
      bumpData();
      toast("Show expense logged");
    } catch (err: any) {
      toast(err.message || "Could not add expense", "error");
    } finally {
      setSavingExp(false);
    }
  }

  async function handleDeleteExpense(expenseId: number) {
    if (!selected) return;
    try {
      await api.deleteShowExpense(selected.id, expenseId);
      bumpData();
      toast("Expense removed", "info");
    } catch (err: any) {
      toast(err.message || "Could not remove expense", "error");
    }
  }

  const breakEvenRemaining = selected ? Math.max(0, selected.totalExpenses - selected.grossProfit) : 0;
  const paidOff = selected ? selected.grossProfit >= selected.totalExpenses : false;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-50 dark:bg-blue-500/15 border border-blue-600/15 text-blue-600 dark:text-blue-400 text-[11px] font-semibold mb-1.5">
            <CalendarRange className="w-3.5 h-3.5" /> Show Session P&amp;L &amp; Cash Drawer
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">Card Shows</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Track table fees, show expenses, payment splits, and true net profit per event.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setActiveTab("sales")}
            className="h-10 px-3.5 rounded-xl surface-card text-xs font-semibold flex items-center gap-1.5 hover:bg-black/[0.03] dark:hover:bg-white/[0.04]"
          >
            <Receipt className="w-3.5 h-3.5 text-slate-400" /> Sales Ledger
          </button>
          <button
            onClick={() => setCreateOpen(true)}
            className="h-10 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 shadow-glow transition"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" /> New Show Session
          </button>
        </div>
      </div>

      {/* Show Session Switcher Pills */}
      <div className="flex flex-wrap gap-2">
        {shows.map((s) => {
          const isSelected = selected?.id === s.id;
          return (
            <button
              key={s.id}
              onClick={() => setSelectedId(s.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition flex items-center gap-2 ${
                isSelected
                  ? "bg-blue-600 text-white border-blue-600 shadow-sm"
                  : "surface-card text-slate-700 dark:text-slate-200 hover:border-blue-300"
              }`}
            >
              {s.is_active === 1 && (
                <span className={`w-2 h-2 rounded-full ${isSelected ? "bg-emerald-300" : "bg-emerald-500"} animate-pulse`} />
              )}
              <span>{s.name}</span>
              <span className={`text-[10px] px-1.5 py-0.5 rounded-md font-bold ${isSelected ? "bg-white/20 text-white" : "bg-slate-100 dark:bg-white/10 text-slate-500"}`}>
                {s.is_active === 1 ? "ACTIVE" : s.status.toUpperCase()}
              </span>
            </button>
          );
        })}
      </div>

      {selected && (
        <>
          {/* Selected Show Overview & Break-Even Card */}
          <div className="surface-card rounded-2xl p-5 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-lg sm:text-xl font-extrabold tracking-tight">{selected.name}</h2>
                  {selected.is_active === 1 ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/25 text-emerald-700 dark:text-emerald-400 text-[11px] font-bold">
                      <Sparkles className="w-3 h-3" /> Active · Auto-Tagging Deals
                    </span>
                  ) : (
                    <button
                      onClick={() => handleActivate(selected.id)}
                      className="px-2.5 py-0.5 rounded-full bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 text-[11px] font-bold hover:bg-blue-100"
                    >
                      Set as Active Show
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-3 text-xs text-slate-500 mt-1 flex-wrap">
                  {selected.location && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5" /> {selected.location}
                    </span>
                  )}
                  <span>{selected.start_date}</span>
                  <span>· {selected.dealsCount} logged deal{selected.dealsCount === 1 ? "" : "s"}</span>
                </div>
              </div>

              <button
                onClick={() => setActiveTab("deal-desk")}
                className="self-start sm:self-auto h-9 px-3.5 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 text-xs font-bold hover:bg-blue-100 dark:hover:bg-blue-500/25 transition"
              >
                Open Deal Desk &rarr;
              </button>
            </div>

            {/* 4 Show KPI Tiles */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/[0.06]">
                <div className="text-[11px] font-semibold text-slate-500">Gross Show Sales</div>
                <div className="text-xl sm:text-2xl font-extrabold tabular-nums mt-1">
                  {formatMoney(selected.grossSales, currency, usdToCadRate)}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/[0.06]">
                <div className="text-[11px] font-semibold text-slate-500">Table &amp; Expenses</div>
                <div className="text-xl sm:text-2xl font-extrabold tabular-nums mt-1 text-rose-600 dark:text-rose-400">
                  -{formatMoney(selected.totalExpenses, currency, usdToCadRate)}
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5 tabular-nums">
                  Table {formatMoney(selected.table_fee, currency, usdToCadRate)} + {selected.expenses.length} items
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/[0.06]">
                <div className="text-[11px] font-semibold text-slate-500">Card Gross Profit</div>
                <div className="text-xl sm:text-2xl font-extrabold tabular-nums mt-1 text-emerald-600 dark:text-emerald-400">
                  {formatMoney(selected.grossProfit, currency, usdToCadRate, { signed: true })}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-blue-50/70 dark:bg-blue-500/10 border border-blue-200/80 dark:border-blue-500/25">
                <div className="text-[11px] font-bold text-blue-700 dark:text-blue-300">True Net Show Profit</div>
                <div
                  className={`text-xl sm:text-2xl font-extrabold tabular-nums mt-1 ${
                    selected.trueNetProfit >= 0
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-rose-600 dark:text-rose-400"
                  }`}
                >
                  {formatMoney(selected.trueNetProfit, currency, usdToCadRate, { signed: true })}
                </div>
              </div>
            </div>

            {/* Break-Even Progress Bar */}
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/[0.06] space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-bold flex items-center gap-1.5">
                  <CheckCircle2 className={`w-4 h-4 ${paidOff ? "text-emerald-600" : "text-blue-600"}`} />
                  {paidOff
                    ? "Table & Expenses Covered — Operating in Pure Profit"
                    : `Break-Even Progress — ${formatMoneyExact(breakEvenRemaining, currency, usdToCadRate)} left to cover table`}
                </span>
                <span className="font-extrabold tabular-nums text-blue-600 dark:text-blue-400">
                  {selected.breakEvenPct.toFixed(0)}%
                </span>
              </div>
              <div className="h-3 rounded-full bg-slate-200 dark:bg-white/[0.08] overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    paidOff ? "bg-emerald-500" : "bg-blue-600"
                  }`}
                  style={{ width: `${Math.max(4, selected.breakEvenPct)}%` }}
                />
              </div>
              <div className="flex justify-between text-[11px] text-slate-500 tabular-nums">
                <span>$0</span>
                <span>Target: {formatMoneyExact(selected.totalExpenses, currency, usdToCadRate)}</span>
              </div>
            </div>
          </div>

          {/* Payment Splits + Expenses Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Cash Drawer & Payment Splits */}
            <div className="lg:col-span-5 surface-card rounded-2xl p-5 space-y-3.5">
              <div>
                <h3 className="text-sm font-bold">Cash Drawer &amp; Payment Splits</h3>
                <p className="text-xs text-slate-500">Breakdown of gross volume collected at this show</p>
              </div>
              <div className="space-y-2.5">
                {[
                  { key: "Cash", label: "Cash in Drawer", icon: Banknote, tone: "text-emerald-600 bg-emerald-50 dark:bg-emerald-500/15" },
                  { key: "e-Transfer", label: "e-Transfer", icon: Smartphone, tone: "text-blue-600 bg-blue-50 dark:bg-blue-500/15" },
                  { key: "Card", label: "Card / POS", icon: CreditCard, tone: "text-indigo-600 bg-indigo-50 dark:bg-indigo-500/15" },
                  { key: "Trade", label: "Trade Credit", icon: ArrowLeftRight, tone: "text-amber-600 bg-amber-50 dark:bg-amber-500/15" },
                  { key: "PayPal", label: "PayPal", icon: CreditCard, tone: "text-sky-600 bg-sky-50 dark:bg-sky-500/15" },
                ].map((m) => {
                  const Icon = m.icon;
                  const amt = selected.paymentSplits[m.key] || 0;
                  const pct = selected.grossSales > 0 ? Math.round((amt / selected.grossSales) * 100) : 0;
                  return (
                    <div
                      key={m.key}
                      className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200/60 dark:border-white/[0.05]"
                    >
                      <div className="flex items-center gap-2.5">
                        <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${m.tone}`}>
                          <Icon className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="text-xs font-bold">{m.label}</div>
                          <div className="text-[10px] text-slate-500">{pct}% of show sales</div>
                        </div>
                      </div>
                      <div className="text-sm font-extrabold tabular-nums">
                        {formatMoneyExact(amt, currency, usdToCadRate)}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Table Fee & Show Expenses */}
            <div className="lg:col-span-7 surface-card rounded-2xl p-5 space-y-4">
              <div>
                <h3 className="text-sm font-bold">Table Fee &amp; Show Expenses</h3>
                <p className="text-xs text-slate-500">Log booth fees, supplies, parking, travel, and meals</p>
              </div>

              <form onSubmit={handleAddExpense} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <select
                  value={expCategory}
                  onChange={(e) => setExpCategory(e.target.value)}
                  className="sm:col-span-3 h-10 px-2.5 rounded-xl bg-slate-100 dark:bg-[#141C27] border border-black/[0.08] dark:border-white/[0.08] text-xs font-semibold"
                >
                  {EXPENSE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
                <input
                  value={expDesc}
                  onChange={(e) => setExpDesc(e.target.value)}
                  placeholder="Description (e.g., Parking, Sleeves)"
                  className="sm:col-span-4 h-10 px-3 rounded-xl bg-slate-100 dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.08] text-xs"
                />
                <input
                  type="number"
                  step="0.01"
                  required
                  value={expAmount}
                  onChange={(e) => setExpAmount(e.target.value)}
                  placeholder={`Amount (${currency})`}
                  className="sm:col-span-3 h-10 px-3 rounded-xl bg-slate-100 dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.08] text-xs tabular-nums"
                />
                <button
                  type="submit"
                  disabled={savingExp}
                  className="sm:col-span-2 h-10 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition"
                >
                  + Add
                </button>
              </form>

              <div className="divide-y divide-slate-100 dark:divide-white/[0.06] border border-slate-200/70 dark:border-white/[0.06] rounded-xl overflow-hidden">
                <div className="px-4 py-3 flex items-center justify-between bg-slate-50/80 dark:bg-white/[0.02]">
                  <div>
                    <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 mr-2">
                      Table
                    </span>
                    <span className="text-xs font-semibold">Primary Booth / Table Fee</span>
                  </div>
                  <span className="text-xs font-extrabold tabular-nums">
                    {formatMoneyExact(selected.table_fee, currency, usdToCadRate)}
                  </span>
                </div>
                {selected.expenses.map((exp) => (
                  <div key={exp.id} className="px-4 py-3 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300 mr-2">
                        {exp.category}
                      </span>
                      <span className="text-xs font-medium">{exp.description}</span>
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <span className="text-xs font-bold tabular-nums">
                        {formatMoneyExact(exp.amount, currency, usdToCadRate)}
                      </span>
                      <button
                        onClick={() => handleDeleteExpense(exp.id)}
                        className="p-1 text-slate-400 hover:text-rose-500"
                        title="Delete expense"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      )}

      {/* Create Show Session Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#0D131B] border border-black/10 dark:border-white/10 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between">
              <h3 className="text-base font-bold">New Show Session</h3>
              <button onClick={() => setCreateOpen(false)} className="p-2 rounded-xl text-slate-500 hover:bg-black/5">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateShow} className="p-5 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Show Name *</label>
                <input
                  required
                  value={newShow.name}
                  onChange={(e) => setNewShow({ ...newShow, name: e.target.value })}
                  placeholder="Montreal Card Expo — Spring 2026"
                  className="w-full h-10 px-3 rounded-xl bg-slate-100 dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.08] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Venue / City</label>
                <input
                  value={newShow.location}
                  onChange={(e) => setNewShow({ ...newShow, location: e.target.value })}
                  placeholder="Palais des Congrès, Montreal QC"
                  className="w-full h-10 px-3 rounded-xl bg-slate-100 dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.08] text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">Start Date</label>
                  <input
                    type="date"
                    value={newShow.start_date}
                    onChange={(e) => setNewShow({ ...newShow, start_date: e.target.value })}
                    className="w-full h-10 px-3 rounded-xl bg-slate-100 dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.08] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">Table Fee ({currency})</label>
                  <input
                    type="number"
                    step="1"
                    value={newShow.table_fee}
                    onChange={(e) => setNewShow({ ...newShow, table_fee: e.target.value })}
                    className="w-full h-10 px-3 rounded-xl bg-slate-100 dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.08] text-sm tabular-nums"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="w-full h-11 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm transition"
              >
                Create &amp; Set Active
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
