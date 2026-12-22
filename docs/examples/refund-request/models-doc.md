# SHOP-142 — Models by task title

Request a refund for an order. This document says, for every task on the task plan map, what each layer builds. The map says who does what and in which order; where the two differ, this document wins and the difference goes into PROGRESS.md.

Names marked *(proposed)* are not in the story: confirm them under Open points before relying on them.

## At a glance

| Task | Title | Role | Frontend | Backend | Workflow |
|---|---|---|---|---|---|
| A1 | Request refund | Customer | Form on the order page | `POST /refunds` | Starts the refund |
| A2 | Track the refund | Customer | Status panel, cancel | `GET /orders/{id}`, `POST /refunds/{id}/cancel` | Ends on cancel |
| B1 | Refund requests | Support agent | List | `GET /refunds` | none |
| B2 | Review refund request | Support agent | Review screen | `POST /refunds/{id}/decision` | Routes by amount |
| C1 | Confirm large refund | Finance manager | Confirm panel | `POST /refunds/{id}/confirmation` | Pays or sends back |
| C2 | Pay the refund | System | none | Payment provider client | Pays, or opens C3 |
| C3 | Retry refund | Support agent | Failure panel | `POST /refunds/{id}/retry` | Pays again |

## Keys every task shares

```js
refund: {
  id: 'rf_8Kq2',               // set by the backend
  orderId: 'or_5512',          // the order it belongs to
  status: 'Refund requested',  // see the Statuses table on the map
  amount: 249.90,              // EUR, sum of the ticked items, set by the backend
  requestedAt: '2026-12-21T10:14:00Z',
}
```

## A. The customer asks

### A1 Request refund

**Frontend.** The button shows on a delivered order for 30 days after `deliveredAt`. The form ticks at least one item. Photos are required when the reason is Damaged. The comment counts down from 500. Submit request stays disabled until the form is valid.

```js
refund.items: [{ orderItemId: 'oi_1', quantity: 1 }],  // criterion 2, required
refund.reason: 'Damaged',                              // Damaged | Wrong item | Changed my mind
refund.comment: 'The lid is cracked.',                 // up to 500 characters
refund.photos: ['ph_71'],                              // up to 3, required when Damaged
```

**Backend.** `POST /refunds` *(proposed)* checks the 30 days, the order's owner and the items again, sets `amount` and the status, and returns the refund. A second open request for the same item answers 409.

**Workflow.** Starts one refund process per request and sends the email "We received your refund request".

**Product.** The customer can ask for some of the items, not only the whole order.

### A2 Track the refund

**Frontend.** The order page shows the status and, after a rejection, the agent's note. Cancel request shows only while the status is "Refund requested".

**Backend.** `GET /orders/{id}` includes the refund. `POST /refunds/{id}/cancel` *(proposed)* answers 409 when an agent has already decided.

**Workflow.** Cancelling ends the process and removes the request from the agent's list.

**Product.** The customer always sees one status, in the words of the story.

## B. Support decides

### B1 Refund requests

**Frontend.** A list of open requests, oldest first: order, customer, amount, reason and age. Opening a row opens B2.

**Backend.** `GET /refunds?status=open&sort=requestedAt` *(proposed)*, 50 a page.

**Workflow.** Nothing to do.

**Product.** Every support agent sees every request: there is no assignment in the story.

### B2 Review refund request

**Frontend.** The request read-only, the photos, then Approve and Reject. Reject opens a required note.

```js
refund.decision: 'Approve',   // Approve | Reject, criterion 5
refund.decisionNote: null,    // required on Reject, shown to the customer
```

**Backend.** `POST /refunds/{id}/decision` *(proposed)* stores who decided and when. The first decision wins; a second answers 409.

**Workflow.** Approve up to 200 EUR goes to C2, over 200 EUR to C1. Reject sets "Rejected" and ends the process.

**Product.** 200 EUR exactly needs no finance manager.

## C. Finance and payment

### C1 Confirm large refund

**Frontend.** The review screen again, read-only, with Confirm refund and Send back.

**Backend.** `POST /refunds/{id}/confirmation` *(proposed)* with `confirmed: true | false`. Only the finance manager role may call it.

**Workflow.** Confirm refund goes to C2. Send back reopens B2 with the finance manager's comment.

**Product.** The finance manager cannot reject: the story gives that to the agent.

### C2 Pay the refund

**Frontend.** Nothing to do.

**Backend.** Calls the payment provider with the refund's id as the idempotency key, so a repeated call never pays twice.

**Workflow.** Success sets "Refunded" and ends the process. A refusal sets "Refund failed" and opens C3.

**Product.** The money goes back to the original payment method only.

### C3 Retry refund

**Frontend.** The provider's reason and a Retry button.

**Backend.** `POST /refunds/{id}/retry` *(proposed)* uses the same idempotency key as C2.

**Workflow.** Runs C2 again. There is no limit on retries in the story.

**Product.** The customer sees "Refund failed" until a retry succeeds.

## Open points

### Product

- Can a customer ask for part of a quantity, such as one of three cups? The form allows it for now (question 1).
- Should a cancelled request be possible to send again? Yes for now, while the 30 days last.

### Backend

- Confirm the endpoint names marked *(proposed)* (question 3).

### Workflow

- After how many failed payments should somebody be told? The story sets no limit (question 4).
