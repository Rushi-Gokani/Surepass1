// api/credit-check.js
export default async function handler(req, res) {
  // --- CORS: allow from env ALLOWED_ORIGIN or allow all for testing
  const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || "*"; // set to 'https://thetimeloop.com' in prod
  res.setHeader("Access-Control-Allow-Origin", ALLOWED_ORIGIN);
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Access-Control-Max-Age", "600");

  // Preflight
  if (req.method === "OPTIONS") {
    res.status(204).end();
    return;
  }

  if (req.method !== "POST") {
    res.status(405).json({ success: false, message: "Method not allowed" });
    return;
  }

  try {
    const { name, mobile, pan, consent } = req.body || {};
    const errors = {};
    if (!name || name.trim().length < 2) errors.name = "Name required";
    if (!/^[6-9]\d{9}$/.test(mobile)) errors.mobile = "Invalid Indian mobile";
    if (!/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/i.test(pan)) errors.pan = "Invalid PAN";
    if (!consent) errors.consent = "Consent required";
    if (Object.keys(errors).length) {
      res.status(400).json({ success: false, errors });
      return;
    }

    if (req.query.mock === "1") {
      res.status(200).json({
        success: true,
        credit_data: {
          credit_score: "792",
          risk_level: "low",
          assessment_date: "2024-07-05T17:23:47Z",
          raw: { name, mobile, pan },
        },
        message: "Mock response",
      });
      return;
    }

    const SUREPASS_URL =
      "https://sandbox.surepass.app/api/v1/credit-report-experian/fetch-report";
    const BEARER = process.env.SUREPASS_BEARER_TOKEN;
    if (!BEARER) {
      console.error("Missing SUREPASS_BEARER_TOKEN env var");
      return res
        .status(500)
        .json({ success: false, message: "Server misconfigured" });
    }

    const providerResp = await fetch(SUREPASS_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${BEARER}`,
      },
      body: JSON.stringify({ name, mobile, pan, consent }),
    });

    const data = await providerResp.json().catch(() => null);

    if (!providerResp.ok) {
      // surface provider messages back to client
      const msg = data?.message || "Provider error";
      return res
        .status(providerResp.status)
        .json({ success: false, message: msg, provider_data: data });
    }

    return res.status(200).json({
      success: true,
      credit_data: data.data || data,
      message: data.message || "Credit assessment completed",
    });
  } catch (err) {
    console.error("Server error", err);
    return res
      .status(500)
      .json({ success: false, message: "Internal server error" });
  }
}
