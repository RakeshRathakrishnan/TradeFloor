import React from "react";
import { X, Copy, Printer, CheckCircle2 } from "lucide-react";
import { useApp } from "../context/AppContext";
import { formatMoneyExact, formatPct, formatShortDate } from "../lib/format";
import type { SaleRecord } from "../types";

interface ReceiptModalProps {
  sale: SaleRecord | null;
  onClose: () => void;
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({ sale, onClose }) => {
  const { user, currency, usdToCadRate, toast } = useApp();
  if (!sale) return null;

  const gross = Number(sale.gross_price_per_card) * Number(sale.quantity_sold);
  const cost = Number(sale.cost_basis_per_card) * Number(sale.quantity_sold);
  const netProfit = gross - cost - Number(sale.fees || 0);
  const roi = cost > 0 ? (netProfit / cost) * 100 : 0;

  function copySummary() {
    if (!sale) return;
    const text = [
      `TRADEFLOOR DEAL RECEIPT · ${sale.receipt_code}`,
      `Vendor: ${user?.vendor_name || "TradeFloor Vendor"}`,
      `Item: ${sale.card_name} (${sale.grading_company !== "Raw" ? `${sale.grading_company} ${sale.grade}` : "Raw"}) x${sale.quantity_sold}`,
      `Channel: ${sale.channel}${sale.show_event ? ` · ${sale.show_event}` : ""}`,
      `Total: ${formatMoneyExact(gross, currency, usdToCadRate)} ${currency}`,
      `Date: ${formatShortDate(sale.sale_date)}`,
    ].join("\n");
    navigator.clipboard?.writeText(text).then(() => toast("Receipt copied to clipboard"));
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#0D131B] border border-black/10 dark:border-white/10 shadow-2xl overflow-hidden">
        <div className="p-5 bg-gradient-to-br from-blue-600/10 via-transparent to-transparent border-b border-black/[0.07] dark:border-white/[0.08] flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-500/15 border border-blue-600/20 flex items-center justify-center">
              <CheckCircle2 className="w-5 h-5 text-blue-600" />
            </div>
            <div>
              <div className="text-[11px] font-bold uppercase tracking-widest text-blue-600 dark:text-blue-400">
                Deal Receipt
              </div>
              <div className="text-base font-extrabold font-mono">{sale.receipt_code || `TF-${sale.id}`}</div>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-slate-500">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>{user?.vendor_name || "Northline Cards & Slabs"}</span>
            <span>{formatShortDate(sale.sale_date)}</span>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-black/[0.06] dark:border-white/[0.06] space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-sm font-bold">{sale.card_name}</div>
                <div className="text-xs text-slate-500">
                  {sale.game} {sale.set_name ? `· ${sale.set_name}` : ""} ·{" "}
                  {sale.grading_company !== "Raw" ? `${sale.grading_company} ${sale.grade}` : "Raw"}
                </div>
              </div>
              <span className="text-xs font-mono font-semibold px-2 py-0.5 rounded bg-black/5 dark:bg-white/10">
                ×{sale.quantity_sold}
              </span>
            </div>
            <div className="pt-2 border-t border-dashed border-black/10 dark:border-white/10 space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Channel</span>
                <span className="font-semibold">
                  {sale.channel}
                  {sale.show_event ? ` · ${sale.show_event}` : ""}
                </span>
              </div>
              {sale.buyer_name && (
                <div className="flex justify-between">
                  <span className="text-slate-500">Buyer</span>
                  <span className="font-semibold">{sale.buyer_name}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-slate-500">Gross Sale</span>
                <span className="font-bold tabular-nums">{formatMoneyExact(gross, currency, usdToCadRate)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Platform Fees</span>
                <span className="tabular-nums text-slate-500">
                  -{formatMoneyExact(sale.fees, currency, usdToCadRate)}
                </span>
              </div>
              <div className="flex justify-between pt-1.5 border-t border-black/[0.06] dark:border-white/[0.06] text-sm">
                <span className="font-semibold">Vendor Net Profit</span>
                <span className="font-extrabold tabular-nums text-emerald-600 dark:text-emerald-400">
                  {formatMoneyExact(netProfit, currency, usdToCadRate)} ({formatPct(roi, true)})
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              onClick={copySummary}
              className="h-10 rounded-xl bg-slate-100 dark:bg-white/[0.07] hover:bg-slate-200 dark:hover:bg-white/[0.11] text-xs font-semibold flex items-center justify-center gap-1.5 transition"
            >
              <Copy className="w-3.5 h-3.5" /> Copy Receipt
            </button>
            <button
              onClick={() => window.print()}
              className="h-10 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition"
            >
              <Printer className="w-3.5 h-3.5" /> Print / Share
            </button>
          </div>

          <div className="pt-3 border-t border-slate-200/80 dark:border-white/[0.08] flex items-center justify-center gap-2 text-[11px] text-slate-500">
            <img src="/logo.png" alt="" className="w-4 h-4 rounded-[4px] ring-1 ring-slate-200" />
            <span>
              Issued with <span className="font-bold text-slate-700 dark:text-slate-200">TRADE<span className="text-blue-600">FLOOR</span></span> · Track. Trade. Profit.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
