var axios = require("axios");
const { findById } = require("../database/mongodbhelper");
const { checkSubmittedPrice } = require("../pricing/pricecheck");

const { PAYPAL_CLIENT_ID, PAYPAL_APP_SECRET } = process.env;
const RESERVATION_DESCRIPTION = "Reservation - Booking For Visa";

const baseURL = {
  sandbox: "https://api-m.sandbox.paypal.com",
  production: "https://api-m.paypal.com",
};

// use the orders api to create an order
async function createOrder(body) {
  try {
    const submission = await findById(body.submissionId, "FormSubmissions");
    if (submission.notFound) {
      console.log(
        "This should not happen. Submission Id not found: " + body.submissionId
      );
      return submission.error;
    }
    const priceError = await checkSubmittedPrice(submission);
    if (priceError) {
      return priceError;
    }

    const accessToken = await generateAccessToken();
    const url = `${baseURL.production}/v2/checkout/orders`;

    const response = await axios.post(
      url,
      {
        intent: "CAPTURE",
        purchase_units: [
          {
            description: RESERVATION_DESCRIPTION,
            // Ties the PayPal order to our order so capture can fulfill it.
            custom_id: body.submissionId,
            amount: {
              currency_code: "USD",
              value: submission.formData.price.totalCost.toString(),
              breakdown: {
                item_total: {
                  currency_code: "USD",
                  value: submission.formData.price.totalCost.toString(),
                },
              },
            },
            items: [
              {
                name: "Reservation - Booking For Visa",
                quantity: "1",
                unit_amount: {
                  currency_code: "USD",
                  value: submission.formData.price.totalCost.toString(),
                },
              },
            ],
          },
        ],
      },
      {
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
      }
    );
    //const transaction = orderData.purchase_units[0].payments.captures[0];
    return response.data;
  } catch (error) {
    let err = error;
    if (error.body) {
      err = error.body;
    }
    console.log(err);
    return err;
  }
}

async function createOrderForGiftCertificate(body) {
  try {
    const submission = await findById(body.submissionId, "GiftCertificates");
    if (submission.notFound) {
      console.log(
        "This should not happen. Submission Id not found: " + body.submissionId
      );
      return submission.error;
    }
    if (!submission.amount || submission.amount < 0) {
      return '{"errors": [{"category": "INTERNAL", "code": "INTERNAL", "detail": "Invalid gift certificate amount. Please contact support for assistance."}]}';
    }
    const netAmount = parseInt(submission.amount) - submission.discount;

    const accessToken = await generateAccessToken();
    const url = `${baseURL.production}/v2/checkout/orders`;

    const response = await axios.post(
      url,
      {
        intent: "CAPTURE",
        purchase_units: [
          {
            description: "Gift Certificate - Booking For Visa",
            amount: {
              currency_code: "USD",
              value: netAmount.toString(),
              breakdown: {
                item_total: {
                  currency_code: "USD",
                  value: netAmount.toString(),
                },
              },
            },
            items: [
              {
                name: "Gift Certificate - Booking For Visa",
                quantity: "1",
                unit_amount: {
                  currency_code: "USD",
                  value: netAmount.toString(),
                },
              },
            ],
          },
        ],
      },
      {
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
      }
    );
    //const transaction = orderData.purchase_units[0].payments.captures[0];
    return response.data;
  } catch (error) {
    let err = error;
    if (error.body) {
      err = error.body;
    }
    console.log(err);
    return err;
  }
}

// use the orders api to capture payment for an order
async function capturePayment(orderId) {
  const accessToken = await generateAccessToken();
  const url = `${baseURL.production}/v2/checkout/orders/${orderId}/capture`;

  const response = await axios.post(url, null, {
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
      // Return the full order, including custom_id and the capture status.
      Prefer: "return=representation",
    },
  });

  //   const data = await response.json();
  return response.data;
}

// Pulls out what fulfillment needs from a capture response. submissionId is
// only set for reservation orders created with custom_id; gift certificate
// orders and orders created before custom_id existed come back without it.
function getCaptureDetails(captureData) {
  const unit = captureData && captureData.purchase_units && captureData.purchase_units[0];
  const capture = unit && unit.payments && unit.payments.captures && unit.payments.captures[0];
  return {
    completed:
      captureData.status === "COMPLETED" && Boolean(capture) && capture.status === "COMPLETED",
    submissionId: (capture && capture.custom_id) || (unit && unit.custom_id) || null,
    isReservation: Boolean(unit) && unit.description === RESERVATION_DESCRIPTION,
    payment: {
      provider: "paypal",
      orderId: captureData.id,
      captureId: capture ? capture.id : null,
      amount: capture && capture.amount ? Number(capture.amount.value) : null,
    },
  };
}

// generate an access token using client id and app secret
async function generateAccessToken() {
  const auth = Buffer.from(PAYPAL_CLIENT_ID + ":" + PAYPAL_APP_SECRET).toString(
    "base64"
  );
  const response = await axios.post(
    `${baseURL.production}/v1/oauth2/token`,
    "grant_type=client_credentials",
    {
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
    }
  );

  return response.data.access_token;
}

module.exports = {
  createOrder,
  createOrderForGiftCertificate,
  capturePayment,
  getCaptureDetails,
};
