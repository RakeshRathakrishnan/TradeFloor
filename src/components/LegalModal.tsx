import React from "react";
import { X } from "lucide-react";

interface LegalModalProps {
  doc: "privacy" | "terms" | null;
  onClose: () => void;
}

export const LegalModal: React.FC<LegalModalProps> = ({ doc, onClose }) => {
  if (!doc) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full sm:max-w-lg max-h-[82vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#0D131B] border border-black/10 dark:border-white/10 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-black/[0.07] dark:border-white/[0.08] flex items-center justify-between">
          <h3 className="text-base font-bold">
            {doc === "privacy" ? "Privacy Policy" : "Terms of Service"}
          </h3>
          <button onClick={onClose} className="p-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-slate-500">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto text-xs leading-relaxed text-slate-600 dark:text-slate-300 space-y-3">
          {doc === "privacy" ? (
            <>
              <p className="font-semibold text-slate-900 dark:text-white">Effective Date: December 2026</p>
              <p>
                TradeFloor (&ldquo;we&rdquo;, &ldquo;our&rdquo;) respects your privacy. We collect only the information
                necessary to provide your trading card inventory, Deal Desk, and sales ledger: your account email,
                vendor display name, and the inventory/sales records you enter.
              </p>
              <p>
                <strong>No Data Selling:</strong> We never sell, rent, or broker your vendor inventory, pricing, or
                customer records to third parties.
              </p>
              <p>
                <strong>Third-Party Card Pricing:</strong> When you search for a card, TradeFloor queries public trading
                card catalogs (Pokémon TCG API and OPTCG API) using only your search text.
              </p>
              <p>
                <strong>Export &amp; Deletion (App Store Guideline 5.1.1(v)):</strong> You may export your entire
                inventory and sales history to CSV at any time, or permanently delete your account and all stored
                records directly inside Settings &rarr; Danger Zone.
              </p>
            </>
          ) : (
            <>
              <p className="font-semibold text-slate-900 dark:text-white">TradeFloor Vendor OS — Terms of Service</p>
              <p>
                TradeFloor provides inventory tracking, trade valuation calculators, and sales bookkeeping tools for
                trading card vendors and collectors.
              </p>
              <p>
                <strong>Market Comps Disclaimer:</strong> Market prices fetched from third-party APIs are provided for
                informational convenience only. Vendors are solely responsible for verifying card authenticity, grading
                certificates, and final transaction amounts.
              </p>
              <p>
                <strong>Ownership:</strong> You retain 100% ownership of all inventory, cost basis, and sales records
                entered into TradeFloor.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
