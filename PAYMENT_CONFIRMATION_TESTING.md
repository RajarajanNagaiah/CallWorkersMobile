# Payment confirmation – mobile testing

Backend: `feature/payment-confirmation` (SQL `Payment Confirmation/001` run, API restarted). Job money goes **directly to
the worker** (cash, or UPI to his own id). The app only records what both sides say.

## 1. Worker UPI id
Worker → **Payments & UPI id** (home button, or "Payments" in the online map sheet) → **Add UPI id** → `name@okaxis` → Save.
A wrong format is refused. Empty = cash only.

## 2. Job paid by cash
| # | Do | Expect |
|---|----|--------|
| 1 | Finish a job (worker taps Complete) | Customer booking: **Pay Ravi ₹x** card; worker home: **Did you receive the payment?** |
| 2 | Worker: **Got cash** → Yes | Worker card: "Waiting for the customer"; customer push "Confirm your payment" |
| 3 | Customer: **I paid by cash** → Yes | Both: "Payment ₹x by cash recorded" |

## 3. Job paid by UPI
| # | Do | Expect |
|---|----|--------|
| 1 | Customer: **Pay ₹x by UPI** | GPay / PhonePe opens with the worker's UPI id, amount and "MaasilV booking N" filled in |
| 2 | Pay (or cancel) in the UPI app, come back | Hint "Finished paying…?"; tap **I paid by UPI** |
| 3 | Worker: **Got UPI** | PAID |

## 4. Unconfirmed / disputed
| # | Do | Expect |
|---|----|--------|
| 1 | Customer does not answer, tries **Find worker** | Refused + **Open booking #N to confirm the payment**; customer home shows **Confirm your payment** |
| 2 | Worker "Got cash", customer **Not paid yet** → customer later **I paid by cash** | Worker asked again (his answer stays); when both say yes → PAID |
| 3 | Worker "Got cash", customer "Not paid" after that | Both: "Payment being checked" (DISPUTED) |
| 4 | Admin → More → **Job payments** → Disputed → open → Paid + note → Save | Both see "recorded by MaasilV support" |

## 5. Late cancel
Customer cancels after the worker tapped On the way → cancelled booking shows **Travel charge to pay ₹x** card → same flow.

## 6. Admin
- More → **Job payments**: counts (Disputed / Not paid / Waiting / Paid today), tabs, detail with both answers, call buttons,
  the full event list, decision (Paid / Not paid / Waive + note).
- More → Job details & pricing → **Payments** section: 5 settings. For phone testing you can set "Unconfirmed payment blocks booking" off.

## 7. Worker earnings
Payments & UPI id → Received (7 / 30 / 90 days): total, cash, UPI; waiting / being checked; history list.
