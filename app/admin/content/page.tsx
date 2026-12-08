/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { redirect } from "next/navigation";
import { getAdminContext } from "@/lib/admin";
import { saveCmsPageAction, saveBannerAction, saveFaqAction } from "./actions";

export const dynamic = "force-dynamic";

const inputStyle = { width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 10, background: "#faf9f5" } as const;

export default async function AdminContentPage() {
  const ctx = await getAdminContext("content.write");
  if (!ctx) redirect("/admin");

  const [{ data: pages }, { data: banners }, { data: faqs }] = await Promise.all([
    ctx.admin.from("cms_pages").select("*").is("deleted_at", null).order("updated_at", { ascending: false }),
    ctx.admin.from("banners").select("*").order("sort_order"),
    ctx.admin.from("faqs").select("*").order("sort_order"),
  ]);

  return (
    <div className="auth-wrap" style={{ maxWidth: 1100 }}>
      <div className="routine-form">
        <span className="eyebrow">Admin</span>
        <h1>Content.</h1>
        <p>CMS pages, banners, and FAQs. Content is stored as Markdown text and rendered safely.</p>

        <h2 style={{ marginTop: 20 }}>CMS pages</h2>
        {(pages ?? []).map((p: any) => (
          <form key={p.id} action={async (fd) => { "use server"; await saveCmsPageAction(fd); }} style={{ border: "1px solid var(--line)", borderRadius: 10, padding: 12, marginTop: 10, display: "grid", gap: 6 }}>
            <input type="hidden" name="id" value={p.id} />
            <input name="slug" defaultValue={p.slug} placeholder="slug" style={inputStyle} />
            <input name="title" defaultValue={p.title} placeholder="Title" style={inputStyle} />
            <select name="status" defaultValue={p.status} style={inputStyle}>
              <option value="draft">draft</option>
              <option value="published">published</option>
              <option value="archived">archived</option>
            </select>
            <textarea name="bodyMd" defaultValue={p.body_md} rows={6} placeholder="Body (Markdown)" style={inputStyle} />
            <input name="seoTitle" defaultValue={p.seo_title ?? ""} placeholder="SEO title" style={inputStyle} />
            <textarea name="seoDescription" defaultValue={p.seo_description ?? ""} rows={2} placeholder="SEO description" style={inputStyle} />
            <button className="btn ghost small" type="submit">Update page</button>
          </form>
        ))}
        <form action={async (fd) => { "use server"; await saveCmsPageAction(fd); }} style={{ border: "1px dashed var(--line)", borderRadius: 10, padding: 12, marginTop: 10, display: "grid", gap: 6 }}>
          <h3>New page</h3>
          <input name="slug" placeholder="slug" style={inputStyle} />
          <input name="title" placeholder="Title" style={inputStyle} />
          <select name="status" defaultValue="draft" style={inputStyle}>
            <option value="draft">draft</option>
            <option value="published">published</option>
          </select>
          <textarea name="bodyMd" rows={6} placeholder="Body (Markdown)" style={inputStyle} />
          <button className="btn small" type="submit">Create page</button>
        </form>

        <h2 style={{ marginTop: 24 }}>Banners</h2>
        {(banners ?? []).map((b: any) => (
          <form key={b.id} action={async (fd) => { "use server"; await saveBannerAction(fd); }} style={{ border: "1px solid var(--line)", borderRadius: 10, padding: 12, marginTop: 10, display: "grid", gap: 6 }}>
            <input type="hidden" name="id" value={b.id} />
            <input name="title" defaultValue={b.title} placeholder="Title" style={inputStyle} />
            <input name="linkUrl" defaultValue={b.link_url ?? ""} placeholder="Link URL" style={inputStyle} />
            <input name="placement" defaultValue={b.placement} placeholder="Placement" style={inputStyle} />
            <input name="sortOrder" type="number" defaultValue={b.sort_order} placeholder="Sort order" style={inputStyle} />
            <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <input name="isActive" type="checkbox" defaultChecked={b.is_active} /> Active
            </label>
            <button className="btn ghost small" type="submit">Update banner</button>
          </form>
        ))}
        <form action={async (fd) => { "use server"; await saveBannerAction(fd); }} style={{ border: "1px dashed var(--line)", borderRadius: 10, padding: 12, marginTop: 10, display: "grid", gap: 6 }}>
          <h3>New banner</h3>
          <input name="title" placeholder="Title" style={inputStyle} />
          <input name="linkUrl" placeholder="Link URL" style={inputStyle} />
          <input name="placement" defaultValue="home" placeholder="Placement" style={inputStyle} />
          <input name="sortOrder" type="number" defaultValue="0" placeholder="Sort order" style={inputStyle} />
          <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input name="isActive" type="checkbox" defaultChecked /> Active
          </label>
          <button className="btn small" type="submit">Create banner</button>
        </form>

        <h2 style={{ marginTop: 24 }}>FAQs</h2>
        {(faqs ?? []).map((f: any) => (
          <form key={f.id} action={async (fd) => { "use server"; await saveFaqAction(fd); }} style={{ border: "1px solid var(--line)", borderRadius: 10, padding: 12, marginTop: 10, display: "grid", gap: 6 }}>
            <input type="hidden" name="id" value={f.id} />
            <input name="question" defaultValue={f.question} placeholder="Question" style={inputStyle} />
            <textarea name="answerMd" defaultValue={f.answer_md} rows={4} placeholder="Answer (Markdown)" style={inputStyle} />
            <input name="category" defaultValue={f.category ?? ""} placeholder="Category" style={inputStyle} />
            <input name="sortOrder" type="number" defaultValue={f.sort_order} placeholder="Sort order" style={inputStyle} />
            <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <input name="isActive" type="checkbox" defaultChecked={f.is_active} /> Active
            </label>
            <button className="btn ghost small" type="submit">Update FAQ</button>
          </form>
        ))}
        <form action={async (fd) => { "use server"; await saveFaqAction(fd); }} style={{ border: "1px dashed var(--line)", borderRadius: 10, padding: 12, marginTop: 10, display: "grid", gap: 6 }}>
          <h3>New FAQ</h3>
          <input name="question" placeholder="Question" style={inputStyle} />
          <textarea name="answerMd" rows={4} placeholder="Answer (Markdown)" style={inputStyle} />
          <input name="category" placeholder="Category" style={inputStyle} />
          <input name="sortOrder" type="number" defaultValue="0" placeholder="Sort order" style={inputStyle} />
          <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input name="isActive" type="checkbox" defaultChecked /> Active
          </label>
          <button className="btn small" type="submit">Create FAQ</button>
        </form>

        <div style={{ marginTop: 16 }}>
          <Link className="btn ghost" href="/admin">Dashboard</Link>
        </div>
      </div>
    </div>
  );
}