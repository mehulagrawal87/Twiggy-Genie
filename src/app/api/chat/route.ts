import { convertToCoreMessages, streamText, type Message } from "ai";
import { handleApiError } from "@/lib/http";
import { requireAuthenticatedUser } from "@/services/authService";
import { viewCart } from "@/services/cartService";
import { getUserPreferences } from "@/services/preferenceService";
import { getGenieLanguageModel } from "@/agent/model";
import {
  buildGenieSystemPrompt,
  compactMessagesForModel,
} from "@/agent/prompt";
import { createGenieTools } from "@/agent/tools";

export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const user = await requireAuthenticatedUser(req);
    const body = (await req.json()) as { messages?: unknown };

    if (!Array.isArray(body.messages)) {
      return new Response(
        JSON.stringify({
          error: {
            code: "VALIDATION_ERROR",
            message: "messages array is required",
          },
        }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    const [cart, preferences] = await Promise.all([
      viewCart(user),
      getUserPreferences(user),
    ]);

    const system = buildGenieSystemPrompt({ user, cart, preferences });
    const model = getGenieLanguageModel();
    const coreMessages = compactMessagesForModel(
      convertToCoreMessages(body.messages as Omit<Message, "id">[])
    );

    const result = streamText({
      model,
      system,
      messages: coreMessages,
      tools: createGenieTools(user),
      maxSteps: 8,
      temperature: 0.2,
    });

    return result.toDataStreamResponse();
  } catch (error) {
    return handleApiError(error);
  }
}
