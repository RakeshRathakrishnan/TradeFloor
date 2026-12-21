import React, { useState, useRef, useEffect } from "react";
import { ExternalLink, TrendingUp } from "lucide-react";

interface CompsProps {
  name: string;
  setName?: string;
  cardNumber?: string;
  gradingCompany?: string;
  grade?: string;
  mode?: "popover" | "bar";
  compact?: boolean;
}

export function buildCompLinks(props: {
  name: string;
  setName?: string;
  cardNumber?: string;
  gradingCompany?: string;
  grade?: string;
}) {
  const isGraded = props.gradingCompany && props.gradingCompany !== "Raw" && props.grade;
  const cleanName = (props.name || "").replace(/\([^)]*\)/g, "").trim();
  const baseParts = [cleanName, props.cardNumber || "", isGraded ? `${props.gradingCompany} ${props.grade}` : ""]
    .filter(Boolean)
    .join(" ")
    .trim();

  const fullQuery = encodeURIComponent(baseParts || props.name);
  const tcgQuery = encodeURIComponent([cleanName, props.setName || "", props.cardNumber || ""].filter(Boolean).join(" ").trim());

  return [
    {
      label: "eBay Sold",
      short: "eBay",
      url: `https://www.ebay.com/sch/i.html?_nkw=${fullQuery}&LH_Sold=1&LH_Complete=1&_sop=13`,
      tone: "text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-500/15 border-blue-200/80 dark:border-blue-500/25",
    },
    {
      label: "130point",
      short: "130pt",
      url: `https://130point.com/sales/?search=${fullQuery}`,
      tone: "text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200/80 dark:border-emerald-500/25",
    },
    {
      label: "TCGplayer",
      short: "TCG",
      url: `https://www.tcgplayer.com/search/all/product?q=${tcgQuery}&view=grid`,
      tone: "text-indigo-700 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-500/15 border-indigo-200/80 dark:border-indigo-500/25",
    },
    {
      label: "PriceCharting",
      short: "PC",
      url: `https://www.pricecharting.com/search-products?q=${fullQuery}&type=prices`,
      tone: "text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/15 border-amber-200/80 dark:border-amber-500/25",
    },
  ];
}

export const CompsPopover: React.FC<CompsProps> = ({
  name,
  setName,
  cardNumber,
  gradingCompany,
  grade,
  mode = "popover",
  compact = false,
}) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const links = buildCompLinks({ name, setName, cardNumber, gradingCompany, grade });

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [open]);

  if (mode === "bar") {
    return (
      <div className="space-y-1.5">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
          <TrendingUp className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
          One-Tap Live Comps
        </div>
        <div className="flex flex-wrap gap-1.5">
          {links.map((l) => (
            <a
              key={l.label}
              href={l.url}
              target="_blank"
              rel="noopener noreferrer"
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition hover:brightness-95 ${l.tone}`}
            >
              {l.label}
              <ExternalLink className="w-3 h-3 opacity-75" />
            </a>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div ref={ref} className="relative inline-flex">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`inline-flex items-center justify-center gap-1 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.06] hover:bg-blue-50 dark:hover:bg-blue-500/15 hover:text-blue-600 dark:hover:text-blue-400 hover:border-blue-200 dark:hover:border-blue-500/30 text-slate-600 dark:text-slate-300 font-semibold transition ${
          compact ? "h-7 px-2 text-[11px]" : "h-9 px-2.5 text-xs"
        }`}
        title="Verify live market comps"
      >
        <TrendingUp className={compact ? "w-3 h-3" : "w-3.5 h-3.5"} />
        <span>Comps</span>
      </button>

      {open && (
        <div className="absolute right-0 bottom-full mb-1.5 z-40 w-48 p-2 rounded-xl bg-white dark:bg-[#111824] border border-slate-200 dark:border-white/10 shadow-xl space-y-1">
          <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Live Market Comps
          </div>
          {links.map((l) => (
            <a
              key={l.label}
              href={l.url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setOpen(false)}
              className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-blue-500/15 hover:text-blue-600 dark:hover:text-blue-400 transition"
            >
              <span>{l.label}</span>
              <ExternalLink className="w-3 h-3 opacity-60" />
            </a>
          ))}
        </div>
      )}
    </div>
  );
};
