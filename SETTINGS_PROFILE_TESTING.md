# Admin settings + Worker profile – testing

Before testing: restart the API (CategoriesController changed), then rebuild the APK:
`npx expo run:android --variant release`

## Admin → More → Dispatch settings
1. The list shows 6 settings with their current value, range and default.
2. Tap "Time per tier", enter 25 and a reason of 5+ letters, then Save. The row shows 25 s with a "Changed" chip.
3. Enter 5 (below 10). The server error appears in the sheet.
4. Enter a reason shorter than 5 letters. Save stays disabled.
5. Tier rings: `3,5,10` is OK; `5,3,10` → error.
6. Open a changed setting and tap Reset to default (needs a reason). The chip disappears.
7. "Show change history" lists each change with the admin and the reason.
8. Start a booking about 1 minute after a change: the new tier time applies.

## Admin → More → Service categories
1. Filters All / Active / Off. Subcategories show under their parent with ↳.
2. "+ Add category": add a name and pick a parent, then Save. The new category appears in the customer app's category list.
3. Add a second category with the same name → slug-exists error.
4. Turn off a parent that has active subcategories → 409 error message.
5. Turn off a subcategory: its chip becomes Off and it is hidden from the customer. Turn on brings it back.
6. As a customer, `GET /api/categories?includeInactive=true` still returns only active categories (the switch is admin-only).

## Admin → Money → fee card (or More → Fees)
1. The card shows the current fee, the allowed range and the since date.
2. Change monthly fee: the warning shows the active-worker count. Same fee or out of range → Save disabled or a server error.
3. Save a new fee. A worker with no active subscription sees the new fee at payment; an active worker keeps the old fee until renewal.
4. Change service pricing: included ≤ maximum ≤ 20. Saved values show in the three tiles.
5. Fee history lists each change.

## Admin → More → Admin users
1. Your own row shows "You" and has no Deactivate button.
2. Add an admin: a mobile number that isn't 10 digits starting 6–9 shows an error. A valid one is added, and that person can log in with an OTP.
3. Deactivate another admin (with a confirm). They are logged out of admin at once. Activate brings them back.
4. Try to deactivate the last other active admin when only two admins exist: the server message is shown.

## Worker → Profile (map home link, or "My profile" on the worker home)
1. Name, experience and about load from the server. Mobile is read-only.
2. Save stays disabled until something changes. A 1-letter name or an experience of 120 → error.
3. Save → "Profile saved". Reopen the screen: the values stay.
4. Customer side: the assigned-worker card shows the new name.
