"use client";

import Link from "next/link";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Plus, ShieldCheck, Users } from "lucide-react";
import type {
  CartView,
  DishView,
  RestaurantView,
  UserProfile,
} from "@/lib/types";

interface GroupPayload {
  host: Pick<
    UserProfile,
    "name" | "city" | "diet" | "allergens" | "default_budget"
  >;
  cart: CartView;
  menu: {
    restaurant: RestaurantView;
    dishes: DishView[];
  } | null;
  restaurants: RestaurantView[];
}

function GroupOrderContent() {
  const params = useSearchParams();
  const invite = params.get("invite") ?? "";
  const [data, setData] = useState<GroupPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [addingId, setAddingId] = useState<string | null>(null);

  const loadGroup = useCallback(async () => {
    if (!invite) {
      setError("Missing invite link parameter.");
      return;
    }
    const res = await fetch(`/api/group?invite=${encodeURIComponent(invite)}`);
    const json = await res.json();
    if (!res.ok) {
      setError(json?.error?.message ?? "Invalid invite link");
      return;
    }
    setData(json as GroupPayload);
  }, [invite]);

  useEffect(() => {
    void loadGroup();
  }, [loadGroup]);

  async function handleFriendAdd(dishId: string) {
    setAddingId(dishId);
    setError(null);
    try {
      const res = await fetch("/api/group", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invite, dish_id: dishId, quantity: 1 }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message ?? "Could not add dish");
        return;
      }
      await loadGroup();
    } finally {
      setAddingId(null);
    }
  }

  if (!data) {
    return (
      <main className="mx-auto max-w-2xl p-6 text-center text-sm text-stone-500">
        {error ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-red-700">
            {error}
          </div>
        ) : (
          "Loading shared group order..."
        )}
      </main>
    );
  }

  const dishes = data.menu?.dishes ?? [];

  return (
    <main className="mx-auto max-w-4xl space-y-5 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-orange-100 px-2.5 py-0.5 text-xs font-semibold text-orange-800">
            <Users className="h-3.5 w-3.5" />
            Group Order Session
          </div>
          <h1 className="mt-2 text-xl font-bold text-stone-900">
            Add dishes to {data.host.name}&apos;s cart in {data.host.city}
          </h1>
          <p className="mt-1 flex items-center gap-1.5 text-xs text-stone-500">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            Enforcing host rules: {data.host.diet}
            {data.host.allergens.length > 0
              ? ` · No ${data.host.allergens.join(", ")}`
              : ""}
            {data.host.default_budget !== null
              ? ` · Budget ₹${data.host.default_budget}`
              : ""}
          </p>
        </div>
        <Link
          href="/"
          className="rounded-xl border border-stone-200 px-3.5 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50"
        >
          Open Twiggy Genie
        </Link>
      </div>

      {error && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          {error}
        </div>
      )}

      <div className="grid gap-5 md:grid-cols-[1fr_300px]">
        <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
          {data.menu ? (
            <>
              <h2 className="text-base font-bold text-stone-900">
                {data.menu.restaurant.name}
              </h2>
              <p className="text-xs text-stone-500">
                {data.menu.restaurant.cuisine} ·{" "}
                {data.menu.restaurant.estimated_eta_minutes} min est.
              </p>
              <div className="mt-3 divide-y divide-stone-100">
                {dishes.map((dish) => (
                  <div
                    key={dish.id}
                    className="flex items-center justify-between gap-3 py-3 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-stone-900">
                        {dish.name} · ₹{dish.price}
                      </div>
                      <div className="text-stone-500">
                        {dish.jain_friendly ? "Jain" : dish.veg_type} · Spice{" "}
                        {dish.spice_level}/5
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={addingId === dish.id}
                      onClick={() => void handleFriendAdd(dish.id)}
                      className="inline-flex items-center gap-1 rounded-xl bg-orange-50 px-3 py-1.5 font-semibold text-orange-600 hover:bg-orange-100"
                    >
                      {addingId === dish.id ? "Adding..." : "Add"}
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <p className="py-8 text-center text-xs text-stone-500">
              Ask the host to add the first dish from a restaurant to lock in
              the group restaurant!
            </p>
          )}
        </section>

        <aside className="h-fit rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
          <h2 className="text-sm font-bold text-stone-900">
            Shared Cart ({data.cart.item_count})
          </h2>
          {data.cart.items.length === 0 ? (
            <p className="mt-3 text-xs text-stone-500">No items added yet.</p>
          ) : (
            <ul className="mt-3 space-y-2 text-xs">
              {data.cart.items.map((item) => (
                <li key={item.dish_id} className="flex justify-between">
                  <span>
                    {item.quantity} × {item.dish_name}
                  </span>
                  <span className="font-semibold">₹{item.line_total}</span>
                </li>
              ))}
              <li className="flex justify-between border-t border-stone-200 pt-2 text-sm font-bold">
                <span>Total</span>
                <span>₹{data.cart.total_amount}</span>
              </li>
            </ul>
          )}
        </aside>
      </div>
    </main>
  );
}

export default function GroupOrderPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-sm text-stone-500">
          Loading group order...
        </div>
      }
    >
      <GroupOrderContent />
    </Suspense>
  );
}
