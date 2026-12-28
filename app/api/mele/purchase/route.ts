
import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BASE_URL = "https://api.meledata.ng/api/v1/developer";

const NETWORK_CODES: Record<string, number> = {
  MTN: 1,
  GLO: 2,
  "9MOBILE": 3,
  AIRTEL: 4,
};

const NETWORK_NAMES: Record<string, string> = {
  "1": "MTN",
  "2": "GLO",
  "3": "9MOBILE",
  "4": "AIRTEL",
  MTN: "MTN",
  GLO: "GLO",
  "9MOBILE": "9MOBILE",
  AIRTEL: "AIRTEL",
};

function calculateSellingPrice(price: number) {
  const protectedPrice = Math.max(price * 1.05, price + 20);
  return Math.ceil(protectedPrice / 10) * 10;
}

function normalizePhone(value: unknown) {
  let phone = String(value || "").replace(/\s+/g, "");

  if (/^234\d{10}$/.test(phone)) {
    phone = "0" + phone.slice(3);
  }

  return phone;
}

async function getLivePlans(apiKey: string) {
  const response = await fetch(`${BASE_URL}/data/plans`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      Accept: "application/json",
    },
    cache: "no-store",
  });

  const result = await response.json();

  if (!response.ok) {
    throw new Error(
      result.message || "Unable to retrieve live data plans."
    );
  }

  return Array.isArray(result?.data?.plans)
    ? result.data.plans
    : Array.isArray(result?.plans)
      ? result.plans
      : [];
}

async function checkProviderStatus(
  apiKey: string,
  reference: string
) {
  const response = await fetch(
    `${BASE_URL}/data/status?ref=${encodeURIComponent(reference)}`,
    {
      method: "GET",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: "application/json",
      },
      cache: "no-store",
    }
  );

  const result = await response.json().catch(() => null);

  if (!response.ok || !result) {
    return null;
  }

  return result.data || result;
}

async function processFinalStatus(
  supabase: any,
  transaction: any,
  providerData: any
) {
  const metadata = transaction.metadata || {};

  const status = String(providerData?.status || "")
    .toLowerCase()
    .trim();

  if (!["delivered", "failed"].includes(status)) {
    return {
      status: "PENDING",
      message: "Provider is still processing this transaction.",
    };
  }

  const network = String(metadata.network || "").toUpperCase();
  const phone = normalizePhone(metadata.phone);

  const receivedNetwork =
    NETWORK_NAMES[
      String(providerData.network || "").toUpperCase()
    ];

  const receivedPhone = normalizePhone(
    providerData.mobile_number || providerData.phone_number
  );

  const providerAmount = Number(
    providerData.amount_charged ?? providerData.amount
  );

  if (
    receivedNetwork !== network ||
    receivedPhone !== phone ||
    !Number.isFinite(providerAmount) ||
    Math.round(providerAmount * 100) !==
      Math.round(Number(metadata.providerPrice) * 100)
  ) {
    throw new Error(
      "Provider transaction details failed verification."
    );
  }

  const providerReference =
    providerData.reference ||
    providerData.provider_reference ||
    null;

  const rpcName =
    status === "delivered"
      ? "finalize_mele_data_purchase"
      : "refund_failed_mele_data_purchase";

  const { data, error } = await supabase.rpc(rpcName, {
    p_payment_reference: transaction.payment_reference,
    p_provider_reference: providerReference,
    p_amount_kobo: Number(transaction.amount_kobo),
    p_network: network,
    p_phone: phone,
  });

  if (error) {
    console.error("MeleData finalization error:", error);
    throw new Error("Unable to finalize the transaction.");
  }

  return {
    status: status === "delivered" ? "SUCCESS" : "FAILED",
    message:
      status === "delivered"
        ? "Data delivery confirmed."
        : "Transaction failed. Your wallet has been refunded.",
    transaction: data,
  };
}

/**
 * Handles an existing purchase without submitting another provider order.
 * Used for both normal retries and duplicate reservation responses.
 */
async function handleExistingTransaction(
  supabase: any,
  apiKey: string,
  existing: any,
  network: string,
  phone: string,
  planId: number
) {
  const oldMetadata = existing.metadata || {};

  if (
    existing.transaction_type !== "PURCHASE" ||
    String(oldMetadata.network || "").toUpperCase() !== network ||
    normalizePhone(oldMetadata.phone) !== phone ||
    Number(oldMetadata.planId) !== planId
  ) {
    return NextResponse.json(
      {
        ok: false,
        message: "This request reference belongs to another order.",
      },
      { status: 409 }
    );
  }

  if (existing.status === "SUCCESS") {
    return NextResponse.json({
      ok: true,
      status: "SUCCESS",
      reference: existing.payment_reference,
      message: "This purchase has already been completed.",
    });
  }

  if (existing.status === "FAILED") {
    return NextResponse.json({
      ok: false,
      status: "FAILED",
      reference: existing.payment_reference,
      message:
        "This purchase has already failed and been refunded.",
    });
  }

  // Check the original provider reference.
  // Never submit another order for this idempotency key.
  const previousStatus = await checkProviderStatus(
    apiKey,
    existing.payment_reference
  );

  if (previousStatus) {
    const outcome = await processFinalStatus(
      supabase,
      existing,
      previousStatus
    );

    return NextResponse.json({
      ok: outcome.status === "SUCCESS",
      ...outcome,
      reference: existing.payment_reference,
    });
  }

  return NextResponse.json(
    {
      ok: true,
      status: "PENDING",
      reference: existing.payment_reference,
      message:
        "Your previous request is being checked. Please do not submit another order.",
    },
    { status: 202 }
  );
}

export async function POST(request: Request) {
  try {
    const apiKey = process.env.MELE_DATA_API_KEY;

    if (!apiKey) {
      return NextResponse.json(
        {
          ok: false,
          message: "MeleData API key is missing.",
        },
        { status: 500 }
      );
    }

    // Authenticate the signed-in customer.
    const authClient = await createClient();

    const { data: claimsData, error: authError } =
      await authClient.auth.getClaims();

    const customerId = claimsData?.claims?.sub;

    if (authError || !customerId) {
      return NextResponse.json(
        {
          ok: false,
          message: "Please sign in to continue.",
        },
        { status: 401 }
      );
    }

    const body = await request.json();

    const network = String(body.network || "").toUpperCase();
    const planId = Number(body.planId);
    const phone = normalizePhone(body.phone);
    const idempotencyKey = String(
      body.idempotencyKey || ""
    ).trim();

    if (!NETWORK_CODES[network]) {
      return NextResponse.json(
        {
          ok: false,
          message: "Invalid network selected.",
        },
        { status: 400 }
      );
    }

    if (!Number.isInteger(planId) || planId <= 0) {
      return NextResponse.json(
        {
          ok: false,
          message: "Invalid data plan selected.",
        },
        { status: 400 }
      );
    }

    if (!/^0\d{10}$/.test(phone)) {
      return NextResponse.json(
        {
          ok: false,
          message: "Enter a valid 11-digit Nigerian phone number.",
        },
        { status: 400 }
      );
    }

    // Require a UUID generated by the checkout page.
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        idempotencyKey
      )
    ) {
      return NextResponse.json(
        {
          ok: false,
          message: "Invalid purchase request reference.",
        },
        { status: 400 }
      );
    }

    const supabase = createAdminClient();

    // Check for a previous attempt before contacting the provider.
    const { data: existing, error: existingError } =
      await supabase
        .from("wallet_transactions")
        .select("*")
        .eq("customer_id", customerId)
        .eq("idempotency_key", idempotencyKey)
        .maybeSingle();

    if (existingError) {
      throw new Error(
        "Unable to verify previous purchase attempts."
      );
    }

    if (existing) {
      return await handleExistingTransaction(
        supabase,
        apiKey,
        existing,
        network,
        phone,
        planId
      );
    }

    // Retrieve the current LIVE catalogue.
    const rawPlans = await getLivePlans(apiKey);

    const providerPlan = rawPlans.find(
      (item: any) =>
        Number(item.plan_id) === planId &&
        NETWORK_NAMES[
          String(item.network).toUpperCase()
        ] === network
    );

    if (!providerPlan) {
      return NextResponse.json(
        {
          ok: false,
          message:
            "This plan is no longer available from MeleData.",
        },
        { status: 400 }
      );
    }

    const providerPrice = Number(providerPlan.price);

    if (!Number.isFinite(providerPrice) || providerPrice <= 0) {
      return NextResponse.json(
        {
          ok: false,
          message: "Invalid provider plan price.",
        },
        { status: 502 }
      );
    }

    const sellingPrice = calculateSellingPrice(providerPrice);
    const amountKobo = Math.round(sellingPrice * 100);

    const paymentReference = `ZYLINK-${randomUUID()}`;

    const metadata = {
      provider: "MELE DATA",
      network,
      phone,
      planId,
      planName: String(
        providerPlan.data_size ||
        providerPlan.plan_name ||
        "Data Plan"
      ),
      providerPrice,
      sellingPrice,
    };

    // Reserve the customer's wallet before provider submission.
    const { data: reservation, error: reservationError } =
      await supabase.rpc("reserve_mele_data_purchase", {
        p_customer_id: customerId,
        p_amount_kobo: amountKobo,
        p_payment_reference: paymentReference,
        p_idempotency_key: idempotencyKey,
        p_description: `${network} ${metadata.planName} data purchase`,
        p_metadata: metadata,
      });

    if (reservationError) {
      console.error(
        "Wallet reservation failed:",
        reservationError
      );

      if (
        reservationError.message?.includes(
          "INSUFFICIENT_BALANCE"
        )
      ) {
        return NextResponse.json(
          {
            ok: false,
            message: "Insufficient wallet balance.",
          },
          { status: 402 }
        );
      }

      return NextResponse.json(
        {
          ok: false,
          message: "Unable to reserve your wallet balance.",
        },
        { status: 500 }
      );
    }

    // IMPORTANT:
    // A duplicate reservation must be retrieved and checked.
    // It must never trigger another provider purchase.
    if (reservation?.duplicate) {
      const { data: duplicateTransaction, error: duplicateError } =
        await supabase
          .from("wallet_transactions")
          .select("*")
          .eq("customer_id", customerId)
          .eq("idempotency_key", idempotencyKey)
          .maybeSingle();

      if (duplicateError) {
        throw new Error(
          "Unable to retrieve the existing reserved purchase."
        );
      }

      if (!duplicateTransaction) {
        return NextResponse.json(
          {
            ok: true,
            status: "PENDING",
            message:
              "This purchase is already reserved. Its transaction record is being reconciled. Please do not submit another order.",
          },
          { status: 202 }
        );
      }

      return await handleExistingTransaction(
        supabase,
        apiKey,
        duplicateTransaction,
        network,
        phone,
        planId
      );
    }

    // Retrieve the newly created transaction.
    const { data: transaction, error: transactionError } =
      await supabase
        .from("wallet_transactions")
        .select("*")
        .eq("id", reservation.transaction_id)
        .single();

    if (transactionError || !transaction) {
      throw new Error(
        "Unable to retrieve reserved transaction."
      );
    }

    // Submit the LIVE order using the same reference.
    let providerResponse: Response;

    try {
      providerResponse = await fetch(`${BASE_URL}/data`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          phone,
          plan: planId,
          network: NETWORK_CODES[network],
          "request-id": paymentReference,
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(20000),
      });
    } catch (error) {
      console.error(
        "MeleData submission uncertain:",
        error
      );

      // Do not refund: the provider may have received the order.
      return NextResponse.json(
        {
          ok: true,
          status: "PENDING",
          reference: paymentReference,
          message:
            "Your order has been reserved and is being verified. Please do not submit it again.",
        },
        { status: 202 }
      );
    }

    const providerResult = await providerResponse
      .json()
      .catch(() => null);

    // Check the authoritative provider status.
    const statusData = await checkProviderStatus(
      apiKey,
      paymentReference
    );

    if (statusData) {
      const outcome = await processFinalStatus(
        supabase,
        transaction,
        statusData
      );

      return NextResponse.json({
        ok: outcome.status === "SUCCESS",
        ...outcome,
        reference: paymentReference,
      });
    }

    // A successful HTTP response may still mean processing.
    // An HTTP error is not automatically refunded here.
    console.error(
      "MeleData order awaiting status confirmation:",
      {
        httpStatus: providerResponse.status,
        providerResult,
        reference: paymentReference,
      }
    );

    return NextResponse.json(
      {
        ok: true,
        status: "PENDING",
        reference: paymentReference,
        message:
          "Your order was submitted and is awaiting provider confirmation. Please do not submit it again.",
      },
      { status: 202 }
    );
  } catch (error) {
    console.error(
      "Zylink MeleData purchase error:",
      error
    );

    return NextResponse.json(
      {
        ok: false,
        message:
          error instanceof Error
            ? error.message
            : "Unable to process your purchase.",
      },
      { status: 500 }
    );
  }
}
