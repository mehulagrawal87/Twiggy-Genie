"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { OrderTracker } from "@/components/OrderTracker";
import type { OrderView } from "@/lib/types";

export default function OrdersPage() {
  const router = useRouter();
  const [orders, setOrders] = useState<OrderView[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      const res = await fetch("/api/orders");
      if (res.status === 401) {
        router.push("/login");
        return;
      }
      if (res.ok) {
        const data = (await res.json()) as { orders: OrderView[] };
        setOrders(data.orders);
      }
      setLoading(false);
    }
    void load();
  }, [router]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-stone-500">
        Loading orders...
      </div>
    );
  }

  return (
    <main className="mx-auto max-w-3xl p-6">
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-xl font-bold text-stone-900">Your Orders</h1>
        <Link href="/" className="text-xs font-semibold text-orange-600 hover:underline">
          Back to Genie Chat
        </Link>
      </div>

      {orders.length === 0 ? (
        <div className="rounded-2xl border border-stone-200 bg-white p-8 text-center text-sm text-stone-500">
          No orders yet. Chat with Twiggy Genie to place your first order!
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => (
            <OrderTracker
              key={order.id}
              order={order}
              onOrderUpdated={(updated) =>
                setOrders((prev) =>
                  prev.map((o) => (o.id === updated.id ? updated : o))
                )
              }
            />
          ))}
        </div>
      )}
    </main>
  );
}
