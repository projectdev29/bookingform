/**
 * @jest-environment node
 */
jest.mock("../database/mongodbhelper", () => ({
  claimOrderForFulfillment: jest.fn(),
  findById: jest.fn(),
}));
jest.mock("../coupons/couponhelper", () => ({ markCouponAsUsed: jest.fn() }));
jest.mock("../zendesk/tickethelper", () => ({ createTicket: jest.fn() }));

const { claimOrderForFulfillment, findById } = require("../database/mongodbhelper");
const { markCouponAsUsed } = require("../coupons/couponhelper");
const { createTicket } = require("../zendesk/tickethelper");
const { fulfillPaidOrder } = require("./fulfillment");

const payment = { provider: "square", paymentId: "p1", amount: 25 };

beforeEach(() => {
  jest.resetAllMocks();
  jest.spyOn(console, "log").mockImplementation(() => {});
  findById.mockResolvedValue({ formData: { coupon: "" } });
});

test("first call claims the order, creates the ticket, records payment", async () => {
  claimOrderForFulfillment.mockResolvedValue({ claimed: true });
  expect(await fulfillPaidOrder("id1", payment)).toEqual({ fulfilled: true });
  expect(claimOrderForFulfillment).toHaveBeenCalledWith("id1", payment);
  expect(createTicket).toHaveBeenCalledWith("id1");
  expect(markCouponAsUsed).not.toHaveBeenCalled();
});

test("coupon is marked used when the order has one", async () => {
  claimOrderForFulfillment.mockResolvedValue({ claimed: true });
  findById.mockResolvedValue({ formData: { coupon: "SAVE10" } });
  await fulfillPaidOrder("id1", payment);
  expect(markCouponAsUsed).toHaveBeenCalledWith("SAVE10");
});

test("an already-fulfilled order gets no second ticket", async () => {
  claimOrderForFulfillment.mockResolvedValue({ claimed: false });
  expect(await fulfillPaidOrder("id1", payment)).toMatchObject({ alreadyFulfilled: true });
  expect(createTicket).not.toHaveBeenCalled();
  expect(markCouponAsUsed).not.toHaveBeenCalled();
});

test("errors are logged for manual follow-up, never thrown", async () => {
  claimOrderForFulfillment.mockResolvedValue({ claimed: true });
  createTicket.mockRejectedValue(new Error("zendesk down"));
  const result = await fulfillPaidOrder("id1", payment);
  expect(result.fulfilled).toBe(false);
  expect(console.log.mock.calls.flat().join(" ")).toContain("FULFILLMENT FAILED for paid order id1");
});

test("a database error during the claim is logged, not thrown", async () => {
  claimOrderForFulfillment.mockResolvedValue({ claimed: false, error: new Error("db") });
  expect((await fulfillPaidOrder("id1", payment)).fulfilled).toBe(false);
  expect(createTicket).not.toHaveBeenCalled();
});
