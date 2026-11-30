import { NextResponse } from "next/server";
import { YetkiHatasi } from "./yetki";

export function hataYaniti(e: unknown) {
  if (e instanceof YetkiHatasi) return NextResponse.json({ error: e.message }, { status: e.status });
  return NextResponse.json({ error: e instanceof Error ? e.message : "İşlem yapılamadı." }, { status: 400 });
}

export async function govde(req: Request): Promise<Record<string, unknown>> {
  try {
    const b = await req.json();
    return b && typeof b === "object" ? (b as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
