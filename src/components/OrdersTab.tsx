"use client";

import { ShoppingBag } from "lucide-react";
import type { OrderView } from "@/lib/types";
import { OrderTracker } from "./OrderTracker";

interface OrdersTabProps {
  orders: OrderView[];
  onOrderUpdated: (updated: OrderView) => void;
  onAskGenie: () => void;
}

export function OrdersTab({
  orders,
  onOrderUpdated,
  onAskGenie,
}: OrdersTabProps) {
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-2xl font-bold text-stone-900">Your orders</h2>
        <p className="mt-0.5 text-xs text-stone-500">
          Live SSE updates for your simulated deliveries.
        </p>
      </div>

      {orders.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-stone-200 bg-white px-6 py-14 text-center">
          <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-orange-50 text-orange-500">
            <ShoppingBag className="h-7 w-7" />
          </div>
          <h3 className="text-sm font-bold text-stone-900">No orders yet</h3>
          <p className="mt-1 text-xs text-stone-500">
            Your first order will appear here with live stage tracking.
          </p>
          <button
            type="button"
            onClick={onAskGenie}
            className="mt-4 rounded-xl bg-orange-600 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-700"
          >
            Ask Genie
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => (
            <OrderTracker
              key={order.id}
              order={order}
              onOrderUpdated={onOrderUpdated}
            />
          ))}
        </div>
      )}
    </div>
  );
}
