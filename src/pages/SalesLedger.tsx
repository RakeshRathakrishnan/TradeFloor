import React, { useEffect, useMemo, useState } from "react";
import { CalendarRange, Download, Receipt, Search, Trash2 } from "lucide-react";
import { api } from "../lib/api";
import { useApp } from "../context/AppContext";
import {
  formatMoney,
  formatMoneyExact,
  formatPct,
  formatShortDate,
  getGradeBadgeStyle,
} from "../lib/format";
import { ReceiptModal } from "../components/ReceiptModal";
import type { SaleRecord } from "../types";

const CHANNELS = ["All", "Card Show", "eBay", "Whatnot", "Local", "Instagram"] as const;

export const SalesLedger: React.FC = () => {
  const { currency, usdToCadRate, dataVersion, bumpData, toast, activeShow, setActiveTab } = useApp();
  const [sales, setSales] = useState<SaleRecord[]>([]);
  const [channel, setChannel] = useState<string>("All");
  const [search, setSearch] = useState("");
  const [selectedReceipt, setSelectedReceipt] = useState<SaleRecord | null>(null);

  useEffect(() => {
    api.getSales().then((r) => setSales(r.sales)).catch(() => {});
  }, [dataVersion]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sales.filter((s) => {
      if (channel !== "All" && s.channel !== channel) return false;
      if (!q) return true;
      return (
        s.card_name.toLowerCase().includes(q) ||
        s.show_event.toLowerCase().includes(q) ||
        s.buyer_name.toLowerCase().includes(q) ||
        s.receipt_code.toLowerCase().includes(q)
      );
    });
  }, [sales, channel, search]);

  const totals = useMemo(() => {
    let gross = 0;
    let fees = 0;
    let cost = 0;
    for (const s of filtered) {
      const q = Number(s.quantity_sold || 1);
      gross += Number(s.gross_price_per_card || 0) * q;
      cost += Number(s.cost_basis_per_card || 0) * q;
      fees += Number(s.fees || 0);
    }
    const net = gross - cost - fees;
    const margin = gross > 0 ? (net / gross) * 100 : 0;
    return { gross, fees, net, margin };
  }, [filtered]);

  async function handleDelete(sale: SaleRecord) {
    if (!window.confirm(`Delete sale record ${sale.receipt_code}?`)) return;
    await api.deleteSale(sale.id);
    toast("Sale record removed", "info");
    bumpData();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">Sales &amp; Show Ledger</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Track realized profit, platform fees, and instant customer receipts across every channel.
          </p>
        </div>
        <div className="flex items-center gap-2 self-start sm:self-auto">
          {activeShow && (
            <button
              onClick={() => setActiveTab("shows")}
              className="h-9 px-3 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 text-xs font-bold flex items-center gap-1.5"
            >
              <CalendarRange className="w-3.5 h-3.5" /> Show P&amp;L
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              api.downloadCsv("sales").catch((err: any) => toast(err?.message || "Could not export CSV", "error"));
            }}
            className="h-9 px-3.5 rounded-xl surface-card text-xs font-semibold flex items-center gap-1.5 hover:bg-black/[0.03] dark:hover:bg-white/[0.04]"
          >
            <Download className="w-3.5 h-3.5" /> Export Sales CSV
          </button>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="surface-card rounded-2xl p-4">
          <div className="text-xs text-slate-500">Gross Sales</div>
          <div className="text-xl sm:text-2xl font-extrabold tabular-nums mt-1">
            {formatMoney(totals.gross, currency, usdToCadRate)}
          </div>
        </div>
        <div className="surface-card rounded-2xl p-4">
          <div className="text-xs text-slate-500">Platform Fees</div>
          <div className="text-xl sm:text-2xl font-extrabold tabular-nums mt-1 text-slate-500">
            {formatMoney(totals.fees, currency, usdToCadRate)}
          </div>
        </div>
        <div className="surface-card rounded-2xl p-4">
          <div className="text-xs text-slate-500">Net Profit</div>
          <div className="text-xl sm:text-2xl font-extrabold tabular-nums mt-1 text-emerald-600 dark:text-emerald-400">
            {formatMoney(totals.net, currency, usdToCadRate, { signed: true })}
          </div>
        </div>
        <div className="surface-card rounded-2xl p-4">
          <div className="text-xs text-slate-500">Avg Net Margin</div>
          <div className="text-xl sm:text-2xl font-extrabold tabular-nums mt-1 text-amber-500">
            {formatPct(totals.margin)}
          </div>
        </div>
      </div>

      {/* Channel Filter Pills + Search */}
      <div className="surface-card rounded-2xl p-3 flex flex-col lg:flex-row gap-3">
        <div className="flex flex-wrap gap-1.5">
          {CHANNELS.map((c) => (
            <button
              key={c}
              onClick={() => setChannel(c)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                channel === c
                  ? "bg-blue-600 text-white"
                  : "bg-slate-100 dark:bg-white/[0.05] text-slate-600 dark:text-slate-300"
              }`}
            >
              {c}
            </button>
          ))}
        </div>
        <div className="relative lg:ml-auto lg:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by card, show, receipt..."
            className="w-full h-9 pl-9 pr-3 rounded-xl bg-slate-100 dark:bg-white/[0.05] text-xs focus:outline-none"
          />
        </div>
      </div>

      {/* Ledger Table */}
      <div className="surface-card rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-black/[0.06] dark:border-white/[0.06] text-[11px] uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4 font-semibold">Card &amp; Date</th>
                <th className="py-3 px-3 font-semibold">Channel / Show</th>
                <th className="py-3 px-3 font-semibold text-right">Gross</th>
                <th className="py-3 px-3 font-semibold text-right">Fees</th>
                <th className="py-3 px-3 font-semibold text-right">Net Profit</th>
                <th className="py-3 px-3 font-semibold text-right">ROI</th>
                <th className="py-3 px-4 font-semibold text-right">Receipt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.05] text-sm">
              {filtered.map((s) => {
                const qty = Number(s.quantity_sold || 1);
                const gross = Number(s.gross_price_per_card) * qty;
                const cost = Number(s.cost_basis_per_card) * qty;
                const net = gross - cost - Number(s.fees || 0);
                const roi = cost > 0 ? (net / cost) * 100 : 0;
                const badge = getGradeBadgeStyle(s.grading_company, s.grade);

                return (
                  <tr key={s.id} className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02]">
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold">{s.card_name}</span>
                        <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${badge.bg} ${badge.text} ${badge.border}`}>
                          {badge.label}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {formatShortDate(s.sale_date)} · {s.receipt_code} {s.buyer_name ? `· ${s.buyer_name}` : ""}
                      </div>
                    </td>
                    <td className="py-3.5 px-3">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-semibold">{s.channel}</span>
                        {s.payment_method && (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300">
                            {s.payment_method}
                          </span>
                        )}
                      </div>
                      {s.show_event && <div className="text-[11px] text-slate-500">{s.show_event}</div>}
                    </td>
                    <td className="py-3.5 px-3 text-right tabular-nums text-xs font-semibold">
                      {formatMoneyExact(gross, currency, usdToCadRate)}
                    </td>
                    <td className="py-3.5 px-3 text-right tabular-nums text-xs text-slate-500">
                      {s.fees > 0 ? `-${formatMoneyExact(s.fees, currency, usdToCadRate)}` : "$0.00"}
                    </td>
                    <td className="py-3.5 px-3 text-right tabular-nums text-xs font-extrabold text-emerald-600 dark:text-emerald-400">
                      +{formatMoneyExact(net, currency, usdToCadRate)}
                    </td>
                    <td className="py-3.5 px-3 text-right tabular-nums text-xs font-bold text-emerald-600 dark:text-emerald-400">
                      {formatPct(roi, true)}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          onClick={() => setSelectedReceipt(s)}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-white/[0.06] hover:bg-blue-50 dark:hover:bg-blue-500/15 hover:text-blue-600 text-xs font-semibold inline-flex items-center gap-1 transition"
                        >
                          <Receipt className="w-3.5 h-3.5" /> View
                        </button>
                        <button
                          onClick={() => handleDelete(s)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <ReceiptModal sale={selectedReceipt} onClose={() => setSelectedReceipt(null)} />
    </div>
  );
};
