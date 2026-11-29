/**
 * @jest-environment node
 */
jest.mock("../coupons/couponhelper", () => ({
  validateCoupon: jest.fn(),
}));

const { validateCoupon } = require("../coupons/couponhelper");
const { calculateExpectedPrice, checkSubmittedPrice } = require("./pricecheck");

// 2 passengers ($25) + 4 flight legs (+$5) + 2 hotels ($20) = $50
const order = (overrides = {}) => ({
  orderNumber: "BFV-1",
  formData: {
    email: "a@example.com",
    numberOfPassengers: 2,
    numberOfFlights: 4,
    numberOfHotels: 2,
    addHotel: true,
    coupon: "",
    price: { totalCost: 50 },
    ...overrides,
  },
});

const parse = (err) => JSON.parse(err);

beforeEach(() => {
  validateCoupon.mockReset();
  jest.spyOn(console, "log").mockImplementation(() => {});
});

test("matching price passes", async () => {
  expect(await checkSubmittedPrice(order())).toBeNull();
});

test("tampered lower price is refused with the real price", async () => {
  const err = parse(await checkSubmittedPrice(order({ price: { totalCost: 1 } })));
  expect(err.errors[0].code).toBe("PRICE_CHANGED");
  expect(err.errors[0].detail).toContain("$50");
  expect(err.expectedPrice.totalCost).toBe(50);
});

test("a higher submitted price is also refused, never overcharged", async () => {
  const err = parse(await checkSubmittedPrice(order({ price: { totalCost: 60 } })));
  expect(err.errors[0].code).toBe("PRICE_CHANGED");
});

test("valid coupon is applied from the database", async () => {
  validateCoupon.mockResolvedValue({ isValid: true, discount: 10 });
  const o = order({ coupon: "SAVE10", price: { totalCost: 40, discount: 10 } });
  expect(await checkSubmittedPrice(o)).toBeNull();
  expect(validateCoupon).toHaveBeenCalledWith("SAVE10", "a@example.com");
});

test("coupon left out of the submitted price is refused", async () => {
  validateCoupon.mockResolvedValue({ isValid: true, discount: 10 });
  const err = parse(await checkSubmittedPrice(order({ coupon: "SAVE10" })));
  expect(err.errors[0].code).toBe("PRICE_CHANGED");
  expect(err.expectedPrice).toMatchObject({ totalCost: 40, discount: 10 });
});

test("a discount the server doesn't recognise is refused", async () => {
  validateCoupon.mockResolvedValue({ error: "The coupon has already been used." });
  const o = order({ coupon: "USED", price: { totalCost: 40, discount: 10 } });
  const err = parse(await checkSubmittedPrice(o));
  expect(err.expectedPrice.totalCost).toBe(50);
});

test("no hotel means no hotel cost", async () => {
  const p = await calculateExpectedPrice(order({ addHotel: false }).formData);
  expect(p.totalCost).toBe(30);
});

test("missing or negative price is invalid", async () => {
  expect(parse(await checkSubmittedPrice(order({ price: undefined }))).errors[0].code).toBe("INVALID_PRICE");
  expect(parse(await checkSubmittedPrice(order({ price: { totalCost: -5 } }))).errors[0].code).toBe("INVALID_PRICE");
});

test("out-of-range counts can't be priced", async () => {
  const err = parse(await checkSubmittedPrice(order({ numberOfPassengers: 50 })));
  expect(err.errors[0].code).toBe("INVALID_ORDER");
});

test("string counts from form inputs price the same", async () => {
  const o = order({ numberOfPassengers: "2", numberOfFlights: "4", numberOfHotels: "2" });
  expect(await checkSubmittedPrice(o)).toBeNull();
});
