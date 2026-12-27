import { getEnv } from "@/lib/env";
import { NotFoundError } from "@/lib/errors";
import { getSupabaseAdmin } from "@/lib/supabase";
import type {
  OrderEventView,
  OrderItemView,
  OrderStatus,
  OrderView,
} from "@/lib/types";

export const ORDER_ACTIVE_STAGES: readonly OrderStatus[] = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
] as const;

export const CANCELLABLE_STATUSES = new Set<OrderStatus>([
  "PLACED",
  "ACCEPTED",
  "PREPARING",
]);

const STAGE_NOTES: Record<OrderStatus, string> = {
  PLACED: "Order received by Twiggy Genie",
  ACCEPTED: "Restaurant accepted your order",
  PREPARING: "Kitchen is preparing your food",
  OUT_FOR_DELIVERY: "Delivery partner picked up your order and is on the way",
  DELIVERED: "Order delivered. Enjoy your meal!",
  CANCELLED: "Order cancelled",
};

export function computeElapsedStage(
  placedAtMs: number,
  nowMs: number,
  stepSeconds: number
): OrderStatus {
  const elapsedSeconds = Math.max(0, (nowMs - placedAtMs) / 1000);
  const stageIndex = Math.min(
    ORDER_ACTIVE_STAGES.length - 1,
    Math.floor(elapsedSeconds / Math.max(1, stepSeconds))
  );
  return ORDER_ACTIVE_STAGES[stageIndex];
}

export async function syncAndHydrateOrder(orderId: string): Promise<OrderView> {
  const supabase = getSupabaseAdmin();
  const { data: orderRaw, error: orderErr } = await supabase
    .from("orders")
    .select("*, restaurants(name)")
    .eq("id", orderId)
    .maybeSingle();

  if (orderErr) {
    throw new Error(`Failed loading order: ${orderErr.message}`);
  }
  if (!orderRaw) {
    throw new NotFoundError(`Order ${orderId} not found`, { order_id: orderId });
  }

  let currentStatus = orderRaw.status as OrderStatus;
  let statusUpdatedAt = String(orderRaw.status_updated_at);
  let deliveredAt = orderRaw.delivered_at
    ? String(orderRaw.delivered_at)
    : null;

  if (currentStatus !== "CANCELLED" && currentStatus !== "DELIVERED") {
    const stepSeconds = getEnv().ORDER_STEP_SECONDS;
    const placedAtMs = new Date(String(orderRaw.placed_at)).getTime();
    const nowMs = Date.now();
    const targetStage = computeElapsedStage(placedAtMs, nowMs, stepSeconds);
    const currentIndex = ORDER_ACTIVE_STAGES.indexOf(currentStatus);
    const targetIndex = ORDER_ACTIVE_STAGES.indexOf(targetStage);

    if (targetIndex > currentIndex) {
      const eventsToInsert = [];
      for (let i = currentIndex + 1; i <= targetIndex; i += 1) {
        const nextStage = ORDER_ACTIVE_STAGES[i];
        const stageTime = new Date(
          placedAtMs + i * stepSeconds * 1000
        ).toISOString();
        eventsToInsert.push({
          order_id: orderId,
          status: nextStage,
          note: STAGE_NOTES[nextStage],
          created_at: stageTime,
        });
      }

      if (eventsToInsert.length > 0) {
        await supabase.from("order_events").insert(eventsToInsert);
      }

      const finalTime = eventsToInsert[eventsToInsert.length - 1].created_at;
      const updates: Record<string, unknown> = {
        status: targetStage,
        status_updated_at: finalTime,
      };
      if (targetStage === "DELIVERED") {
        updates.delivered_at = finalTime;
        deliveredAt = finalTime;
      }

      await supabase.from("orders").update(updates).eq("id", orderId);
      currentStatus = targetStage;
      statusUpdatedAt = finalTime;
    }
  }

  const [{ data: itemsRaw }, { data: eventsRaw }] = await Promise.all([
    supabase
      .from("order_items")
      .select("dish_id, dish_name, quantity, unit_price")
      .eq("order_id", orderId),
    supabase
      .from("order_events")
      .select("id, status, note, created_at")
      .eq("order_id", orderId)
      .order("created_at", { ascending: true }),
  ]);

  const restObj = Array.isArray(orderRaw.restaurants)
    ? orderRaw.restaurants[0]
    : orderRaw.restaurants;

  const items: OrderItemView[] = (itemsRaw ?? []).map((i) => ({
    dish_id: String(i.dish_id),
    dish_name: String(i.dish_name),
    quantity: Number(i.quantity),
    unit_price: Number(i.unit_price),
  }));

  const events: OrderEventView[] = (eventsRaw ?? []).map((e) => ({
    id: String(e.id),
    status: String(e.status),
    note: String(e.note),
    created_at: String(e.created_at),
  }));

  return {
    id: String(orderRaw.id),
    user_id: String(orderRaw.user_id),
    restaurant_id: String(orderRaw.restaurant_id),
    restaurant_name: restObj ? String(restObj.name) : String(orderRaw.restaurant_id),
    confirmation_id: String(orderRaw.confirmation_id),
    status: currentStatus,
    subtotal: Number(orderRaw.subtotal),
    delivery_fee: Number(orderRaw.delivery_fee),
    total_amount: Number(orderRaw.total_amount),
    delivery_address: String(orderRaw.delivery_address),
    eta_minutes: Number(orderRaw.eta_minutes),
    cancel_reason: orderRaw.cancel_reason ? String(orderRaw.cancel_reason) : null,
    placed_at: String(orderRaw.placed_at),
    status_updated_at: statusUpdatedAt,
    delivered_at: deliveredAt,
    items,
    events,
  };
}
