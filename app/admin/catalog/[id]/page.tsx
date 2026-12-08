/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { redirect } from "next/navigation";
import { getAdminProduct, listTaxonomy } from "@/lib/admin";
import {
  updateProductAction,
  createVariantAction,
  updateVariantAction,
  deleteVariantAction,
  addProductImageAction,
  removeProductImageAction,
} from "@/app/admin/actions";
import AdminProductEditor from "@/components/AdminProductEditor";

export const dynamic = "force-dynamic";

export default async function EditProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { product, ctx } = await getAdminProduct(id);
  if (!ctx || !product) redirect("/admin/catalog");

  const tax = await listTaxonomy();
  const taxonomy = {
    categories: await (async () => {
      const r = await ctx.admin.from("categories").select("id, name").is("deleted_at", null).order("name");
      return r.data ?? [];
    })(),
    brands: tax.brands,
    skinTypes: tax.skinTypes,
    concerns: tax.concerns,
    ingredients: tax.ingredients,
  };

  const updateBound = updateProductAction.bind(null, id);

  return (
    <div className="auth-wrap" style={{ maxWidth: 900 }}>
      <div className="routine-form">
        <span className="eyebrow">Admin</span>
        <h1>Edit product.</h1>
        <AdminProductEditor product={product} taxonomy={taxonomy} createAction={updateBound} updateAction={updateBound} />

        <h2 style={{ marginTop: 20 }}>Variants</h2>
        <div style={{ display: "grid", gap: 12 }}>
          {(product.variants ?? []).map((v: any) => {
            return (
              <form key={v.id} action={async (fd) => { "use server"; await updateVariantAction(v.id, id, null, fd); }} style={{ border: "1px solid var(--line)", borderRadius: 10, padding: 10, display: "grid", gap: 6 }}>
                <div style={{ fontSize: 12, fontWeight: 600 }}>Variant {v.sku}</div>
                <input name="sku" defaultValue={v.sku} required style={inputStyle} />
                <input name="title" defaultValue={v.title} required style={inputStyle} />
                <input name="priceMinor" type="number" defaultValue={v.price_minor} required style={inputStyle} />
                <input name="compareAtMinor" type="number" defaultValue={v.compare_at_minor ?? ""} placeholder="Compare at" style={inputStyle} />
                <input name="sizeMl" type="number" step="0.1" defaultValue={v.size_ml ?? ""} placeholder="Size ml" style={inputStyle} />
                <select name="status" defaultValue={v.status} style={inputStyle}>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
                <div style={{ display: "flex", gap: 8 }}>
                  <button type="submit" className="btn small">Update variant</button>
                  <button
                    type="submit"
                    formAction={async () => { "use server"; await deleteVariantAction(v.id, id); }}
                    className="btn ghost small"
                  >
                    Delete
                  </button>
                </div>
              </form>
            );
          })}
        </div>

        <h3 style={{ marginTop: 16 }}>Add variant</h3>
        <form action={async (fd) => { "use server"; await createVariantAction(id, null, fd); }} style={{ display: "grid", gap: 6, border: "1px dashed var(--line)", padding: 10, borderRadius: 10 }}>
          <input name="sku" placeholder="SKU" required style={inputStyle} />
          <input name="title" placeholder="Title" required style={inputStyle} />
          <input name="priceMinor" type="number" placeholder="Price (poisha)" required style={inputStyle} />
          <input name="compareAtMinor" type="number" placeholder="Compare at" style={inputStyle} />
          <input name="sizeMl" type="number" step="0.1" placeholder="Size ml" style={inputStyle} />
          <select name="status" style={inputStyle}>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
          <button type="submit" className="btn small">Create variant</button>
        </form>

        <h2 style={{ marginTop: 20 }}>Images (storage paths)</h2>
        <div style={{ display: "grid", gap: 6 }}>
          {(product.images ?? []).map((img: any) => (
            <div key={img.id} style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 12 }}>
              <span>{img.storage_path}</span>
              <span style={{ color: "var(--muted)" }}>{img.alt}</span>
              <form action={async () => { "use server"; await removeProductImageAction(img.id, id); }}>
                <button type="submit" className="btn ghost small">Remove</button>
              </form>
            </div>
          ))}
        </div>
        <form action={async (fd) => { "use server"; await addProductImageAction(id, null, fd); }} style={{ display: "grid", gap: 6, marginTop: 8 }}>
          <input name="storagePath" placeholder="storage path (e.g. products/foo.jpg)" required style={inputStyle} />
          <input name="alt" placeholder="Alt text" style={inputStyle} />
          <label style={{ fontSize: 12 }}>
            <input type="checkbox" name="isPrimary" /> Primary
          </label>
          <button type="submit" className="btn small">Add image</button>
        </form>

        <div style={{ marginTop: 12 }}>
          <Link className="btn ghost" href="/admin/catalog">Back</Link>
        </div>
      </div>
    </div>
  );
}

const inputStyle = { width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 10, background: "#faf9f5" } as const;
