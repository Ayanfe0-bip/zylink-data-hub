import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    // Verify the signed-in Supabase user.
    const supabase = await createClient();
    const { data, error } = await supabase.auth.getClaims();

    if (error || !data?.claims?.sub) {
      return NextResponse.json(
        { ok: false, message: "Authentication required." },
        { status: 401 }
      );
    }

    // Only explicitly approved administrators can view provider funds.
    const allowedAdmins = (
      process.env.MELE_DATA_ADMIN_USER_IDS || ""
    )
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean);

    if (
      allowedAdmins.length === 0 ||
      !allowedAdmins.includes(String(data.claims.sub))
    ) {
      return NextResponse.json(
        { ok: false, message: "You are not authorized to access this resource." },
        { status: 403 }
      );
    }

    const apiKey = process.env.MELE_DATA_API_KEY;

    if (!apiKey) {
      return NextResponse.json(
        { ok: false, message: "MELE DATA API key is not configured." },
        { status: 503 }
      );
    }

    const response = await fetch(
      "https://api.meledata.ng/api/v1/developer/user",
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Accept: "application/json",
        },
        cache: "no-store",
      }
    );

    const payload = await response.json().catch(() => null);

    if (!response.ok) {
      return NextResponse.json(
        {
          ok: false,
          message: "MELE DATA wallet request failed.",
          providerStatus: response.status,
        },
        { status: response.status }
      );
    }

    return NextResponse.json({
      ok: true,
      provider: "MELE DATA",
      mode: "test",
      data: payload,
    });
  } catch (error) {
    console.error("MELE wallet request error:", error);

    return NextResponse.json(
      { ok: false, message: "Could not connect to MELE DATA." },
      { status: 502 }
    );
  }
}
