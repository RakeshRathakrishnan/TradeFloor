export function convertCadToDisplay(
  cadAmount: number,
  currency: "CAD" | "USD",
  usdToCadRate = 1.38
): number {
  const safe = Number(cadAmount || 0);
  if (currency === "USD") {
    return safe / (Number(usdToCadRate) || 1.38);
  }
  return safe;
}

export function convertDisplayToCad(
  displayAmount: number,
  currency: "CAD" | "USD",
  usdToCadRate = 1.38
): number {
  const safe = Number(displayAmount || 0);
  if (currency === "USD") {
    return safe * (Number(usdToCadRate) || 1.38);
  }
  return safe;
}

export function formatMoney(
  cadAmount: number,
  currency: "CAD" | "USD" = "CAD",
  usdToCadRate = 1.38,
  opts?: { compact?: boolean; signed?: boolean }
): string {
  const val = convertCadToDisplay(cadAmount, currency, usdToCadRate);
  const abs = Math.abs(val);
  const prefix = opts?.signed ? (val > 0 ? "+" : val < 0 ? "-" : "") : val < 0 ? "-" : "";
  const symbol = currency === "USD" ? "US$" : "$";

  if (opts?.compact && abs >= 1000) {
    return `${prefix}${symbol}${(abs / 1000).toFixed(abs >= 10000 ? 1 : 2)}k`;
  }

  const formatted = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: abs >= 1000 ? 0 : 2,
    maximumFractionDigits: abs >= 1000 ? 0 : 2,
  }).format(abs);

  return `${prefix}${symbol}${formatted}`;
}

export function formatMoneyExact(
  cadAmount: number,
  currency: "CAD" | "USD" = "CAD",
  usdToCadRate = 1.38
): string {
  const val = convertCadToDisplay(cadAmount, currency, usdToCadRate);
  const abs = Math.abs(val);
  const sign = val < 0 ? "-" : "";
  const symbol = currency === "USD" ? "US$" : "$";
  const formatted = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(abs);
  return `${sign}${symbol}${formatted}`;
}

export function formatPct(value: number, signed = false): string {
  const num = Number(value || 0);
  const sign = signed && num > 0 ? "+" : "";
  return `${sign}${num.toFixed(1)}%`;
}

export function calcRoi(costBasis: number, value: number): number {
  if (!costBasis || costBasis <= 0) return 0;
  return ((value - costBasis) / costBasis) * 100;
}

export function formatShortDate(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function getGradeBadgeStyle(company: string, grade?: string): {
  bg: string;
  text: string;
  border: string;
  label: string;
} {
  const comp = (company || "Raw").toUpperCase();
  if (comp === "RAW" || !grade) {
    return {
      bg: "bg-slate-500/15",
      text: "text-slate-600 dark:text-slate-300",
      border: "border-slate-500/25",
      label: "RAW",
    };
  }
  if (comp === "PSA") {
    return {
      bg: "bg-rose-500/15",
      text: "text-rose-600 dark:text-rose-300",
      border: "border-rose-500/30",
      label: `PSA ${grade}`,
    };
  }
  if (comp === "BGS") {
    return {
      bg: "bg-amber-500/15",
      text: "text-amber-700 dark:text-amber-300",
      border: "border-amber-500/35",
      label: `BGS ${grade}`,
    };
  }
  if (comp === "CGC") {
    return {
      bg: "bg-sky-500/15",
      text: "text-sky-700 dark:text-sky-300",
      border: "border-sky-500/30",
      label: `CGC ${grade}`,
    };
  }
  return {
    bg: "bg-emerald-500/15",
    text: "text-emerald-700 dark:text-emerald-300",
    border: "border-emerald-500/30",
    label: `${comp} ${grade}`,
  };
}
