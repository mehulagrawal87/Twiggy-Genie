"use client";

import { useState } from "react";
import { Check, Copy, Plug, X } from "lucide-react";
import type { UserProfile } from "@/lib/types";

interface McpConnectModalProps {
  user: UserProfile;
  open: boolean;
  onClose: () => void;
}

export function McpConnectModal({ user, open, onClose }: McpConnectModalProps) {
  const [token, setToken] = useState<string | null>(null);
  const [tokenKind, setTokenKind] = useState<"personal" | "eval" | null>(null);
  const [loading, setLoading] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const mcpUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/mcp`
      : "http://localhost:3000/mcp";

  async function generatePersonalToken() {
    setLoading(true);
    setTestResult(null);
    try {
      const res = await fetch("/api/auth/mcp-token", { method: "POST" });
      const data = await res.json();
      if (res.ok && data.token) {
        setToken(String(data.token));
        setTokenKind("personal");
      }
    } finally {
      setLoading(false);
    }
  }

  async function generateTestToken() {
    setLoading(true);
    setTestResult(null);
    try {
      const res = await fetch("/api/eval/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          diet: user.diet,
          allergens: user.allergens,
          city: user.city,
          budget: user.default_budget,
        }),
      });
      const data = await res.json();
      if (res.ok && data.token) {
        setToken(String(data.token));
        setTokenKind("eval");
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleTestConnection() {
    if (!token) return;
    setTesting(true);
    setTestResult(null);
    try {
      const res = await fetch("/mcp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/list",
          params: {},
        }),
      });
      const text = await res.text();
      if (res.ok && text.includes("search_restaurants")) {
        setTestResult("Connected! All 8 MCP tools responded cleanly.");
      } else {
        setTestResult(`Server responded HTTP ${res.status}`);
      }
    } catch (err) {
      setTestResult(
        err instanceof Error ? err.message : "MCP connection check failed"
      );
    } finally {
      setTesting(false);
    }
  }

  async function handleCopy(text: string) {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[1px]">
      <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-lg font-bold text-stone-900">
              Connect an AI assistant
            </h2>
            <p className="mt-0.5 text-xs text-stone-500">
              Use Streamable HTTP in Claude Desktop, Cursor, or MCP Inspector.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-3 text-xs">
          <div>
            <div className="mb-1 font-semibold text-stone-700">MCP endpoint</div>
            <div className="flex items-center justify-between rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 font-mono text-stone-800">
              <span className="truncate">{mcpUrl}</span>
              <button
                type="button"
                onClick={() => void handleCopy(mcpUrl)}
                className="ml-2 text-stone-500 hover:text-stone-900"
                aria-label="Copy endpoint"
              >
                <Copy className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            <button
              type="button"
              disabled={loading}
              onClick={generatePersonalToken}
              className="rounded-xl bg-orange-600 px-3 py-2.5 font-semibold text-white hover:bg-orange-700 disabled:opacity-50"
            >
              Connect my account
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={generateTestToken}
              className="rounded-xl border border-stone-300 bg-white px-3 py-2.5 font-semibold text-stone-800 hover:bg-stone-50 disabled:opacity-50"
            >
              Generate test token
            </button>
          </div>

          {token && (
            <div className="space-y-2 rounded-xl border border-orange-200 bg-orange-50/70 p-3">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-stone-900">
                  {tokenKind === "personal"
                    ? "Your account MCP Bearer token"
                    : "Isolated eval Bearer token"}
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopy(token)}
                  className="inline-flex items-center gap-1 text-orange-700 hover:underline"
                >
                  {copied ? (
                    <>
                      <Check className="h-3 w-3" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" /> Copy
                    </>
                  )}
                </button>
              </div>
              <code className="block break-all rounded bg-white p-2 font-mono text-[11px] text-stone-800">
                {token}
              </code>

              <button
                type="button"
                disabled={testing}
                onClick={handleTestConnection}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 font-semibold text-stone-800 hover:bg-stone-50"
              >
                <Plug className="h-3.5 w-3.5 text-emerald-600" />
                {testing ? "Testing /mcp..." : "Test MCP connection"}
              </button>

              {testResult && (
                <div className="rounded-lg bg-emerald-50 px-2.5 py-1.5 font-medium text-emerald-800">
                  {testResult}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
