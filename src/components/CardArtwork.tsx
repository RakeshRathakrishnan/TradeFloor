import React, { useState } from "react";
import { ShieldCheck, Sparkles } from "lucide-react";
import { apiBaseUrl } from "../lib/api";

interface CardArtworkProps {
  name: string;
  game: string;
  setName?: string;
  cardNumber?: string;
  imageUrl?: string;
  gradingCompany?: string;
  grade?: string;
  certNumber?: string;
  compact?: boolean;
  className?: string;
}

function proxiedSrc(url?: string): string | undefined {
  if (!url) return url;
  try {
    const u = new URL(url, window.location.origin);
    if (u.hostname === "en.onepiece-cardgame.com") {
      return `${apiBaseUrl()}/api/img?u=` + encodeURIComponent(u.toString());
    }
  } catch {
    // fall through
  }
  return url;
}

export const CardArtwork: React.FC<CardArtworkProps> = ({
  name,
  game,
  setName,
  cardNumber,
  imageUrl,
  gradingCompany = "Raw",
  grade,
  certNumber,
  compact = false,
  className = "",
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const isGraded = gradingCompany && gradingCompany !== "Raw" && Boolean(grade);
  const isOnePiece = game.toLowerCase().includes("one piece");

  const slabHeaderBg =
    gradingCompany === "PSA"
      ? "from-rose-600 to-rose-700 text-white"
      : gradingCompany === "BGS"
      ? "from-amber-500 to-yellow-600 text-slate-950"
      : gradingCompany === "CGC"
      ? "from-sky-500 to-blue-600 text-white"
      : "from-emerald-500 to-teal-600 text-slate-950";

  const fallbackGradient = isOnePiece
    ? "from-amber-950/90 via-rose-950/80 to-slate-950"
    : "from-emerald-950/90 via-cyan-950/80 to-slate-950";

  if (compact) {
    return (
      <div
        className={`relative overflow-hidden rounded-lg border border-black/10 dark:border-white/10 bg-slate-900 flex-shrink-0 ${className}`}
      >
        {imageUrl && !imgFailed ? (
          <img
            src={proxiedSrc(imageUrl)}
            alt={name}
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover"
            loading="lazy"
          />
        ) : (
          <div className={`w-full h-full bg-gradient-to-br ${fallbackGradient} flex flex-col items-center justify-center p-1 text-center`}>
            <Sparkles className="w-3.5 h-3.5 text-emerald-400/80 mb-0.5" />
            <span className="text-[8px] font-semibold uppercase tracking-wider text-white/80 line-clamp-2 leading-tight">
              {name}
            </span>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={`relative rounded-2xl overflow-hidden border border-slate-200/80 dark:border-white/10 bg-gradient-to-b from-slate-50 to-slate-100 dark:from-[#0A0E14] dark:to-[#0A0E14] flex flex-col ${className}`}
    >
      {isGraded && (
        <div className={`px-2.5 py-1.5 bg-gradient-to-r ${slabHeaderBg} flex items-center justify-between gap-1.5 text-[10px] font-bold tracking-wide`}>
          <span className="flex items-center gap-1 truncate">
            <ShieldCheck className="w-3 h-3 flex-shrink-0" />
            {gradingCompany} {grade}
          </span>
          {certNumber ? (
            <span className="font-mono text-[9px] opacity-85 truncate">#{certNumber}</span>
          ) : (
            <span className="uppercase text-[9px] opacity-85">CERTIFIED</span>
          )}
        </div>
      )}

      <div className="relative aspect-[5/7] w-full overflow-hidden bg-transparent flex items-center justify-center">
        {imageUrl && !imgFailed ? (
          <img
            src={proxiedSrc(imageUrl)}
            alt={name}
            onError={() => setImgFailed(true)}
            className="w-full h-full object-contain p-2 transition-transform duration-300 group-hover:scale-[1.03]"
            loading="lazy"
          />
        ) : (
          <div className={`w-full h-full bg-gradient-to-br ${fallbackGradient} p-3 flex flex-col justify-between relative`}>
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_25%_20%,rgba(16,217,165,0.22),transparent_55%)]" />
            <div className="relative flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-widest text-emerald-300/90">
                {game}
              </span>
              {cardNumber && (
                <span className="font-mono text-[10px] text-white/60">{cardNumber}</span>
              )}
            </div>
            <div className="relative my-auto py-2">
              <div className="w-9 h-9 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center mb-2.5">
                <Sparkles className="w-4 h-4 text-emerald-400" />
              </div>
              <p className="text-sm font-bold text-white leading-snug line-clamp-2">{name}</p>
              {setName && (
                <p className="text-[11px] text-slate-300/75 mt-1 line-clamp-1">{setName}</p>
              )}
            </div>
            <div className="relative flex items-center justify-between border-t border-white/10 pt-2 text-[10px] text-white/50">
              <span>{isGraded ? `${gradingCompany} Slab` : "Raw Single"}</span>
              <span>TradeFloor Vault</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
