"use client";

import { useState, type FormEvent } from "react";
import { X } from "lucide-react";
import { CITIES, DIETS, type City, type Diet, type UserProfile } from "@/lib/types";

interface PreferencesModalProps {
  user: UserProfile;
  open: boolean;
  onClose: () => void;
  onSaved: (updated: UserProfile) => void;
}

export function PreferencesModal({
  user,
  open,
  onClose,
  onSaved,
}: PreferencesModalProps) {
  const [city, setCity] = useState<City>(user.city);
  const [address, setAddress] = useState(user.address);
  const [diet, setDiet] = useState<Diet>(user.diet);
  const [allergensText, setAllergensText] = useState(user.allergens.join(", "));
  const [budget, setBudget] = useState(
    user.default_budget !== null ? String(user.default_budget) : ""
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);

    try {
      const allergens = allergensText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const parsedBudget = budget.trim() ? Number(budget) : null;

      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          city,
          address: address.trim(),
          diet,
          allergens,
          default_budget: parsedBudget,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message ?? "Failed updating preferences");
        return;
      }
      onSaved(data.profile as UserProfile);
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[1px]">
      <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-lg font-bold text-stone-900">
              Delivery preferences
            </h2>
            <p className="mt-0.5 text-xs text-stone-500">
              Saved on the server and enforced across Genie, Explore, and MCP.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5 text-sm">
          <div>
            <label className="mb-1 block text-xs font-semibold text-stone-700">
              City
            </label>
            <select
              value={city}
              onChange={(e) => setCity(e.target.value as City)}
              className="w-full rounded-xl border border-stone-300 px-3 py-2 outline-none focus:border-orange-500"
            >
              {CITIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-stone-700">
              Delivery address
            </label>
            <input
              required
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full rounded-xl border border-stone-300 px-3 py-2 outline-none focus:border-orange-500"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-stone-700">
              Diet
            </label>
            <select
              value={diet}
              onChange={(e) => setDiet(e.target.value as Diet)}
              className="w-full rounded-xl border border-stone-300 px-3 py-2 outline-none focus:border-orange-500"
            >
              {DIETS.map((d) => (
                <option key={d} value={d}>
                  {d === "veg"
                    ? "Vegetarian"
                    : d === "jain"
                      ? "Jain"
                      : d === "eggetarian"
                        ? "Eggetarian"
                        : "Non-veg"}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-stone-700">
              Allergies
            </label>
            <input
              placeholder="peanut, dairy, gluten, soy, tree_nut, egg, shellfish"
              value={allergensText}
              onChange={(e) => setAllergensText(e.target.value)}
              className="w-full rounded-xl border border-stone-300 px-3 py-2 outline-none focus:border-orange-500"
            />
            <p className="mt-1 text-[11px] text-stone-500">
              Separate with commas. Blocked strictly in server code.
            </p>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-stone-700">
              Order budget (₹)
            </label>
            <input
              type="number"
              min={50}
              placeholder="Optional, e.g. 500"
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
              className="w-full rounded-xl border border-stone-300 px-3 py-2 outline-none focus:border-orange-500"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-xl bg-orange-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-orange-700 disabled:opacity-50"
          >
            {saving ? "Saving..." : "Save preferences"}
          </button>
        </form>
      </div>
    </div>
  );
}
