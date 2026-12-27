"use client";

import Link from "next/link";
import { useState } from "react";
import { KeyRound, LogOut, MapPin, ShieldCheck, User as UserIcon } from "lucide-react";
import type { UserProfile } from "@/lib/types";

interface ProfileSummaryProps {
  user: UserProfile;
  onLoggedOut: () => void;
}

export function ProfileSummary({ user, onLoggedOut }: ProfileSummaryProps) {
  const [mcpToken, setMcpToken] = useState<string | null>(null);
  const [loadingToken, setLoadingToken] = useState(false);

  async function handleGenerateMcpToken() {
    setLoadingToken(true);
    try {
      const res = await fetch("/api/auth/mcp-token", { method: "POST" });
      const data = await res.json();
      if (res.ok && data.token) {
        setMcpToken(String(data.token));
      }
    } finally {
      setLoadingToken(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    onLoggedOut();
  }

  return (
    <header className="border-b border-stone-200 bg-white">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex items-center gap-3">
          <Link href="/" className="text-lg font-bold text-orange-600">
            Twiggy Genie
          </Link>
          <span className="hidden items-center gap-1 rounded-full bg-stone-100 px-2.5 py-1 text-xs font-medium text-stone-700 sm:inline-flex">
            <MapPin className="h-3 w-3 text-orange-600" />
            {user.city}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-800">
            <ShieldCheck className="h-3 w-3" />
            {user.diet}
          </span>
          {user.allergens.length > 0 && (
            <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800">
              No {user.allergens.join(", ")}
            </span>
          )}
          {user.default_budget !== null && (
            <span className="rounded-full bg-stone-100 px-2.5 py-1 text-xs font-medium text-stone-700">
              Budget ₹{user.default_budget}
            </span>
          )}
        </div>

        <nav className="flex items-center gap-2 text-xs">
          <button
            type="button"
            disabled={loadingToken}
            onClick={handleGenerateMcpToken}
            className="flex items-center gap-1 rounded-lg border border-stone-200 px-2.5 py-1.5 font-medium text-stone-700 hover:bg-stone-50"
          >
            <KeyRound className="h-3.5 w-3.5 text-orange-600" />
            {loadingToken ? "Generating..." : "MCP Token"}
          </button>
          <Link
            href="/orders"
            className="rounded-lg border border-stone-200 px-2.5 py-1.5 font-medium text-stone-700 hover:bg-stone-50"
          >
            Orders
          </Link>
          <Link
            href="/profile"
            className="flex items-center gap-1 rounded-lg border border-stone-200 px-2.5 py-1.5 font-medium text-stone-700 hover:bg-stone-50"
          >
            <UserIcon className="h-3.5 w-3.5" />
            Profile
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="flex items-center gap-1 rounded-lg border border-stone-200 px-2.5 py-1.5 font-medium text-stone-600 hover:bg-red-50 hover:text-red-700"
          >
            <LogOut className="h-3.5 w-3.5" />
            Logout
          </button>
        </nav>
      </div>

      {mcpToken && (
        <div className="border-t border-orange-200 bg-orange-50 px-4 py-2 text-xs text-stone-800">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
            <div>
              <strong>MCP Bearer Token</strong> (endpoint{" "}
              <code className="rounded bg-white px-1 py-0.5">/mcp</code>):{" "}
              <code className="select-all rounded bg-white px-1.5 py-0.5 font-mono">
                {mcpToken}
              </code>
            </div>
            <button
              type="button"
              onClick={() => setMcpToken(null)}
              className="text-stone-500 hover:text-stone-900"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
