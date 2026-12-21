import React, { useEffect, useState } from "react";
import { Search, X, Sparkles, Loader2 } from "lucide-react";
import { api } from "../lib/api";
import { useApp } from "../context/AppContext";
import { formatMoneyExact } from "../lib/format";
import { CardArtwork } from "./CardArtwork";
import type { CardLookupItem } from "../types";

interface CardLookupModalProps {
  open: boolean;
  onClose: () => void;
  onSelect: (item: CardLookupItem, marketValueCad: number) => void;
  title?: string;
}

export const CardLookupModal: React.FC<CardLookupModalProps> = ({
  open,
  onClose,
  onSelect,
  title = "Live Card Lookup",
}) => {
  const { currency, usdToCadRate } = useApp();
  const [game, setGame] = useState<"pokemon" | "onepiece">("pokemon");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<CardLookupItem[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    let active = true;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await api.lookupCards(game, query);
        if (active) setResults(res.results);
      } catch {
        if (active) setResults([]);
      } finally {
        if (active) setLoading(false);
      }
    }, query ? 280 : 0);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [open, game, query]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full sm:max-w-2xl max-h-[88vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#0D131B] border border-black/10 dark:border-white/10 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-black/[0.07] dark:border-white/[0.08] flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold">{title}</h3>
            <p className="text-xs text-slate-500">Live Pokémon TCG &amp; One Piece market comps</p>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-slate-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 border-b border-black/[0.06] dark:border-white/[0.06]">
          <div className="flex gap-2">
            {(["pokemon", "onepiece"] as const).map((g) => (
              <button
                key={g}
                onClick={() => setGame(g)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition ${
                  game === g
                    ? "bg-blue-600 text-white"
                    : "bg-slate-100 dark:bg-white/[0.06] text-slate-600 dark:text-slate-300"
                }`}
              >
                {g === "pokemon" ? "Pokémon TCG" : "One Piece TCG"}
              </button>
            ))}
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                game === "pokemon"
                  ? "Search Umbreon, Charizard, Pikachu, 215/203..."
                  : "Search Luffy, Zoro, Shanks, OP05-119..."
              }
              autoFocus
              className="w-full h-11 pl-10 pr-10 rounded-xl bg-slate-100 dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.08] text-sm focus:outline-none focus:ring-2 focus:ring-blue-600/30"
            />
            {loading && (
              <Loader2 className="w-4 h-4 text-blue-600 animate-spin absolute right-3.5 top-1/2 -translate-y-1/2" />
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {results.length === 0 && !loading ? (
            <div className="py-12 text-center text-sm text-slate-500">
              No matching cards found. Try another name or card number.
            </div>
          ) : (
            results.map((item) => {
              const marketCad = Number((item.marketPriceUsd * usdToCadRate).toFixed(2));
              return (
                <button
                  key={`${item.game}-${item.externalId}-${item.name}`}
                  onClick={() => {
                    onSelect(item, marketCad);
                    onClose();
                  }}
                  className="w-full flex items-center gap-3 p-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-white/[0.05] border border-transparent hover:border-blue-600/30 transition text-left"
                >
                  <CardArtwork
                    name={item.name}
                    game={item.game}
                    imageUrl={item.imageUrl}
                    compact
                    className="w-11 h-15"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold truncate">{item.name}</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 font-semibold flex-shrink-0">
                        {item.source === "live" ? "Live API" : "Comp"}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 truncate mt-0.5">
                      {item.setName} · #{item.cardNumber} · {item.rarity}
                    </div>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <div className="text-sm font-bold tabular-nums text-blue-600 dark:text-blue-400">
                      {formatMoneyExact(marketCad, currency, usdToCadRate)}
                    </div>
                    <div className="text-[10px] text-slate-500 flex items-center justify-end gap-1">
                      <Sparkles className="w-2.5 h-2.5" /> Select
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
