"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useActionState } from "react";
import { setProductStatusAction } from "@/app/admin/actions";
import type { AdminState } from "@/app/admin/actions";

type Taxonomy = {
  categories: { id: string; name: string }[];
  brands: { id: string; name: string }[];
  skinTypes: { id: string; name: string }[];
  concerns: { id: string; name: string }[];
  ingredients: { id: string; name: string }[];
};

type Product = any;

export default function AdminProductEditor({
  product,
  taxonomy,
  createAction,
  updateAction,
}: {
  product: Product | null;
  taxonomy: Taxonomy;
  createAction: (prev: AdminState, formData: FormData) => Promise<AdminState>;
  updateAction: (prev: AdminState, formData: FormData) => Promise<AdminState>;
}) {
  const action = product ? updateAction : createAction;
  const [state, formAction, pending] = useActionState(action, null);

  const v = product?.variants?.[0];

  return (
    <form action={formAction} style={{ display: "grid", gap: 10 }}>
      {state?.error ? <p style={{ color: "#b91c1c", fontSize: 12 }}>{state.error}</p> : null}
      {state?.message ? <p style={{ color: "green", fontSize: 12 }}>{state.message}</p> : null}

      <label>Name <input name="name" defaultValue={product?.name ?? ""} required style={inputStyle} /></label>
      <label>Slug <input name="slug" defaultValue={product?.slug ?? ""} required style={inputStyle} /></label>

      <label>Category
        <select name="categoryId" defaultValue={product?.category_id ?? taxonomy.categories[0]?.id} required style={inputStyle}>
          {taxonomy.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
      <label>Brand
        <select name="brandId" defaultValue={product?.brand_id ?? taxonomy.brands[0]?.id} required style={inputStyle}>
          {taxonomy.brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
      </label>

      <label>Short desc <input name="shortDesc" defaultValue={product?.short_desc ?? ""} style={inputStyle} /></label>
      <label>Description <textarea name="description" defaultValue={product?.description ?? ""} rows={4} style={inputStyle} /></label>
      <label>How to use <textarea name="howToUse" defaultValue={product?.how_to_use ?? ""} rows={3} style={inputStyle} /></label>
      <label>Ingredients text <input name="ingredientsText" defaultValue={product?.ingredients_text ?? ""} style={inputStyle} /></label>

      <div style={{ display: "flex", gap: 8 }}>
        <label style={{ flex: 1 }}>Tone
          <input name="tone" defaultValue={(product?.specs?.tone as string) ?? "sand"} style={inputStyle} />
        </label>
        <label style={{ flex: 1 }}>Tag
          <input name="tag" defaultValue={(product?.specs?.tag as string) ?? ""} style={inputStyle} />
        </label>
      </div>

      <h3 style={{ marginTop: 8 }}>Variant</h3>
      {product ? <input type="hidden" name="variantId" value={v?.id ?? ""} /> : null}
      <label>SKU <input name="sku" defaultValue={v?.sku ?? ""} required style={inputStyle} /></label>
      <label>Title <input name="title" defaultValue={v?.title ?? "Default"} required style={inputStyle} /></label>
      <label>Price (poisha) <input name="priceMinor" type="number" defaultValue={v?.price_minor ?? 0} required style={inputStyle} /></label>
      <label>Compare at (poisha) <input name="compareAtMinor" type="number" defaultValue={v?.compare_at_minor ?? ""} style={inputStyle} /></label>
      <label>Size ml <input name="sizeMl" type="number" step="0.1" defaultValue={v?.size_ml ?? ""} style={inputStyle} /></label>

      <h3 style={{ marginTop: 8 }}>Skin types</h3>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        {taxonomy.skinTypes.map((s) => {
          const checked = (product?.skin ?? []).some((x: any) => x.skin_type_id === s.id);
          return (
            <label key={s.id} style={{ fontSize: 12 }}>
              <input type="checkbox" name="skinTypeIds" value={s.id} defaultChecked={checked} /> {s.name}
            </label>
          );
        })}
      </div>

      <h3 style={{ marginTop: 8 }}>Concerns</h3>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        {taxonomy.concerns.map((c) => {
          const checked = (product?.concerns ?? []).some((x: any) => x.concern_id === c.id);
          return (
            <label key={c.id} style={{ fontSize: 12 }}>
              <input type="checkbox" name="concernIds" value={c.id} defaultChecked={checked} /> {c.name}
            </label>
          );
        })}
      </div>

      <h3 style={{ marginTop: 8 }}>Key ingredients</h3>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        {taxonomy.ingredients.map((i) => {
          const checked = (product?.ingredients ?? []).some((x: any) => x.ingredient_id === i.id);
          return (
            <label key={i.id} style={{ fontSize: 12 }}>
              <input type="checkbox" name="ingredientIds" value={i.id} defaultChecked={checked} /> {i.name}
            </label>
          );
        })}
      </div>

      {product ? (
        <>
          <h3 style={{ marginTop: 12 }}>Status actions</h3>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <StatusButton productId={product.id} status="draft" label="Save as draft" />
            <StatusButton productId={product.id} status="active" label="Publish" />
            <StatusButton productId={product.id} status="archived" label="Archive" />
          </div>
        </>
      ) : null}

      <button type="submit" className="btn" disabled={pending} style={{ marginTop: 12 }}>
        {pending ? "Saving…" : product ? "Update product" : "Create product"}
      </button>
    </form>
  );
}

function StatusButton({ productId, status, label }: { productId: string; status: "draft" | "active" | "archived"; label: string }) {
  return (
    <button type="button" className="btn ghost small" onClick={() => { void setProductStatusAction(productId, status); }}>
      {label}
    </button>
  );
}

const inputStyle = { width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 10, background: "#faf9f5" } as const;
