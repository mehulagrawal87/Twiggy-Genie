"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Package, Truck, XCircle } from "lucide-react";
import type { OrderStatus, OrderView } from "@/lib/types";

const STAGES: OrderStatus[] = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
];

const CANCELLABLE = new Set<OrderStatus>(["PLACED", "ACCEPTED", "PREPARING"]);

interface OrderTrackerProps {
  order: OrderView | null;
  onOrderUpdated?: (order: OrderView) => void;
}

export function OrderTracker({ order, onOrderUpdated }: OrderTrackerProps) {
  const [liveOrder, setLiveOrder] = useState<OrderView | null>(order);
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    setLiveOrder(order);
  }, [order]);

  useEffect(() => {
    if (!order?.id) return;
    if (order.status === "DELIVERED" || order.status === "CANCELLED") return;

    const es = new EventSource(`/api/orders/${order.id}/stream`);
    es.addEventListener("order", (event) => {
      try {
        const updated = JSON.parse((event as MessageEvent).data) as OrderView;
        setLiveOrder(updated);
        onOrderUpdated?.(updated);
        if (updated.status === "DELIVERED" || updated.status === "CANCELLED") {
          es.close();
        }
      } catch {
        // ignore parse glitch
      }
    });

    es.onerror = () => {
      es.close();
    };

    return () => {
      es.close();
    };
  }, [order?.id, order?.status, onOrderUpdated]);

  if (!liveOrder) return null;

  const currentIdx = STAGES.indexOf(liveOrder.status);

  async function handleCancel() {
    if (!liveOrder) return;
    setCancelling(true);
    try {
      const res = await fetch(`/api/orders/${liveOrder.id}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "Cancelled by user from tracker" }),
      });
      const data = await res.json();
      if (res.ok && data.order) {
        setLiveOrder(data.order as OrderView);
        onOrderUpdated?.(data.order as OrderView);
      }
    } finally {
      setCancelling(false);
    }
  }

  return (
    <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Truck className="h-4 w-4 text-orange-600" />
          <h2 className="text-sm font-semibold text-stone-900">
            Live Order Tracker
          </h2>
        </div>
        <span
          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
            liveOrder.status === "CANCELLED"
              ? "bg-red-100 text-red-700"
              : liveOrder.status === "DELIVERED"
                ? "bg-emerald-100 text-emerald-700"
                : "bg-orange-100 text-orange-800"
          }`}
        >
          {liveOrder.status}
        </span>
      </div>

      <div className="mb-3 text-xs text-stone-600">
        <div className="font-semibold text-stone-900">
          {liveOrder.restaurant_name} · ₹{liveOrder.total_amount}
        </div>
        <div className="mt-0.5 truncate">To: {liveOrder.delivery_address}</div>
      </div>

      {liveOrder.status === "CANCELLED" ? (
        <div className="flex items-center gap-2 rounded-xl bg-red-50 p-3 text-xs text-red-700">
          <XCircle className="h-4 w-4 shrink-0" />
          <span>{liveOrder.cancel_reason || "Order cancelled"}</span>
        </div>
      ) : (
        <ol className="space-y-1.5">
          {STAGES.map((stage, idx) => {
            const reached = idx <= currentIdx;
            return (
              <li
                key={stage}
                className={`flex items-center gap-2 text-xs ${
                  reached ? "font-semibold text-stone-900" : "text-stone-400"
                }`}
              >
                {reached ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Package className="h-3.5 w-3.5 opacity-40" />
                )}
                <span>{stage.replaceAll("_", " ")}</span>
              </li>
            );
          })}
        </ol>
      )}

      {CANCELLABLE.has(liveOrder.status) && (
        <button
          type="button"
          disabled={cancelling}
          onClick={handleCancel}
          className="mt-3 w-full rounded-xl border border-red-200 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
        >
          {cancelling ? "Cancelling..." : "Cancel Order"}
        </button>
      )}
    </section>
  );
}
