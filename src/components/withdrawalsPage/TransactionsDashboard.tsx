"use client";

import { useState } from "react";
import ManualWithdrawalDashboard from "./ManualWithdrawalDashboard";
import AllTransactions from "./AllTransactions";
import PaymentActions from "./PaymentActions";
import { useAuth } from "@/hooks/useAuth";

export default function TransactionsDashboard() {
  const { user } = useAuth({ allowedRoles: ["admin", "super-admin"] });
  const [revision, setRevision] = useState(0);
  const [tab, setTab] = useState("all");
  return <main className="mx-auto w-full max-w-7xl min-w-0 p-4 sm:p-6 lg:p-8">
    <header className="mb-8 flex flex-wrap items-start justify-between gap-5"><div><h1 className="pb-2 text-3xl font-semibold tracking-tight text-gray-800">Transactions</h1><p className="text-sm text-slate-500">Review payments, harvest returns, referral rewards and withdrawals.</p></div><PaymentActions isSuperAdmin={user?.role === "super-admin"} onComplete={() => { setTab("all"); setRevision(value => value + 1); }} /></header>
    <div className="mb-6 grid w-full grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-1.5 shadow-sm" role="group" aria-label="Transaction views">
      {[["all", "All transactions"], ["withdrawals", "Withdrawals"]].map(([value, label]) => (
        <button
          key={value}
          type="button"
          aria-pressed={tab === value}
          onClick={() => setTab(value)}
          className={`min-h-12 min-w-0 cursor-pointer rounded-lg px-3 py-3 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:min-h-14 sm:px-6 sm:text-base ${tab === value ? "bg-primary text-white shadow-sm" : "text-slate-600 hover:bg-white hover:text-slate-900"}`}
        >
          {label}
        </button>
      ))}
    </div>
    {tab === "all" ? <AllTransactions key={revision} isSuperAdmin={user?.role === "super-admin"} /> : <ManualWithdrawalDashboard embedded />}
  </main>;
}
