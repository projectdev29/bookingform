/**
 * @jest-environment node
 */
const { getCaptureDetails } = require("./paypal");

const captureResponse = (overrides = {}, unitOverrides = {}, captureOverrides = {}) => ({
  id: "PP-ORDER",
  status: "COMPLETED",
  purchase_units: [
    {
      description: "Reservation - Booking For Visa",
      custom_id: "sub1",
      payments: {
        captures: [
          { id: "CAP1", status: "COMPLETED", custom_id: "sub1", amount: { value: "25.00" }, ...captureOverrides },
        ],
      },
      ...unitOverrides,
    },
  ],
  ...overrides,
});

test("completed reservation capture yields the order id and payment", () => {
  expect(getCaptureDetails(captureResponse())).toEqual({
    completed: true,
    submissionId: "sub1",
    isReservation: true,
    payment: { provider: "paypal", orderId: "PP-ORDER", captureId: "CAP1", amount: 25 },
  });
});

test("pending capture is not completed", () => {
  expect(getCaptureDetails(captureResponse({}, {}, { status: "PENDING" })).completed).toBe(false);
});

test("gift certificate capture has no order id and is not a reservation", () => {
  const d = getCaptureDetails(
    captureResponse({}, { description: "Gift Certificate", custom_id: undefined }, { custom_id: undefined })
  );
  expect(d).toMatchObject({ completed: true, submissionId: null, isReservation: false });
});

test("old reservation order without custom_id is flagged", () => {
  const d = getCaptureDetails(captureResponse({}, { custom_id: undefined }, { custom_id: undefined }));
  expect(d).toMatchObject({ completed: true, submissionId: null, isReservation: true });
});
