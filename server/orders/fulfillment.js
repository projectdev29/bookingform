const {
  claimOrderForFulfillment,
  findById,
} = require("../database/mongodbhelper");
const { markCouponAsUsed } = require("../coupons/couponhelper");
const { createTicket } = require("../zendesk/tickethelper");

// Runs once a payment provider has confirmed the payment, inside the same
// request that took it, so an order never depends on the customer's browser
// staying open. Safe to call more than once: only the first call fulfills.
const fulfillPaidOrder = async (submissionId, payment) => {
  try {
    const claim = await claimOrderForFulfillment(submissionId, payment);
    if (claim.error) {
      throw claim.error;
    }
    if (!claim.claimed) {
      console.log(
        "Order " + submissionId + " was already fulfilled or doesn't exist; skipping."
      );
      return { fulfilled: false, alreadyFulfilled: true };
    }

    const order = await findById(submissionId, "FormSubmissions");
    if (order && order.formData && order.formData.coupon) {
      await markCouponAsUsed(order.formData.coupon);
    }
    await createTicket(submissionId);
    return { fulfilled: true };
  } catch (error) {
    // The customer has paid at this point, so never fail their request.
    // Log loudly enough to find and fulfill the order by hand.
    console.log(
      "FULFILLMENT FAILED for paid order " +
        submissionId +
        " (" +
        JSON.stringify(payment) +
        "). Fulfill manually. Error: " +
        (error && error.message ? error.message : error)
    );
    return { fulfilled: false, error };
  }
};

module.exports = { fulfillPaidOrder };
