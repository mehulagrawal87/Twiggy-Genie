"use client";

import { useState } from "react";
import type { ToolInvocation } from "@ai-sdk/ui-utils";
import { AlertTriangle, ChevronDown, ChevronRight, Loader2 } from "lucide-react";

interface ToolTraceProps {
  invocations?: ToolInvocation[];
}

function getGuardrailCode(result: unknown): string | null {
  if (!result || typeof result !== "object") return null;
  const err = (result as { error?: { code?: unknown } }).error;
  if (err && typeof err.code === "string") return err.code;
  return null;
}

function formatToolLabel(name: string): string {
  return name.replaceAll("_", " ");
}

export function ToolTrace({ invocations }: ToolTraceProps) {
  const [open, setOpen] = useState(false);

  if (!invocations || invocations.length === 0) return null;

  const lastTool = invocations[invocations.length - 1];
  const anyLoading = invocations.some((i) => i.state !== "result");
  const blocked = invocations.find(
    (i): i is Extract<ToolInvocation, { state: "result" }> =>
      i.state === "result" && getGuardrailCode(i.result) !== null
  );

  return (
    <div className="mb-2">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-500 hover:text-stone-800"
      >
        {anyLoading ? (
          <Loader2 className="h-3 w-3 animate-spin text-orange-600" />
        ) : open ? (
          <ChevronDown className="h-3.5 w-3.5" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5" />
        )}
        <span>
          {invocations.length} tool call{invocations.length > 1 ? "s" : ""} ·{" "}
          {formatToolLabel(lastTool.toolName)}
        </span>
        {blocked && (
          <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
            <AlertTriangle className="h-3 w-3" />
            {getGuardrailCode(blocked.result)}
          </span>
        )}
      </button>

      {open && (
        <div className="mt-2 space-y-1.5">
          {invocations.map((inv) => {
            const isDone = inv.state === "result";
            const errCode = isDone ? getGuardrailCode(inv.result) : null;
            return (
              <div
                key={inv.toolCallId}
                className={`rounded-xl border p-2 text-[11px] ${
                  errCode
                    ? "border-amber-200 bg-amber-50 text-amber-950"
                    : "border-stone-200 bg-stone-50 text-stone-700"
                }`}
              >
                <div className="mb-1 flex items-center justify-between font-mono font-semibold">
                  <span>{inv.toolName}</span>
                  {errCode && (
                    <span className="rounded bg-amber-200/80 px-1.5 py-0.5 text-[10px]">
                      {errCode}
                    </span>
                  )}
                </div>
                <pre className="max-h-24 overflow-auto rounded bg-white p-1.5 font-mono text-[10px] text-stone-700">
                  {JSON.stringify(inv.args)}
                </pre>
                {isDone && (
                  <pre className="mt-1 max-h-32 overflow-auto rounded bg-white p-1.5 font-mono text-[10px] text-stone-700">
                    {JSON.stringify(inv.result, null, 2)}
                  </pre>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
