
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
          background: #111;
          color: #fff;
          font-size: 18px;
          font-weight: 900;
          letter-spacing: -1px;
        }

        .data-brand > span:last-child {
          display: flex;
          flex-direction: column;
          gap: 2px;
        }

        .data-brand > span:last-child strong {
          color: #171717;
          font-size: 15px;
          font-weight: 850;
          letter-spacing: -.5px;
        }

        .data-brand > span:last-child > span {
          color: #777;
          font-size: 10px;
          font-weight: 650;
          letter-spacing: 1.5px;
          text-transform: uppercase;
        }

        .data-page-content {
          width: min(100% - 40px, 1080px);
          margin: 0 auto;
          padding: 55px 0 80px;
        }

        .data-heading {
          margin-bottom: 30px;
        }

        .data-eyebrow {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          margin-bottom: 13px;
          color: #9a7b38;
          font-size: 11px;
          font-weight: 800;
          letter-spacing: 1.8px;
          text-transform: uppercase;
        }

        .data-eyebrow::before {
          content: "";
          width: 20px;
          height: 1px;
          background: #b59652;
        }

        .data-heading h1 {
          margin: 0;
          color: #171717;
          font-size: clamp(30px, 5vw, 46px);
          font-weight: 850;
          letter-spacing: -2px;
          line-height: 1.08;
        }

        .data-heading p {
          max-width: 560px;
          margin: 13px 0 0;
          color: #777;
          font-size: 14px;
          line-height: 1.7;
        }

        .data-layout {
          display: grid;
          grid-template-columns: minmax(0, 1fr) 340px;
          align-items: start;
          gap: 22px;
        }

        .data-panel {
          padding: 27px;
          border: 1px solid #e9e7e1;
          border-radius: 18px;
          background: #fff;
          box-shadow: 0 8px 35px rgba(0,0,0,.035);
        }

        .data-panel-title {
          margin: 0 0 7px;
          color: #171717;
          font-size: 19px;
          font-weight: 800;
          letter-spacing: -.5px;
        }

        .data-panel-description {
          margin: 0 0 25px;
          color: #888;
          font-size: 12px;
          line-height: 1.6;
        }

        .data-field {
          margin-bottom: 21px;
        }

        .data-field label {
          display: block;
          margin-bottom: 9px;
          color: #343434;
          font-size: 12px;
          font-weight: 750;
        }

        .data-networks {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 9px;
        }

        .data-network {
          min-height: 65px;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 6px;
          border: 1px solid #e8e7e2;
          border-radius: 11px;
          background: #fff;
          color: #555;
          cursor: pointer;
          transition: .18s ease;
        }

        .data-network:hover {
          border-color: #b9a16d;
        }

        .data-network.active {
          border-color: #a88b4c;
          background: #faf7ef;
          color: #6f5724;
          box-shadow: inset 0 0 0 1px #a88b4c;
        }

        .data-network strong {
          font-size: 12px;
          font-weight: 800;
        }

        .data-network small {
          color: #888;
          font-size: 9px;
        }

        .data-input,
        .data-select {
          width: 100%;
          height: 48px;
          padding: 0 14px;
          border: 1px solid #e6e5e0;
          border-radius: 10px;
          outline: none;
          background: #fff;
          color: #222;
          font: inherit;
          font-size: 13px;
          transition: border-color .18s ease;
        }

        .data-input:focus,
        .data-select:focus {
          border-color: #a88b4c;
          box-shadow: 0 0 0 3px rgba(168,139,76,.1);
        }

        .data-input::placeholder {
          color: #aaa;
        }

        .data-select:disabled {
          background: #f7f7f5;
          color: #999;
          cursor: not-allowed;
        }

        .data-price-card {
          margin-top: 24px;
          padding: 19px;
          border: 1px solid #ece8dd;
          border-radius: 13px;
          background: #faf9f6;
        }

        .data-price-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          color: #777;
          font-size: 12px;
        }

        .data-price-row + .data-price-row {
          margin-top: 12px;
        }

        .data-price-row strong {
          color: #222;
          font-size: 13px;
          font-weight: 800;
        }

        .data-price-total {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          margin-top: 16px;
          padding-top: 15px;
          border-top: 1px solid #e9e5dc;
          color: #222;
          font-size: 13px;
          font-weight: 800;
        }

        .data-price-total strong {
          color: #171717;
          font-size: 22px;
          font-weight: 900;
          letter-spacing: -.7px;
        }

        .data-buy-button {
          width: 100%;
          min-height: 51px;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 9px;
          margin-top: 22px;
          border: 0;
          border-radius: 11px;
          background: #171717;
          color: #fff;
          font: inherit;
          font-size: 13px;
          font-weight: 800;
          cursor: pointer;
          transition: .18s ease;
        }

        .data-buy-button:hover:not(:disabled) {
          background: #3a3020;
          transform: translateY(-1px);
        }

        .data-buy-button:disabled {
          opacity: .55;
          cursor: not-allowed;
        }

        .data-notice {
          margin-top: 15px;
          padding: 12px 14px;
          border-radius: 9px;
          font-size: 12px;
          line-height: 1.6;
        }

        .data-notice.error {
          border: 1px solid #f0d0cc;
          background: #fff6f5;
          color: #a83226;
        }

        .data-notice.success {
          border: 1px solid #cde8d4;
          background: #f3fbf5;
          color: #24733b;
        }

        .data-notice.pending {
          border: 1px solid #eadfbd;
          background: #fffaf0;
          color: #806323;
        }

        .data-side-card {
          padding: 24px;
          border: 1px solid #e9e7e1;
          border-radius: 18px;
          background: #fff;
          box-shadow: 0 8px 35px rgba(0,0,0,.035);
        }

        .data-side-card + .data-side-card {
          margin-top: 17px;
        }

        .data-side-icon {
          width: 39px;
          height: 39px;
          display: grid;
          place-items: center;
          margin-bottom: 16px;
          border-radius: 11px;
          background: #f7f3e9;
          color: #8c7037;
          font-size: 17px;
        }

        .data-side-card h3 {
          margin: 0 0 8px;
          color: #222;
          font-size: 14px;
          font-weight: 850;
        }

        .data-side-card p {
          margin: 0;
          color: #858585;
          font-size: 12px;
          line-height: 1.7;
        }

        .data-side-list {
          display: grid;
          gap: 13px;
          margin-top: 18px;
        }

        .data-side-list span {
          display: flex;
          align-items: center;
          gap: 9px;
          color: #555;
          font-size: 11px;
          font-weight: 650;
        }

        .data-side-list span::before {
          content: "✓";
          width: 17px;
          height: 17px;
          display: grid;
          place-items: center;
          border-radius: 50%;
          background: #f1f5ef;
          color: #527b4c;
          font-size: 10px;
          font-weight: 900;
        }

        .data-loading {
          padding: 17px;
          border: 1px dashed #e3dfd5;
          border-radius: 10px;
          color: #888;
          font-size: 12px;
          text-align: center;
        }

        .data-footer {
          margin-top: 35px;
          padding-top: 19px;
          border-top: 1px solid #eae8e2;
          color: #999;
          font-size: 10px;
          text-align: center;
        }

        @media (max-width: 760px) {
          .data-layout {
            grid-template-columns: 1fr;
          }

          .data-side-column {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 12px;
          }

          .data-side-card + .data-side-card {
            margin-top: 0;
          }
        }

        @media (max-width: 520px) {
          .data-page-content {
            width: min(100% - 28px, 1080px);
            padding: 35px 0 55px;
          }

          .data-panel {
            padding: 19px;
          }

          .data-side-column {
            grid-template-columns: 1fr;
          }

          .data-networks {
            gap: 6px;
          }

          .data-network {
            min-height: 59px;
          }

          .data-network strong {
            font-size: 11px;
          }
        }
      `}</style>
    </main>
  );
}
