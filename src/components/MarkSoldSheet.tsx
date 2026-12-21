import React, { useEffect, useState } from "react";
import { X, DollarSign } from "lucide-react";
import { api } from "../lib/api";
import { useApp } from "../context/AppContext";
import { convertCadToDisplay, convertDisplayToCad, formatMoneyExact, formatPct } from "../lib/format";
import type { InventoryCard, PaymentMethod, SaleRecord } from "../types";

const CHANNELS = ["Card Show", "eBay", "Whatnot", "Local", "Instagram"] as const;
const PAYMENT_METHODS: PaymentMethod[] = ["Cash", "e-Transfer", "Card", "PayPal", "Trade"];

interface MarkSoldSheetProps {
  card: InventoryCard | null;
  onClose: () => void;
  onSold?: (sale: SaleRecord) => void;
}

export const MarkSoldSheet: React.FC<MarkSoldSheetProps> = ({ card, onClose, onSold }) => {
  const { user, currency, usdToCadRate, bumpData, toast, activeShow, isOffline, enqueueOfflineMutation } = useApp();
  const [channel, setChannel] = useState<string>("Card Show");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("Cash");
  const [qty, setQty] = useState(1);
  const [salePrice, setSalePrice] = useState("");
  const [fees, setFees] = useState("0");
  const [showEvent, setShowEvent] = useState(activeShow?.name || "Toronto Card Expo — Winter 2026");
  const [buyerName, setBuyerName] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!card) return;
    setQty(1);
    setChannel("Card Show");
    setPaymentMethod("Cash");
    setShowEvent(activeShow?.name || "Toronto Card Expo — Winter 2026");
    const askDisp = convertCadToDisplay(card.asking_price || card.market_value, currency, usdToCadRate);
    setSalePrice(askDisp.toFixed(2));
    setFees("0.00");
    setBuyerName("");
    setNotes("");
  }, [card, currency, usdToCadRate, activeShow?.name]);

  if (!card) return null;

  function applyChannelPreset(nextChannel: string) {
    setChannel(nextChannel);
    const grossTotal = Number(salePrice || 0) * qty;
    if (nextChannel === "eBay") {
      const pct = user?.default_fee_pct ?? 12.5;
      setFees(((grossTotal * pct) / 100).toFixed(2));
      setPaymentMethod("Card");
    } else if (nextChannel === "Whatnot") {
      setFees(((grossTotal * 10) / 100).toFixed(2));
      setPaymentMethod("Card");
    } else {
      setFees("0.00");
      if (nextChannel === "Card Show") setPaymentMethod("Cash");
    }
  }

  const grossCad = convertDisplayToCad(Number(salePrice || 0), currency, usdToCadRate) * qty;
  const feesCad = convertDisplayToCad(Number(fees || 0), currency, usdToCadRate);
  const costCad = Number(card.cost_basis || 0) * qty;
  const netProfitCad = grossCad - costCad - feesCad;
  const roiPct = costCad > 0 ? (netProfitCad / costCad) * 100 : 0;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!card) return;

    const payload = {
      quantity_sold: qty,
      gross_price_per_card: convertDisplayToCad(Number(salePrice || 0), currency, usdToCadRate),
      fees: feesCad,
      channel,
      show_event: showEvent.trim(),
      show_session_id: channel === "Card Show" ? activeShow?.id ?? null : null,
      payment_method: paymentMethod,
      buyer_name: buyerName.trim() || "Walk-up Collector",
      notes: notes.trim(),
    };

    if (isOffline) {
      enqueueOfflineMutation({
        type: "sell-card",
        cardId: card.id,
        label: `Sold ${card.name} (${paymentMethod})`,
        payload,
      });
      toast(`Queued offline sale for ${card.name} — will auto-sync`, "info");
      onClose();
      return;
    }

    setSubmitting(true);
    try {
      const { sale } = await api.sellCard(card.id, payload);
      toast(`Logged sale for ${card.name} (${sale.receipt_code})`);
      bumpData();
      onSold?.(sale);
      onClose();
    } catch (err: any) {
      toast(err.message || "Failed to log sale", "error");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#0D131B] border border-black/10 dark:border-white/10 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-black/[0.07] dark:border-white/[0.08] flex items-center justify-between">
          <div className="min-w-0">
            <h3 className="text-base font-bold truncate">Mark Sold</h3>
            <p className="text-xs text-slate-500 truncate">
              {card.name} · {card.grading_company !== "Raw" ? `${card.grading_company} ${card.grade}` : card.condition}
            </p>
          </div>
          <button onClick={onClose} className="p-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-slate-500">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1.5">Sales Channel</label>
            <div className="flex flex-wrap gap-1.5">
              {CHANNELS.map((c) => (
                <button
                  type="button"
                  key={c}
                  onClick={() => applyChannelPreset(c)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                    channel === c
                      ? "bg-blue-600 text-white"
                      : "bg-slate-100 dark:bg-white/[0.06] text-slate-600 dark:text-slate-300"
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1.5">Payment Method</label>
            <div className="flex flex-wrap gap-1.5">
              {PAYMENT_METHODS.map((pm) => (
                <button
                  type="button"
                  key={pm}
                  onClick={() => setPaymentMethod(pm)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                    paymentMethod === pm
                      ? "bg-slate-900 dark:bg-white text-white dark:text-slate-950"
                      : "bg-slate-100 dark:bg-white/[0.06] text-slate-600 dark:text-slate-300"
                  }`}
                >
                  {pm}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">Sale Price ({currency})</label>
              <input
                type="number"
                step="0.01"
                required
                value={salePrice}
                onChange={(e) => setSalePrice(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-slate-100 dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.08] text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">Fees ({currency})</label>
              <input
                type="number"
                step="0.01"
                value={fees}
                onChange={(e) => setFees(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-slate-100 dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.08] text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">Qty (max {card.quantity})</label>
              <input
                type="number"
                min={1}
                max={card.quantity}
                value={qty}
                onChange={(e) => setQty(Math.min(card.quantity, Math.max(1, Number(e.target.value))))}
                className="w-full h-10 px-3 rounded-xl bg-slate-100 dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.08] text-sm tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">Show / Event Tag</label>
              <input
                value={showEvent}
                onChange={(e) => setShowEvent(e.target.value)}
                placeholder="Toronto Card Expo — Winter 2026"
                className="w-full h-10 px-3 rounded-xl bg-slate-100 dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.08] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">Buyer Name</label>
              <input
                value={buyerName}
                onChange={(e) => setBuyerName(e.target.value)}
                placeholder="Walk-up Collector"
                className="w-full h-10 px-3 rounded-xl bg-slate-100 dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.08] text-sm"
              />
            </div>
          </div>

          {/* Live Profit Preview */}
          <div className="p-3.5 rounded-xl bg-emerald-500/[0.08] border border-emerald-500/20 flex items-center justify-between">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Realized Net Profit
              </div>
              <div className={`text-xl font-extrabold tabular-nums ${netProfitCad >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-500"}`}>
                {formatMoneyExact(netProfitCad, currency, usdToCadRate)}
              </div>
            </div>
            <div className="text-right">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">ROI</div>
              <div className="text-base font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                {formatPct(roiPct, true)}
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full h-11 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm flex items-center justify-center gap-2 transition disabled:opacity-50"
          >
            <DollarSign className="w-4 h-4 stroke-[2.5]" />
            {submitting ? "Logging Sale..." : isOffline ? "Queue Sale Offline" : "Confirm Sale & Generate Receipt"}
          </button>
        </form>
      </div>
    </div>
  );
};
