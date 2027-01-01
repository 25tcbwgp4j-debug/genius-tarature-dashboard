"use server";

import { redirect } from "next/navigation";

const BACKEND_URL =
  process.env.BACKEND_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  "https://tarature-api-production.up.railway.app";

export async function requestPasswordReset(formData: FormData) {
  const email = String(formData.get("email") || "").trim();
  if (!email) redirect("/forgot-password?error=invalid");

  try {
    await fetch(`${BACKEND_URL}/api/auth/forgot-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
      signal: AbortSignal.timeout(30_000),   // 01/01/2027: tempo massimo
      cache: "no-store",
    });
  } catch {
    // non esponiamo errori di rete — risposta sempre positiva per sicurezza
  }

  redirect("/forgot-password?sent=1");
}
