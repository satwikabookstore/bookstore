/**
 * One-off: register the pickup warehouse named DELHIVERY_PICKUP_NAME.
 * Docs: POST /api/backend/clientwarehouse/create/
 * Does not create a shipment. Refuses unless DELHIVERY_ENV=staging or production is explicit.
 */
import "dotenv/config";
import { createWarehouse, delhiveryEnv, hasDelhivery, pickupName, pickupPincode } from "../delhivery.js";

const env = delhiveryEnv();
if (!hasDelhivery()) {
  console.error("DELHIVERY_API_TOKEN is missing");
  process.exit(1);
}
if (env !== "staging" && process.env.DELHIVERY_ALLOW_PRODUCTION_WAREHOUSE !== "true") {
  console.error("Refusing to register a warehouse outside staging. Set DELHIVERY_ENV=staging.");
  process.exit(1);
}

const name = pickupName();
const pin = pickupPincode();
const phone = String(process.env.DELHIVERY_PICKUP_PHONE || "").replace(/\D/g, "").slice(-10);
const address = String(process.env.DELHIVERY_PICKUP_ADDRESS || "").trim();
const city = String(process.env.DELHIVERY_PICKUP_CITY || "").trim();
const state = String(process.env.DELHIVERY_PICKUP_STATE || "").trim();
const email = String(process.env.DELHIVERY_PICKUP_EMAIL || "").trim();

if (!name || pin.length !== 6 || phone.length !== 10 || !address || !city || !state || !email) {
  console.error(
    "Need DELHIVERY_PICKUP_NAME, PINCODE, PHONE, ADDRESS, CITY, STATE and EMAIL before registering a warehouse.",
  );
  process.exit(1);
}

const payload = {
  name,
  registered_name: name,
  phone,
  email,
  address,
  city,
  pin,
  country: "India",
  return_address: address,
  return_pin: pin,
  return_city: city,
  return_state: state,
  return_country: "India",
};

try {
  const result = await createWarehouse(payload);
  const success = result?.success ?? result?.data?.success;
  console.log(
    JSON.stringify({
      env,
      warehouse: name,
      success: success !== false,
      message: result?.message || result?.data?.message || "request finished",
    }),
  );
} catch (err) {
  console.error(err.message || "Warehouse registration failed");
  process.exit(1);
}
