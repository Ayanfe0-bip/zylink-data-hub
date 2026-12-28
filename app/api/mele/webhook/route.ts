
import { NextResponse } from "next/server";
import { createHmac, timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

const normalizeNetwork = (value: unknown) =>
  String(value || "").trim().toUpperCase();

const normalizePhone = (value: unknown) => {
  let phone = String(value || "").replace(/\s+/g, "");

  if (/^234\d{10}$/.test(phone)) {
    phone = "0" + phone.slice(3);
  }

  return phone;
};

function verifySignature(rawBody: string, signature: string, secret: string) {
  const supplied = signature.trim().replace(/^sha512=/i, "").toLowerCase();

  if (!/^[a-f0-9]{128}$/.test(supplied)) {
    return false;
  }

  const expected = createHmac("sha512", secret)
    .update(rawBody, "utf8")
    .digest("hex");

  const suppliedBuffer = Buffer.from(supplied, "hex");
  const expectedBuffer = Buffer.from(expected, "hex");

  return (
    suppliedBuffer.length === expectedBuffer.length &&
    timingSafeEqual(suppliedBuffer, expectedBuffer)
  );
}

export async function POST(request: Request) {
  try {
    const secret = process.env.MELE_DATA_WEBHOOK_SECRET;

    if (!secret) {
      console.error("Missing MELE_DATA_WEBHOOK_SECRET.");
      return NextResponse.json(
        { ok: false, message: "Webhook configuration is incomplete." },
        { status: 500 }
      );
    }

    // Read the original bytes as text before parsing JSON.
    const rawBody = await request.text();
    const signature = request.headers.get("X-Mele-Signature") || "";

    if (!signature || !verifySignature(rawBody, signature, secret)) {
      return NextResponse.json(
        { ok: false, message: "Invalid webhook signature." },
        { status: 401 }
      );
    }

    let payload: any;

    try {
      payload = JSON.parse(rawBody);
    } catch {
      return NextResponse.json(
        { ok: false, message: "Invalid JSON payload." },
        { status: 400 }
      );
    }

    if (payload.event !== "transaction.updated") {
      return NextResponse.json({
        ok: true,
        ignored: true,
        reason: "Unsupported event.",
      });
    }

    const data = payload.data || {};
    const paymentReference = String(data.reference || "").trim();
    const providerStatus = String(data.status || "").toLowerCase().trim();

    if (!paymentReference) {
      return NextResponse.json(
        { ok: false, message: "Missing transaction reference." },
        { status: 400 }
      );
    }

    // Only definitive provider outcomes are processed.
    if (!["delivered", "failed"].includes(providerStatus)) {
      return NextResponse.json({
        ok: true,
        pending: true,
        message: "Transaction is not in a final state.",
      });
    }

    const supabase = createAdminClient();

    // Locate the original Zylink purchase.
    const { data: transaction, error: lookupError } = await supabase
      .from("wallet_transactions")
      .select(
        "id, customer_id, transaction_type, amount_kobo, status, payment_reference, provider_reference, metadata"
      )
      .eq("payment_reference", paymentReference)
      .maybeSingle();

    if (lookupError) {
      console.error("Mele webhook transaction lookup failed:", lookupError);

      return NextResponse.json(
        { ok: false, message: "Unable to verify transaction." },
        { status: 500 }
      );
    }

    if (!transaction) {
      return NextResponse.json(
        { ok: false, message: "Transaction not found." },
        { status: 404 }
      );
    }

    if (transaction.transaction_type !== "PURCHASE") {
      return NextResponse.json(
        { ok: false, message: "Invalid transaction type." },
        { status: 400 }
      );
    }

    const metadata = transaction.metadata || {};

    const expectedNetwork = normalizeNetwork(metadata.network);
    const expectedPhone = normalizePhone(metadata.phone);

    const receivedNetwork = normalizeNetwork(data.network);
    const receivedPhone = normalizePhone(data.mobile_number);

    // Verify the notification against the original order.
    if (
      !expectedNetwork ||
      !expectedPhone ||
      expectedNetwork !== receivedNetwork ||
      expectedPhone !== receivedPhone
    ) {
      console.error("Mele webhook order details mismatch:", paymentReference);

      return NextResponse.json(
        { ok: false, message: "Transaction details do not match." },
        { status: 400 }
      );
    }

    // Verify the provider's charge against the saved provider plan price.
    const expectedProviderPrice = Number(metadata.providerPrice);
    const receivedProviderPrice = Number(data.amount);

    if (
      !Number.isFinite(expectedProviderPrice) ||
      !Number.isFinite(receivedProviderPrice) ||
      Math.round(expectedProviderPrice * 100) !==
        Math.round(receivedProviderPrice * 100)
    ) {
      console.error("Mele webhook provider amount mismatch:", paymentReference);

      return NextResponse.json(
        { ok: false, message: "Provider amount verification failed." },
        { status: 400 }
      );
    }

    const providerReference =
      data.provider_reference || data.transaction_reference || null;

    const rpcName =
      providerStatus === "delivered"
        ? "finalize_mele_data_purchase"
        : "refund_failed_mele_data_purchase";

    const { data: result, error: rpcError } = await supabase.rpc(rpcName, {
      p_payment_reference: paymentReference,
      p_provider_reference: providerReference,
      p_amount_kobo: Number(transaction.amount_kobo),
      p_network: expectedNetwork,
      p_phone: expectedPhone,
    });

    if (rpcError) {
      console.error("Mele webhook processing failed:", rpcError);

      return NextResponse.json(
        { ok: false, message: "Transaction processing failed." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      ok: true,
      processed: true,
      providerStatus,
      transaction: result,
    });
  } catch (error) {
    console.error("Mele webhook error:", error);

    return NextResponse.json(
      { ok: false, message: "Webhook processing error." },
      { status: 500 }
    );
  }
}
