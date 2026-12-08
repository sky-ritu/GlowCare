import Link from "next/link";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { redirect } from "next/navigation";
import { getAdminContext, listAdminProducts, hasPermission } from "@/lib/admin";

export const dynamic = "force-dynamic";

export default async function AdminCatalogPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; category?: string; sort?: string; page?: string }>;
}) {
  const sp = await searchParams;
  const ctx = await getAdminContext("catalogue.read");
  if (!ctx) redirect("/admin");

  const { products, total } = await listAdminProducts({
    q: sp.q,
    status: sp.status ?? "all",
    categoryId: sp.category,
    sort: sp.sort ?? "created",
    page: Number(sp.page ?? 1),
    pageSize: 20,
  });

  const categories = (await (async () => {
    const r = await ctx.admin.from("categories").select("id, name").is("deleted_at", null).order("name");
    return r.data ?? [];
  })());

  const page = Number(sp.page ?? 1);
  const pageSize = 20;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="auth-wrap" style={{ maxWidth: 1100 }}>
      <div className="routine-form">
        <span className="eyebrow">Admin</span>
        <h1>Catalogue.</h1>
        <p>{total} products.</p>

        <form method="get" style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
          <input name="q" defaultValue={sp.q ?? ""} placeholder="Search name" style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 10 }} />
          <select name="status" defaultValue={sp.status ?? "all"} style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 10 }}>
            <option value="all">All statuses</option>
            <option value="draft">Draft</option>
            <option value="active">Active</option>
            <option value="archived">Archived</option>
          </select>
          <select name="category" defaultValue={sp.category ?? ""} style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 10 }}>
            <option value="">All categories</option>
            {categories.map((c: any) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
          <select name="sort" defaultValue={sp.sort ?? "created"} style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 10 }}>
            <option value="created">Newest</option>
            <option value="name">Name</option>
            <option value="updated">Updated</option>
          </select>
          <button className="btn" type="submit">Filter</button>
          {hasPermission(ctx, "catalogue.write") ? (
            <Link className="btn ghost" href="/admin/catalog/new">New product</Link>
          ) : null}
          <Link className="btn ghost" href="/admin">Dashboard</Link>
        </form>

        <div style={{ marginTop: 16, overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr style={{ textAlign: "left", borderBottom: "1px solid var(--line)" }}>
                <th style={{ padding: 8 }}>Name</th>
                <th style={{ padding: 8 }}>Category</th>
                <th style={{ padding: 8 }}>Status</th>
                <th style={{ padding: 8 }}>SKU</th>
                <th style={{ padding: 8 }}>Price (poisha)</th>
                <th style={{ padding: 8 }}>Stock</th>
                <th style={{ padding: 8 }}></th>
              </tr>
            </thead>
            <tbody>
              {products.map((p: any) => {
                const v = p.variants?.[0];
                const stock = v?.stock?.onHand ?? 0;
                const reorder = v?.stock?.reorder ?? 0;
                const low = stock - (v?.stock?.reserved ?? 0) <= reorder;
                return (
                  <tr key={p.id} style={{ borderBottom: "1px solid var(--line)" }}>
                    <td style={{ padding: 8 }}>{p.name}</td>
                    <td style={{ padding: 8 }}>{p.category?.name ?? ""}</td>
                    <td style={{ padding: 8 }}>{p.status}</td>
                    <td style={{ padding: 8 }}>{v?.sku ?? ""}</td>
                    <td style={{ padding: 8 }}>{v?.price_minor ?? ""}</td>
                    <td style={{ padding: 8, color: low ? "#b91c1c" : "inherit" }}>{stock}</td>
                    <td style={{ padding: 8 }}>
                      <Link href={`/admin/catalog/${p.id}`}>Edit</Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
          {page > 1 ? (
            <Link className="btn ghost small" href={`/admin/catalog?page=${page - 1}&q=${sp.q ?? ""}&status=${sp.status ?? "all"}&sort=${sp.sort ?? "created"}`}>Prev</Link>
          ) : null}
          <span style={{ fontSize: 12, alignSelf: "center" }}>Page {page} / {totalPages}</span>
          {page < totalPages ? (
            <Link className="btn ghost small" href={`/admin/catalog?page=${page + 1}&q=${sp.q ?? ""}&status=${sp.status ?? "all"}&sort=${sp.sort ?? "created"}`}>Next</Link>
          ) : null}
        </div>
      </div>
    </div>
  );
}
