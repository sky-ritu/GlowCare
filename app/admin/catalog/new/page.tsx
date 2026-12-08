import Link from "next/link";
import { redirect } from "next/navigation";
import { getAdminContext, listTaxonomy } from "@/lib/admin";
import { createProductAction } from "@/app/admin/actions";
import AdminProductEditor from "@/components/AdminProductEditor";

export const dynamic = "force-dynamic";

export default async function NewProductPage() {
  const ctx = await getAdminContext("catalogue.write");
  if (!ctx) redirect("/admin");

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

  return (
    <div className="auth-wrap" style={{ maxWidth: 900 }}>
      <div className="routine-form">
        <span className="eyebrow">Admin</span>
        <h1>New product.</h1>
        <AdminProductEditor product={null} taxonomy={taxonomy} createAction={createProductAction} updateAction={createProductAction} />
        <div style={{ marginTop: 12 }}>
          <Link className="btn ghost" href="/admin/catalog">Back</Link>
        </div>
      </div>
    </div>
  );
}
