/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { redirect } from "next/navigation";
import { getAdminContext } from "@/lib/admin";
import { createCategoryAction, updateCategoryAction } from "@/app/admin/actions";

export const dynamic = "force-dynamic";

export default async function AdminCategoriesPage() {
  const ctx = await getAdminContext("catalogue.read");
  if (!ctx) redirect("/admin");

  const { data: categories } = await ctx.admin
    .from("categories")
    .select("id, slug, name, description, sort_order, is_active")
    .is("deleted_at", null)
    .order("sort_order", { ascending: true });

  return (
    <div className="auth-wrap" style={{ maxWidth: 900 }}>
      <div className="routine-form">
        <span className="eyebrow">Admin</span>
        <h1>Categories.</h1>

        <form action={async (fd) => { "use server"; await createCategoryAction(null, fd); }} style={{ display: "grid", gap: 6, marginBottom: 16, border: "1px dashed var(--line)", padding: 10, borderRadius: 10 }}>
          <input name="name" placeholder="Name" required style={inputStyle} />
          <input name="slug" placeholder="Slug" style={inputStyle} />
          <input name="description" placeholder="Description" style={inputStyle} />
          <input name="sortOrder" type="number" placeholder="Sort order" style={inputStyle} />
          <label style={{ fontSize: 12 }}><input type="checkbox" name="isActive" defaultChecked /> Active</label>
          <button type="submit" className="btn small">Create category</button>
        </form>

        <div style={{ display: "grid", gap: 12 }}>
          {(categories ?? []).map((c: any) => {
            return (
              <form key={c.id} action={async (fd) => { "use server"; await updateCategoryAction(c.id, null, fd); }} style={{ border: "1px solid var(--line)", borderRadius: 10, padding: 10, display: "grid", gap: 6 }}>
                <input name="name" defaultValue={c.name} required style={inputStyle} />
                <input name="slug" defaultValue={c.slug} required style={inputStyle} />
                <input name="description" defaultValue={c.description ?? ""} style={inputStyle} />
                <input name="sortOrder" type="number" defaultValue={c.sort_order} style={inputStyle} />
                <label style={{ fontSize: 12 }}>
                  <input type="checkbox" name="isActive" defaultChecked={c.is_active} /> Active
                </label>
                <button type="submit" className="btn small">Update</button>
              </form>
            );
          })}
        </div>

        <div style={{ marginTop: 12 }}>
          <Link className="btn ghost" href="/admin">Dashboard</Link>
        </div>
      </div>
    </div>
  );
}

const inputStyle = { width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 10, background: "#faf9f5" } as const;
