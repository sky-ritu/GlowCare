import Link from "next/link";

export default function Announcement() {
  return (
    <div className="announcement">
      Thoughtful skincare, made personal
      <span aria-hidden="true" style={{ margin: "0 10px", opacity: 0.6 }}>
        ·
      </span>
      <Link href="/routine" style={{ textDecoration: "underline", textUnderlineOffset: "3px" }}>
        Find your routine
      </Link>
    </div>
  );
}
