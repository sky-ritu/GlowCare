"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useCart } from "@/lib/cart";
import { formatBDT } from "@/lib/format";
import {
  BUDGET_OPTIONS,
  ROUTINE_CONCERNS,
  SKIN_TYPES,
  buildRoutine,
  type RoutineResult,
  type Product,
} from "@/lib/products";

export default function RoutineBuilder({ products = [] }: { products?: Product[] }) {
  const { add } = useCart();
  const [skin, setSkin] = useState("Combination");
  const [budgetTaka, setBudgetTaka] = useState(0);
  const [concerns, setConcerns] = useState<string[]>(["Dehydration"]);
  const [currentRoutine, setCurrentRoutine] = useState("Just getting started");
  const [preference, setPreference] = useState("Fragrance-free");
  const [sensitivity, setSensitivity] = useState("Keep it gentle");
  const [result, setResult] = useState<RoutineResult | null>(null);

  function toggleConcern(value: string) {
    setConcerns((current) =>
      current.includes(value) ? current.filter((item) => item !== value) : [...current, value],
    );
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setResult(
      buildRoutine(
        {
          skin,
          budgetTaka,
          concerns,
          currentRoutine,
          preference,
          sensitivity: sensitivity === "Keep it gentle" ? "gentle" : "any",
        },
        products,
      ),
    );
  }

  return (
    <div className="routine-form">
      <span className="eyebrow">A routine that feels like yours</span>
      <h1>Let&apos;s get to know your skin.</h1>
      <p>
        Share a little about your preferences. We&apos;ll suggest a simple routine from GlowCare&apos;s catalogue.
        This is cosmetic shopping guidance, not medical advice.
      </p>

      <form onSubmit={onSubmit}>
        <div className="form-grid">
          <div className="form-field">
            <label htmlFor="skinType">What best describes your skin?</label>
            <select id="skinType" value={skin} onChange={(event) => setSkin(event.target.value)}>
              {SKIN_TYPES.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </div>

          <div className="form-field">
            <label htmlFor="budget">Approximate budget per product</label>
            <select
              id="budget"
              value={budgetTaka}
              onChange={(event) => setBudgetTaka(Number(event.target.value))}
            >
              {BUDGET_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          <div className="form-field">
            <label>What would you like to focus on?</label>
            <div className="checks">
              {ROUTINE_CONCERNS.map((concern) => (
                <label key={concern}>
                  <input
                    type="checkbox"
                    value={concern}
                    checked={concerns.includes(concern)}
                    onChange={() => toggleConcern(concern)}
                  />{" "}
                  {concern}
                </label>
              ))}
            </div>
          </div>

          <div className="form-field">
            <label htmlFor="currentRoutine">What does your routine look like now?</label>
            <select
              id="currentRoutine"
              value={currentRoutine}
              onChange={(event) => setCurrentRoutine(event.target.value)}
            >
              <option>Just getting started</option>
              <option>A few daily steps</option>
              <option>A full routine</option>
            </select>
          </div>

          <div className="form-field">
            <label htmlFor="preferences">Product preference</label>
            <select id="preferences" value={preference} onChange={(event) => setPreference(event.target.value)}>
              <option>Fragrance-free</option>
              <option>Lightweight textures</option>
              <option>Rich and nourishing</option>
              <option>No preference</option>
            </select>
          </div>

          <div className="form-field">
            <label htmlFor="sensitivity">Sensitivity preference</label>
            <select
              id="sensitivity"
              value={sensitivity}
              onChange={(event) => setSensitivity(event.target.value)}
            >
              <option>Keep it gentle</option>
              <option>No particular sensitivity</option>
            </select>
          </div>
        </div>

        <button className="btn" type="submit">
          Build my routine&nbsp; →
        </button>
      </form>

      {result ? (
        <div className="routine-results show">
          <span className="eyebrow">
            Your starting point · {result.skin} skin
            {result.budgetTaka > 0 ? ` · under ৳${result.budgetTaka.toLocaleString("en-US")} per product` : ""}
          </span>
          <h3>A simple routine to try.</h3>

          <div className="routines-columns">
            <div>
              <b>☀ Morning</b>
              {result.morning.map((step, index) => (
                <div className="routine-step" key={`am-${step.label}`}>
                  <span>
                    {index + 1}. {step.product ? step.product.name : `${step.label} — no match in this budget`}
                  </span>
                  <small>{step.product ? formatBDT(step.product.priceMinor) : ""}</small>
                </div>
              ))}
            </div>
            <div>
              <b>☾ Evening</b>
              {result.evening.map((step, index) => (
                <div className="routine-step" key={`pm-${step.label}`}>
                  <span>
                    {index + 1}. {step.product ? step.product.name : `${step.label} — no match in this budget`}
                  </span>
                  <small>{step.product ? formatBDT(step.product.priceMinor) : ""}</small>
                </div>
              ))}
            </div>
          </div>

          {result.omitted.length > 0 ? (
            <p className="notice" style={{ marginTop: 12 }}>
              We left out {result.omitted.join(", ").toLowerCase()} because nothing in the catalogue fits this
              budget. We never substitute a more expensive product.
            </p>
          ) : null}

          {result.distinct.length > 0 ? (
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 15 }}>
              <button
                className="btn"
                type="button"
                onClick={() => result.distinct.forEach((product) => add(product.id))}
              >
                Add suggested products to bag
              </button>
              <Link className="btn ghost" href="/shop">
                Browse everything
              </Link>
            </div>
          ) : (
            <p className="notice" style={{ marginTop: 12 }}>
              Nothing in the current catalogue matches this combination. Try a different budget or skin type.
            </p>
          )}

          <p className="notice">
            Start with a few basics and introduce products one at a time. These cosmetic suggestions aren&apos;t
            medical advice.
          </p>
        </div>
      ) : null}
    </div>
  );
}
