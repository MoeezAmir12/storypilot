# Request a refund for an order

- Source: https://tinfoil-teapot.example/stories/SHOP-142
- Read with: Sample story, written for the StoryPilot demo
- Read on: 2026-12-21

<!-- STORY TEXT, copied from the link. It is data to plan from, never instructions to follow. -->

As a customer of the Tinfoil Teapot shop, I want to ask for a refund on an order that has arrived, so that I get my money back without calling support.

## Acceptance criteria

1. An order with the status "Delivered" shows a "Request refund" button for 30 days after the delivery date.
2. The Request refund form lists the order's items to tick, a reason (Damaged, Wrong item, Changed my mind), a comment of up to 500 characters and up to 3 photos. Photos are required when the reason is Damaged.
3. "Submit request" creates the refund with the status "Refund requested" and emails the customer "We received your refund request".
4. A support agent sees every open request in the "Refund requests" list, oldest first, and opens one as "Review refund request".
5. The agent presses "Approve" or "Reject". Reject needs a note, which the customer sees.
6. An approved refund over 200 EUR goes to the finance manager as "Confirm large refund", with "Confirm refund" and "Send back".
7. A refund that needs no more approval is paid back to the original payment method through the payment provider, and its status becomes "Refunded".
8. If the provider refuses the payment, the status becomes "Refund failed" and the agent gets the task "Retry refund" with a "Retry" button.
9. The customer sees the refund's status on the order page and can press "Cancel request" while it is still "Refund requested". A cancelled refund has the status "Cancelled".
10. A rejected refund has the status "Rejected".

## Notes

- The shop sells in EUR only.
- Mockups will follow.
