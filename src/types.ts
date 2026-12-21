export type PaymentMethod = "Cash" | "e-Transfer" | "Card" | "PayPal" | "Trade";

export interface UserProfile {
  id: number;
  email: string;
  username: string;
  vendor_name: string;
  currency: "CAD" | "USD";
  usd_to_cad_rate: number;
  default_cash_pct: number;
  default_trade_pct: number;
  default_fee_pct: number;
  theme: "dark" | "light";
  is_demo: number;
  created_at: string;
}

export interface InventoryCard {
  id: number;
  user_id: number;
  name: string;
  game: string;
  set_name: string;
  card_number: string;
  rarity: string;
  condition: "NM" | "LP" | "MP" | "HP" | "DMG" | string;
  is_graded: number;
  grading_company: "Raw" | "PSA" | "BGS" | "CGC" | "SGC" | "TAG" | string;
  grade: string;
  cert_number: string;
  quantity: number;
  cost_basis: number;
  market_value: number;
  asking_price: number;
  location_tag: string;
  image_url: string;
  external_card_id: string;
  purchase_source: string;
  notes: string;
  is_favorite: number;
  created_at: string;
  updated_at: string;
}

export interface SaleRecord {
  id: number;
  user_id: number;
  card_id: number | null;
  card_name: string;
  game: string;
  set_name: string;
  card_number: string;
  grading_company: string;
  grade: string;
  quantity_sold: number;
  cost_basis_per_card: number;
  gross_price_per_card: number;
  fees: number;
  channel: "Card Show" | "eBay" | "Whatnot" | "Local" | "Instagram" | string;
  show_event: string;
  payment_method?: PaymentMethod | string;
  show_session_id?: number | null;
  buyer_name: string;
  deal_type: string;
  receipt_code: string;
  sale_date: string;
  notes: string;
  created_at: string;
}

export interface ShowExpense {
  id: number;
  show_id: number;
  user_id: number;
  category: "Table" | "Travel" | "Hotel" | "Supplies" | "Food" | "Other" | string;
  description: string;
  amount: number;
  created_at: string;
}

export interface ShowSession {
  id: number;
  user_id: number;
  name: string;
  location: string;
  start_date: string;
  end_date: string;
  table_fee: number;
  status: "active" | "completed" | "upcoming" | string;
  is_active: number;
  notes: string;
  created_at: string;
  expenses: ShowExpense[];
  extraExpenses: number;
  totalExpenses: number;
  grossSales: number;
  grossProfit: number;
  trueNetProfit: number;
  breakEvenPct: number;
  dealsCount: number;
  paymentSplits: Record<string, number>;
}

export interface QueuedMutation {
  id: string;
  type: "deal-desk-close" | "sell-card";
  label: string;
  createdAt: string;
  payload: any;
  cardId?: number;
}

export interface DashboardData {
  kpis: {
    totalUnits: number;
    uniqueListings: number;
    portfolioMarketValue: number;
    totalCostBasis: number;
    totalAskingValue: number;
    unrealizedPnl: number;
    portfolioRoiPct: number;
    totalGrossRevenue: number;
    realizedPnl: number;
    avgMarginPct: number;
    unitsSold: number;
  };
  breakdown: {
    byGame: { game: string; units: number; marketValue: number }[];
    gradedVsRaw: {
      gradedUnits: number;
      rawUnits: number;
      gradedValue: number;
      rawValue: number;
    };
  };
  chartSeries: {
    date: string;
    label: string;
    revenue: number;
    profit: number;
    cumulativeRevenue: number;
    cumulativeProfit: number;
  }[];
  recentActivity: {
    id: number;
    cardName: string;
    game: string;
    gradingCompany: string;
    grade: string;
    channel: string;
    showEvent: string;
    gross: number;
    netProfit: number;
    saleDate: string;
    receiptCode: string;
  }[];
}

export interface CardLookupItem {
  externalId: string;
  name: string;
  game: "Pokémon" | "One Piece";
  setName: string;
  cardNumber: string;
  rarity: string;
  marketPriceUsd: number;
  imageUrl: string;
  source: "live" | "catalog";
}

export type NavTab = "dashboard" | "deal-desk" | "vault" | "shows" | "sales" | "settings";
