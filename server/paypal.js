import axios from "axios";

function requireEnv(name) {
  const v = process.env[name];
  if (!v) {
    const err = new Error(`Missing env ${name}`);
    err.status = 500;
    throw err;
  }
  return v;
}

export function paypalBase() {
  return requireEnv("PAYPAL_BASE").replace(/\/$/, "");
}

let cachedToken = { value: null, expiresAt: 0 };

export async function getPayPalAccessToken() {
  const now = Date.now();
  if (cachedToken.value && cachedToken.expiresAt > now + 30_000) {
    return cachedToken.value;
  }

  const clientId = requireEnv("PAYPAL_CLIENT_ID");
  const secret = requireEnv("PAYPAL_CLIENT_SECRET");
  const auth = Buffer.from(`${clientId}:${secret}`).toString("base64");

  const { data } = await axios.post(
    `${paypalBase()}/v1/oauth2/token`,
    "grant_type=client_credentials",
    {
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
    },
  );

  cachedToken = {
    value: data.access_token,
    expiresAt: now + (Number(data.expires_in) || 300) * 1000,
  };
  return cachedToken.value;
}

export async function createPayPalOrder({ amountUsd, referenceId }) {
  const token = await getPayPalAccessToken();
  const { data } = await axios.post(
    `${paypalBase()}/v2/checkout/orders`,
    {
      intent: "CAPTURE",
      purchase_units: [
        {
          reference_id: referenceId,
          amount: {
            currency_code: "USD",
            value: amountUsd,
          },
        },
      ],
    },
    {
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Prefer: "return=representation",
      },
    },
  );
  return data;
}

export async function capturePayPalOrder(orderId) {
  const token = await getPayPalAccessToken();
  const { data } = await axios.post(
    `${paypalBase()}/v2/checkout/orders/${encodeURIComponent(orderId)}/capture`,
    {},
    {
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Prefer: "return=representation",
      },
    },
  );
  return data;
}
