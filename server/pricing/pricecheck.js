const { calculateTotal } = require("./pricinghelper");
const { validateCoupon } = require("../coupons/couponhelper");

const toCents = (amount) => Math.round(Number(amount) * 100);

// The price the server would charge for this order, worked out only from the
// order's contents and the coupon as stored in the database. Nothing the
// browser says the price is goes into this.
const calculateExpectedPrice = async (formData) => {
  const base = calculateTotal({
    passengers: formData.numberOfPassengers,
    flights: formData.numberOfFlights,
    hotels: formData.numberOfHotels,
    addHotel: formData.addHotel,
  });
  if (!Number.isFinite(base.totalCost)) {
    return null;
  }

  let discount = 0;
  if (formData.coupon) {
    const coupon = await validateCoupon(formData.coupon, formData.email);
    if (coupon.isValid) {
      discount = Number(coupon.discount) || 0;
    }
  }

  return {
    ...base,
    discount,
    totalCost: Math.max(0, base.totalCost - discount),
  };
};

const errorString = (code, detail, extra = {}) =>
  JSON.stringify({ errors: [{ category: "INTERNAL", code, detail }], ...extra });

// Returns null when the price the customer was shown matches what the server
// would charge. Otherwise returns an error in the same JSON-string shape the
// payment endpoints already use, so older frontends still show the detail.
// We refuse to charge rather than charge a different amount than was shown.
const checkSubmittedPrice = async (submission) => {
  const formData = submission && submission.formData;
  const submitted = formData && formData.price && formData.price.totalCost;
  if (!submitted || submitted < 0) {
    return errorString(
      "INVALID_PRICE",
      "Invalid price for the order. Please contact support for assistance."
    );
  }

  const expectedPrice = await calculateExpectedPrice(formData);
  if (expectedPrice === null) {
    return errorString(
      "INVALID_ORDER",
      "We couldn't price this order. Please contact support for assistance."
    );
  }

  if (toCents(expectedPrice.totalCost) !== toCents(submitted)) {
    console.log(
      "Price mismatch on order " +
        submission.orderNumber +
        ": submitted " +
        submitted +
        ", expected " +
        expectedPrice.totalCost
    );
    return errorString(
      "PRICE_CHANGED",
      "The price for your order has changed to $" +
        expectedPrice.totalCost +
        ". You have not been charged. Please review the new total and pay again.",
      { expectedPrice }
    );
  }
  return null;
};

module.exports = { calculateExpectedPrice, checkSubmittedPrice };
