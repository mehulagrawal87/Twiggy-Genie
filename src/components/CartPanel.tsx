"use client";

import { useState } from "react";
import {
  Check,
  Minus,
  Plus,
  ShieldAlert,
  ShoppingBag,
  Trash2,
  Users,
} from "lucide-react";
import type { CartView, OrderPreviewSummary, OrderView } from "@/lib/types";

interface CartPanelProps {
  cart: CartView | null;
  onRefreshCart: () => Promise<void>;
  onOrderPlaced: (order: OrderView) => void;
}

export function CartPanel({
  cart,
  onRefreshCart,
  onOrderPlaced,
}: CartPanelProps) {
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<OrderPreviewSummary | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);

  async function updateQty(dishId: string, quantity: number) {
    setBusy(true);
    setErrorMsg(null);
    setPreview(null);
    try {
      const res = await fetch("/api/cart/items", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dish_id: dishId, quantity }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data?.error?.message ?? "Failed updating cart");
      }
      await onRefreshCart();
    } finally {
      setBusy(false);
    }
  }

  async function handleClear() {
    setBusy(true);
    setErrorMsg(null);
    setPreview(null);
    setInviteUrl(null);
    try {
      await fetch("/api/cart", { method: "DELETE" });
      await onRefreshCart();
    } finally {
      setBusy(false);
    }
  }

  async function handlePreview() {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/orders/preview", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data?.error?.message ?? "Could not preview order");
        return;
      }
      setPreview(data.preview as OrderPreviewSummary);
    } finally {
      setBusy(false);
    }
  }

  async function handlePlace(confirmHighValue = false) {
    if (!preview) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          confirmation_id: preview.confirmation_id,
          confirm_high_value: confirmHighValue,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data?.error?.message ?? "Could not place order");
        return;
      }
      setPreview(null);
      setInviteUrl(null);
      await onRefreshCart();
      onOrderPlaced(data.order as OrderView);
    } finally {
      setBusy(false);
    }
  }

  async function handleInviteFriends() {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/group", { method: "POST" });
      const data = await res.json();
      if (!res.ok || !data.invite_token) {
        setErrorMsg(data?.error?.message ?? "Could not create group invite");
        return;
      }
      const url = `${window.location.origin}/group?invite=${encodeURIComponent(
        String(data.invite_token)
      )}`;
      setInviteUrl(url);
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(url);
        setCopiedInvite(true);
        setTimeout(() => setCopiedInvite(false), 2000);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ShoppingBag className="h-4 w-4 text-orange-600" />
          <h2 className="text-sm font-bold text-stone-900">Your cart</h2>
          <span className="rounded-full bg-orange-100 px-2 py-0.5 text-[11px] font-bold text-orange-700">
            {cart?.item_count ?? 0}
          </span>
        </div>
        {cart && cart.items.length > 0 && (
          <button
            type="button"
            disabled={busy}
            onClick={handleClear}
            className="text-xs font-medium text-orange-600 hover:underline disabled:opacity-50"
          >
            Clear
          </button>
        )}
      </div>

      {errorMsg && (
        <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {errorMsg}
        </div>
      )}

      {!cart || cart.items.length === 0 ? (
        <div className="flex flex-col items-center py-6 text-center">
          <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-2xl bg-orange-50 text-orange-500">
            <ShoppingBag className="h-6 w-6" />
          </div>
          <div className="text-xs font-semibold text-stone-800">
            Your cart is empty
          </div>
          <p className="mt-1 text-[11px] text-stone-500">
            Ask Genie for a recommendation or explore nearby restaurants.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {cart.restaurant && (
            <div>
              <div className="text-sm font-semibold text-stone-900">
                {cart.restaurant.name}
              </div>
              <div className="text-xs text-stone-500">
                {cart.eta_minutes} min · {cart.restaurant.city}
              </div>
            </div>
          )}

          <ul className="divide-y divide-stone-100">
            {cart.items.map((item) => (
              <li
                key={item.dish_id}
                className="flex items-center justify-between gap-2 py-2.5 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium text-stone-900">
                    {item.dish_name}
                  </div>
                  <div className="text-[11px] text-stone-500">
                    ₹{item.unit_price}
                  </div>
                </div>
                <div className="flex items-center gap-1 rounded-full border border-orange-200 bg-orange-50/50 px-1.5 py-0.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => updateQty(item.dish_id, item.quantity - 1)}
                    className="p-0.5 text-orange-700 hover:text-orange-900 disabled:opacity-50"
                    aria-label="Decrease quantity"
                  >
                    {item.quantity === 1 ? (
                      <Trash2 className="h-3 w-3" />
                    ) : (
                      <Minus className="h-3 w-3" />
                    )}
                  </button>
                  <span className="w-4 text-center font-semibold text-stone-900">
                    {item.quantity}
                  </span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => updateQty(item.dish_id, item.quantity + 1)}
                    className="p-0.5 text-orange-700 hover:text-orange-900 disabled:opacity-50"
                    aria-label="Increase quantity"
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                </div>
              </li>
            ))}
          </ul>

          <div className="flex justify-between border-t border-stone-200 pt-2.5 text-sm font-bold text-stone-900">
            <span>Total</span>
            <span>₹{cart.total_amount}</span>
          </div>

          {cart.requires_high_value_confirm && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-2 text-[11px] text-amber-900">
              <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
              <span>
                Orders above ₹2,000 require explicit second confirmation.
              </span>
            </div>
          )}

          {!preview ? (
            <button
              type="button"
              disabled={busy}
              onClick={handlePreview}
              className="w-full rounded-xl bg-orange-600 px-3 py-2.5 text-xs font-semibold text-white hover:bg-orange-700 disabled:opacity-50"
            >
              Review order
            </button>
          ) : (
            <div className="space-y-2 rounded-xl border border-orange-200 bg-orange-50/80 p-3 text-xs">
              <div className="font-semibold text-stone-900">
                Ready to place order for ₹{preview.total_amount}?
              </div>
              <div className="text-stone-600">
                Deliver to: {preview.delivery_address} · ETA{" "}
                {preview.eta_minutes} min
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    handlePlace(preview.requires_high_value_confirm)
                  }
                  className="flex-1 rounded-lg bg-orange-600 px-3 py-2 font-semibold text-white hover:bg-orange-700 disabled:opacity-50"
                >
                  {preview.requires_high_value_confirm
                    ? "Confirm > ₹2,000"
                    : "Yes, place order"}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setPreview(null)}
                  className="rounded-lg border border-stone-300 bg-white px-3 py-2 font-medium text-stone-700"
                >
                  Not now
                </button>
              </div>
            </div>
          )}

          <div className="pt-1 text-center">
            <button
              type="button"
              disabled={busy}
              onClick={handleInviteFriends}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-orange-600 hover:underline disabled:opacity-50"
            >
              {copiedInvite ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                  <span className="text-emerald-700">Group invite link copied!</span>
                </>
              ) : (
                <>
                  <Users className="h-3.5 w-3.5" />
                  Invite friends to add dishes
                </>
              )}
            </button>
            {inviteUrl && (
              <a
                href={inviteUrl}
                target="_blank"
                rel="noreferrer"
                className="mt-1 block truncate text-[10px] text-stone-500 underline"
              >
                Open shared group link
              </a>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
