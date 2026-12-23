# Module 6 – Razorpay payments in the app – testing

What the app does now (worker side):

| Where | Button | Server call |
|---|---|---|
| Worker home (subscription not paid / expired) | **Pay ₹X** | `POST /api/workers/subscription/payments/order` |
| My services → tick a service while the month is paid | quote dialog → **Pay ₹X** | `POST …/payments/category-order { categoryId }` |
| My services (last days before expiry) | **Renew now – ₹X** | `POST …/payments/order` (renewal) |

The payment flow is the same for all three buttons:

1. The server creates the order and decides the amount. The phone never sends an amount.
2. Razorpay Checkout opens (UPI / card / net banking / wallet). The phone number comes from the profile and cannot be changed in checkout.
3. On success, the app sends the three values to `POST …/payments/verify`.
4. The server checks the signature **and** asks Razorpay before it marks anything as paid.
5. The server answers with one of these:
   - **PAID**: the subscription or service becomes active, the screen refreshes, and a "Payment received" push arrives.
   - **PENDING (202)**: the bank has not confirmed yet. The app shows "confirming…" and refreshes after 4, 12 and 30 seconds. The webhook / reconcile job finishes it.
   - **Cancelled** (checkout closed): nothing changes and no order is paid.
   - **Network lost after paying**: the app shows "confirming". The webhook and reconcile job still finish it, so the money is never lost.

The Development API with `Payments:Gateway = Simulated` (the default) uses the same buttons. The backend simulates checkout, so no Razorpay keys are needed.

**Development builds also keep the old Mock pay buttons** (hidden in production builds). They work only while the API runs in Development with the Simulated gateway; once you switch to Razorpay they answer 404 – use the Pay button instead:
- Worker home: **Mock pay ₹X – development** (under the Pay button) → `POST /api/workers/subscription/mock-pay`
- My services, extra service: the dialog offers **Mock pay (dev)** next to **Pay ₹X** → `POST …/mock-pay-category`
- My services, renewal: **Mock renew – development** → `POST …/mock-pay`

## 1. Razorpay test keys (one time)

1. Create an account at https://dashboard.razorpay.com and switch to **Test mode** (toggle at the top).
2. Go to **Account & Settings → API keys → Generate test key**. You get a **Key Id** (`rzp_test_…`) and a **Key Secret**.
   - The Key Secret is shown only once. Never paste it in chat and never commit it.
3. Run this in the backend folder (PowerShell):
   ```powershell
   dotnet user-secrets set "Payments:Gateway" "Razorpay"
   dotnet user-secrets set "Payments:RazorpayKeys:KeyId" "rzp_test_xxxxxxxx"
   dotnet user-secrets set "Payments:RazorpayKeys:KeySecret" "<key secret>"
   dotnet user-secrets set "Payments:RazorpayKeys:WebhookSecret" "<your own long random text>"
   ```
4. Set up the webhook (optional for the first test, needed for PENDING / network-lost cases):
   - Dashboard → **Webhooks → Add**
   - URL: `https://<your dev tunnel>/api/payments/webhooks/razorpay`
   - Secret: the same WebhookSecret as above
   - Events: `payment.captured`, `payment.failed`, `order.paid`
5. Restart the API. To go back to the simulation, set `Payments:Gateway` to `Simulated`.

## 2. New APK (native SDK added → prebuild needed)

```powershell
cd C:\Users\RAJARAJAN\source\repos\CallWorkersMobile
npm install
npx expo prebuild --platform android --clean
cd android
.\gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a
```

## 3. Tests (Razorpay test mode – no real money)

Razorpay test mode: in UPI, choose **success@razorpay** (or failure@razorpay); for cards use the test card numbers from the Razorpay docs (Dashboard → Test mode → test cards).

| # | Test | Expected |
|---|---|---|
| 1 | New worker → Pay ₹500 → UPI success | Card disappears, "Subscription active until …", push "Payment received" |
| 2 | Pay → close checkout | "Payment cancelled." – still unpaid, can pay again |
| 3 | Pay → failure@razorpay | Error message, still unpaid |
| 4 | My services → tick a new service (paid month) → Pay ₹X | Service ticked, "Payment received. … is active", next fee +₹100 |
| 5 | Pay, then turn on airplane mode before the app returns | "confirming…"; with the webhook set, it becomes active within a minute after reconnecting |
| 6 | Tap Pay twice quickly | Only one order is open on the server (unique open order); no double charge |
| 7 | Simulated gateway (default) | Same buttons work without Razorpay; no checkout screen |

SQL:

```sql
SELECT TOP 10 PaymentOrderId, WorkerId, Purpose, Gateway, Amount, Status, VerifiedVia, GatewayPaymentId, CreatedAt, PaidAt
FROM dbo.PaymentOrders ORDER BY PaymentOrderId DESC;
```

## Notes

- Live keys (`rzp_live_…`) only for production, in Azure Key Vault (Phase 17).
- The Razorpay SDK does not work in Expo Go. Use the APK / dev build.
