import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { runChat } from "@/lib/ai/service";
import { checkRateLimit } from "@/lib/rate-limit";
import { getCurrentUser } from "@/lib/supabase/server";
import { getTrustedClientIp } from "@/lib/security/client-ip";

const bodySchema = z.object({
  message: z.string().trim().min(1).max(2000),
  conversationId: z.string().uuid().optional().nullable(),
  surface: z.enum(["storefront", "account", "admin"]).optional(),
  guestToken: z.string().min(8).max(120).optional().nullable(),
});

export async function POST(request: NextRequest) {
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid request." }, { status: 400 });
  }

  const user = await getCurrentUser().catch(() => null);
  // Trusted client IP: prefer platform-provided headers; never trust arbitrary
  // client-supplied x-forwarded-for. Guests are bucketed by IP only so rotating
  // guestToken cannot bypass limits.
  const ip = getTrustedClientIp(request.headers);
  const identity = user?.id ? `user:${user.id}` : `guest:${ip}`;

  const minute = await checkRateLimit(`ai:min:${identity}`, 20, 60);
  if (!minute.allowed) {
    return NextResponse.json({ error: "Too many requests. Please slow down." }, { status: 429 });
  }
  const dailyLimit = user ? 50 : 20;
  const daily = await checkRateLimit(`ai:day:${identity}`, dailyLimit, 86400);
  if (!daily.allowed) {
    return NextResponse.json({ error: "Daily message limit reached." }, { status: 429 });
  }

  const result = await runChat({
    surface: parsed.data.surface ?? "storefront",
    message: parsed.data.message,
    conversationId: parsed.data.conversationId ?? null,
    guestToken: parsed.data.guestToken ?? null,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }

  return NextResponse.json(result);
}
