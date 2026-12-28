
"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { NetworkCode } from "@/lib/mele-data-plans";

type DataPlan = {
  network: NetworkCode;
  planId: number;
  name: string;
  category: string;
  validity: string;
  providerPrice: number;
  sellingPrice: number;
  grossProfit?: number;
};

const networks: NetworkCode[] = [
  "MTN",
  "AIRTEL",
  "GLO",
  "9MOBILE",
];

export default function DataPage() {
  const checkoutKey = useRef<string | null>(null);
  const [network, setNetwork] = useState<NetworkCode | "">("");
  const [selectedPlan, setSelectedPlan] = useState<DataPlan | null>(null);
  const [availablePlans, setAvailablePlans] = useState<DataPlan[]>([]);
  const [phone, setPhone] = useState("");
  const [notice, setNotice] = useState("");
  const [noticeType, setNoticeType] = useState<"success" | "error">("success");
  const [isPurchasing, setIsPurchasing] = useState(false);
  const [isLoadingPlans, setIsLoadingPlans] = useState(true);

  const plans = network
    ? availablePlans.filter((plan) => plan.network === network)
    : [];

  const validPhone = /^(0\d{10}|234\d{10})$/.test(phone);

  useEffect(() => {
    let active = true;

    async function loadPlans() {
      try {
        const response = await fetch("/api/mele/plans", {
          cache: "no-store",
        });

        const result = await response.json();

        if (
          !response.ok ||
          !result.ok ||
          !Array.isArray(result.plans)
        ) {
          throw new Error(
            result.message || "Unable to load data plans."
          );
        }

        if (active) {
          setAvailablePlans(result.plans);
        }
      } catch (error) {
        if (active) {
          setNotice(
            error instanceof Error
              ? error.message
              : "Unable to load MeleData plans."
          );
          setNoticeType("error");
        }
      } finally {
        if (active) {
          setIsLoadingPlans(false);
        }
      }
    }

    loadPlans();

    return () => {
      active = false;
    };
  }, []);

  function handleNetworkChange(item: NetworkCode) {
    checkoutKey.current = null;
    setNetwork(item);
    setSelectedPlan(null);
    setPhone("");
    setNotice("");
  }

  async function handlePurchaseClick() {
    if (!network || !selectedPlan || !validPhone || isPurchasing) {
      return;
    }

    if (!checkoutKey.current) {
      checkoutKey.current = crypto.randomUUID();
    }

    setIsPurchasing(true);
    setNotice("Processing your purchase securely...");
    setNoticeType("success");

    try {
      const response = await fetch("/api/mele/purchase", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          network,
          planId: selectedPlan.planId,
          phone,
          idempotencyKey: checkoutKey.current,
        }),
      });

      const result = await response.json();

      if (result.status === "PENDING") {
        setNotice(
          result.message ||
            "Your purchase is awaiting provider confirmation. Please do not submit another order."
        );
        setNoticeType("success");
        return;
      }

      if (!response.ok || !result.ok) {
        setNotice(
          result.message || "Your purchase could not be completed."
        );
        setNoticeType("error");
        return;
      }

      if (result.status === "SUCCESS") {
        setNotice(
          result.message || "Your data delivery has been confirmed."
        );
        setNoticeType("success");
        return;
      }

      setNotice(result.message || "Purchase status received.");
      setNoticeType("success");
    } catch {
      setNotice(
        "We could not confirm the request. You can retry safely without creating a new checkout reference."
      );
      setNoticeType("error");
    } finally {
      setIsPurchasing(false);
    }
  }

  return (
    <main className="zy-data-page">
      <header className="data-header">
        <Link href="/dashboard" className="data-brand">
          <span className="data-brand-mark">Z</span>
          <span>
            zy<span>link</span>
          </span>
        </Link>

        <div className="data-header-right">
          <span>DATA HUB</span>
          <Link href="/dashboard" className="back-dashboard">
            ← Dashboard
          </Link>
        </div>
      </header>

      <section className="data-content">
        <div className="data-intro">
          <span className="data-kicker">ZYLINK DATA SERVICES</span>
          <h1>Buy Mobile Data</h1>
          <p>
            Choose your network, select a bundle and enter the
            recipient&apos;s phone number.
          </p>
        </div>

        <section className="data-purchase-card">
          <div className="data-card-heading">
            <div>
              <span className="data-step-label">STEP 1</span>
              <h2>Choose your network</h2>
              <p>Select the network you want to recharge.</p>
            </div>
            <span className="data-heading-icon">📱</span>
          </div>

          <div className="data-network-grid">
            {networks.map((item) => (
              <button
                key={item}
                type="button"
                className={`data-network-option ${
                  network === item ? "active" : ""
                }`}
                onClick={() => handleNetworkChange(item)}
                aria-pressed={network === item}
              >
                <span className={`network-symbol ${item.toLowerCase()}`}>
                  {item === "9MOBILE" ? "9" : item.charAt(0)}
                </span>

                <strong>{item}</strong>

                {network === item && (
                  <span className="network-check">✓</span>
                )}
              </button>
            ))}
          </div>

          {network && (
            <div className="data-form-section">
              <div className="data-section-heading">
                <span className="data-step-label">STEP 2</span>
                <div>
                  <h2>Select a data plan</h2>
                  <p>
                    {isLoadingPlans
                      ? "Loading MeleData plans..."
                      : `${plans.length} available bundles for ${network}.`}
                  </p>
                </div>
              </div>

              <label htmlFor="data-plan">
                Available {network} plans
              </label>

              <select
                id="data-plan"
                className="data-input"
                value={selectedPlan?.planId ?? ""}
                disabled={isLoadingPlans || plans.length === 0}
                onChange={(event) => {
                  const plan = plans.find(
                    (item) =>
                      item.planId === Number(event.target.value)
                  );

                  checkoutKey.current = null;
                  setSelectedPlan(plan || null);
                  setPhone("");
                  setNotice("");
                }}
              >
                <option value="">
                  {isLoadingPlans
                    ? "Loading plans..."
                    : plans.length === 0
                      ? "No plans currently available"
                      : "Choose your preferred data plan"}
                </option>

                {plans.map((plan) => (
                  <option key={plan.planId} value={plan.planId}>
                    {plan.name} · {plan.validity} · ₦
                    {plan.sellingPrice.toLocaleString("en-NG")} (
                    {plan.category})
                  </option>
                ))}
              </select>
            </div>
          )}

          {selectedPlan && (
            <div className="data-form-section">
              <div className="data-section-heading">
                <span className="data-step-label">STEP 3</span>
                <div>
                  <h2>Recipient phone number</h2>
                  <p>Enter the number that will receive the data.</p>
                </div>
              </div>

              <label htmlFor="phone-number">Phone number</label>

              <input
                id="phone-number"
                className="data-input"
                type="tel"
                inputMode="numeric"
                autoComplete="tel"
                placeholder="e.g. 08012345678"
                value={phone}
                maxLength={13}
                onChange={(event) => {
                  checkoutKey.current = null;
                  setPhone(event.target.value.replace(/\s/g, ""));
                  setNotice("");
                }}
              />

              <small className="data-hint">
                Enter an 11-digit Nigerian number or the 234
                international format.
              </small>

              {phone.length > 0 && !validPhone && (
                <span className="data-error">
                  Please enter a valid phone number.
                </span>
              )}
            </div>
          )}

          {selectedPlan && validPhone && (
            <div className="data-amount-card">
              <div>
                <span>AMOUNT TO PAY</span>
                <strong>
                  ₦{selectedPlan.sellingPrice.toLocaleString("en-NG")}
                </strong>
                <small>
                  {network} · {selectedPlan.name} · {selectedPlan.validity}
                </small>
              </div>
              <span className="amount-check">✓</span>
            </div>
          )}

          {selectedPlan && validPhone && (
            <button
              type="button"
              className="data-purchase-button"
              onClick={handlePurchaseClick}
              disabled={isPurchasing}
            >
              {isPurchasing ? "Processing purchase..." : "Purchase Now"}
              <span>{isPurchasing ? "…" : "→"}</span>
            </button>
          )}

          {notice && (
            <div
              className={`data-feedback ${noticeType}`}
              role="status"
              aria-live="polite"
            >
              {notice}
            </div>
          )}
        </section>

        <footer className="data-footer">
          © {new Date().getFullYear()} Zylink Data Hub ·
          A product of Ayanfe Innovation Labs Limited.
        </footer>
      </section>

<style jsx>{`
  .zy-data-page {
    min-height: 100vh;
    background: #f3f7fc;
    color: #193451;
    font-family: Arial, Helvetica, sans-serif;
  }

  .data-header {
    min-height: 76px;
    padding: 0 7%;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 15px;
    background: #fff;
    border-bottom: 1px solid #e6edf6;
  }

  .data-brand {
    display: flex;
    align-items: center;
    gap: 10px;
    color: #193451;
    text-decoration: none;
    font-size: 23px;
    font-weight: 900;
    letter-spacing: -1px;
  }

  .data-brand > span:last-child > span {
    color: #0875df;
  }

  .data-brand-mark {
    width: 39px;
    height: 39px;
    display: grid;
    place-items: center;
    border-radius: 12px;
    background: #193451;
    color: #fff;
    font-size: 18px;
    font-weight: 900;
  }

  .data-header-right {
    display: flex;
    align-items: center;
    gap: 22px;
  }

  .data-header-right > span {
    color: #8a9bb0;
    font-size: 10px;
    font-weight: 800;
    letter-spacing: 2px;
  }

  .back-dashboard {
    color: #0875df;
    font-size: 12px;
    font-weight: 750;
    text-decoration: none;
  }

  .back-dashboard:hover {
    text-decoration: underline;
  }

  .data-content {
    width: min(100% - 32px, 760px);
    margin: 0 auto;
    padding: 52px 0 70px;
  }

  .data-intro {
    margin-bottom: 27px;
  }

  .data-kicker {
    display: inline-block;
    margin-bottom: 12px;
    color: #0875df;
    font-size: 10px;
    font-weight: 850;
    letter-spacing: 2px;
  }

  .data-intro h1 {
    margin: 0;
    color: #193451;
    font-size: clamp(30px, 6vw, 42px);
    font-weight: 900;
    letter-spacing: -1.8px;
    line-height: 1.1;
  }

  .data-intro p {
    max-width: 520px;
    margin: 12px 0 0;
    color: #75869a;
    font-size: 14px;
    line-height: 1.7;
  }

  .data-purchase-card {
    padding: 28px;
    border: 1px solid #e4ebf4;
    border-radius: 19px;
    background: #fff;
    box-shadow: 0 12px 38px rgba(25, 52, 81, .055);
  }

  .data-card-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 15px;
    margin-bottom: 23px;
  }

  .data-step-label {
    display: inline-block;
    margin-bottom: 8px;
    color: #0875df;
    font-size: 10px;
    font-weight: 850;
    letter-spacing: 1.5px;
  }

  .data-card-heading h2,
  .data-section-heading h2 {
    margin: 0;
    color: #193451;
    font-size: 17px;
    font-weight: 850;
    letter-spacing: -.4px;
  }

  .data-card-heading p,
  .data-section-heading p {
    margin: 6px 0 0;
    color: #8998a9;
    font-size: 12px;
    line-height: 1.6;
  }

  .data-heading-icon {
    width: 45px;
    height: 45px;
    display: grid;
    place-items: center;
    flex-shrink: 0;
    border-radius: 13px;
    background: #edf5ff;
    font-size: 20px;
  }

  .data-network-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 10px;
  }

  .data-network-option {
    position: relative;
    min-height: 94px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 9px;
    border: 1px solid #e4eaf2;
    border-radius: 13px;
    background: #fff;
    color: #52667e;
    cursor: pointer;
    transition: .18s ease;
  }

  .data-network-option:hover {
    border-color: #8bbcf0;
    background: #f8fbff;
  }

  .data-network-option.active {
    border-color: #0875df;
    background: #f1f7ff;
    color: #075eaf;
    box-shadow: inset 0 0 0 1px #0875df;
  }

  .network-symbol {
    width: 29px;
    height: 29px;
    display: grid;
    place-items: center;
    border-radius: 9px;
    background: #edf2f8;
    color: #193451;
    font-size: 13px;
    font-weight: 900;
  }

  .network-symbol.mtn {
    background: #fff4d6;
    color: #9c7100;
  }

  .network-symbol.airtel {
    background: #fff0f0;
    color: #d32936;
  }

  .network-symbol.glo {
    background: #eaf8ed;
    color: #159447;
  }

  .network-symbol.9mobile {
    background: #e7f8ef;
    color: #008c56;
  }

  .data-network-option strong {
    font-size: 11px;
    font-weight: 850;
  }

  .network-check {
    position: absolute;
    top: 7px;
    right: 8px;
    color: #0875df;
    font-size: 12px;
    font-weight: 900;
  }

  .data-form-section {
    margin-top: 27px;
    padding-top: 24px;
    border-top: 1px solid #edf0f5;
  }

  .data-section-heading {
    display: flex;
    align-items: flex-start;
    gap: 13px;
    margin-bottom: 19px;
  }

  .data-section-heading > .data-step-label {
    min-width: 52px;
    margin-top: 3px;
  }

  .data-form-section > label {
    display: block;
    margin-bottom: 9px;
    color: #344b65;
    font-size: 12px;
    font-weight: 800;
  }

  .data-input {
    width: 100%;
    height: 49px;
    padding: 0 14px;
    border: 1px solid #dfe7f0;
    border-radius: 10px;
    outline: none;
    background: #fff;
    color: #193451;
    font: inherit;
    font-size: 13px;
    transition: border-color .18s ease, box-shadow .18s ease;
  }

  .data-input:focus {
    border-color: #0875df;
    box-shadow: 0 0 0 3px rgba(8, 117, 223, .09);
  }

  .data-input:disabled {
    background: #f5f7fa;
    color: #8998a9;
    cursor: not-allowed;
  }

  .data-input::placeholder {
    color: #a4afbd;
  }

  .data-hint {
    display: block;
    margin-top: 9px;
    color: #8998a9;
    font-size: 11px;
    line-height: 1.6;
  }

  .data-error {
    display: block;
    margin-top: 8px;
    color: #c43c3c;
    font-size: 11px;
    font-weight: 700;
  }

  .data-amount-card {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 15px;
    margin-top: 25px;
    padding: 19px;
    border: 1px solid #dceafa;
    border-radius: 13px;
    background: #f5f9ff;
  }

  .data-amount-card > div {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .data-amount-card > div > span {
    color: #6e86a0;
    font-size: 9px;
    font-weight: 850;
    letter-spacing: 1.4px;
  }

  .data-amount-card strong {
    color: #193451;
    font-size: 25px;
    font-weight: 900;
    letter-spacing: -.8px;
  }

  .data-amount-card small {
    color: #75869a;
    font-size: 11px;
  }

  .amount-check {
    width: 30px;
    height: 30px;
    display: grid;
    place-items: center;
    border-radius: 50%;
    background: #e2f5e9;
    color: #168344;
    font-size: 14px;
    font-weight: 900;
  }

  .data-purchase-button {
    width: 100%;
    min-height: 52px;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 12px;
    margin-top: 21px;
    border: 0;
    border-radius: 11px;
    background: #0875df;
    color: #fff;
    font: inherit;
    font-size: 13px;
    font-weight: 850;
    cursor: pointer;
    transition: .18s ease;
  }

  .data-purchase-button:hover:not(:disabled) {
    background: #075eaf;
    transform: translateY(-1px);
  }

  .data-purchase-button:disabled {
    opacity: .6;
    cursor: not-allowed;
  }

  .data-purchase-button span {
    font-size: 18px;
  }

  .data-feedback {
    margin-top: 17px;
    padding: 13px 15px;
    border: 1px solid #dceafa;
    border-radius: 10px;
    background: #f5f9ff;
    color: #315c87;
    font-size: 12px;
    line-height: 1.7;
  }

  .data-feedback.error {
    border-color: #f0d2d2;
    background: #fff6f6;
    color: #a83232;
  }

  .data-feedback.success {
    border-color: #d2e9d9;
    background: #f4fbf6;
    color: #26713e;
  }

  .data-footer {
    margin-top: 30px;
    padding-top: 19px;
    border-top: 1px solid #e1e9f2;
    color: #91a0b0;
    font-size: 10px;
    line-height: 1.7;
    text-align: center;
  }

  @media (max-width: 560px) {
    .data-header {
      min-height: 66px;
      padding: 0 17px;
    }

    .data-header-right {
      gap: 12px;
    }

    .data-header-right > span {
      display: none;
    }

    .data-content {
      width: min(100% - 26px, 760px);
      padding: 35px 0 50px;
    }

    .data-purchase-card {
      padding: 19px;
      border-radius: 15px;
    }

    .data-network-grid {
      gap: 7px;
    }

    .data-network-option {
      min-height: 83px;
      gap: 7px;
    }

    .data-network-option strong {
      font-size: 10px;
    }

    .data-intro h1 {
      font-size: 32px;
    }
  }
`}</style>                                  
    </main>
  );
}
