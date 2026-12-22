import React, { useEffect, useMemo, useState } from "react";
import {
  Search,
  LayoutGrid,
  List,
  Download,
  Plus,
  DollarSign,
  Pencil,
  Trash2,
  MapPin,
} from "lucide-react";
import { api } from "../lib/api";
import { useApp } from "../context/AppContext";
import {
  calcRoi,
  formatMoney,
  formatMoneyExact,
  formatPct,
  getGradeBadgeStyle,
} from "../lib/format";
import { CardArtwork } from "../components/CardArtwork";
import { CardFormSheet } from "../components/CardFormSheet";
import { MarkSoldSheet } from "../components/MarkSoldSheet";
import { ReceiptModal } from "../components/ReceiptModal";
import { CompsPopover } from "../components/CompsPopover";
import type { InventoryCard, SaleRecord } from "../types";

export const Vault: React.FC = () => {
  const { currency, usdToCadRate, dataVersion, bumpData, toast, setQuickAddOpen } = useApp();
  const [cards, setCards] = useState<InventoryCard[]>([]);
  const [view, setView] = useState<"grid" | "table">("grid");
  const [search, setSearch] = useState("");
  const [gameFilter, setGameFilter] = useState("All");
  const [formatFilter, setFormatFilter] = useState<"all" | "graded" | "raw">("all");
  const [sortBy, setSortBy] = useState<"value" | "roi" | "name">("value");
  const [editingCard, setEditingCard] = useState<InventoryCard | null>(null);
  const [sellingCard, setSellingCard] = useState<InventoryCard | null>(null);
  const [receiptSale, setReceiptSale] = useState<SaleRecord | null>(null);

  useEffect(() => {
    api.getInventory().then((r) => setCards(r.cards)).catch(() => {});
  }, [dataVersion]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return cards
      .filter((c) => {
        if (gameFilter !== "All" && c.game !== gameFilter) return false;
        if (formatFilter === "graded" && !c.is_graded) return false;
        if (formatFilter === "raw" && c.is_graded) return false;
        if (!q) return true;
        const norm = (s: string) => s.toLowerCase().replace(/[\s\-_/.]+/g, "");
        const tokens = q.split(/\s+/).filter(Boolean);
        const rawFields = [
          c.name.toLowerCase(),
          c.set_name.toLowerCase(),
          c.card_number.toLowerCase(),
          (c.external_card_id || "").toLowerCase(),
          c.location_tag.toLowerCase(),
          c.cert_number.toLowerCase(),
          c.game.toLowerCase(),
        ];
        const compFields = rawFields.map(norm);
        return tokens.every((tok) => {
          const stripped = tok.replace(/[-_]+$/g, "") || tok;
          const comp = norm(tok);
          return (
            rawFields.some((f) => f.includes(tok) || f.includes(stripped)) ||
            (comp.length > 0 && compFields.some((f) => f.includes(comp)))
          );
        });
      })
      .sort((a, b) => {
        if (sortBy === "name") return a.name.localeCompare(b.name);
        if (sortBy === "roi") {
          return calcRoi(b.cost_basis, b.market_value) - calcRoi(a.cost_basis, a.market_value);
        }
        return b.market_value * b.quantity - a.market_value * a.quantity;
      });
  }, [cards, search, gameFilter, formatFilter, sortBy]);

  const summary = useMemo(() => {
    let units = 0;
    let market = 0;
    let cost = 0;
    for (const c of filtered) {
      units += c.quantity;
      market += c.market_value * c.quantity;
      cost += c.cost_basis * c.quantity;
    }
    return { units, market, cost, gain: market - cost };
  }, [filtered]);

  async function handleDelete(card: InventoryCard) {
    if (!window.confirm(`Remove "${card.name}" from your Inventory Vault?`)) return;
    await api.deleteCard(card.id);
    toast(`Removed ${card.name}`, "info");
    bumpData();
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">Inventory Vault</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5 tabular-nums">
            {summary.units} units · Market {formatMoney(summary.market, currency, usdToCadRate)} · Unrealized{" "}
            <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
              {formatMoney(summary.gain, currency, usdToCadRate, { signed: true })}
            </span>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              api.downloadCsv("inventory").catch((err: any) => toast(err?.message || "Could not export CSV", "error"));
            }}
            className="h-9 px-3 rounded-xl surface-card text-xs font-semibold flex items-center gap-1.5 hover:bg-black/[0.03] dark:hover:bg-white/[0.04]"
          >
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
          <button
            onClick={() => setQuickAddOpen(true)}
            className="h-9 px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" /> Add Card
          </button>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="surface-card rounded-2xl p-3 flex flex-col lg:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, card # (OP01-016, 199/165), set, cert #..."
            className="w-full h-10 pl-10 pr-4 rounded-xl bg-slate-100 dark:bg-white/[0.05] border border-black/[0.06] dark:border-white/[0.06] text-sm focus:outline-none focus:ring-2 focus:ring-blue-600/30"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl p-0.5 bg-slate-100 dark:bg-white/[0.05]">
            {["All", "Pokémon", "One Piece"].map((g) => (
              <button
                key={g}
                onClick={() => setGameFilter(g)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  gameFilter === g
                    ? "bg-white dark:bg-[#182230] text-slate-900 dark:text-white shadow-sm"
                    : "text-slate-500"
                }`}
              >
                {g}
              </button>
            ))}
          </div>

          <div className="inline-flex rounded-xl p-0.5 bg-slate-100 dark:bg-white/[0.05]">
            {(["all", "graded", "raw"] as const).map((f) => (
              <button
                key={f}
                onClick={() => setFormatFilter(f)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold capitalize transition ${
                  formatFilter === f
                    ? "bg-white dark:bg-[#182230] text-slate-900 dark:text-white shadow-sm"
                    : "text-slate-500"
                }`}
              >
                {f}
              </button>
            ))}
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            className="h-9 px-2.5 rounded-xl bg-slate-100 dark:bg-[#141C27] text-xs font-semibold border border-black/[0.06] dark:border-white/[0.06]"
          >
            <option value="value">Sort: Highest Value</option>
            <option value="roi">Sort: Highest ROI %</option>
            <option value="name">Sort: A–Z</option>
          </select>

          <div className="inline-flex rounded-xl p-0.5 bg-slate-100 dark:bg-white/[0.05] ml-auto">
            <button
              onClick={() => setView("grid")}
              className={`p-1.5 rounded-lg ${view === "grid" ? "bg-white dark:bg-[#182230] shadow-sm" : "text-slate-500"}`}
              title="Visual Grid"
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
            <button
              onClick={() => setView("table")}
              className={`p-1.5 rounded-lg ${view === "table" ? "bg-white dark:bg-[#182230] shadow-sm" : "text-slate-500"}`}
              title="Compact Table"
            >
              <List className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Visual Card Grid */}
      {view === "grid" ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filtered.map((card) => {
            const badge = getGradeBadgeStyle(card.grading_company, card.grade);
            const roi = calcRoi(card.cost_basis, card.market_value);
            return (
              <div
                key={card.id}
                className="group surface-card rounded-2xl p-3.5 flex flex-col justify-between hover:border-blue-600/35 transition"
              >
                <div>
                  <div className="relative">
                    <CardArtwork
                      name={card.name}
                      game={card.game}
                      setName={card.set_name}
                      cardNumber={card.card_number}
                      imageUrl={card.image_url}
                      gradingCompany={card.grading_company}
                      grade={card.grade}
                      certNumber={card.cert_number}
                    />
                    {card.quantity > 1 && (
                      <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded-md bg-black/75 backdrop-blur text-white text-[11px] font-bold font-mono">
                        ×{card.quantity}
                      </span>
                    )}
                  </div>

                  <div className="mt-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${badge.bg} ${badge.text} ${badge.border}`}>
                        {badge.label}
                      </span>
                      <span className="text-[11px] font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                        {formatPct(roi, true)} ROI
                      </span>
                    </div>

                    <h3 className="text-sm font-bold mt-2 line-clamp-1">{card.name}</h3>
                    <p className="text-xs text-slate-500 line-clamp-1">
                      {card.set_name} {card.card_number ? `· #${card.card_number}` : ""}
                    </p>

                    <div className="mt-3 grid grid-cols-3 gap-1.5 p-2 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-black/[0.05] dark:border-white/[0.05] text-center">
                      <div>
                        <div className="text-[10px] text-slate-500">Cost</div>
                        <div className="text-xs font-bold tabular-nums">
                          {formatMoney(card.cost_basis, currency, usdToCadRate)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-500">Market</div>
                        <div className="text-xs font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                          {formatMoney(card.market_value, currency, usdToCadRate)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-500">Ask</div>
                        <div className="text-xs font-bold tabular-nums">
                          {formatMoney(card.asking_price, currency, usdToCadRate)}
                        </div>
                      </div>
                    </div>

                    <div className="mt-2.5 flex items-center gap-1 text-[11px] text-slate-500 truncate">
                      <MapPin className="w-3 h-3 flex-shrink-0" />
                      <span className="truncate">{card.location_tag || "Unassigned"}</span>
                    </div>
                  </div>
                </div>

                <div className="mt-3 pt-3 border-t border-black/[0.06] dark:border-white/[0.06] flex items-center gap-1.5">
                  <button
                    onClick={() => setSellingCard(card)}
                    className="flex-1 h-9 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center justify-center gap-1 transition"
                  >
                    <DollarSign className="w-3.5 h-3.5 stroke-[2.5]" /> Mark Sold
                  </button>
                  <CompsPopover
                    name={card.name}
                    setName={card.set_name}
                    cardNumber={card.card_number}
                    gradingCompany={card.grading_company}
                    grade={card.grade}
                  />
                  <button
                    onClick={() => setEditingCard(card)}
                    className="h-9 w-9 rounded-xl bg-slate-100 dark:bg-white/[0.06] hover:bg-slate-200 dark:hover:bg-white/[0.1] flex items-center justify-center text-slate-600 dark:text-slate-300"
                    title="Edit card"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => handleDelete(card)}
                    className="h-9 w-9 rounded-xl bg-slate-100 dark:bg-white/[0.06] hover:bg-rose-500/15 hover:text-rose-500 flex items-center justify-center text-slate-500"
                    title="Delete card"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* Compact Table View */
        <div className="surface-card rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-black/[0.06] dark:border-white/[0.06] text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4 font-semibold">Card</th>
                  <th className="py-3 px-3 font-semibold">Grade</th>
                  <th className="py-3 px-3 font-semibold text-right">Qty</th>
                  <th className="py-3 px-3 font-semibold text-right">Cost</th>
                  <th className="py-3 px-3 font-semibold text-right">Market</th>
                  <th className="py-3 px-3 font-semibold text-right">Ask</th>
                  <th className="py-3 px-3 font-semibold text-right">ROI</th>
                  <th className="py-3 px-3 font-semibold">Location</th>
                  <th className="py-3 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.05] text-sm">
                {filtered.map((card) => {
                  const badge = getGradeBadgeStyle(card.grading_company, card.grade);
                  const roi = calcRoi(card.cost_basis, card.market_value);
                  return (
                    <tr key={card.id} className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02]">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <CardArtwork name={card.name} game={card.game} imageUrl={card.image_url} compact className="w-9 h-12" />
                          <div className="min-w-0">
                            <div className="font-semibold truncate max-w-[220px]">{card.name}</div>
                            <div className="text-xs text-slate-500 truncate max-w-[220px]">
                              {card.game} · {card.set_name}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${badge.bg} ${badge.text} ${badge.border}`}>
                          {badge.label}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-xs">{card.quantity}</td>
                      <td className="py-3 px-3 text-right tabular-nums text-xs">
                        {formatMoneyExact(card.cost_basis, currency, usdToCadRate)}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums text-xs font-bold text-emerald-600 dark:text-emerald-400">
                        {formatMoneyExact(card.market_value, currency, usdToCadRate)}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums text-xs font-semibold">
                        {formatMoneyExact(card.asking_price, currency, usdToCadRate)}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums text-xs font-bold text-emerald-600 dark:text-emerald-400">
                        {formatPct(roi, true)}
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-500">{card.location_tag}</td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          <CompsPopover
                            name={card.name}
                            setName={card.set_name}
                            cardNumber={card.card_number}
                            gradingCompany={card.grading_company}
                            grade={card.grade}
                            compact
                          />
                          <button
                            onClick={() => setSellingCard(card)}
                            className="px-2.5 py-1 rounded-lg bg-blue-600 text-white text-xs font-bold"
                          >
                            Sold
                          </button>
                          <button
                            onClick={() => setEditingCard(card)}
                            className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 text-slate-500"
                          >
                            <Pencil className="w-3.5 h-3.5" />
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
      )}

      <CardFormSheet open={editingCard !== null} onClose={() => setEditingCard(null)} editingCard={editingCard} />
      <MarkSoldSheet card={sellingCard} onClose={() => setSellingCard(null)} onSold={(sale) => setReceiptSale(sale)} />
      <ReceiptModal sale={receiptSale} onClose={() => setReceiptSale(null)} />
    </div>
  );
};
