import React, { useEffect, useState } from "react";
import {
  Search,
  Plus,
  Trash2,
  Handshake,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Sparkles,
  RotateCcw,
  Eye,
  Lock,
  CalendarRange,
} from "lucide-react";
import { api } from "../lib/api";
import { useApp } from "../context/AppContext";
import {
  convertCadToDisplay,
  convertDisplayToCad,
  formatMoneyExact,
  formatPct,
} from "../lib/format";
import { CardLookupModal } from "../components/CardLookupModal";
import { CardArtwork } from "../components/CardArtwork";
import { CompsPopover } from "../components/CompsPopover";
import type { InventoryCard, PaymentMethod } from "../types";

const PAYMENT_METHODS: PaymentMethod[] = ["Cash", "e-Transfer", "Card", "PayPal", "Trade"];

interface TradeInItem {
  id: string;
  name: string;
  game: string;
  setName: string;
  cardNumber: string;
  rarity: string;
  condition: string;
  gradingCompany: string;
  grade: string;
  marketValueCad: number;
  quantity: number;
  imageUrl: string;
}

interface OutgoingItem {
  id: string;
  inventoryCardId?: number;
  name: string;
  game: string;
  setName: string;
  cardNumber: string;
  gradingCompany: string;
  grade: string;
  costBasisCad: number;
  askingPriceCad: number;
  quantity: number;
  imageUrl: string;
}

export const DealDesk: React.FC = () => {
  const {
    user,
    currency,
    usdToCadRate,
    dataVersion,
    bumpData,
    toast,
    activeShow,
    setActiveTab,
    isOffline,
    enqueueOfflineMutation,
  } = useApp();

  const [inventory, setInventory] = useState<InventoryCard[]>([]);
  const [tradeIns, setTradeIns] = useState<TradeInItem[]>([
    {
      id: "sample-in-1",
      name: "Giratina V (Alt Art)",
      game: "Pokémon",
      setName: "Lost Origin",
      cardNumber: "186/196",
      rarity: "Ultra Rare",
      condition: "NM",
      gradingCompany: "Raw",
      grade: "",
      marketValueCad: 610,
      quantity: 1,
      imageUrl: "https://images.pokemontcg.io/swsh11/186_hires.png",
    },
  ]);
  const [outgoing, setOutgoing] = useState<OutgoingItem[]>([
    {
      id: "sample-out-1",
      name: "Charizard ex (SIR)",
      game: "Pokémon",
      setName: "Scarlet & Violet 151",
      cardNumber: "199/165",
      gradingCompany: "PSA",
      grade: "10",
      costBasisCad: 495,
      askingPriceCad: 780,
      quantity: 1,
      imageUrl: "https://images.pokemontcg.io/sv3pt5/199_hires.png",
    },
  ]);

  const [cashBuyPct, setCashBuyPct] = useState<number>(user?.default_cash_pct ?? 70);
  const [tradeInPct, setTradeInPct] = useState<number>(user?.default_trade_pct ?? 80);
  const [showEvent, setShowEvent] = useState(activeShow?.name || "Toronto Card Expo — Winter 2026");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("Cash");
  const [customerName, setCustomerName] = useState("");
  const [lookupTarget, setLookupTarget] = useState<"tradeIn" | "outgoing" | null>(null);
  const [customerView, setCustomerView] = useState(false);
  const [closing, setClosing] = useState(false);
  const [lastReceipt, setLastReceipt] = useState<string | null>(null);

  useEffect(() => {
    if (activeShow?.name) setShowEvent(activeShow.name);
  }, [activeShow?.name]);

  useEffect(() => {
    api.getInventory().then((r) => setInventory(r.cards)).catch(() => {});
  }, [dataVersion]);

  // Core Deal Desk Financial Math (all canonical CAD)
  const incomingMarketTotal = tradeIns.reduce((s, c) => s + c.marketValueCad * c.quantity, 0);
  const outgoingAskTotal = outgoing.reduce((s, c) => s + c.askingPriceCad * c.quantity, 0);
  const outgoingCostTotal = outgoing.reduce((s, c) => s + c.costBasisCad * c.quantity, 0);

  const isTradeMode = outgoing.length > 0;
  const activePct = isTradeMode ? tradeInPct : cashBuyPct;
  const tradeCreditOrCashOffer = (incomingMarketTotal * activePct) / 100;

  // Positive => Customer pays vendor cash; Negative => Vendor pays customer cash
  const netCashDifference = outgoingAskTotal - tradeCreditOrCashOffer;

  // Private Vendor Metrics (NEVER shown in Customer Flip View)
  const outgoingProfit = outgoingAskTotal - outgoingCostTotal;
  const acquisitionEquity = incomingMarketTotal - tradeCreditOrCashOffer;
  const projectedVendorProfit = outgoingProfit + acquisitionEquity;
  const dealVolume = Math.max(incomingMarketTotal, outgoingAskTotal, 1);
  const projectedMarginPct = (projectedVendorProfit / dealVolume) * 100;

  function addManualTradeIn() {
    setTradeIns((prev) => [
      ...prev,
      {
        id: `in-${Date.now()}`,
        name: "Custom Card",
        game: "Pokémon",
        setName: "",
        cardNumber: "",
        rarity: "Rare",
        condition: "NM",
        gradingCompany: "Raw",
        grade: "",
        marketValueCad: 100,
        quantity: 1,
        imageUrl: "",
      },
    ]);
  }

  function addVaultOutgoing(cardId: number) {
    const card = inventory.find((c) => c.id === cardId);
    if (!card) return;
    setOutgoing((prev) => [
      ...prev,
      {
        id: `out-${Date.now()}`,
        inventoryCardId: card.id,
        name: card.name,
        game: card.game,
        setName: card.set_name,
        cardNumber: card.card_number,
        gradingCompany: card.grading_company,
        grade: card.grade,
        costBasisCad: Number(card.cost_basis || 0),
        askingPriceCad: Number(card.asking_price || card.market_value || 0),
        quantity: 1,
        imageUrl: card.image_url,
      },
    ]);
  }

  async function handleCloseDeal() {
    if (tradeIns.length === 0 && outgoing.length === 0) {
      toast("Add at least one card to close a deal.", "error");
      return;
    }

    const payload = {
      tradeIns: tradeIns.map((t) => ({
        name: t.name,
        game: t.game,
        setName: t.setName,
        cardNumber: t.cardNumber,
        rarity: t.rarity,
        condition: t.condition,
        gradingCompany: t.gradingCompany,
        grade: t.grade,
        marketValue: t.marketValueCad,
        quantity: t.quantity,
        imageUrl: t.imageUrl,
      })),
      outgoing: outgoing.map((o) => ({
        inventoryCardId: o.inventoryCardId,
        name: o.name,
        game: o.game,
        setName: o.setName,
        cardNumber: o.cardNumber,
        gradingCompany: o.gradingCompany,
        grade: o.grade,
        costBasis: o.costBasisCad,
        askingPrice: o.askingPriceCad,
        quantity: o.quantity,
      })),
      cashBuyPct,
      tradeInPct,
      channel: "Card Show",
      showEvent: showEvent.trim() || activeShow?.name || "Card Show Table",
      showSessionId: activeShow?.id ?? null,
      paymentMethod,
      customerName: customerName.trim() || "Walk-up Collector",
      notes: `Deal Desk (${isTradeMode ? `Trade @ ${tradeInPct}%` : `Cash Buy @ ${cashBuyPct}%`})`,
    };

    if (isOffline) {
      enqueueOfflineMutation({
        type: "deal-desk-close",
        label: `Deal (${tradeIns.length} in / ${outgoing.length} out)`,
        payload,
      });
      const offlineCode = `TF-OFFLINE-${Math.floor(1000 + Math.random() * 9000)}`;
      setLastReceipt(offlineCode);
      toast(`Queued offline (${offlineCode}) — will auto-sync when online`, "info");
      setTradeIns([]);
      setOutgoing([]);
      setCustomerName("");
      return;
    }

    setClosing(true);
    try {
      const res = await api.closeDeal(payload);
      setLastReceipt(res.receiptCode);
      toast(`Deal closed! Receipt ${res.receiptCode} — Vault & Ledger updated.`);
      setTradeIns([]);
      setOutgoing([]);
      setCustomerName("");
      bumpData();
    } catch (err: any) {
      // Fallback to offline queue if network dropped mid-request
      enqueueOfflineMutation({
        type: "deal-desk-close",
        label: `Deal (${tradeIns.length} in / ${outgoing.length} out)`,
        payload,
      });
      toast("Connection lost — deal saved to Offline Queue for auto-sync", "info");
    } finally {
      setClosing(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1.5">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-50 dark:bg-blue-500/15 border border-blue-600/15 text-blue-600 dark:text-blue-400 text-[11px] font-semibold">
              <Sparkles className="w-3 h-3" /> Show Mode · Live Table Calculator
            </span>
            {activeShow && (
              <button
                onClick={() => setActiveTab("shows")}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/25 text-emerald-700 dark:text-emerald-400 text-[11px] font-semibold hover:brightness-95 transition"
              >
                <CalendarRange className="w-3 h-3" /> {activeShow.name}
              </button>
            )}
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">Deal Desk</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Price buys &amp; trades in seconds, flip to Customer View, or close atomically into your Vault.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            onClick={() => setCustomerView(true)}
            className="h-9 px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition"
          >
            <Eye className="w-3.5 h-3.5" /> Customer View
          </button>
          <button
            onClick={() => {
              setTradeIns([]);
              setOutgoing([]);
              setLastReceipt(null);
            }}
            className="h-9 px-3 rounded-xl surface-card text-xs font-semibold text-slate-500 hover:text-slate-900 dark:hover:text-white flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Reset
          </button>
        </div>
      </div>

      {lastReceipt && (
        <div className="p-4 rounded-2xl bg-emerald-500/12 border border-emerald-500/30 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-500 flex-shrink-0" />
            <div>
              <div className="text-sm font-bold">Deal Closed · Receipt {lastReceipt}</div>
              <div className="text-xs text-slate-500 dark:text-slate-300">
                Acquired cards were added to Inventory Vault and outgoing cards were logged in Sales Ledger.
              </div>
            </div>
          </div>
          <button
            onClick={() => setLastReceipt(null)}
            className="text-xs font-semibold text-emerald-600 dark:text-emerald-400"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Live Deal Summary Banner (Vendor View) */}
      <div className="rounded-2xl p-4 sm:p-5 bg-gradient-to-br from-white via-white to-blue-50/70 dark:from-[#0D151D] dark:to-[#080C10] text-slate-900 dark:text-white border border-blue-600/15 dark:border-blue-500/25 shadow-[0_1px_3px_rgba(15,23,42,0.04),0_12px_32px_rgba(37,99,235,0.08)] dark:shadow-glow">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 items-center">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400 font-semibold">
              {netCashDifference > 0
                ? "Customer Pays You"
                : netCashDifference < 0
                ? "Cash Payout to Customer"
                : "Even Trade"}
            </div>
            <div
              className={`text-2xl sm:text-3xl font-extrabold tabular-nums mt-1 ${
                netCashDifference > 0
                  ? "text-emerald-600 dark:text-emerald-400"
                  : netCashDifference < 0
                  ? "text-amber-600 dark:text-amber-400"
                  : "text-slate-900 dark:text-white"
              }`}
            >
              {formatMoneyExact(Math.abs(netCashDifference), currency, usdToCadRate)}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {isTradeMode ? `Trade @ ${tradeInPct}%` : `Cash Buy @ ${cashBuyPct}%`}
            </div>
          </div>

          <div>
            <div className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400 font-semibold">
              Incoming Market Comp
            </div>
            <div className="text-lg sm:text-xl font-bold tabular-nums mt-1">
              {formatMoneyExact(incomingMarketTotal, currency, usdToCadRate)}
            </div>
            <div className="text-[11px] text-emerald-600 dark:text-emerald-400 tabular-nums">
              Credit: {formatMoneyExact(tradeCreditOrCashOffer, currency, usdToCadRate)}
            </div>
          </div>

          <div>
            <div className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400 font-semibold">
              Outgoing Table Ask
            </div>
            <div className="text-lg sm:text-xl font-bold tabular-nums mt-1">
              {formatMoneyExact(outgoingAskTotal, currency, usdToCadRate)}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {outgoing.reduce((s, o) => s + o.quantity, 0)} card(s) leaving vault
            </div>
          </div>

          <div>
            <div className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400 font-semibold">
              Projected Vendor Profit
            </div>
            <div className="text-lg sm:text-xl font-extrabold tabular-nums mt-1 text-emerald-600 dark:text-emerald-400">
              +{formatMoneyExact(projectedVendorProfit, currency, usdToCadRate)}
            </div>
            <div className="text-[11px] text-emerald-600/80 dark:text-emerald-300/80 tabular-nums">
              {formatPct(projectedMarginPct)} est. margin
            </div>
          </div>
        </div>

        {/* Sliders & Presets */}
        <div className="mt-4 pt-4 border-t border-slate-200 dark:border-white/10 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-700 dark:text-slate-300 font-medium">Cash Buy Rate</span>
              <div className="flex items-center gap-1.5">
                {[65, 70, 75, 80].map((p) => (
                  <button
                    key={p}
                    onClick={() => setCashBuyPct(p)}
                    className={`px-2 py-0.5 rounded-md text-[11px] font-bold tabular-nums transition ${
                      cashBuyPct === p
                        ? "bg-blue-600 text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-white/10 dark:text-slate-300 dark:hover:bg-white/15"
                    }`}
                  >
                    {p}%
                  </button>
                ))}
              </div>
            </div>
            <input
              type="range"
              min={50}
              max={95}
              value={cashBuyPct}
              onChange={(e) => setCashBuyPct(Number(e.target.value))}
              className="cs-range"
              style={{ "--range-pct": ((cashBuyPct - 50) / 45) * 100 + "%", "--range-fill": "#2563EB" } as React.CSSProperties}
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-700 dark:text-slate-300 font-medium">Trade-In Rate</span>
              <div className="flex items-center gap-1.5">
                {[75, 80, 85, 90].map((p) => (
                  <button
                    key={p}
                    onClick={() => setTradeInPct(p)}
                    className={`px-2 py-0.5 rounded-md text-[11px] font-bold tabular-nums transition ${
                      tradeInPct === p
                        ? "bg-amber-400 text-slate-950"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-white/10 dark:text-slate-300 dark:hover:bg-white/15"
                    }`}
                  >
                    {p}%
                  </button>
                ))}
              </div>
            </div>
            <input
              type="range"
              min={60}
              max={100}
              value={tradeInPct}
              onChange={(e) => setTradeInPct(Number(e.target.value))}
              className="cs-range"
              style={{ "--range-pct": ((tradeInPct - 60) / 40) * 100 + "%", "--range-fill": "#F59E0B" } as React.CSSProperties}
            />
          </div>
        </div>
      </div>

      {/* Two-Column Table Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* LEFT: Customer Trade-In / Buy Cards */}
        <div className="surface-card rounded-2xl p-4 sm:p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                <ArrowDownLeft className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm sm:text-base font-bold">Incoming (Customer Trade / Buy)</h2>
                <p className="text-[11px] text-slate-500">Added to your Vault at {activePct}% cost basis</p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setLookupTarget("tradeIn")}
                className="h-8 px-3 rounded-lg bg-blue-600 text-white text-xs font-bold flex items-center gap-1"
              >
                <Search className="w-3.5 h-3.5" /> Lookup
              </button>
              <button
                onClick={addManualTradeIn}
                className="h-8 px-2.5 rounded-lg bg-slate-100 dark:bg-white/[0.06] text-xs font-semibold flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Manual
              </button>
            </div>
          </div>

          {tradeIns.length === 0 ? (
            <div className="py-10 rounded-xl border border-dashed border-black/10 dark:border-white/10 text-center">
              <p className="text-xs text-slate-500">No incoming cards yet. Search Pokémon/One Piece or add manually.</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {tradeIns.map((item) => {
                const displayMkt = convertCadToDisplay(item.marketValueCad, currency, usdToCadRate);
                const offerCad = (item.marketValueCad * activePct) / 100;
                return (
                  <div
                    key={item.id}
                    className="p-3 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-black/[0.06] dark:border-white/[0.06] flex items-start gap-3"
                  >
                    <CardArtwork name={item.name} game={item.game} imageUrl={item.imageUrl} compact className="w-11 h-15" />
                    <div className="flex-1 min-w-0 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <input
                          value={item.name}
                          onChange={(e) =>
                            setTradeIns((prev) =>
                              prev.map((x) => (x.id === item.id ? { ...x, name: e.target.value } : x))
                            )
                          }
                          className="text-sm font-bold bg-transparent focus:outline-none truncate flex-1"
                        />
                        <div className="flex items-center gap-1">
                          <CompsPopover
                            name={item.name}
                            setName={item.setName}
                            cardNumber={item.cardNumber}
                            gradingCompany={item.gradingCompany}
                            grade={item.grade}
                            compact
                          />
                          <button
                            onClick={() => setTradeIns((prev) => prev.filter((x) => x.id !== item.id))}
                            className="p-1 text-slate-400 hover:text-rose-500"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <label className="text-[10px] text-slate-500 block">Market ({currency})</label>
                          <input
                            type="number"
                            step="1"
                            value={Math.round(displayMkt)}
                            onChange={(e) => {
                              const cad = convertDisplayToCad(Number(e.target.value || 0), currency, usdToCadRate);
                              setTradeIns((prev) =>
                                prev.map((x) => (x.id === item.id ? { ...x, marketValueCad: cad } : x))
                              );
                            }}
                            className="w-full h-8 px-2 rounded-lg bg-white dark:bg-[#0D131B] border border-black/10 dark:border-white/10 text-xs font-bold tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-slate-500 block">Grader</label>
                          <select
                            value={item.gradingCompany}
                            onChange={(e) =>
                              setTradeIns((prev) =>
                                prev.map((x) =>
                                  x.id === item.id
                                    ? { ...x, gradingCompany: e.target.value, grade: e.target.value === "Raw" ? "" : "10" }
                                    : x
                                )
                              )
                            }
                            className="w-full h-8 px-1.5 rounded-lg bg-white dark:bg-[#0D131B] border border-black/10 dark:border-white/10 text-xs"
                          >
                            <option value="Raw">Raw NM</option>
                            <option value="PSA">PSA 10</option>
                            <option value="BGS">BGS 9.5</option>
                            <option value="CGC">CGC 10</option>
                          </select>
                        </div>
                        <div>
                          <label className="text-[10px] text-slate-500 block">Offer ({activePct}%)</label>
                          <div className="h-8 px-2 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs font-extrabold tabular-nums flex items-center">
                            {formatMoneyExact(offerCad * item.quantity, currency, usdToCadRate)}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* RIGHT: Outgoing Vault Cards */}
        <div className="surface-card rounded-2xl p-4 sm:p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-amber-500/15 text-amber-500 flex items-center justify-center">
                <ArrowUpRight className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm sm:text-base font-bold">Outgoing (Your Vault Cards)</h2>
                <p className="text-[11px] text-slate-500">Logged into Sales Ledger &amp; removed from Vault</p>
              </div>
            </div>
            <button
              onClick={() => setLookupTarget("outgoing")}
              className="h-8 px-2.5 rounded-lg bg-slate-100 dark:bg-white/[0.06] text-xs font-semibold flex items-center gap-1"
            >
              <Search className="w-3.5 h-3.5" /> Lookup
            </button>
          </div>

          <select
            defaultValue=""
            onChange={(e) => {
              if (e.target.value) {
                addVaultOutgoing(Number(e.target.value));
                e.target.value = "";
              }
            }}
            className="w-full h-10 px-3 rounded-xl bg-slate-100 dark:bg-[#141C27] border border-black/[0.08] dark:border-white/[0.08] text-xs font-semibold"
          >
            <option value="">+ Pick a card from your Inventory Vault...</option>
            {inventory.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.grading_company !== "Raw" ? `${c.grading_company} ${c.grade}` : c.condition}) — Ask{" "}
                {formatMoneyExact(c.asking_price || c.market_value, currency, usdToCadRate)}
              </option>
            ))}
          </select>

          {outgoing.length === 0 ? (
            <div className="py-10 rounded-xl border border-dashed border-black/10 dark:border-white/10 text-center">
              <p className="text-xs text-slate-500">
                Leave empty for a straight Cash Buy, or pick cards from your Vault for a Trade / Sale.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {outgoing.map((item) => {
                const displayAsk = convertCadToDisplay(item.askingPriceCad, currency, usdToCadRate);
                return (
                  <div
                    key={item.id}
                    className="p-3 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-black/[0.06] dark:border-white/[0.06] flex items-center gap-3"
                  >
                    <CardArtwork name={item.name} game={item.game} imageUrl={item.imageUrl} compact className="w-11 h-15" />
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-bold truncate">{item.name}</div>
                      <div className="text-[11px] text-slate-500">
                        {item.gradingCompany !== "Raw" ? `${item.gradingCompany} ${item.grade}` : "Raw"} · Cost{" "}
                        {formatMoneyExact(item.costBasisCad, currency, usdToCadRate)}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <CompsPopover
                        name={item.name}
                        setName={item.setName}
                        cardNumber={item.cardNumber}
                        gradingCompany={item.gradingCompany}
                        grade={item.grade}
                        compact
                      />
                      <div className="w-20">
                        <label className="text-[10px] text-slate-500 block">Ask ({currency})</label>
                        <input
                          type="number"
                          value={Math.round(displayAsk)}
                          onChange={(e) => {
                            const cad = convertDisplayToCad(Number(e.target.value || 0), currency, usdToCadRate);
                            setOutgoing((prev) =>
                              prev.map((x) => (x.id === item.id ? { ...x, askingPriceCad: cad } : x))
                            );
                          }}
                          className="w-full h-8 px-2 rounded-lg bg-white dark:bg-[#0D131B] border border-black/10 dark:border-white/10 text-xs font-bold tabular-nums"
                        />
                      </div>
                      <button
                        onClick={() => setOutgoing((prev) => prev.filter((x) => x.id !== item.id))}
                        className="p-1 text-slate-400 hover:text-rose-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Close Deal Action Bar with Payment Method */}
      <div className="surface-card rounded-2xl p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-semibold text-slate-500 mr-1">Payment Method:</span>
          {PAYMENT_METHODS.map((pm) => (
            <button
              key={pm}
              type="button"
              onClick={() => setPaymentMethod(pm)}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition ${
                paymentMethod === pm
                  ? "bg-blue-600 text-white shadow-sm"
                  : "bg-slate-100 dark:bg-white/[0.06] text-slate-600 dark:text-slate-300"
              }`}
            >
              {pm}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-3">
          <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">Show / Event Tag</label>
              <input
                value={showEvent}
                onChange={(e) => setShowEvent(e.target.value)}
                placeholder="Toronto Card Expo — Winter 2026"
                className="w-full h-11 px-3 rounded-xl bg-slate-100 dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.08] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">Customer Name (Optional)</label>
              <input
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Walk-up Collector"
                className="w-full h-11 px-3 rounded-xl bg-slate-100 dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.08] text-sm"
              />
            </div>
          </div>
          <button
            onClick={handleCloseDeal}
            disabled={closing || (tradeIns.length === 0 && outgoing.length === 0)}
            className="h-11 px-6 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-glow transition disabled:opacity-40"
          >
            <Handshake className="w-4 h-4 stroke-[2.5]" />
            {closing ? "Closing Deal..." : isOffline ? "Queue Deal Offline" : "Close Deal Atomically"}
          </button>
        </div>
      </div>

      {/* ================= CUSTOMER-FACING FLIP VIEW OVERLAY ================= */}
      {customerView && (
        <div className="fixed inset-0 z-50 bg-[#F6F7F9] dark:bg-[#06080A] overflow-y-auto flex flex-col">
          <div className="w-full max-w-xl mx-auto px-4 py-6 sm:py-8 flex-1 flex flex-col justify-between gap-5">
            {/* Brand Header */}
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <img src="/logo.png" alt="TradeFloor" className="w-9 h-9 rounded-xl shadow-sm ring-1 ring-blue-600/20" />
                  <div>
                    <div className="text-base font-extrabold tracking-tight leading-none">
                      TRADE<span className="text-blue-600">FLOOR</span>
                    </div>
                    <div className="text-xs text-slate-500 font-medium mt-0.5">
                      {user?.vendor_name || "Northline Cards & Slabs"}
                    </div>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-blue-50 dark:bg-blue-500/15 border border-blue-200 dark:border-blue-500/25 text-blue-700 dark:text-blue-300 text-[11px] font-bold">
                  Customer Deal Summary
                </span>
              </div>

              {/* Customer Trade-In Cards */}
              {tradeIns.length > 0 && (
                <div className="surface-card rounded-2xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Your Trade-In Cards ({tradeIns.length})
                    </span>
                    <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 tabular-nums">
                      {activePct}% {isTradeMode ? "Trade Credit" : "Cash Rate"}
                    </span>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                    {tradeIns.map((t) => {
                      const credit = (t.marketValueCad * activePct) / 100;
                      return (
                        <div key={t.id} className="py-2.5 first:pt-0 last:pb-0 flex items-center gap-3">
                          <CardArtwork name={t.name} game={t.game} imageUrl={t.imageUrl} compact className="w-11 h-15" />
                          <div className="flex-1 min-w-0">
                            <div className="text-sm font-bold truncate">{t.name}</div>
                            <div className="text-xs text-slate-500">
                              {t.gradingCompany !== "Raw" ? `${t.gradingCompany} ${t.grade}` : t.condition} · Market{" "}
                              {formatMoneyExact(t.marketValueCad, currency, usdToCadRate)}
                            </div>
                          </div>
                          <div className="text-right flex-shrink-0">
                            <div className="text-sm font-extrabold tabular-nums text-emerald-600 dark:text-emerald-400">
                              {formatMoneyExact(credit * t.quantity, currency, usdToCadRate)}
                            </div>
                            <div className="text-[10px] text-slate-500">Credit</div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div className="pt-2.5 border-t border-slate-200/80 dark:border-white/[0.08] flex justify-between text-xs font-bold">
                    <span className="text-slate-500">Total Trade-In Credit</span>
                    <span className="tabular-nums text-emerald-600 dark:text-emerald-400">
                      {formatMoneyExact(tradeCreditOrCashOffer, currency, usdToCadRate)}
                    </span>
                  </div>
                </div>
              )}

              {/* Outgoing Cards (Buyer Receiving) */}
              {outgoing.length > 0 && (
                <div className="surface-card rounded-2xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Cards You&rsquo;re Receiving ({outgoing.length})
                    </span>
                    <span className="text-xs font-semibold text-slate-500">Agreed Table Price</span>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                    {outgoing.map((o) => (
                      <div key={o.id} className="py-2.5 first:pt-0 last:pb-0 flex items-center gap-3">
                        <CardArtwork name={o.name} game={o.game} imageUrl={o.imageUrl} compact className="w-11 h-15" />
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-bold truncate">{o.name}</div>
                          <div className="text-xs text-slate-500">
                            {o.gradingCompany !== "Raw" ? `${o.gradingCompany} ${o.grade}` : "Raw"}
                            {o.setName ? ` · ${o.setName}` : ""}
                          </div>
                        </div>
                        <div className="text-sm font-extrabold tabular-nums">
                          {formatMoneyExact(o.askingPriceCad * o.quantity, currency, usdToCadRate)}
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="pt-2.5 border-t border-slate-200/80 dark:border-white/[0.08] flex justify-between text-xs font-bold">
                    <span className="text-slate-500">Subtotal</span>
                    <span className="tabular-nums">{formatMoneyExact(outgoingAskTotal, currency, usdToCadRate)}</span>
                  </div>
                </div>
              )}

              {/* Bold Customer Settlement Total — Zero Vendor Private Metrics */}
              <div className="rounded-2xl p-6 bg-white dark:bg-[#0E141E] border-2 border-blue-600/20 shadow-[0_8px_30px_rgba(37,99,235,0.10)] text-center space-y-1.5">
                <div className="text-xs font-bold uppercase tracking-widest text-slate-500">
                  {netCashDifference > 0
                    ? "Balance Due from Customer"
                    : netCashDifference < 0
                    ? "Cash Payout to Customer"
                    : "Even Trade — $0.00 Balance"}
                </div>
                <div
                  className={`text-4xl sm:text-5xl font-extrabold tracking-tight tabular-nums ${
                    netCashDifference > 0
                      ? "text-blue-600 dark:text-blue-400"
                      : netCashDifference < 0
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-slate-900 dark:text-white"
                  }`}
                >
                  {formatMoneyExact(Math.abs(netCashDifference), currency, usdToCadRate)}
                </div>
                <div className="text-xs text-slate-500 font-medium">
                  Currency: {currency} · {showEvent || "Card Show Table"}
                </div>
              </div>
            </div>

            {/* Exit Customer View Footer */}
            <div className="pt-2 space-y-2">
              <button
                onClick={() => setCustomerView(false)}
                className="w-full h-12 rounded-2xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 font-bold text-sm flex items-center justify-center gap-2 shadow-lg transition hover:opacity-95"
              >
                <Lock className="w-4 h-4" />
                Exit Customer View · Return to Vendor Desk
              </button>
              <p className="text-center text-[11px] text-slate-400">
                Vendor cost basis, profit &amp; margin are hidden in Customer View
              </p>
            </div>
          </div>
        </div>
      )}

      <CardLookupModal
        open={lookupTarget !== null}
        onClose={() => setLookupTarget(null)}
        title={lookupTarget === "tradeIn" ? "Add Customer Trade-In Card" : "Add Outgoing Card"}
        onSelect={(item, marketCad) => {
          if (lookupTarget === "tradeIn") {
            setTradeIns((prev) => [
              ...prev,
              {
                id: `in-${Date.now()}`,
                name: item.name,
                game: item.game,
                setName: item.setName,
                cardNumber: item.cardNumber,
                rarity: item.rarity,
                condition: "NM",
                gradingCompany: "Raw",
                grade: "",
                marketValueCad: marketCad || 100,
                quantity: 1,
                imageUrl: item.imageUrl,
              },
            ]);
          } else {
            setOutgoing((prev) => [
              ...prev,
              {
                id: `out-${Date.now()}`,
                name: item.name,
                game: item.game,
                setName: item.setName,
                cardNumber: item.cardNumber,
                gradingCompany: "Raw",
                grade: "",
                costBasisCad: Number((marketCad * 0.7).toFixed(2)),
                askingPriceCad: marketCad || 100,
                quantity: 1,
                imageUrl: item.imageUrl,
              },
            ]);
          }
        }}
      />
    </div>
  );
};
