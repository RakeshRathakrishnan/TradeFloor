import React, { useEffect, useState } from "react";
import { X, Search } from "lucide-react";
import { api } from "../lib/api";
import { useApp } from "../context/AppContext";
import { convertCadToDisplay, convertDisplayToCad } from "../lib/format";
import { CardLookupModal } from "./CardLookupModal";
import { CompsPopover } from "./CompsPopover";
import type { InventoryCard } from "../types";

interface CardFormSheetProps {
  open: boolean;
  onClose: () => void;
  editingCard?: InventoryCard | null;
}

export const CardFormSheet: React.FC<CardFormSheetProps> = ({ open, onClose, editingCard }) => {
  const { currency, usdToCadRate, bumpData, toast } = useApp();
  const [lookupOpen, setLookupOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    name: "",
    game: "Pokémon",
    set_name: "",
    card_number: "",
    rarity: "Secret Rare",
    condition: "NM",
    is_graded: false,
    grading_company: "PSA",
    grade: "10",
    cert_number: "",
    quantity: 1,
    cost_basis: "",
    market_value: "",
    asking_price: "",
    location_tag: "Display Case A",
    image_url: "",
    purchase_source: "Card Show",
    notes: "",
  });

  useEffect(() => {
    if (!open) return;
    if (editingCard) {
      setForm({
        name: editingCard.name,
        game: editingCard.game,
        set_name: editingCard.set_name,
        card_number: editingCard.card_number,
        rarity: editingCard.rarity,
        condition: editingCard.condition,
        is_graded: Boolean(editingCard.is_graded),
        grading_company: editingCard.grading_company === "Raw" ? "PSA" : editingCard.grading_company,
        grade: editingCard.grade || "10",
        cert_number: editingCard.cert_number || "",
        quantity: editingCard.quantity,
        cost_basis: convertCadToDisplay(editingCard.cost_basis, currency, usdToCadRate).toFixed(2),
        market_value: convertCadToDisplay(editingCard.market_value, currency, usdToCadRate).toFixed(2),
        asking_price: convertCadToDisplay(editingCard.asking_price, currency, usdToCadRate).toFixed(2),
        location_tag: editingCard.location_tag || "Display Case A",
        image_url: editingCard.image_url || "",
        purchase_source: editingCard.purchase_source || "Card Show",
        notes: editingCard.notes || "",
      });
    } else {
      setForm({
        name: "",
        game: "Pokémon",
        set_name: "",
        card_number: "",
        rarity: "Secret Rare",
        condition: "NM",
        is_graded: false,
        grading_company: "PSA",
        grade: "10",
        cert_number: "",
        quantity: 1,
        cost_basis: "",
        market_value: "",
        asking_price: "",
        location_tag: "Display Case A",
        image_url: "",
        purchase_source: "Card Show",
        notes: "",
      });
    }
  }, [open, editingCard, currency, usdToCadRate]);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) return;
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        game: form.game,
        set_name: form.set_name.trim(),
        card_number: form.card_number.trim(),
        rarity: form.rarity,
        condition: form.condition,
        is_graded: form.is_graded ? 1 : 0,
        grading_company: form.is_graded ? form.grading_company : "Raw",
        grade: form.is_graded ? form.grade : "",
        cert_number: form.is_graded ? form.cert_number.trim() : "",
        quantity: Math.max(1, Number(form.quantity || 1)),
        cost_basis: convertDisplayToCad(Number(form.cost_basis || 0), currency, usdToCadRate),
        market_value: convertDisplayToCad(Number(form.market_value || 0), currency, usdToCadRate),
        asking_price: convertDisplayToCad(
          Number(form.asking_price || form.market_value || 0),
          currency,
          usdToCadRate
        ),
        location_tag: form.location_tag.trim(),
        image_url: form.image_url.trim(),
        purchase_source: form.purchase_source.trim(),
        notes: form.notes.trim(),
      };

      if (editingCard) {
        await api.updateCard(editingCard.id, payload);
        toast(`Updated ${form.name}`);
      } else {
        await api.createCard(payload);
        toast(`Added ${form.name} to Vault`);
      }
      bumpData();
      onClose();
    } catch (err: any) {
      toast(err.message || "Could not save card", "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div className="fixed inset-0 z-40 flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-sm p-0 sm:p-4">
        <div className="w-full sm:max-w-xl max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#0D131B] border border-black/10 dark:border-white/10 shadow-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-black/[0.07] dark:border-white/[0.08] flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold">{editingCard ? "Edit Inventory Card" : "Add Card to Vault"}</h3>
              <p className="text-xs text-slate-500">Prices entered in {currency}</p>
            </div>
            <button onClick={onClose} className="p-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-slate-500">
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
            {!editingCard && (
              <button
                type="button"
                onClick={() => setLookupOpen(true)}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-blue-50 dark:bg-blue-500/15 hover:bg-blue-100 dark:hover:bg-blue-500/25 text-blue-600 dark:text-blue-400 border border-blue-600/20 text-xs font-semibold transition"
              >
                <Search className="w-3.5 h-3.5" />
                Auto-Fill from Live Pokémon / One Piece Lookup
              </button>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-500 mb-1">Card Name *</label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g., Umbreon VMAX (Alt Art)"
                  className="w-full h-10 px-3 rounded-xl bg-slate-100 dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.08] text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Game</label>
                <select
                  value={form.game}
                  onChange={(e) => setForm({ ...form, game: e.target.value })}
                  className="w-full h-10 px-3 rounded-xl bg-slate-100 dark:bg-[#141C27] border border-black/[0.08] dark:border-white/[0.08] text-sm"
                >
                  <option value="Pokémon">Pokémon</option>
                  <option value="One Piece">One Piece</option>
                  <option value="Sports">Sports</option>
                  <option value="Yu-Gi-Oh!">Yu-Gi-Oh!</option>
                  <option value="Magic: The Gathering">Magic: The Gathering</option>
                  <option value="Lorcana">Lorcana</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Set Name</label>
                <input
                  value={form.set_name}
                  onChange={(e) => setForm({ ...form, set_name: e.target.value })}
                  placeholder="Evolving Skies"
                  className="w-full h-10 px-3 rounded-xl bg-slate-100 dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.08] text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Card #</label>
                <input
                  value={form.card_number}
                  onChange={(e) => setForm({ ...form, card_number: e.target.value })}
                  placeholder="215/203"
                  className="w-full h-10 px-3 rounded-xl bg-slate-100 dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.08] text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Condition</label>
                <select
                  value={form.condition}
                  onChange={(e) => setForm({ ...form, condition: e.target.value })}
                  className="w-full h-10 px-3 rounded-xl bg-slate-100 dark:bg-[#141C27] border border-black/[0.08] dark:border-white/[0.08] text-sm"
                >
                  <option value="NM">NM — Near Mint</option>
                  <option value="LP">LP — Lightly Played</option>
                  <option value="MP">MP — Moderately Played</option>
                  <option value="HP">HP — Heavily Played</option>
                  <option value="DMG">DMG — Damaged</option>
                </select>
              </div>
            </div>

            {/* Graded vs Raw Toggle */}
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-black/[0.06] dark:border-white/[0.06] space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">Slab / Graded Card</span>
                <div className="inline-flex rounded-lg p-0.5 bg-slate-200 dark:bg-white/[0.08]">
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, is_graded: false })}
                    className={`px-3 py-1 rounded-md text-xs font-semibold transition ${
                      !form.is_graded ? "bg-white dark:bg-[#1A2433] shadow-sm" : "text-slate-500"
                    }`}
                  >
                    Raw
                  </button>
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, is_graded: true })}
                    className={`px-3 py-1 rounded-md text-xs font-semibold transition ${
                      form.is_graded ? "bg-blue-600 text-white shadow-sm" : "text-slate-500"
                    }`}
                  >
                    Graded Slab
                  </button>
                </div>
              </div>

              {form.is_graded && (
                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">Grader</label>
                    <select
                      value={form.grading_company}
                      onChange={(e) => setForm({ ...form, grading_company: e.target.value })}
                      className="w-full h-9 px-2.5 rounded-lg bg-white dark:bg-[#141C27] border border-black/[0.08] dark:border-white/[0.08] text-xs"
                    >
                      <option value="PSA">PSA</option>
                      <option value="BGS">BGS</option>
                      <option value="CGC">CGC</option>
                      <option value="SGC">SGC</option>
                      <option value="TAG">TAG</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">Grade</label>
                    <input
                      value={form.grade}
                      onChange={(e) => setForm({ ...form, grade: e.target.value })}
                      placeholder="10"
                      className="w-full h-9 px-2.5 rounded-lg bg-white dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.08] text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">Cert #</label>
                    <input
                      value={form.cert_number}
                      onChange={(e) => setForm({ ...form, cert_number: e.target.value })}
                      placeholder="91482034"
                      className="w-full h-9 px-2.5 rounded-lg bg-white dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.08] text-xs font-mono"
                    />
                  </div>
                </div>
              )}
            </div>

            {form.name.trim() && (
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/[0.06]">
                <CompsPopover
                  name={form.name}
                  setName={form.set_name}
                  cardNumber={form.card_number}
                  gradingCompany={form.is_graded ? form.grading_company : "Raw"}
                  grade={form.is_graded ? form.grade : ""}
                  mode="bar"
                />
              </div>
            )}

            {/* Pricing & Qty */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Cost ({currency})</label>
                <input
                  type="number"
                  step="0.01"
                  value={form.cost_basis}
                  onChange={(e) => setForm({ ...form, cost_basis: e.target.value })}
                  placeholder="0.00"
                  className="w-full h-10 px-3 rounded-xl bg-slate-100 dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.08] text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Market ({currency})</label>
                <input
                  type="number"
                  step="0.01"
                  value={form.market_value}
                  onChange={(e) => setForm({ ...form, market_value: e.target.value })}
                  placeholder="0.00"
                  className="w-full h-10 px-3 rounded-xl bg-slate-100 dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.08] text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Ask ({currency})</label>
                <input
                  type="number"
                  step="0.01"
                  value={form.asking_price}
                  onChange={(e) => setForm({ ...form, asking_price: e.target.value })}
                  placeholder="0.00"
                  className="w-full h-10 px-3 rounded-xl bg-slate-100 dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.08] text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Qty</label>
                <input
                  type="number"
                  min={1}
                  value={form.quantity}
                  onChange={(e) => setForm({ ...form, quantity: Number(e.target.value) })}
                  className="w-full h-10 px-3 rounded-xl bg-slate-100 dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.08] text-sm tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Case / Binder Tag</label>
                <input
                  value={form.location_tag}
                  onChange={(e) => setForm({ ...form, location_tag: e.target.value })}
                  placeholder="Grail Case A"
                  className="w-full h-10 px-3 rounded-xl bg-slate-100 dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.08] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Source</label>
                <input
                  value={form.purchase_source}
                  onChange={(e) => setForm({ ...form, purchase_source: e.target.value })}
                  placeholder="Ottawa Card Expo"
                  className="w-full h-10 px-3 rounded-xl bg-slate-100 dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.08] text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">Notes</label>
              <textarea
                rows={2}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="Subgrades, centering notes, hold firm price..."
                className="w-full p-3 rounded-xl bg-slate-100 dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.08] text-sm"
              />
            </div>

            <div className="flex gap-2.5 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 h-11 rounded-xl border border-black/10 dark:border-white/10 text-sm font-semibold hover:bg-black/5 dark:hover:bg-white/5"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex-1 h-11 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm transition disabled:opacity-50"
              >
                {saving ? "Saving..." : editingCard ? "Save Changes" : "Add to Vault"}
              </button>
            </div>
          </form>
        </div>
      </div>

      <CardLookupModal
        open={lookupOpen}
        onClose={() => setLookupOpen(false)}
        onSelect={(item, marketCad) => {
          const displayMkt = convertCadToDisplay(marketCad, currency, usdToCadRate);
          setForm((prev) => ({
            ...prev,
            name: item.name,
            game: item.game,
            set_name: item.setName,
            card_number: item.cardNumber,
            rarity: item.rarity,
            image_url: item.imageUrl,
            market_value: displayMkt.toFixed(2),
            asking_price: (displayMkt * 1.05).toFixed(2),
            cost_basis: (displayMkt * 0.7).toFixed(2),
          }));
        }}
      />
    </>
  );
};
