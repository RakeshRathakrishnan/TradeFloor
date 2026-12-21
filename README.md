# TradeFloor — Trading Card Vendor OS

**Track. Trade. Profit.** A flagship full-stack trading card vendor platform built with React 18, TypeScript, Tailwind CSS, Recharts, Express, SQLite (`node:sqlite`), and Capacitor for iOS App Store distribution.

## Quick Start (One Command)
```bash
npm install && npm run build && npm start
```
Then open **http://localhost:3001**.

## Development Mode (Hot Reload)
```bash
npm run dev
```

## Key Features
- **Executive Dashboard**: Portfolio Market Value, Cost Basis, Unrealized & Realized P&L, interactive 30-day revenue/profit area chart, Game & Graded/Raw breakdowns.
- **Deal Desk (Show Mode)**: Live card-show table calculator with Pokémon & One Piece lookup, adjustable Cash Buy % & Trade-In %, live cash payout / balance due, projected profit & margin, and one-tap atomic **Close Deal**.
- **Inventory Vault**: Visual Slab/Card Grid + Compact Table view, PSA/BGS/CGC/SGC grade pills, ROI badges, multi-filtering, one-tap **Mark Sold**, and CSV export.
- **Sales & Show Ledger**: Channel filters (Card Show, eBay, Whatnot, Local, Instagram), platform fee tracking, net profit/ROI, and shareable **Deal Receipts**.
- **App Store Ready**: Capacitor iOS config (`com.tradefloor.app`), safe-area bottom tab navigation, Privacy/Terms modals, and Guideline 5.1.1(v) Account Deletion.
