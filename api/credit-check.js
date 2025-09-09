// api/credit-check.js
export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.status(405).json({ success: false, message: "Method not allowed" });
    return;
  }

  try {
    const { name, mobile, pan, consent } = req.body || {};

    // Validate input
    const errors = {};
    if (!name || name.trim().length < 2) errors.name = "Name required";
    if (!/^[6-9]\d{9}$/.test(mobile)) errors.mobile = "Invalid Indian mobile";
    if (!/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/i.test(pan)) errors.pan = "Invalid PAN";
    if (!consent) errors.consent = "Consent required";
    if (Object.keys(errors).length) {
      res.status(400).json({ success: false, errors });
      return;
    }

    // Support mock response (for UI testing)
    if (req.query.mock === "1") {
      return res.status(200).json({
        success: true,
        credit_data: {
          credit_score: "792",
          risk_level: "low",
          assessment_date: "2024-07-05T17:23:47Z",
          raw: { name, mobile, pan },
        },
        message: "Mock response",
      });
    }

    // Call Surepass API
    const resp = await fetch(
      "https://kyc-api.surepass.app/api/v1/credit-report-experian/fetch-report",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${process.env.SUREPASS_BEARER_TOKEN}`,
        },
        body: JSON.stringify({ name, mobile, pan, consent }),
      }
    );

    const data = await resp.json();

    if (!resp.ok) {
      return res
        .status(resp.status)
        .json({
          success: false,
          message: data.message || "Provider error",
          data,
        });
    }

    res.status(200).json({
      success: true,
      credit_data: data.data || data,
      message: data.message || "Credit assessment completed",
    });
  } catch (err) {
    console.error("Server error", err);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
}
