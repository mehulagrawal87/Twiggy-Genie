"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Clock,
  Flame,
  Minus,
  Plus,
  Search,
  ShieldCheck,
  Star,
} from "lucide-react";
import type { CartView, DishView, RestaurantView, UserProfile } from "@/lib/types";

const CUISINES = [
  "All",
  "South Indian",
  "North Indian",
  "Chinese",
  "Biryani",
  "Street Food",
  "Healthy",
  "Desserts",
  "Seafood",
] as const;

const CUISINE_IMAGE: Record<string, string> = {
  "South Indian": "/images/dosa.jpg",
  "North Indian": "/images/paneer.jpg",
  Chinese: "/images/chinese.jpg",
  Biryani: "/images/biryani.jpg",
  "Street Food": "/images/paneer.jpg",
  Healthy: "/images/dosa.jpg",
  Desserts: "/images/desserts.jpg",
  Seafood: "/images/biryani.jpg",
};

interface ExploreTabProps {
  user: UserProfile;
  cart: CartView | null;
  onCartUpdated: () => Promise<void>;
}

export function ExploreTab({ user, cart, onCartUpdated }: ExploreTabProps) {
  const [query, setQuery] = useState("");
  const [cuisine, setCuisine] = useState<string>("All");
  const [openOnly, setOpenOnly] = useState(false);
  const [restaurants, setRestaurants] = useState<RestaurantView[]>([]);
  const [loadingRest, setLoadingRest] = useState(true);

  const [selectedRestId, setSelectedRestId] = useState<string | null>(null);
  const [menuRest, setMenuRest] = useState<RestaurantView | null>(null);
  const [dishes, setDishes] = useState<DishView[]>([]);
  const [filteredUnsafe, setFilteredUnsafe] = useState(0);
  const [showUnsafe, setShowUnsafe] = useState(false);
  const [loadingMenu, setLoadingMenu] = useState(false);

  const [busyDishId, setBusyDishId] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [conflictDish, setConflictDish] = useState<{
    dishId: string;
    message: string;
  } | null>(null);

  const loadRestaurants = useCallback(async () => {
    setLoadingRest(true);
    try {
      const params = new URLSearchParams({
        city: user.city,
        limit: "40",
      });
      if (cuisine !== "All") params.set("cuisine", cuisine);
      if (openOnly) params.set("open_only", "true");
      if (query.trim()) params.set("q", query.trim());

      const res = await fetch(`/api/restaurants?${params.toString()}`);
      if (res.ok) {
        const data = (await res.json()) as { restaurants: RestaurantView[] };
        setRestaurants(data.restaurants);
      }
    } finally {
      setLoadingRest(false);
    }
  }, [user.city, cuisine, openOnly, query]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadRestaurants();
    }, 180);
    return () => clearTimeout(timer);
  }, [loadRestaurants]);

  const loadMenu = useCallback(
    async (restaurantId: string, includeUnsafe: boolean) => {
      setLoadingMenu(true);
      setBannerError(null);
      try {
        const params = new URLSearchParams();
        if (includeUnsafe) params.set("include_unsafe", "true");
        const res = await fetch(
          `/api/restaurants/${restaurantId}/menu?${params.toString()}`
        );
        if (res.ok) {
          const data = (await res.json()) as {
            restaurant: RestaurantView;
            dishes: DishView[];
            filtered_unsafe_count: number;
          };
          setMenuRest(data.restaurant);
          setDishes(data.dishes);
          setFilteredUnsafe(data.filtered_unsafe_count);
        }
      } finally {
        setLoadingMenu(false);
      }
    },
    []
  );

  useEffect(() => {
    if (selectedRestId) {
      void loadMenu(selectedRestId, showUnsafe);
    }
  }, [selectedRestId, showUnsafe, loadMenu, user.diet, user.allergens]);

  useEffect(() => {
    setSelectedRestId(null);
    setMenuRest(null);
  }, [user.city]);

  async function handleAddDish(dishId: string, replaceCart = false) {
    setBusyDishId(dishId);
    setBannerError(null);
    setConflictDish(null);
    try {
      const res = await fetch("/api/cart/items", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dish_id: dishId,
          quantity: 1,
          replace_cart: replaceCart,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const code = data?.error?.code;
        const msg = data?.error?.message ?? "Could not add dish";
        if (code === "CART_RESTAURANT_CONFLICT") {
          setConflictDish({ dishId, message: msg });
        } else {
          setBannerError(msg);
        }
        return;
      }
      await onCartUpdated();
    } finally {
      setBusyDishId(null);
    }
  }

  async function handleUpdateDishQty(dishId: string, quantity: number) {
    setBusyDishId(dishId);
    setBannerError(null);
    try {
      const res = await fetch("/api/cart/items", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dish_id: dishId, quantity }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBannerError(data?.error?.message ?? "Could not update quantity");
        return;
      }
      await onCartUpdated();
    } finally {
      setBusyDishId(null);
    }
  }

  if (selectedRestId && menuRest) {
    const thumb = CUISINE_IMAGE[menuRest.cuisine] ?? "/images/paneer.jpg";
    return (
      <div className="space-y-4 pb-8">
        <button
          type="button"
          onClick={() => {
            setSelectedRestId(null);
            setMenuRest(null);
            setBannerError(null);
            setConflictDish(null);
          }}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-orange-600 hover:text-orange-700"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          All restaurants
        </button>

        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
          <div className="flex items-center gap-3.5">
            <img
              src={thumb}
              alt={menuRest.cuisine}
              className="h-16 w-16 shrink-0 rounded-xl object-cover"
            />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-bold text-stone-900">
                  {menuRest.name}
                </h2>
                {!menuRest.is_open && (
                  <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-700">
                    Closed ({menuRest.open_hours})
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-stone-500">
                {menuRest.cuisine} · {menuRest.distance_km} km · ★ {menuRest.rating} ·{" "}
                {menuRest.estimated_eta_minutes} min est.
              </p>
              <p className="mt-1 text-xs text-stone-500">
                {menuRest.description_untrusted}
              </p>
            </div>
          </div>

          {(filteredUnsafe > 0 || showUnsafe) && (
            <button
              type="button"
              onClick={() => setShowUnsafe((prev) => !prev)}
              className="rounded-full border border-stone-200 bg-stone-50 px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100"
            >
              {showUnsafe
                ? "Hide unsafe dishes"
                : `Show ${filteredUnsafe} filtered dish(es)`}
            </button>
          )}
        </div>

        {bannerError && (
          <div className="flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <span>{bannerError}</span>
          </div>
        )}

        {conflictDish && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-orange-200 bg-orange-50 p-3.5 text-xs text-stone-800">
            <span>{conflictDish.message}</span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => handleAddDish(conflictDish.dishId, true)}
                className="rounded-xl bg-orange-600 px-3 py-1.5 font-semibold text-white hover:bg-orange-700"
              >
                Replace cart
              </button>
              <button
                type="button"
                onClick={() => setConflictDish(null)}
                className="rounded-xl border border-stone-300 bg-white px-3 py-1.5 font-medium text-stone-700"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {loadingMenu ? (
          <p className="py-8 text-center text-xs text-stone-500">
            Loading menu...
          </p>
        ) : dishes.length === 0 ? (
          <p className="py-8 text-center text-xs text-stone-500">
            No safe dishes match your current {user.diet} / allergen filters here.
          </p>
        ) : (
          <div className="divide-y divide-stone-100 overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
            {dishes.map((dish) => {
              const isBlocked = !dish.is_safe_for_user || !menuRest.is_open;
              const inCart = cart?.items.find((i) => i.dish_id === dish.id);

              return (
                <div
                  key={dish.id}
                  className="flex items-center justify-between gap-4 px-5 py-4"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-stone-900">
                        {dish.name}
                      </span>
                      <span className="text-sm font-bold text-stone-900">
                        · ₹{dish.price}
                      </span>
                      {dish.jain_friendly ? (
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                          Jain
                        </span>
                      ) : dish.veg_type === "veg" ? (
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                          Veg
                        </span>
                      ) : dish.veg_type === "egg" ? (
                        <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                          Egg
                        </span>
                      ) : (
                        <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
                          Non-veg
                        </span>
                      )}
                    </div>

                    <div className="mt-1 flex flex-wrap items-center gap-2.5 text-xs text-stone-500">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {dish.eta_minutes} min
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Flame className="h-3 w-3 text-orange-500" />
                        Spice {dish.spice_level}/5
                      </span>
                      <span>★ {dish.rating}</span>
                    </div>

                    <div className="mt-1 text-[11px] text-stone-500">
                      {dish.allergens.length > 0
                        ? `Contains ${dish.allergens.join(", ")}`
                        : "No listed allergens"}
                    </div>

                    {!dish.is_safe_for_user && (
                      <div className="mt-1 text-[11px] font-medium text-red-600">
                        Blocked: {dish.blocked_reasons.join(" · ")}
                      </div>
                    )}
                  </div>

                  {inCart ? (
                    <div className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-orange-200 bg-orange-50 px-2.5 py-1.5 text-xs font-bold text-orange-700">
                      <button
                        type="button"
                        disabled={busyDishId === dish.id}
                        onClick={() =>
                          void handleUpdateDishQty(dish.id, inCart.quantity - 1)
                        }
                        aria-label="Decrease quantity"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="w-4 text-center">{inCart.quantity}</span>
                      <button
                        type="button"
                        disabled={busyDishId === dish.id}
                        onClick={() =>
                          void handleUpdateDishQty(dish.id, inCart.quantity + 1)
                        }
                        aria-label="Increase quantity"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={busyDishId === dish.id}
                      onClick={() => handleAddDish(dish.id)}
                      className={`inline-flex shrink-0 items-center gap-1 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                        isBlocked
                          ? "border border-stone-200 bg-stone-50 text-stone-500 hover:bg-stone-100"
                          : "bg-orange-50 text-orange-600 hover:bg-orange-100"
                      }`}
                    >
                      {busyDishId === dish.id ? "Adding..." : "Add"}
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4 pb-8">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-stone-900">
            Explore nearby
          </h2>
          <p className="mt-0.5 flex items-center gap-1.5 text-xs text-stone-500">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            Dishes that fit your preferences in {user.city}.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setOpenOnly((prev) => !prev)}
          className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
            openOnly
              ? "border-emerald-500 bg-emerald-50 text-emerald-800"
              : "border-stone-200 bg-white text-stone-600 hover:bg-stone-50"
          }`}
        >
          {openOnly ? "Open now ✓" : "Open now"}
        </button>
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search restaurants or dishes"
          className="w-full rounded-2xl border border-stone-200 bg-white py-3 pl-11 pr-4 text-sm shadow-xs outline-none focus:border-orange-500"
        />
      </div>

      <div className="flex flex-wrap gap-2">
        {CUISINES.map((c) => {
          const active = cuisine === c;
          return (
            <button
              key={c}
              type="button"
              onClick={() => setCuisine(c)}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
                active
                  ? "border-orange-500 bg-orange-50 text-orange-700"
                  : "border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
              }`}
            >
              {c}
            </button>
          );
        })}
      </div>

      {loadingRest ? (
        <p className="py-10 text-center text-xs text-stone-500">
          Searching {user.city} restaurants...
        </p>
      ) : restaurants.length === 0 ? (
        <p className="py-10 text-center text-xs text-stone-500">
          No restaurants found matching those filters in {user.city}.
        </p>
      ) : (
        <div className="space-y-3">
          {restaurants.map((r) => {
            const thumb = CUISINE_IMAGE[r.cuisine] ?? "/images/paneer.jpg";
            return (
              <button
                key={r.id}
                type="button"
                onClick={() => {
                  setShowUnsafe(false);
                  setSelectedRestId(r.id);
                }}
                className="flex w-full items-center justify-between gap-4 rounded-2xl border border-stone-200 bg-white p-3.5 text-left shadow-xs transition hover:border-orange-300 hover:shadow-md"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3.5">
                  <img
                    src={thumb}
                    alt={r.cuisine}
                    className="h-14 w-14 shrink-0 rounded-xl object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-bold text-stone-900">
                        {r.name}
                      </span>
                      {!r.is_open && (
                        <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-semibold text-red-700">
                          Closed
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-xs text-stone-500">
                      {r.cuisine} · {r.distance_km} km
                    </div>
                    <div className="mt-1 text-xs font-medium text-stone-700">
                      {r.min_dish_price !== undefined
                        ? `From ₹${r.min_dish_price} · `
                        : ""}
                      {r.estimated_eta_minutes} min
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1 text-xs font-bold text-stone-800">
                  <Star className="h-3.5 w-3.5 fill-emerald-600 text-emerald-600" />
                  {r.rating}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
