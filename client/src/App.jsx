import { useEffect, useRef, useState } from "react";
import "./App.css";

const API_BASE = import.meta.env.VITE_API_URL || "";

const QUICK_PROMPTS = [
  "Find me a veg restaurant in Bengaluru under 500",
  "Show me a different restaurant",
  "View my cart",
  "Yes, place the order",
];

const ORDER_STEPS = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
];

function normalizeDiet(d) {
  const val = String(d || "veg").toLowerCase().trim();
  if (val === "non-veg" || val === "nonveg") return "nonveg";
  if (val === "jain") return "jain";
  if (val === "eggetarian") return "eggetarian";
  return "veg";
}

function renderFormattedText(text) {
  const lines = String(text || "").split(/\r?\n/);
  const blocks = [];
  let listItems = [];

  const renderInline = (str) => {
    const parts = str.split(/(\*\*.*?\*\*)/g);
    return parts.map((part, idx) => {
      if (part.startsWith("**") && part.endsWith("**")) {
        return <strong key={idx}>{part.slice(2, -2)}</strong>;
      }
      return <span key={idx}>{part}</span>;
    });
  };

  const flushList = (keyPrefix) => {
    if (listItems.length > 0) {
      blocks.push(
        <ul key={`ul-${keyPrefix}`}>
          {listItems.map((item, idx) => (
            <li key={idx}>{renderInline(item)}</li>
          ))}
        </ul>
      );
      listItems = [];
    }
  };

  lines.forEach((rawLine, i) => {
    const line = rawLine.trim();
    if (!line) {
      flushList(i);
      return;
    }
    if (line.startsWith("- ") || line.startsWith("* ")) {
      listItems.push(line.slice(2));
    } else {
      flushList(i);
      blocks.push(<p key={`p-${i}`}>{renderInline(line)}</p>);
    }
  });
  flushList("end");
  return blocks;
}

export default function App() {
  const [messages, setMessages] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("twiggy_messages")) || [];
    } catch {
      return [];
    }
  });
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [backendStatus, setBackendStatus] = useState("checking"); // "online" | "waking" | "offline"
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [selectedDishes, setSelectedDishes] = useState({});
  const [cart, setCart] = useState({
    items: [],
    subtotal: 0,
    delivery_fee: 0,
    total: 0,
  });
  const [activeOrder, setActiveOrder] = useState(null);

  const [prefs, setPrefs] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("twiggy_prefs"));
      if (saved) return { ...saved, diet: normalizeDiet(saved.diet) };
    } catch {
      // ignore
    }
    return {
      diet: "veg",
      city: "Bengaluru",
      budget: 500,
      allergens: "peanuts",
    };
  });

  const endRef = useRef(null);

  useEffect(() => {
    localStorage.setItem("twiggy_messages", JSON.stringify(messages));
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  useEffect(() => {
    localStorage.setItem("twiggy_prefs", JSON.stringify(prefs));
  }, [prefs]);

  async function getOrCreateToken(activePrefs = prefs, forceNew = false) {
    if (!forceNew) {
      const saved = localStorage.getItem("twiggy_token");
      if (saved) return saved;
    }

    const tokenRes = await fetch(`${API_BASE}/api/eval/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        diet: normalizeDiet(activePrefs.diet),
        city: activePrefs.city,
        budget: Number(activePrefs.budget) || 500,
        allergens: String(activePrefs.allergens || "")
          .split(",")
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean),
      }),
    });

    const ct = tokenRes.headers.get("content-type") || "";
    if (!tokenRes.ok || !ct.includes("application/json")) {
      setBackendStatus("offline");
      const errBody = await tokenRes.text();
      throw new Error(
        errBody || "Backend on port 5000 is not responding with JSON."
      );
    }

    const { token } = await tokenRes.json();
    localStorage.setItem("twiggy_token", token);
    setBackendStatus("online");
    return token;
  }

  async function refreshCart(activePrefs = prefs) {
    try {
      const token = await getOrCreateToken(activePrefs, false);
      const res = await fetch(`${API_BASE}/api/cart`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setCart(data);
      }
    } catch {
      // ignore background refresh errors
    }
  }

  function adjustCartQty(item, delta) {
    if (loading) return;
    if (delta > 0) {
      sendMessage(`Add 1 more ${item.name} to my cart`);
    } else if (item.quantity <= 1) {
      sendMessage(`Remove ${item.name} from my cart`);
    } else {
      sendMessage(`Reduce quantity of ${item.name} by 1 in my cart`);
    }
  }

  function updateDishSelection(dishTitle, delta) {
    setSelectedDishes((prev) => {
      const nextQty = (prev[dishTitle] || 0) + delta;
      if (nextQty <= 0) {
        const copy = { ...prev };
        delete copy[dishTitle];
        return copy;
      }
      return { ...prev, [dishTitle]: nextQty };
    });
  }

  function submitSelectedDishes() {
    const entries = Object.entries(selectedDishes);
    if (entries.length === 0 || loading) return;
    const summary = entries.map(([name, qty]) => `${qty}x ${name}`).join(", ");
    setSelectedDishes({});
    sendMessage(`Add to my cart: ${summary}`);
  }

  useEffect(() => {
    const orderId = activeOrder?.order_id || activeOrder?._id;
    if (
      !orderId ||
      activeOrder?.status === "DELIVERED" ||
      activeOrder?.status === "CANCELLED"
    ) {
      return;
    }

    const id = setInterval(async () => {
      try {
        const token = localStorage.getItem("twiggy_token");
        if (!token) return;
        const res = await fetch(`${API_BASE}/api/orders/${orderId}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const data = await res.json();
          setActiveOrder(data);
        }
      } catch {
        // ignore polling error
      }
    }, 5000);

    return () => clearInterval(id);
  }, [activeOrder?.order_id, activeOrder?._id, activeOrder?.status]);

  useEffect(() => {
    let active = true;
    async function checkHealth() {
      const wakeTimer = setTimeout(() => {
        if (active) {
          setBackendStatus((prev) => (prev === "online" ? "online" : "waking"));
        }
      }, 2000);

      try {
        const res = await fetch(`${API_BASE}/api/health`);
        clearTimeout(wakeTimer);
        const ct = res.headers.get("content-type") || "";
        if (active) {
          setBackendStatus(
            res.ok && ct.includes("application/json") ? "online" : "offline"
          );
        }
      } catch {
        clearTimeout(wakeTimer);
        if (active) setBackendStatus("offline");
      }
    }
    checkHealth();
    refreshCart();
    const id = setInterval(checkHealth, 12000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, []);

  async function sendMessage(textOverride, prefsOverride, forceNewToken = false) {
    const activePrefs = prefsOverride || prefs;
    const text = (textOverride ?? input).trim();
    if (!text || loading) return;

    const nowTime = new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });

    const userMsg = { role: "user", content: text, time: nowTime };
    const assistantPlaceholder = {
      role: "assistant",
      content: "",
      tools: [],
      cards: [],
      guardrail: null,
      time: nowTime,
    };

    const nextMessages = [...messages, userMsg];
    setMessages([...nextMessages, assistantPlaceholder]);
    setInput("");
    setLoading(true);

    const updateLastAssistant = (patch) => {
      setMessages((prev) => {
        const copy = [...prev];
        const last = copy[copy.length - 1];
        if (last && last.role === "assistant") {
          copy[copy.length - 1] = { ...last, ...patch };
        }
        return copy;
      });
    };

    try {
      const token = await getOrCreateToken(activePrefs, forceNewToken);

      const res = await fetch(`${API_BASE}/api/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          messages: nextMessages
            .slice(-6)
            .map(({ role, content }) => ({ role, content })),
          message: text,
        }),
      });

      if (!res.ok) {
        const errText = await res.text();
        throw new Error(errText || `HTTP ${res.status}`);
      }

      const reader = res.body?.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let reply = "";
      const toolsUsed = [];
      const restaurantCards = [];
      const dishCards = [];
      let guardrailNote = null;

      const extractCardsFromToolResult = (name, result) => {
        if (!result) return;
        const rawStr = JSON.stringify(result);
        if (
          rawStr.includes("ALLERGEN_VIOLATION") ||
          rawStr.includes("DIET_VIOLATION") ||
          rawStr.includes("[REDACTED]")
        ) {
          guardrailNote = rawStr.includes("[REDACTED]")
            ? "Prompt injection sanitized"
            : "Dietary / allergen guardrail enforced";
        }

        if (name === "search_restaurants") {
          const list = Array.isArray(result)
            ? result
            : result.restaurants || [];
          list.slice(0, 4).forEach((r) => {
            if (r?.name) {
              restaurantCards.push({
                kind: "restaurant",
                title: r.name,
                subtitle: r.cuisine || r.city || "",
                meta: [
                  r.rating ? `${r.rating} ★` : null,
                  r.eta ? `${r.eta} min` : null,
                ]
                  .filter(Boolean)
                  .join(" • "),
                actionLabel: "View Menu",
                actionPrompt: `Show me the menu for ${r.name}`,
              });
            }
          });
        } else if (name === "get_menu") {
          const list = Array.isArray(result)
            ? result
            : result.dishes || result.menu || [];
          list.slice(0, 6).forEach((d) => {
            if (d?.name) {
              dishCards.push({
                kind: "dish",
                title: d.name,
                diet: d.diet || "",
                subtitle: d.price != null ? `₹${d.price}` : "",
                meta: d.restaurant_name || "",
                actionLabel: "Add",
                actionPrompt: `Add 1 ${d.name} to my cart`,
              });
            }
          });
        }
      };

      const handleEvent = (line) => {
        const trimmed = line.trim();
        if (!trimmed.startsWith("data:")) return;
        const payload = trimmed.slice(5).trim();
        if (!payload || payload === "[DONE]") return;

        try {
          const evt = JSON.parse(payload);
          if (evt.type === "tool_call" && evt.name) {
            if (!toolsUsed.includes(evt.name)) {
              toolsUsed.push(evt.name);
              updateLastAssistant({ tools: [...toolsUsed] });
            }
          } else if (evt.type === "tool_result" && evt.result) {
            extractCardsFromToolResult(evt.name, evt.result);

            const isCartAction =
              toolsUsed.includes("add_to_cart") ||
              toolsUsed.includes("view_cart") ||
              toolsUsed.includes("preview_order") ||
              toolsUsed.includes("place_order");

            const cardsToShow = isCartAction
              ? []
              : dishCards.length > 0
              ? dishCards
              : restaurantCards;

            updateLastAssistant({
              cards: [...cardsToShow],
              guardrail: guardrailNote,
            });
            if (
              (evt.name === "place_order" || evt.name === "track_order") &&
              evt.result.order_id &&
              !evt.result.error
            ) {
              setActiveOrder(evt.result);
            }
            if (
              evt.name === "cancel_order" &&
              evt.result.status === "CANCELLED"
            ) {
              setActiveOrder(evt.result);
            }
          } else if (evt.type === "token" && evt.text) {
            reply += evt.text;
            updateLastAssistant({ content: reply, tools: [...toolsUsed] });
          } else if (typeof evt.text === "string" && evt.text) {
            reply += evt.text;
            updateLastAssistant({ content: reply, tools: [...toolsUsed] });
          } else if (evt.type === "error" && evt.message) {
            reply += `Error: ${evt.message}`;
            updateLastAssistant({ content: reply, tools: [...toolsUsed] });
          } else if (evt.error) {
            reply += `Error: ${evt.error}`;
            updateLastAssistant({ content: reply, tools: [...toolsUsed] });
          }
        } catch {
          reply += payload;
          updateLastAssistant({ content: reply, tools: [...toolsUsed] });
        }
      };

      if (reader) {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const parts = buffer.split(/\r?\n\r?\n/);
          buffer = parts.pop() || "";
          for (const part of parts) {
            part.split(/\r?\n/).forEach(handleEvent);
          }
        }
        if (buffer.trim()) {
          buffer.split(/\r?\n/).forEach(handleEvent);
        }
      } else {
        const raw = await res.text();
        raw.split(/\r?\n/).forEach(handleEvent);
      }

      if (!reply.trim()) {
        updateLastAssistant({
          content: "No response from server.",
          tools: [...toolsUsed],
        });
      }

      if (
        toolsUsed.includes("add_to_cart") ||
        toolsUsed.includes("view_cart") ||
        toolsUsed.includes("place_order")
      ) {
        refreshCart(activePrefs);
      }
    } catch (err) {
      updateLastAssistant({
        content: `Request failed: ${err.message}`,
        tools: [],
      });
    } finally {
      setLoading(false);
    }
  }

  async function handleApplyPreferences(e) {
    e.preventDefault();
    const cleanPrefs = {
      ...prefs,
      city: prefs.city.trim() || "Bengaluru",
      diet: normalizeDiet(prefs.diet),
      budget: Number(prefs.budget) || 500,
    };
    setPrefs(cleanPrefs);
    localStorage.setItem("twiggy_prefs", JSON.stringify(cleanPrefs));
    setSidebarOpen(false);
    setSelectedDishes({});
    setCart({ items: [], subtotal: 0, delivery_fee: 0, total: 0 });
    setActiveOrder(null);

    const allergenNote = cleanPrefs.allergens?.trim()
      ? `, avoiding ${cleanPrefs.allergens.trim()}`
      : "";
    const prompt = `Find me ${cleanPrefs.diet} restaurants in ${cleanPrefs.city} under \u20B9${cleanPrefs.budget}${allergenNote}`;
    sendMessage(prompt, cleanPrefs, true);
  }

  const backendUp = backendStatus === "online";
  const cartCount =
    cart.items?.reduce((sum, i) => sum + (i.quantity || 1), 0) || 0;
  const selectedTotalQty = Object.values(selectedDishes).reduce(
    (sum, q) => sum + q,
    0
  );
  const activeOrderStep = activeOrder?.status
    ? ORDER_STEPS.indexOf(activeOrder.status)
    : -1;

  return (
    <div className="app-shell">
      {(sidebarOpen || cartOpen) && (
        <div
          className="drawer-backdrop"
          onClick={() => {
            setSidebarOpen(false);
            setCartOpen(false);
          }}
          aria-hidden="true"
        />
      )}

      <aside className={`sidebar ${sidebarOpen ? "open" : ""}`}>
        <div className="sidebar-top">
          <div className="brand">
            <div className="brand-icon">T</div>
            <div>
              <h1>Twiggy Genie</h1>
              <p>AI Food-Ordering Agent</p>
            </div>
          </div>
          <button
            className="close-drawer-btn"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close preferences"
          >
            {"\u2715"}
          </button>
        </div>

        <div
          className={`status-pill ${
            backendUp
              ? "online"
              : backendStatus === "waking"
              ? "waking"
              : "offline"
          }`}
        >
          <span className="status-dot" />
          {backendStatus === "online"
            ? "Backend online"
            : backendStatus === "waking"
            ? "Waking up Genie server..."
            : "Backend offline (Start server.js)"}
        </div>

        <form className="panel" onSubmit={handleApplyPreferences}>
          <p className="panel-title">User Preferences</p>
          <div className="field">
            <label htmlFor="pref-city">City</label>
            <input
              id="pref-city"
              value={prefs.city}
              onChange={(e) => setPrefs({ ...prefs, city: e.target.value })}
              placeholder="Bengaluru"
            />
          </div>
          <div className="field">
            <label htmlFor="pref-diet">Diet</label>
            <select
              id="pref-diet"
              value={normalizeDiet(prefs.diet)}
              onChange={(e) => setPrefs({ ...prefs, diet: e.target.value })}
            >
              <option value="veg">Veg</option>
              <option value="jain">Jain</option>
              <option value="eggetarian">Eggetarian</option>
              <option value="nonveg">Non-Veg</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="pref-budget">Max Budget ({"\u20B9"})</label>
            <input
              id="pref-budget"
              type="number"
              min="50"
              value={prefs.budget}
              onChange={(e) => setPrefs({ ...prefs, budget: e.target.value })}
            />
          </div>
          <div className="field">
            <label htmlFor="pref-allergens">Exclude Allergens</label>
            <input
              id="pref-allergens"
              value={prefs.allergens}
              onChange={(e) =>
                setPrefs({ ...prefs, allergens: e.target.value })
              }
              placeholder="peanuts, gluten"
            />
          </div>
          <button
            className="submit-prefs-btn"
            type="submit"
            disabled={loading}
          >
            {loading ? "Applying..." : "Save & Ask Genie"}
          </button>
        </form>

        <button
          className="clear-btn"
          onClick={() => {
            setMessages([]);
            setSelectedDishes({});
            setCart({ items: [], subtotal: 0, delivery_fee: 0, total: 0 });
            setActiveOrder(null);
            localStorage.removeItem("twiggy_messages");
            localStorage.removeItem("twiggy_token");
            setSidebarOpen(false);
          }}
        >
          Clear Conversation
        </button>
      </aside>

      <main className="chat-main">
        {backendStatus === "waking" && (
          <div className="cold-start-banner">
            Waking up Genie server... Render free tier can take a few seconds on
            first request.
          </div>
        )}

        <header className="chat-header">
          <div className="header-info">
            <button
              className="menu-btn"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open preferences"
            >
              {"\u2630"} Preferences
            </button>
            <div>
              <h2>Order Assistant</h2>
              <span className="header-meta">
                {prefs.city} {"\u2022"}{" "}
                {normalizeDiet(prefs.diet).toUpperCase()} {"\u2022"} Under{" "}
                {"\u20B9"}
                {prefs.budget}
                {prefs.allergens?.trim() ? ` \u2022 No ${prefs.allergens}` : ""}
              </span>
            </div>
          </div>

          <div className="header-actions">
            <button
              className="cart-toggle-btn"
              onClick={() => {
                refreshCart();
                setCartOpen((v) => !v);
              }}
            >
              {"\uD83D\uDED2"} Cart ({cartCount})
            </button>
            <div
              className={`header-dot ${backendUp ? "online" : "offline"}`}
              title={backendUp ? "Online" : "Offline"}
            />
          </div>
        </header>

        {activeOrder && (
          <div className="order-tracker">
            <div className="order-tracker-head">
              <strong>
                Order {activeOrder.order_id || activeOrder._id}
              </strong>
              <span
                className={`order-status-badge ${String(
                  activeOrder.status || ""
                ).toLowerCase()}`}
              >
                {activeOrder.status}
              </span>
            </div>
            {activeOrder.status !== "CANCELLED" && (
              <div className="order-steps">
                {ORDER_STEPS.map((step, idx) => (
                  <div
                    key={step}
                    className={`order-step ${
                      idx <= activeOrderStep ? "done" : ""
                    }`}
                  >
                    <span className="order-step-dot" />
                    <span className="order-step-label">
                      {step.replace(/_/g, " ")}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <section className="messages">
          {messages.length === 0 ? (
            <div className="welcome">
              <div className="welcome-badge">Smart Food Concierge</div>
              <h2>What are you craving today?</h2>
              <p>
                Set your preferences on the left and hit{" "}
                <strong>Save &amp; Ask Genie</strong>, or pick a quick prompt
                below.
              </p>
              <div className="chip-grid">
                {QUICK_PROMPTS.map((q) => (
                  <button key={q} className="chip" onClick={() => sendMessage(q)}>
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m, i) => (
              <div key={i} className={`msg-row ${m.role}`}>
                {m.role === "assistant" &&
                  (m.tools?.length > 0 || m.guardrail) && (
                    <div className="tool-badges">
                      {m.tools?.map((tool) => (
                        <span key={tool} className="tool-badge">
                          {"\u2699"} {tool}
                        </span>
                      ))}
                      {m.guardrail && (
                        <span className="guardrail-badge">
                          {"\uD83D\uDEE1"} {m.guardrail}
                        </span>
                      )}
                    </div>
                  )}
                <div className="bubble">
                  {m.role === "assistant" ? (
                    m.content ? (
                      renderFormattedText(m.content)
                    ) : (
                      <div className="typing">
                        <span />
                        <span />
                        <span />
                      </div>
                    )
                  ) : (
                    m.content
                  )}
                </div>

                {m.role === "assistant" && m.cards?.length > 0 && (
                  <div className="result-cards-wrap">
                    <div className="result-cards-row">
                      {m.cards.map((card, idx) => {
                        const qty = selectedDishes[card.title] || 0;
                        return (
                          <div
                            key={idx}
                            className={`result-card ${
                              qty > 0 ? "selected" : ""
                            }`}
                          >
                            <div className="result-card-top">
                              <strong>{card.title}</strong>
                              {card.diet && (
                                <span
                                  className={`diet-pill ${card.diet.toLowerCase()}`}
                                >
                                  {card.diet.toUpperCase()}
                                </span>
                              )}
                            </div>
                            {card.subtitle && (
                              <div className="result-card-sub">
                                {card.subtitle}
                              </div>
                            )}
                            {card.meta && (
                              <div className="result-card-meta">
                                {card.meta}
                              </div>
                            )}

                            {card.kind === "dish" ? (
                              qty > 0 ? (
                                <div className="card-qty-controls">
                                  <button
                                    type="button"
                                    className="qty-btn"
                                    disabled={loading}
                                    onClick={() =>
                                      updateDishSelection(card.title, -1)
                                    }
                                    aria-label={`Decrease ${card.title}`}
                                  >
                                    -
                                  </button>
                                  <span>{qty}</span>
                                  <button
                                    type="button"
                                    className="qty-btn"
                                    disabled={loading}
                                    onClick={() =>
                                      updateDishSelection(card.title, 1)
                                    }
                                    aria-label={`Increase ${card.title}`}
                                  >
                                    +
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  className="result-card-btn"
                                  disabled={loading}
                                  onClick={() =>
                                    updateDishSelection(card.title, 1)
                                  }
                                >
                                  Add
                                </button>
                              )
                            ) : (
                              <button
                                type="button"
                                className="result-card-btn"
                                disabled={loading}
                                onClick={() => sendMessage(card.actionPrompt)}
                              >
                                {card.actionLabel}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {m.cards[0]?.kind === "dish" && selectedTotalQty > 0 && (
                      <button
                        type="button"
                        className="batch-submit-btn"
                        disabled={loading}
                        onClick={submitSelectedDishes}
                      >
                        Submit ({selectedTotalQty}{" "}
                        {selectedTotalQty === 1 ? "item" : "items"}) to Cart
                      </button>
                    )}
                  </div>
                )}

                {m.time && <span className="msg-time">{m.time}</span>}
              </div>
            ))
          )}
          <div ref={endRef} />
        </section>

        <div className="composer-wrap">
          {messages.length > 0 && (
            <div className="quick-bar">
              {QUICK_PROMPTS.map((q) => (
                <button
                  key={q}
                  className="chip"
                  disabled={loading}
                  onClick={() => sendMessage(q)}
                >
                  {q}
                </button>
              ))}
            </div>
          )}
          <form
            className="composer"
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask in any language for restaurants, dishes, or your cart..."
            />
            <button
              className="send-btn"
              type="submit"
              disabled={loading || !input.trim()}
            >
              Send
            </button>
          </form>
        </div>
      </main>

      {cartOpen && (
        <aside className="cart-panel">
          <div className="sidebar-top">
            <h3>Live Cart</h3>
            <button
              className="close-drawer-btn"
              onClick={() => setCartOpen(false)}
            >
              {"\u2715"}
            </button>
          </div>

          {!cart.items || cart.items.length === 0 ? (
            <p className="cart-empty">
              Your cart is empty. Ask Genie to add a dish!
            </p>
          ) : (
            <>
              <div className="cart-items">
                {cart.items.map((item) => (
                  <div key={item.dish_id} className="cart-item">
                    <div className="cart-item-info">
                      <strong>{item.name}</strong>
                      <div className="cart-qty-controls">
                        <button
                          className="qty-btn"
                          disabled={loading}
                          onClick={() => adjustCartQty(item, -1)}
                          aria-label={`Decrease ${item.name}`}
                        >
                          {item.quantity <= 1 ? "\u2715" : "-"}
                        </button>
                        <span>{item.quantity}</span>
                        <button
                          className="qty-btn"
                          disabled={loading}
                          onClick={() => adjustCartQty(item, 1)}
                          aria-label={`Increase ${item.name}`}
                        >
                          +
                        </button>
                      </div>
                    </div>
                    <span className="cart-item-price">
                      {"\u20B9"}
                      {item.price * item.quantity}
                    </span>
                  </div>
                ))}
              </div>

              <div className="cart-totals">
                <div>
                  <span>Subtotal</span>
                  <span>
                    {"\u20B9"}
                    {cart.subtotal}
                  </span>
                </div>
                <div>
                  <span>Delivery</span>
                  <span>
                    {"\u20B9"}
                    {cart.delivery_fee}
                  </span>
                </div>
                <div className="cart-grand">
                  <span>Total</span>
                  <span>
                    {"\u20B9"}
                    {cart.total}
                  </span>
                </div>
              </div>

              <button
                className="add-more-btn"
                disabled={loading}
                onClick={() => {
                  setCartOpen(false);
                  sendMessage("Show me more dishes from this restaurant menu");
                }}
              >
                + Add more items
              </button>

              <button
                className="clear-btn"
                style={{
                  color: "#0f172a",
                  borderColor: "#cbd5e1",
                  background: "#f8fafc",
                }}
                disabled={loading}
                onClick={() => {
                  setCartOpen(false);
                  sendMessage("Preview my order");
                }}
              >
                Preview Order
              </button>

              <button
                className="submit-prefs-btn"
                disabled={loading}
                onClick={() => {
                  setCartOpen(false);
                  if (cart.total > 2000) {
                    sendMessage(
                      `Preview my order and confirm high value total of ₹${cart.total}, then place the order.`
                    );
                  } else {
                    sendMessage("Preview my order and place the order now.");
                  }
                }}
              >
                Place Order ({"\u20B9"}
                {cart.total})
              </button>
            </>
          )}
        </aside>
      )}
    </div>
  );
}
