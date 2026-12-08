export default function SetupNotice() {
  return (
    <>
      <p className="notice" role="status">
        Authentication is implemented but this environment has no Supabase project connected yet.
      </p>
      <p style={{ fontSize: 12, color: "var(--muted)" }}>
        Copy <code>.env.example</code> to <code>.env.local</code>, add the project URL, anon key and service-role key,
        apply the migrations in <code>supabase/migrations</code>, then restart <code>npm run dev</code>.
      </p>
    </>
  );
}
