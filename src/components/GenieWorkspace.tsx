"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useChat } from "ai/react";
import {
  Clock,
  Compass,
  LogOut,
  MapPin,
  MessageSquare,
  Mic,
  MicOff,
  Plug,
  Plus,
  ReceiptText,
  Scale,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  User as UserIcon,
  UtensilsCrossed,
  Volume2,
  Wallet,
} from "lucide-react";
import {
  CITIES,
  type CartView,
  type City,
  type OrderPreviewSummary,
  type OrderView,
  type PreferenceSummary,
  type UserProfile,
} from "@/lib/types";
import { CartPanel } from "./CartPanel";
import { ExploreTab } from "./ExploreTab";
import { McpConnectModal } from "./McpConnectModal";
import { OrdersTab } from "./OrdersTab";
import { OrderTracker } from "./OrderTracker";
import { PreferencesModal } from "./PreferencesModal";
import { ToolTrace } from "./ToolTrace";

type ActiveTab = "chat" | "explore" | "orders";

const FEATURED_CARDS = [
  {
    label: "Paneer",
    image: "/images/paneer.jpg",
    prompt: "Order the cheapest vegetarian Paneer dish",
  },
  {
    label: "Biryani",
    image: "/images/biryani.jpg",
    prompt: "Find top-rated biryani near me under ₹350",
  },
  {
    label: "Dosa",
    image: "/images/dosa.jpg",
    prompt: "Show me crispy dosa places near me",
  },
] as const;

function getPreviewFromToolInvocations(
  invocations?: Array<{ toolName: string; state: string; result?: unknown }>
): OrderPreviewSummary | null {
  if (!invocations) return null;
  for (let i = invocations.length - 1; i >= 0; i -= 1) {
    const inv = invocations[i];
    if (
      inv.toolName === "preview_order" &&
      inv.state === "result" &&
      inv.result &&
      typeof inv.result === "object" &&
      "confirmation_id" in inv.result
    ) {
      return inv.result as OrderPreviewSummary;
    }
  }
  return null;
}

function ReviewCountdown({ expiresAt }: { expiresAt: string }) {
  const [remaining, setRemaining] = useState<string>("");

  useEffect(() => {
    const update = () => {
      const diffSec = Math.max(
        0,
        Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000)
      );
      const mins = Math.floor(diffSec / 60);
      const secs = String(diffSec % 60).padStart(2, "0");
      setRemaining(`${mins}:${secs}`);
    };
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [expiresAt]);

  return <span>Review expires in {remaining}</span>;
}

export function GenieWorkspace() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loadingInit, setLoadingInit] = useState(true);
  const [activeTab, setActiveTab] = useState<ActiveTab>("chat");

  const [cart, setCart] = useState<CartView | null>(null);
  const [orders, setOrders] = useState<OrderView[]>([]);
  const [preferences, setPreferences] = useState<PreferenceSummary | null>(null);

  const [prefsModalOpen, setPrefsModalOpen] = useState(false);
  const [mcpModalOpen, setMcpModalOpen] = useState(false);
  const [listening, setListening] = useState(false);
  const [confirmedPreviewIds, setConfirmedPreviewIds] = useState<
    Record<string, boolean>
  >({});

  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const refreshSidebar = useCallback(async () => {
    const [cartRes, ordersRes, prefRes] = await Promise.all([
      fetch("/api/cart"),
      fetch("/api/orders"),
      fetch("/api/preferences"),
    ]);

    if (cartRes.ok) {
      const c = await cartRes.json();
      setCart(c.cart as CartView);
    }
    if (ordersRes.ok) {
      const o = (await ordersRes.json()) as { orders: OrderView[] };
      setOrders(o.orders);
    }
    if (prefRes.ok) {
      const p = await prefRes.json();
      setPreferences(p.preferences as PreferenceSummary);
    }
  }, []);

  useEffect(() => {
    async function init() {
      try {
        let meRes = await fetch("/api/auth/me");
        if (meRes.status === 401) {
          await fetch("/api/auth/guest", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ city: "Bengaluru" }),
          });
          meRes = await fetch("/api/auth/me");
        }
        if (meRes.ok) {
          const data = await meRes.json();
          setUser(data.user as UserProfile);
          await refreshSidebar();
        }
      } finally {
        setLoadingInit(false);
      }
    }
    void init();
  }, [refreshSidebar]);

  const {
    messages,
    setMessages,
    input,
    setInput,
    handleInputChange,
    handleSubmit,
    append,
    isLoading,
    error,
  } = useChat({
    api: "/api/chat",
    onFinish: () => {
      void refreshSidebar();
    },
  });

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, isLoading]);

  async function handleCityChange(newCity: City) {
    if (!user || newCity === user.city) return;
    const res = await fetch("/api/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ city: newCity }),
    });
    if (res.ok) {
      const data = await res.json();
      setUser(data.profile as UserProfile);
      await refreshSidebar();
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    await fetch("/api/auth/guest", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ city: user?.city ?? "Bengaluru" }),
    });
    const meRes = await fetch("/api/auth/me");
    if (meRes.ok) {
      const data = await meRes.json();
      setUser(data.user as UserProfile);
      setMessages([]);
      await refreshSidebar();
    }
  }

  function speakText(text: string) {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "en-IN";
    window.speechSynthesis.speak(utterance);
  }

  function toggleVoiceInput() {
    if (typeof window === "undefined") return;
    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: {
          results: ArrayLike<ArrayLike<{ transcript: string }>>;
        }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: {
          results: ArrayLike<ArrayLike<{ transcript: string }>>;
        }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
      };
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) return;

    const rec = new SpeechRec();
    rec.lang = "en-IN";
    rec.interimResults = false;
    setListening(true);
    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript;
      if (transcript) {
        setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    rec.start();
  }

  if (loadingInit || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#fcfaf7] text-sm text-stone-500">
        Loading Twiggy Genie...
      </div>
    );
  }

  const activeOrder =
    orders.find((o) => o.status !== "DELIVERED" && o.status !== "CANCELLED") ??
    null;

  const dietLabel =
    user.diet === "veg"
      ? "Vegetarian"
      : user.diet === "jain"
        ? "Jain"
        : user.diet === "eggetarian"
          ? "Eggetarian"
          : "Non-veg";

  return (
    <div className="flex min-h-screen flex-col bg-[#fcfaf7] text-stone-900">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-stone-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-2.5">
          {/* Brand */}
          <button
            type="button"
            onClick={() => setActiveTab("chat")}
            className="flex items-center gap-2 text-left"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-orange-600 text-white shadow-xs">
              <UtensilsCrossed className="h-4 w-4" />
            </span>
            <span className="text-lg font-extrabold tracking-tight text-stone-900">
              Twiggy
            </span>
          </button>

          {/* Center Tabs */}
          <nav className="flex items-center gap-7 text-sm font-medium">
            <button
              type="button"
              onClick={() => setActiveTab("chat")}
              className={`inline-flex items-center gap-1.5 border-b-2 py-2 transition ${
                activeTab === "chat"
                  ? "border-orange-600 font-semibold text-orange-600"
                  : "border-transparent text-stone-600 hover:text-stone-900"
              }`}
            >
              <MessageSquare className="h-4 w-4" />
              Genie chat
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("explore")}
              className={`inline-flex items-center gap-1.5 border-b-2 py-2 transition ${
                activeTab === "explore"
                  ? "border-orange-600 font-semibold text-orange-600"
                  : "border-transparent text-stone-600 hover:text-stone-900"
              }`}
            >
              <Compass className="h-4 w-4" />
              Explore
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("orders")}
              className={`inline-flex items-center gap-1.5 border-b-2 py-2 transition ${
                activeTab === "orders"
                  ? "border-orange-600 font-semibold text-orange-600"
                  : "border-transparent text-stone-600 hover:text-stone-900"
              }`}
            >
              <ReceiptText className="h-4 w-4" />
              Orders
              {orders.length > 0 && (
                <span className="rounded-full bg-orange-100 px-1.5 py-0.5 text-[10px] font-bold text-orange-700">
                  {orders.length}
                </span>
              )}
            </button>
          </nav>

          {/* Right City & Account Controls */}
          <div className="flex items-center gap-2 text-xs">
            <label className="inline-flex items-center gap-1 rounded-full border border-stone-200 bg-white px-3 py-1.5 font-medium text-stone-800 shadow-2xs">
              <MapPin className="h-3.5 w-3.5 text-orange-600" />
              <select
                aria-label="City"
                value={user.city}
                onChange={(e) => void handleCityChange(e.target.value as City)}
                className="cursor-pointer bg-transparent outline-none"
              >
                {CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>

            {user.is_eval ? (
              <Link
                href="/login"
                className="inline-flex items-center gap-1.5 rounded-full border border-stone-200 bg-white px-3.5 py-1.5 font-semibold text-stone-800 shadow-2xs hover:bg-stone-50"
              >
                <UserIcon className="h-3.5 w-3.5" />
                Sign in
              </Link>
            ) : (
              <div className="flex items-center gap-1.5">
                <Link
                  href="/profile"
                  className="inline-flex items-center gap-1.5 rounded-full border border-stone-200 bg-white px-3 py-1.5 font-semibold text-stone-800 shadow-2xs hover:bg-stone-50"
                >
                  <UserIcon className="h-3.5 w-3.5 text-orange-600" />
                  {user.name}
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="rounded-full border border-stone-200 bg-white p-1.5 text-stone-500 hover:bg-red-50 hover:text-red-700"
                  aria-label="Logout"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Two-Pane Workspace */}
      <main className="mx-auto grid w-full max-w-7xl flex-1 gap-6 px-4 py-4 lg:h-[calc(100vh-61px)] lg:grid-cols-[1fr_340px] lg:overflow-hidden">
        {/* Left / Center Column */}
        <section className="flex min-h-0 min-w-0 flex-col">
          {activeTab === "explore" && (
            <div className="flex-1 overflow-y-auto pr-1">
              <ExploreTab
                user={user}
                cart={cart}
                onCartUpdated={refreshSidebar}
              />
            </div>
          )}

          {activeTab === "orders" && (
            <div className="flex-1 overflow-y-auto pr-1">
              <OrdersTab
                orders={orders}
                onOrderUpdated={(updated) =>
                  setOrders((prev) =>
                    prev.map((o) => (o.id === updated.id ? updated : o))
                  )
                }
                onAskGenie={() => setActiveTab("chat")}
              />
            </div>
          )}

          {activeTab === "chat" && (
            <div className="flex min-h-0 flex-1 flex-col">
              {/* Scrollable Chat History / Hero */}
              <div className="flex-1 space-y-5 overflow-y-auto pb-4 pr-2">
                {messages.length === 0 ? (
                  <div className="mx-auto flex max-w-2xl flex-col items-center pt-5 text-center">
                    <img
                      src="/images/genie.jpg"
                      alt="Twiggy Genie"
                      className="mb-3 h-20 w-20 rounded-full object-cover shadow-xs"
                    />
                    <h1 className="text-3xl font-extrabold tracking-tight text-stone-900 sm:text-4xl">
                      What are you{" "}
                      <span className="text-orange-600">craving?</span>
                    </h1>
                    <p className="mt-2 text-sm text-stone-500">
                      Tell me your budget, delivery time and what to avoid in{" "}
                      {user.city}.
                    </p>

                    {/* Featured Food Cards */}
                    <div className="mt-6 grid w-full grid-cols-3 gap-3.5">
                      {FEATURED_CARDS.map((card) => (
                        <button
                          key={card.label}
                          type="button"
                          onClick={() =>
                            void append({ role: "user", content: card.prompt })
                          }
                          className="group relative aspect-[4/3] overflow-hidden rounded-2xl border border-stone-200 bg-stone-100 text-left shadow-sm"
                        >
                          <img
                            src={card.image}
                            alt={card.label}
                            className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" />
                          <span className="absolute bottom-3 left-3.5 text-sm font-bold text-white">
                            {card.label}
                          </span>
                        </button>
                      ))}
                    </div>

                    {/* Quick Chips */}
                    <div className="mt-5 flex flex-wrap justify-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          void append({
                            role: "user",
                            content: "Order something spicy under ₹300",
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-full border border-stone-200 bg-white px-3.5 py-1.5 text-xs font-medium text-stone-700 shadow-2xs hover:border-orange-300 hover:bg-orange-50"
                      >
                        🔥 Something spicy
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void append({
                            role: "user",
                            content: "Compare meals under ₹300",
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-full border border-stone-200 bg-white px-3.5 py-1.5 text-xs font-medium text-stone-700 shadow-2xs hover:border-orange-300 hover:bg-orange-50"
                      >
                        <Scale className="h-3.5 w-3.5 text-orange-600" />
                        Compare under ₹300
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void append({
                            role: "user",
                            content: "Find something that arrives in 30 mins",
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-full border border-stone-200 bg-white px-3.5 py-1.5 text-xs font-medium text-stone-700 shadow-2xs hover:border-orange-300 hover:bg-orange-50"
                      >
                        <Clock className="h-3.5 w-3.5 text-orange-600" />
                        In 30 mins
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void append({
                            role: "user",
                            content: "Surprise me",
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-full border border-stone-200 bg-white px-3.5 py-1.5 text-xs font-medium text-stone-700 shadow-2xs hover:border-orange-300 hover:bg-orange-50"
                      >
                        <Sparkles className="h-3.5 w-3.5 text-orange-600" />
                        Surprise me
                      </button>
                      {preferences?.usual_restaurant && (
                        <button
                          type="button"
                          onClick={() =>
                            void append({
                              role: "user",
                              content: `Order my usual from ${preferences.usual_restaurant!.restaurant_name}`,
                            })
                          }
                          className="inline-flex items-center gap-1.5 rounded-full border border-orange-300 bg-orange-50 px-3.5 py-1.5 text-xs font-semibold text-orange-800 hover:bg-orange-100"
                        >
                          ⭐ Your usual (
                          {preferences.usual_restaurant.restaurant_name})
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-6 pt-2">
                    {messages.map((m, idx) => {
                      const previewCard =
                        m.role === "assistant"
                          ? getPreviewFromToolInvocations(m.toolInvocations)
                          : null;
                      const isLatest = idx === messages.length - 1;
                      const showConfirmButtons =
                        previewCard &&
                        isLatest &&
                        !confirmedPreviewIds[previewCard.confirmation_id] &&
                        cart &&
                        cart.items.length > 0;

                      return (
                        <div
                          key={m.id}
                          className={`flex ${
                            m.role === "user" ? "justify-end" : "justify-start"
                          }`}
                        >
                          {m.role === "user" ? (
                            <div className="max-w-[78%] rounded-2xl bg-orange-100/80 px-4 py-2.5 text-sm font-medium text-stone-900">
                              {m.content}
                            </div>
                          ) : (
                            <div className="w-full max-w-[88%] space-y-2">
                              <div className="flex items-center gap-2">
                                <img
                                  src="/images/genie.jpg"
                                  alt="Genie"
                                  className="h-6 w-6 rounded-full object-cover"
                                />
                                <span className="text-xs font-bold text-stone-900">
                                  Genie
                                </span>
                                {m.content && (
                                  <button
                                    type="button"
                                    onClick={() => speakText(m.content)}
                                    className="rounded p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
                                    aria-label="Read aloud"
                                  >
                                    <Volume2 className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>

                              <ToolTrace invocations={m.toolInvocations} />

                              {m.content && (
                                <div className="whitespace-pre-wrap text-sm leading-relaxed text-stone-800">
                                  {m.content}
                                </div>
                              )}

                              {previewCard && (
                                <div className="space-y-3">
                                  <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
                                    <div className="text-sm font-bold text-stone-900">
                                      {previewCard.restaurant_name}
                                    </div>
                                    <div className="text-xs text-stone-500">
                                      {previewCard.eta_minutes} min ·{" "}
                                      {previewCard.delivery_address}
                                    </div>

                                    <div className="mt-3 space-y-2 border-b border-dashed border-stone-200 pb-3 text-xs">
                                      {previewCard.items.map((item) => (
                                        <div key={item.dish_id}>
                                          <div className="flex justify-between font-medium text-stone-900">
                                            <span>
                                              {item.quantity} × {item.dish_name}
                                            </span>
                                            <span>
                                              ₹{item.quantity * item.unit_price}
                                            </span>
                                          </div>
                                          {(item.veg_type ||
                                            typeof item.spice_level ===
                                              "number") && (
                                            <div className="mt-0.5 text-[11px] text-stone-500">
                                              {item.veg_type === "veg"
                                                ? "Veg"
                                                : item.veg_type === "egg"
                                                  ? "Egg"
                                                  : "Non-veg"}
                                              {typeof item.spice_level ===
                                              "number"
                                                ? ` · Spice ${item.spice_level}/5`
                                                : ""}
                                              {item.allergens &&
                                              item.allergens.length > 0
                                                ? ` · Contains ${item.allergens.join(", ")}`
                                                : " · No listed allergens"}
                                            </div>
                                          )}
                                        </div>
                                      ))}
                                    </div>

                                    <div className="mt-2.5 flex justify-between text-sm font-bold text-stone-900">
                                      <span>Total</span>
                                      <span>₹{previewCard.total_amount}</span>
                                    </div>

                                    <div className="mt-3 space-y-1 rounded-xl bg-emerald-50/90 px-3 py-2.5 text-xs text-emerald-900">
                                      <div className="flex items-center gap-1.5">
                                        <Clock className="h-3.5 w-3.5 text-emerald-700" />
                                        <span>
                                          {previewCard.prep_minutes ?? 15} min
                                          prep +{" "}
                                          {previewCard.travel_minutes ?? 10} min
                                          travel
                                          {typeof previewCard.distance_km ===
                                          "number"
                                            ? ` · ${previewCard.distance_km} km`
                                            : ""}
                                        </span>
                                      </div>
                                      {user.default_budget !== null && (
                                        <div className="flex items-center gap-1.5">
                                          <Wallet className="h-3.5 w-3.5 text-emerald-700" />
                                          <span>
                                            ₹
                                            {user.default_budget -
                                              previewCard.total_amount}{" "}
                                            left from your ₹{user.default_budget}{" "}
                                            limit
                                          </span>
                                        </div>
                                      )}
                                    </div>
                                  </div>

                                  {showConfirmButtons && (
                                    <div>
                                      <div className="flex gap-2">
                                        <button
                                          type="button"
                                          disabled={isLoading}
                                          onClick={() => {
                                            setConfirmedPreviewIds((prev) => ({
                                              ...prev,
                                              [previewCard.confirmation_id]: true,
                                            }));
                                            void append({
                                              role: "user",
                                              content:
                                                previewCard.requires_high_value_confirm
                                                  ? `Yes, I confirm placing this high-value order above ₹2,000 (confirmation_id=${previewCard.confirmation_id}).`
                                                  : `Yes, place the order (confirmation_id=${previewCard.confirmation_id}).`,
                                            });
                                          }}
                                          className="rounded-xl bg-orange-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-orange-700 disabled:opacity-50"
                                        >
                                          Yes, place order
                                        </button>
                                        <button
                                          type="button"
                                          disabled={isLoading}
                                          onClick={() =>
                                            void append({
                                              role: "user",
                                              content:
                                                "Not now, keep it in cart.",
                                            })
                                          }
                                          className="rounded-xl border border-stone-200 bg-stone-100 px-4 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-200"
                                        >
                                          Not now
                                        </button>
                                      </div>
                                      <div className="mt-1.5 text-[11px] text-stone-400">
                                        <ReviewCountdown
                                          expiresAt={previewCard.expires_at}
                                        />
                                      </div>
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {isLoading && (
                      <div className="flex items-center gap-2 text-xs text-stone-500">
                        <span className="h-2 w-2 animate-ping rounded-full bg-orange-500" />
                        <span>Genie is searching & checking guardrails...</span>
                      </div>
                    )}

                    {error && (
                      <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                        {error.message}
                      </div>
                    )}
                    <div ref={chatEndRef} />
                  </div>
                )}
              </div>

              {/* Anchored Bottom Composer */}
              <div className="shrink-0 space-y-2 pt-2">
                {messages.length > 0 && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => setMessages([])}
                      className="inline-flex items-center gap-1 rounded-full border border-stone-200 bg-white px-3 py-1 text-xs font-medium text-stone-700 shadow-xs hover:bg-stone-50"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      New chat
                    </button>
                  </div>
                )}

                <form
                  onSubmit={handleSubmit}
                  className="flex items-center gap-2 rounded-full border border-stone-200 bg-white px-3 py-2 shadow-md"
                >
                  <button
                    type="button"
                    onClick={() => setPrefsModalOpen(true)}
                    className="rounded-full p-2 text-stone-500 hover:bg-stone-100 hover:text-stone-800"
                    aria-label="Edit dietary preferences"
                  >
                    <SlidersHorizontal className="h-4 w-4" />
                  </button>
                  <input
                    value={input}
                    onChange={handleInputChange}
                    placeholder="Ask Genie to find food, edit your cart or track an order..."
                    className="flex-1 bg-transparent text-sm text-stone-900 outline-none placeholder:text-stone-400"
                  />
                  <button
                    type="button"
                    onClick={toggleVoiceInput}
                    className={`rounded-full p-2 transition ${
                      listening
                        ? "bg-red-100 text-red-600"
                        : "text-stone-500 hover:bg-stone-100 hover:text-stone-800"
                    }`}
                    aria-label="Voice input"
                  >
                    {listening ? (
                      <MicOff className="h-4 w-4" />
                    ) : (
                      <Mic className="h-4 w-4" />
                    )}
                  </button>
                  <button
                    type="submit"
                    disabled={isLoading || !input.trim()}
                    className="flex h-9 w-9 items-center justify-center rounded-full bg-orange-600 text-white hover:bg-orange-700 disabled:opacity-40"
                    aria-label="Send message"
                  >
                    <Send className="h-4 w-4" />
                  </button>
                </form>

                <p className="text-center text-[11px] text-stone-400">
                  Simulated orders only. No real payments or deliveries.
                </p>
              </div>
            </div>
          )}
        </section>

        {/* Right Sidebar (Cart + Preferences + Active Order + MCP Connect) */}
        <aside className="space-y-4 overflow-y-auto pb-6 pr-1">
          <CartPanel
            cart={cart}
            onRefreshCart={refreshSidebar}
            onOrderPlaced={(newOrder) => {
              setOrders((prev) => [newOrder, ...prev]);
              setActiveTab("orders");
            }}
          />

          <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-bold text-stone-900">
                Your preferences
              </h2>
              <button
                type="button"
                onClick={() => setPrefsModalOpen(true)}
                className="text-xs font-semibold text-orange-600 hover:underline"
              >
                Edit
              </button>
            </div>
            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-stone-500">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                  Diet
                </span>
                <span className="font-semibold text-stone-900">{dietLabel}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-stone-500">
                  <ShieldCheck className="h-3.5 w-3.5 text-amber-600" />
                  Allergies
                </span>
                <span className="font-semibold text-stone-900">
                  {user.allergens.length > 0
                    ? user.allergens.join(", ")
                    : "None"}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-stone-500">
                  <Wallet className="h-3.5 w-3.5 text-stone-500" />
                  Budget
                </span>
                <span className="font-semibold text-stone-900">
                  {user.default_budget !== null
                    ? `₹${user.default_budget}`
                    : "No cap"}
                </span>
              </div>
            </div>
          </section>

          {activeOrder && activeTab !== "orders" && (
            <OrderTracker
              order={activeOrder}
              onOrderUpdated={(updated) =>
                setOrders((prev) =>
                  prev.map((o) => (o.id === updated.id ? updated : o))
                )
              }
            />
          )}

          <button
            type="button"
            onClick={() => setMcpModalOpen(true)}
            className="flex w-full items-center justify-center gap-2 rounded-2xl border border-stone-200 bg-white px-4 py-2.5 text-xs font-semibold text-stone-700 shadow-xs hover:bg-stone-50"
          >
            <Plug className="h-3.5 w-3.5 text-orange-600" />
            Connect an AI assistant
          </button>
        </aside>
      </main>

      <PreferencesModal
        key={`${user.id}-${user.city}-${user.diet}-${user.allergens.join(",")}-${user.default_budget ?? ""}`}
        user={user}
        open={prefsModalOpen}
        onClose={() => setPrefsModalOpen(false)}
        onSaved={(updated) => {
          setUser(updated);
          void refreshSidebar();
        }}
      />

      <McpConnectModal
        user={user}
        open={mcpModalOpen}
        onClose={() => setMcpModalOpen(false)}
      />
    </div>
  );
}
