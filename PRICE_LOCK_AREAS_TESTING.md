# Launch areas + Price lock – mobile testing

Backend needed: branch `feature/areas-price-lock` (SQL 001 + 002 run, API restarted).
Test data: `Data/Scripts/Launch Areas and Price Lock/T01_Palanjur_Test_Data.sql` (Palanjur LIVE, 16 ready workers).

Use 3 phones / emulators: Customer, Worker, Admin. Admin → More → **Job details & pricing**: Price mode **A** or **B**.

## 1. Launch areas (customer)
| # | Do | Expect |
|---|----|--------|
| 1 | Customer → service → **Use my location** inside Palanjur | Price line (usual price / travel rule / materials note). **Find worker** works |
| 2 | Map pin in Poonamallee (RECRUITING) | “Coming soon here” card, nearest open area + km, **Find worker** disabled |
| 3 | Tap **Notify me when it opens** | “Saved…” banner. Admin → Launch areas → Notify me demand shows the place |
| 4 | Admin sets Poonamallee **Live** | Confirm shows online workers; customer from step 3 gets an “open now” push |
| 5 | Admin sets Palanjur **Paused**, customer taps Find worker | “Paused in this area” card |

## 2. Launch areas (worker)
| # | Do | Expect |
|---|----|--------|
| 1 | Worker more than 10 km from every area → **Go online** | Red banner: not live near you (no “finish the job” text) |
| 2 | Worker inside / near an area → Go online | Online as before |

## 3. Price with travel (modes A / B)
| # | Do | Expect |
|---|----|--------|
| 1 | Worker gets an offer | Line “Travel ₹x for y km – added by the app”. Field says **Labour (₹)**. One-tap chips from My prices. “Customer sees ₹L + travel ₹T = ₹Total” |
| 2 | Send price | Customer card: big total, “Labour ₹L + Travel ₹T (y km)”, materials note |
| 3 | Customer taps a ready-made message (e.g. “Can you come in 15 minutes?”) | Shows on both phones; worker replies with a button (e.g. “I can come in 10 minutes”). No typing box |
| 4 | Customer **Ask lower price** | Hint: total with travel, travel stays. Worker card: “Your labour ₹… + travel ₹…” |
| 5 | Accept | Customer: “Locked price ₹…” + **Price** box with **Locked** tag. Worker: “Locked price”, “Locked – no change until the job is completed” |
| 6 | Worker tries **Change price** | Not shown (locked) |

## 4. “See first” (admin: See first ON)
| # | Do | Expect |
|---|----|--------|
| 1 | Worker chooses **See first** | No visit field when travel is on; text: customer pays the travel charge if they say no |
| 2 | At the place: **Tell your price** | Label “Your labour price”, hint “Travel ₹T is added” |
| 3 | Customer card | “Labour ₹L + travel ₹T = ₹Total. After you approve, the price is locked.” |

## 5. Tap “On the way” within 3 minutes
| # | Do | Expect |
|---|----|--------|
| 1 | Customer shares location | Worker job card: orange countdown 3:00 → red under 1:00 |
| 2 | Wait 2 minutes | “Tap On the way” push with sound |
| 3 | Let it run out | Job leaves the worker (push “job moved”), customer booking searches again. Admin → More → Strikes & reports → All strikes: “Did not tap On the way in time” |
| 4 | Admin: Remove strike (reason) | Marked “Removed” |

## 6. Material bill
| # | Do | Expect |
|---|----|--------|
| 1 | Worker (On the way / Arrived / In progress) → **Add materials bill** → amount + **Add bill photo** | Bill “Waiting for the customer” |
| 2 | Worker taps **Complete** | Refused: bill waiting |
| 3 | Customer: **Materials bill to check** card → photo opens full screen → **Approve** | Price box: “Materials (bills approved)”, total = locked price + bill |
| 4 | Complete | Customer “Amount to pay” = total, **Bill** box |

## 7. Job is different
| # | Do | Expect |
|---|----|--------|
| 1 | Worker (arrived) → **Job is different from the description** → reason chip → Send | Worker: “Waiting for the customer”; Start refused |
| 2 | Customer: **Do only the work I described** | Job continues, same price |
| 3 | Repeat, customer: **End now · pay travel ₹T** | Completed, “Pay only the travel charge ₹T”. Admin → Strikes & reports → Job is different → Mark reviewed |

## 8. Fixed-price service
| # | Do | Expect |
|---|----|--------|
| 1 | Admin → Service categories → a service → **Fixed labour price** 250 → Save | List shows “fixed ₹250” |
| 2 | Customer books that service | “Fixed price” card while searching (no price list) |
| 3 | Worker offer | Button **Accept · ₹(250 + travel)** |

## 9. Late cancel
Customer cancels after the worker tapped On the way → confirm says travel charge is to be paid → cancelled screen shows “Travel charge to pay ₹T”.

## 10. Admin
- More → **Launch areas**: map with circles (green live / blue recruiting / orange paused), cards with Online now / Ready / Home workers / Notify me, status switch, edit centre by tapping the map or dragging the pin, history.
- More → **Job details & pricing**: new sections **Price lock & travel**, **Launch areas** (all 16 settings).
- More → **Strikes & reports**: Warnings (≥ alert count in 30 days), All strikes, Job is different.
