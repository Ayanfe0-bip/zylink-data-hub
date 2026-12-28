import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const MELE_BASE_URL =
"https://api.meledata.ng/api/v1/developer";

const NETWORKS: Record<string, string> = {
"1": "MTN",
"2": "GLO",
"3": "9MOBILE",
"4": "AIRTEL",
MTN: "MTN",
GLO: "GLO",
"9MOBILE": "9MOBILE",
AIRTEL: "AIRTEL",
};

const MARKUP_PERCENT = 5;
const MINIMUM_PROFIT = 20;
const ROUNDING_UNIT = 10;

type MelePlan = {
plan_id?: number | string;
plan_code?: string | number;
network?: string | number;
plan_name?: string;
data_size?: string;
validity?: string;
price?: number | string;
};

function calculateSellingPrice(providerPrice: number) {
const percentagePrice =
providerPrice * (1 + MARKUP_PERCENT / 100);

const minimumProfitPrice =
providerPrice + MINIMUM_PROFIT;

const protectedPrice = Math.max(
percentagePrice,
minimumProfitPrice
);

return (
Math.ceil(protectedPrice / ROUNDING_UNIT) *
ROUNDING_UNIT
);
}

export async function GET() {
try {
const apiKey = process.env.MELE_DATA_API_KEY;

if (!apiKey) {
  return NextResponse.json(
    {
      ok: false,
      message: "MELE DATA API key is not configured.",
    },
    { status: 500 }
  );
}

const response = await fetch(
  `${MELE_BASE_URL}/data/plans`,
  {
    method: "GET",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      Accept: "application/json",
    },
    cache: "no-store",
  }
);

const result = await response.json();

if (!response.ok) {
  return NextResponse.json(
    {
      ok: false,
      message:
        result.message ||
        "Unable to retrieve MELE DATA plans.",
    },
    { status: response.status }
  );
}

const rawPlans: MelePlan[] =
  Array.isArray(result?.data?.plans)
    ? result.data.plans
    : Array.isArray(result?.plans)
    ? result.plans
    : [];

if (rawPlans.length === 0) {
  return NextResponse.json(
    {
      ok: false,
      message: "MELE DATA returned no plans.",
    },
    { status: 502 }
  );
}

const plans = rawPlans
  .map((plan) => {
    const network =
      NETWORKS[String(plan.network).toUpperCase()];

    const planId = Number(plan.plan_id);
    const providerPrice = Number(plan.price);

    if (
      !network ||
      !Number.isInteger(planId) ||
      planId <= 0 ||
      !Number.isFinite(providerPrice) ||
      providerPrice <= 0
    ) {
      return null;
    }

    const sellingPrice =
      calculateSellingPrice(providerPrice);

    return {
      planId,
      planCode: String(plan.plan_code ?? ""),
      network,
      name:
        plan.data_size ||
        plan.plan_name ||
        "Data Plan",
      description: plan.plan_name || "",
      category: plan.plan_name || "",
      validity: plan.validity || "Not specified",
      providerPrice,
      sellingPrice,
      grossProfit: sellingPrice - providerPrice,
    };
  })
  .filter(
    (plan): plan is NonNullable<typeof plan> =>
      plan !== null
  );

if (plans.length === 0) {
  return NextResponse.json(
    {
      ok: false,
      message:
        "No valid plans passed provider data validation.",
    },
    { status: 502 }
  );
}

return NextResponse.json({
  ok: true,
  provider: "MELE DATA",
  mode: "catalog",
  pricing: {
    markupPercent: MARKUP_PERCENT,
    minimumProfit: MINIMUM_PROFIT,
    roundingUnit: ROUNDING_UNIT,
    currency: "NGN",
  },
  count: plans.length,
  fetchedAt: new Date().toISOString(),
  plans,
});

} catch (error) {
console.error("MELE plans retrieval error:", error);

return NextResponse.json(
  {
    ok: false,
    message: "Unable to connect to MELE DATA.",
  },
  { status: 500 }
);

}
  }
