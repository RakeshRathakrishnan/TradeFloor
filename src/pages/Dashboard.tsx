import React, { useEffect, useState } from "react";
import {
  TrendingUp,
  Handshake,
  Plus,
  Receipt,
  ArrowUpRight,
  Layers,
  ShieldCheck,
  Sparkles,
  CalendarRange,
} from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import { api } from "../lib/api";
import { useApp } from "../context/AppContext";
import {
  convertCadToDisplay,
  formatMoney,
  formatMoneyExact,
  formatPct,
  formatShortDate,
  getGradeBadgeStyle,
} from "../lib/format";
import type { DashboardData } from "../types";

export const Dashboard: React.FC = () => {
  const { user, currency, usdToCadRate, dataVersion, setActiveTab, setQuickAddOpen, theme, activeShow } = useApp();
  const [data, setData] = useState<DashboardData | null>(null);
  const [chartMode, setChartMode] = useState<"cumulative" | "daily">("cumulative");

  useEffect(() => {
    api.getDashboard().then(setData).catch(() => {});
  }, [dataVersion]);

  if (!data) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-20 rounded-2xl bg-black/5 dark:bg-white/[0.04]" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-28 rounded-2xl bg-black/5 dark:bg-white/[0.04]" />
          ))}
        </div>
        <div className="h-72 rounded-2xl bg-black/5 dark:bg-white/[0.04]" />
      </div>
    );
  }

  const { kpis, breakdown, chartSeries, recentActivity } = data;
  const chartData = chartSeries.map((pt) => ({
    label: pt.label,
    revenue: Number(
      convertCadToDisplay(
        chartMode === "cumulative" ? pt.cumulativeRevenue : pt.revenue,
        currency,
        usdToCadRate
      ).toFixed(2)
    ),
    profit: Number(
      convertCadToDisplay(
        chartMode === "cumulative" ? pt.cumulativeProfit : pt.profit,
        currency,
        usdToCadRate
      ).toFixed(2)
    ),
  }));

  const totalByGame = breakdown.byGame.reduce((acc, g) => acc + g.marketValue, 0) || 1;
  const totalGradedRaw = breakdown.gradedVsRaw.gradedValue + breakdown.gradedVsRaw.rawValue || 1;
  const gradedPct = Math.round((breakdown.gradedVsRaw.gradedValue / totalGradedRaw) * 100);

  return (
    <div className="space-y-6">
      {/* Executive Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-50 dark:bg-blue-500/15 border border-blue-600/15 text-blue-600 dark:text-blue-400 text-[11px] font-semibold">
              <span className="w-1.5 h-1.5 rounded-full bg-blue-600 animate-pulse" />
              Live Vendor Desk · {currency}
            </div>
            {activeShow && (
              <button
                onClick={() => setActiveTab("shows")}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/25 text-emerald-700 dark:text-emerald-400 text-[11px] font-semibold hover:brightness-95 transition"
              >
                <CalendarRange className="w-3 h-3" />
                {activeShow.name} · Net {formatMoney(activeShow.trueNetProfit, currency, usdToCadRate, { signed: true })}
              </button>
            )}
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            {user?.vendor_name || "Northline Cards & Slabs"}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            {kpis.totalUnits} cards across {kpis.uniqueListings} vault listings · Real-time portfolio &amp; show P&amp;L
          </p>
        </div>

        {/* Quick Actions */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setActiveTab("deal-desk")}
            className="h-10 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs sm:text-sm flex items-center gap-2 shadow-glow transition"
          >
            <Handshake className="w-4 h-4" />
            Open Deal Desk
          </button>
          <button
            onClick={() => setQuickAddOpen(true)}
            className="h-10 px-3.5 rounded-xl surface-card hover:bg-black/[0.03] dark:hover:bg-white/[0.04] text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition"
          >
            <Plus className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            Add Card
          </button>
          <button
            onClick={() => setActiveTab("sales")}
            className="h-10 px-3.5 rounded-xl surface-card hover:bg-black/[0.03] dark:hover:bg-white/[0.04] text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition"
          >
            <Receipt className="w-4 h-4 text-slate-400" />
            Log Sale
          </button>
        </div>
      </div>

      {/* 4 Executive KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="surface-card rounded-2xl p-4 sm:p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Portfolio Value</span>
            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 tabular-nums">
              {formatPct(kpis.portfolioRoiPct, true)}
            </span>
          </div>
          <div className="mt-3">
            <div className="text-2xl sm:text-[28px] font-extrabold tracking-tight tabular-nums">
              {formatMoney(kpis.portfolioMarketValue, currency, usdToCadRate)}
            </div>
            <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
              Cost basis {formatMoney(kpis.totalCostBasis, currency, usdToCadRate)}
            </div>
          </div>
        </div>

        <div className="surface-card rounded-2xl p-4 sm:p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Unrealized P&amp;L</span>
            <TrendingUp className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="mt-3">
            <div className="text-2xl sm:text-[28px] font-extrabold tracking-tight tabular-nums text-emerald-600 dark:text-emerald-400">
              {formatMoney(kpis.unrealizedPnl, currency, usdToCadRate, { signed: true })}
            </div>
            <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
              Ask value {formatMoney(kpis.totalAskingValue, currency, usdToCadRate)}
            </div>
          </div>
        </div>

        <div className="surface-card rounded-2xl p-4 sm:p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Realized Profit</span>
            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-500/12 text-amber-600 dark:text-amber-300 tabular-nums">
              {formatPct(kpis.avgMarginPct)} margin
            </span>
          </div>
          <div className="mt-3">
            <div className="text-2xl sm:text-[28px] font-extrabold tracking-tight tabular-nums">
              {formatMoney(kpis.realizedPnl, currency, usdToCadRate)}
            </div>
            <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
              After fees across {kpis.unitsSold} sold
            </div>
          </div>
        </div>

        <div className="surface-card rounded-2xl p-4 sm:p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">30-Day Gross Sales</span>
            <Sparkles className="w-4 h-4 text-sky-400" />
          </div>
          <div className="mt-3">
            <div className="text-2xl sm:text-[28px] font-extrabold tracking-tight tabular-nums">
              {formatMoney(kpis.totalGrossRevenue, currency, usdToCadRate)}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              Card Shows, eBay, Whatnot &amp; Local
            </div>
          </div>
        </div>
      </div>

      {/* Chart + Breakdown Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* 30-Day Performance Area Chart */}
        <div className="lg:col-span-8 surface-card rounded-2xl p-4 sm:p-5 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-sm sm:text-base font-bold">30-Day Revenue &amp; Net Profit</h2>
              <p className="text-xs text-slate-500">Track show velocity and realized margin over time</p>
            </div>
            <div className="inline-flex rounded-xl p-0.5 bg-slate-100 dark:bg-white/[0.05] border border-black/[0.06] dark:border-white/[0.06]">
              {(["cumulative", "daily"] as const).map((m) => (
                <button
                  key={m}
                  onClick={() => setChartMode(m)}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold capitalize transition ${
                    chartMode === m
                      ? "bg-white dark:bg-[#17202D] text-slate-900 dark:text-white shadow-sm"
                      : "text-slate-500"
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <div className="h-[250px] sm:h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563EB" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#2563EB" stopOpacity={0.0} />
                  </linearGradient>
                  <linearGradient id="profGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#059669" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#059669" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke={theme === "dark" ? "rgba(255,255,255,0.06)" : "#E2E8F0"}
                  vertical={false}
                />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: "#64748B" }}
                  axisLine={false}
                  tickLine={false}
                  interval={4}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: "#64748B" }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `$${v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v}`}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: theme === "dark" ? "#0E141D" : "#FFFFFF",
                    borderColor: theme === "dark" ? "rgba(255,255,255,0.1)" : "#E5E7EB",
                    boxShadow: "0 8px 24px rgba(15,23,42,0.08)",
                    borderRadius: "12px",
                    fontSize: "12px",
                  }}
                  formatter={(value: any, name: string) => [
                    `${currency === "USD" ? "US$" : "$"}${Number(value).toLocaleString()}`,
                    name === "revenue" ? "Gross Revenue" : "Net Profit",
                  ]}
                />
                <Area
                  type="monotone"
                  dataKey="revenue"
                  stroke="#2563EB"
                  strokeWidth={2.2}
                  fill="url(#revGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="profit"
                  stroke="#059669"
                  strokeWidth={2}
                  fill="url(#profGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Portfolio Breakdown Column */}
        <div className="lg:col-span-4 space-y-4">
          {/* By Game */}
          <div className="surface-card rounded-2xl p-4 sm:p-5">
            <div className="flex items-center justify-between mb-3.5">
              <h3 className="text-sm font-bold flex items-center gap-2">
                <Layers className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                Inventory by Game
              </h3>
              <button
                onClick={() => setActiveTab("vault")}
                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
              >
                Open Vault
              </button>
            </div>
            <div className="space-y-3">
              {breakdown.byGame.map((g, idx) => {
                const pct = Math.round((g.marketValue / totalByGame) * 100);
                const barColor =
                  idx === 0 ? "bg-blue-600" : idx === 1 ? "bg-sky-400" : "bg-amber-400";
                return (
                  <div key={g.game}>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-semibold">
                        {g.game} <span className="text-slate-500 font-normal">({g.units})</span>
                      </span>
                      <span className="font-bold tabular-nums">
                        {formatMoney(g.marketValue, currency, usdToCadRate)}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-200 dark:bg-white/[0.06] overflow-hidden">
                      <div className={`h-full rounded-full ${barColor}`} style={{ width: `${Math.max(6, pct)}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Graded vs Raw */}
          <div className="surface-card rounded-2xl p-4 sm:p-5">
            <h3 className="text-sm font-bold flex items-center gap-2 mb-3.5">
              <ShieldCheck className="w-4 h-4 text-amber-400" />
              Graded Slabs vs. Raw Singles
            </h3>
            <div className="h-2.5 rounded-full bg-slate-200 dark:bg-white/[0.06] overflow-hidden flex mb-3">
              <div className="bg-emerald-500 h-full" style={{ width: `${gradedPct}%` }} />
              <div className="bg-slate-400 dark:bg-slate-600 h-full" style={{ width: `${100 - gradedPct}%` }} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-black/[0.05] dark:border-white/[0.05]">
                <div className="text-[11px] text-slate-500 font-medium">Graded ({breakdown.gradedVsRaw.gradedUnits})</div>
                <div className="text-sm font-extrabold tabular-nums mt-0.5 text-emerald-600 dark:text-emerald-400">
                  {formatMoney(breakdown.gradedVsRaw.gradedValue, currency, usdToCadRate)}
                </div>
                <div className="text-[10px] text-slate-500">{gradedPct}% of value</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-black/[0.05] dark:border-white/[0.05]">
                <div className="text-[11px] text-slate-500 font-medium">Raw ({breakdown.gradedVsRaw.rawUnits})</div>
                <div className="text-sm font-extrabold tabular-nums mt-0.5">
                  {formatMoney(breakdown.gradedVsRaw.rawValue, currency, usdToCadRate)}
                </div>
                <div className="text-[10px] text-slate-500">{100 - gradedPct}% of value</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Recent Activity */}
      <div className="surface-card rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-black/[0.06] dark:border-white/[0.06] flex items-center justify-between">
          <div>
            <h3 className="text-sm sm:text-base font-bold">Recent Sales &amp; Table Deals</h3>
            <p className="text-xs text-slate-500">Latest closed transactions across shows and marketplaces</p>
          </div>
          <button
            onClick={() => setActiveTab("sales")}
            className="text-xs font-semibold text-blue-600 dark:text-blue-400 flex items-center gap-1 hover:underline"
          >
            View Ledger <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
        <div className="divide-y divide-black/[0.05] dark:divide-white/[0.05]">
          {recentActivity.map((act) => {
            const badge = getGradeBadgeStyle(act.gradingCompany, act.grade);
            return (
              <div
                key={act.id}
                className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-black/[0.02] dark:hover:bg-white/[0.02] transition"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold truncate">{act.cardName}</span>
                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${badge.bg} ${badge.text} ${badge.border} flex-shrink-0`}>
                      {badge.label}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5 truncate">
                    {act.channel}
                    {act.showEvent ? ` · ${act.showEvent}` : ""} · {formatShortDate(act.saleDate)}
                  </div>
                </div>
                <div className="text-right flex-shrink-0">
                  <div className="text-sm font-bold tabular-nums">
                    {formatMoneyExact(act.gross, currency, usdToCadRate)}
                  </div>
                  <div className="text-[11px] font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                    +{formatMoneyExact(act.netProfit, currency, usdToCadRate)} net
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
