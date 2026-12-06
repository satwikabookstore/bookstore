import { describe, expect, it } from "bun:test";
import { validateReturnQuantities } from "./returnsRules.js";

describe("return eligibility and quantities", () => {
  const order = { order_status: "delivered", order_items: [{ id: "item-1", product_id: "book-1", quantity: 2 }] };
  it("accepts a partial return within purchased quantity", () => {
    expect(validateReturnQuantities(order, [{ order_item_id: "item-1", quantity: 1 }]).ok).toBe(true);
  });
  it("rejects excess quantities and non-deliverable orders", () => {
    expect(validateReturnQuantities(order, [{ order_item_id: "item-1", quantity: 3 }]).ok).toBe(false);
    expect(validateReturnQuantities({ ...order, order_status: "pending" }, [{ order_item_id: "item-1", quantity: 1 }]).ok).toBe(false);
  });
});
