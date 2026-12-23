// /api/credit-check.js
export default async function handler(req, res) {
  const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || "*";

  // CORS
  res.setHeader("Access-Control-Allow-Origin", ALLOWED_ORIGIN);
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, x-api-key");
  res.setHeader("Access-Control-Max-Age", "600");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ success: false, message: "Method not allowed" });

  try {
    const { name, mobile, pan, consent, dob } = req.body || {};
    const errors = {};
    if (!name || name.trim().length < 2) errors.name = "Name required";
    if (!/^[6-9]\d{9}$/.test(mobile)) errors.mobile = "Invalid Indian mobile";
    if (!/^[A-Z]{5}\d{4}[A-Z]$/.test(String(pan).toUpperCase())) errors.pan = "Invalid PAN";
    if (!consent) errors.consent = "Consent required";
    if (Object.keys(errors).length) return res.status(400).json({ success: false, errors });

    // Mock mode
    if (req.query.mock === "1") {
      return res.status(200).json({
        success: true,
        credit_data: {
          credit_score: "792",
          risk_level: "low",
          assessment_date: new Date().toISOString(),
          raw: { name, mobile, pan, dob: dob || null },
        },
        message: "Mock response",
      });
    }

    // --- Choose URL by environment to avoid sandbox/prod mix-ups
    const SUREPASS_ENV = (process.env.SUREPASS_ENV || "sandbox").toLowerCase(); // "sandbox" | "prod"
    const BASE_URL =
      SUREPASS_ENV === "prod"
        ? "https://kyc-api.surepass.io"
        : "https://sandbox.kyc-api.surepass.io";

    // Default path set to the Experian endpoint you provided; override with SUREPASS_PATH if needed
    const DEFAULT_PATH = "/api/v1/credit-report-experian/fetch-report";
    const SUREPASS_PATH = process.env.SUREPASS_PATH || DEFAULT_PATH;

    const SUREPASS_URL = `${BASE_URL}${SUREPASS_PATH}`;

    // --- Auth: support either Bearer or x-api-key (set only one in env)
    const BEARER = (process.env.SUREPASS_BEARER_TOKEN || "").trim();
    const API_KEY = (process.env.SUREPASS_API_KEY || "").trim();

    if (!BEARER && !API_KEY) {
      console.error("Missing SUREPASS_BEARER_TOKEN or SUREPASS_API_KEY");
      return res.status(500).json({ success: false, message: "Server misconfigured: no provider credentials" });
    }

    const headers = { "Content-Type": "application/json" };
    if (BEARER) headers["Authorization"] = `Bearer ${BEARER}`;
    if (API_KEY) headers["x-api-key"] = API_KEY;

    // Minimal logging (don’t print secrets)
    console.log("[credit-check] env=%s url=%s auth=%s", SUREPASS_ENV, SUREPASS_URL, BEARER ? "Bearer" : "x-api-key");

    const body = { name, mobile, pan: String(pan).toUpperCase(), consent };
    if (dob) body.dob = dob; // some providers require DOB

    const providerResp = await fetch(SUREPASS_URL, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });

    const text = await providerResp.text(); // ensure we can parse even on HTML/error
    let data;
    try { data = JSON.parse(text); } catch { data = { raw: text }; }

    if (!providerResp.ok) {
      // bubble up provider details for debugging
      return res.status(providerResp.status).json({
        success: false,
        message: data?.message || "Provider error",
        provider_status: providerResp.status,
        provider_data: data,
      });
    }

    return res.status(200).json({
      success: true,
      credit_data: data?.data ?? data,
      message: data?.message || "Credit assessment completed",
    });
  } catch (err) {
    console.error("Server error", err);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};
