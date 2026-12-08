"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";

type ProductRef = { id: string; slug?: string; name: string; reason: string };

type Message = {
  role: "user" | "assistant";
  content: string;
  products?: ProductRef[];
};

const SUGGESTIONS = [
  "Find products for oily skin",
  "Build my skincare routine",
  "Recommend a moisturizer for dry skin",
  "Explain an ingredient",
];

export default function GlowAIPage() {
  const [messages, setMessages] = useState<Message[]>([
    { role: "assistant", content: "Hi! I'm GlowAI. Let's find skincare products that match your needs. What would you like help with today?" },
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [guestToken] = useState(() => {
    if (typeof window === "undefined") return "";
    let t = window.localStorage.getItem("glowcare.guestToken");
    if (!t) {
      t = crypto.randomUUID();
      window.localStorage.setItem("glowcare.guestToken", t);
    }
    return t;
  });
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, loading]);

  async function send(text?: string) {
    const msg = (text ?? input).trim();
    if (!msg || loading) return;
    setInput("");
    setError(null);
    setMessages((m) => [...m, { role: "user", content: msg }]);
    setLoading(true);
    try {
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: msg, conversationId, guestToken }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Something went wrong.");
        return;
      }
      setConversationId(json.conversationId);
      setMessages((m) => [
        ...m,
        { role: "assistant", content: json.reply, products: json.products ?? [] },
      ]);
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  function clearChat() {
    setMessages([{ role: "assistant", content: "Hi! I'm GlowAI. Let's find skincare products that match your needs. What would you like help with today?" }]);
    setConversationId(null);
    setError(null);
  }

  return (
    <div className="auth-wrap" style={{ maxWidth: 820 }}>
      <div className="routine-form">
        <span className="eyebrow">GlowAI</span>
        <h1>Your skincare assistant.</h1>
        <p>General skincare guidance only — not medical advice.</p>

        <div
          ref={logRef}
          style={{
            marginTop: 16,
            border: "1px solid var(--line)",
            borderRadius: 16,
            padding: 12,
            minHeight: 320,
            maxHeight: 480,
            overflowY: "auto",
            background: "#faf9f5",
          }}
          aria-live="polite"
        >
          {messages.map((m, i) => (
            <div key={i} style={{ marginBottom: 12 }}>
              <div
                style={{
                  alignSelf: m.role === "user" ? "flex-end" : "flex-start",
                  background: m.role === "user" ? "var(--sage-dark)" : "white",
                  color: m.role === "user" ? "white" : "inherit",
                  padding: "8px 12px",
                  borderRadius: 12,
                  maxWidth: "85%",
                  marginLeft: m.role === "user" ? "auto" : 0,
                  fontSize: 13,
                }}
              >
                {m.content}
              </div>
              {m.products && m.products.length > 0 ? (
                <div style={{ display: "grid", gap: 6, marginTop: 8, marginLeft: 4 }}>
                  {m.products.map((p) => (
                    <div key={p.id} style={{ border: "1px solid var(--line)", borderRadius: 10, padding: "8px 10px", background: "white" }}>
                      <div style={{ fontWeight: 600, fontSize: 13 }}>
                        {p.slug ? <Link href={`/product/${p.slug}`}>{p.name}</Link> : p.name}
                      </div>
                      <div style={{ fontSize: 11, color: "var(--muted)" }}>{p.reason}</div>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          ))}
          {loading ? <div style={{ fontSize: 12, color: "var(--muted)" }}>GlowAI is thinking…</div> : null}
        </div>

        {error ? <p role="alert" style={{ color: "#b91c1c", marginTop: 8, fontSize: 12 }}>{error}</p> : null}

        <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") send();
            }}
            placeholder="Ask about your skincare…"
            style={{ flex: 1, padding: "10px 12px", border: "1px solid var(--line)", borderRadius: 12, background: "#faf9f5" }}
            disabled={loading}
          />
          <button type="button" className="btn" onClick={() => send()} disabled={loading || !input.trim()}>
            Send
          </button>
          <button type="button" className="btn ghost" onClick={clearChat}>
            Clear
          </button>
        </div>

        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 12 }}>
          {SUGGESTIONS.map((s) => (
            <button key={s} type="button" className="btn ghost small" onClick={() => send(s)} disabled={loading}>
              {s}
            </button>
          ))}
        </div>

        <p style={{ fontSize: 11, color: "var(--muted)", marginTop: 16 }}>
          GlowAI provides general skincare information, not medical diagnosis or treatment. If you have a persistent, painful, or worsening skin condition, consult a qualified healthcare professional.
        </p>
      </div>
    </div>
  );
}
