import { handleApiError } from "@/lib/http";
import { requireAuthenticatedUser } from "@/services/authService";
import { trackOrder } from "@/services/orderService";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuthenticatedUser(req);
    const { id } = await context.params;

    // Validate ownership & order existence before opening SSE stream
    const initialOrder = await trackOrder({ userId: user.id, orderId: id });
    const encoder = new TextEncoder();

    let closed = false;
    let timer: ReturnType<typeof setInterval> | null = null;

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        let lastSignature = `${initialOrder.status}:${initialOrder.events.length}`;
        const pushOrder = (payload: typeof initialOrder) => {
          controller.enqueue(
            encoder.encode(`event: order\ndata: ${JSON.stringify(payload)}\n\n`)
          );
        };

        pushOrder(initialOrder);

        if (
          initialOrder.status === "DELIVERED" ||
          initialOrder.status === "CANCELLED"
        ) {
          closed = true;
          controller.close();
          return;
        }

        const cleanup = () => {
          if (closed) return;
          closed = true;
          if (timer) {
            clearInterval(timer);
            timer = null;
          }
          try {
            controller.close();
          } catch {
            // already closed
          }
        };

        req.signal.addEventListener("abort", cleanup, { once: true });

        timer = setInterval(async () => {
          if (closed) return;
          try {
            const latest = await trackOrder({ userId: user.id, orderId: id });
            const sig = `${latest.status}:${latest.events.length}`;
            if (sig !== lastSignature) {
              lastSignature = sig;
              pushOrder(latest);
            } else {
              controller.enqueue(encoder.encode(": ping\n\n"));
            }

            if (
              latest.status === "DELIVERED" ||
              latest.status === "CANCELLED"
            ) {
              cleanup();
            }
          } catch {
            cleanup();
          }
        }, 2000);
      },
      cancel() {
        closed = true;
        if (timer) {
          clearInterval(timer);
          timer = null;
        }
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
