# NexHealth ↔ GHL Slot Sync Fix

| | |
|---|---|
| **Branch** | `fix/nexhealth-ghl-slot-mismatch` (created from `feat/message-nexHealth-sync`) |
| **Date** | 12 Nov 2026 |
| **Files changed** | `frontend/src/hooks/useNexHealthSlots.ts`, `frontend/src/utils/dateUtils.ts` |
| **Tested on** | Clinic `ashwood`, GHL calendar **PMS 4** (`B6Z0t4Ey9C3uN6WE55dI`) |

## Summary

- **Problem:** the booking widget hid NexHealth slots that were actually free in GHL. On 12 Nov it showed **0** slots; on 6 Nov it showed **3 of 5**.
- **Cause:** NexHealth and GHL start their 45-minute slot grids from different times, so their start times differ by 15+ minutes. The widget only accepted a slot when GHL had the **exact same start time**.
- **Fix:** the GHL check is **still applied**, but the rule changed. A NexHealth slot is now shown if GHL has the same start time **or** the whole slot fits inside GHL's continuous free time. Slots that would overlap a GHL booking are still rejected.
- **Result:** 12 Nov: 0 → 6 slots. 6 Nov: 3 → 5 slots. No overlapping slot is ever shown or booked.

---

## 1. How NexHealth slots are shown

For clinics with `availabilityProvider = NexHealth`, the widget (`useNexHealthSlots.ts`) does this when a date is clicked:

1. Fetch NexHealth `available_slots` for the **day before + 3 days** (covers timezone shifts).
2. At the same time, fetch GHL `free-slots` for every mapped GHL calendar (±48 h window, UTC).
3. Run every NexHealth slot through 4 checks. A slot is shown only if it passes all of them:

| # | Check | Changed? |
|---|---|---|
| 1 | Slot has a valid time | No |
| 2 | **GHL check**: GHL can also take this slot | **Yes, this is the fix** |
| 3 | Slot is in the future | No |
| 4 | Slot falls on the selected date in the user's timezone | No |

If the clinic has no GHL token or no calendar mapping, check 2 is skipped (unchanged).

## 2. The problem

Check 2 used to require that **a GHL free slot starts within 1 minute** of the NexHealth slot.

Real API data for **12 Nov** (EST, 45-minute slots):

| Source | Start times |
|---|---|
| NexHealth | 12:00, 12:45, 2:15, 3:00, 3:45, 4:30 PM |
| GHL free-slots | 8:30, 9:15, 10:00, 10:45, 11:30 AM, 12:15, 1:00, 1:45, 2:30, 3:15, 4:00, 4:45 PM |

Every NexHealth start is 15 minutes away from a GHL start, so nothing matched and the widget showed **no slots**, even though GHL was free from 8:30 AM to 5:30 PM.

## 3. Root cause

GHL calendar PMS 4 settings (`GET /calendars/{calendarId}`):

| Setting | Value |
|---|---|
| `slotDuration` | 45 mins |
| `slotInterval` | 45 mins |
| Buffer | none |
| `appointmentPerSlot` | 1 |

- **GHL** builds one fixed grid from the day's opening time and only removes booked slots. It never shifts the grid.
  Example, 6 Nov (date override 9:00 AM – 4:00 PM): 9:00, 9:45, 10:30, ~~11:15~~ (booked), 12:00, 12:45, **1:30, 2:15**, ~~3:00~~ (booked). This matches the GHL API response exactly.
- **NexHealth** restarts its grid after busy time, so on 6 Nov its afternoon slots were **1:15, 2:00**.

The grids line up in the morning and drift apart after the first busy block.

## 4. Before vs after

### Is the GHL filter still applied?

**Yes.** We did not remove the filter. We only changed *how* it decides that GHL is free.

| | Before | After |
|---|---|---|
| GHL filter applied? | Yes | **Yes** |
| Slot list rule | GHL slot must start within 1 min of the NexHealth slot | GHL slot starts within 1 min, **or** the whole slot `[start, start + duration]` fits inside one GHL calendar's continuous free time |
| Off-grid free slot (e.g. NexHealth 1:15 inside GHL free 12:00 – 3:00) | Hidden ❌ | Shown ✅ |
| Slot that overlaps a GHL booking | Hidden | Hidden ✅ |
| Slot that runs past GHL's free time | Hidden | Hidden ✅ |
| GHL returns no free slots | Nothing shown | Nothing shown (unchanged) |
| Free time from two different calendars | — | Never combined; each calendar is checked on its own |
| Booking re-check (`isSlotAvailableInWindows`) | Accepted a slot if only **15 min** of free time were left (could overlap the next booking) | Slot must fit **completely** |

### Code changes

**`frontend/src/hooks/useNexHealthSlots.ts`**

Before:

```ts
const candidateTimestamps: number[] = candidateCalIds.length > 0
  ? candidateCalIds.flatMap((calId) => ghlCalendarTimestamps[calId] || [])
  : aggregatedGhlTimestamps;

if (candidateTimestamps.length > 0) {
  isAvailableInGhl = candidateTimestamps.some((t) => Math.abs(t - nexTimeMs) < 60000);
} else {
  isAvailableInGhl = false;
}
```

After:

```ts
const calIdsToCheck = candidateCalIds.length > 0 ? candidateCalIds : targetCalendarIds;

isAvailableInGhl = calIdsToCheck.some((calId) => {
  const exactMatch = (ghlCalendarTimestamps[calId] || []).some(
    (t) => Math.abs(t - nexTimeMs) < 60000
  );
  return exactMatch || isSlotAvailableInWindows(
    nexTimeMs,
    slotDurationMinutes,
    ghlCalendarWindows[calId] || []
  );
});
```

- Uses `ghlCalendarWindows`, which was already being built (`buildContinuousWindows`) but never used.
- `slotDurationMinutes` is now worked out before the check (same formula as before).
- Removed the unused `aggregatedGhlTimestamps`.

**`frontend/src/utils/dateUtils.ts`** — `isSlotAvailableInWindows`

Removed "Check 2", which accepted a slot when at least 15 minutes were left in a free window. The slot must now fit completely:

```ts
const slotEndMs = slotStartMs + durationMinutes * 60 * 1000;
return windows.some(
  (w) => (w.start - toleranceMs) <= slotStartMs && (slotEndMs - toleranceMs) <= w.end
);
```

The booking re-check in `useNexHealthBooking.ts` uses the same function, so booking became strict too. No change was needed in the booking file.

**Not changed:** booking flow, GHL-only flow, API requests, timezone handling.

## 5. Worked examples

All times EST, 45-minute slots.

### GHL 1:00 – 4:00 free, NexHealth 15 minutes off

| NexHealth slot | Fits GHL free 1:00 – 4:00? | Before | After |
|---|---|---|---|
| 1:15 – 2:00 | Yes | Hidden | **Shown** |
| 2:00 – 2:45 | Yes | Hidden | **Shown** |
| 2:45 – 3:30 | Yes | Hidden | **Shown** |
| 3:30 – 4:15 | No, runs to 4:15 | Hidden | Hidden |

### Same, but 2:30 – 3:15 is booked in GHL

GHL free time becomes 1:00 – 2:30 and 3:15 – 4:00.

| NexHealth slot | Reason | After |
|---|---|---|
| 1:15 – 2:00 | Fits 1:00 – 2:30 | **Shown** |
| 2:00 – 2:45 | 2:30 – 2:45 overlaps the booking | Hidden |
| 2:45 – 3:30 | Starts inside the booking | Hidden |
| 3:30 – 4:15 | Runs past 4:00 | Hidden |

This assumes NexHealth has not received the GHL booking yet. If it syncs, NexHealth returns new slots and the same rule is applied to them.

### 12 Nov in different timezones (real data)

The same 6 slots appear, converted to the selected timezone. A slot moves to the next date if it crosses midnight.

| EST | IST | Western European | Eastern European |
|---|---|---|---|
| 12:00 PM | 10:30 PM | 5:00 PM | 7:00 PM |
| 12:45 PM | 11:15 PM | 5:45 PM | 7:45 PM |
| 2:15 PM | 12:45 AM (13 Nov) | 7:15 PM | 9:15 PM |
| 3:00 PM | 1:30 AM (13 Nov) | 8:00 PM | 10:00 PM |
| 3:45 PM | 2:15 AM (13 Nov) | 8:45 PM | 10:45 PM |
| 4:30 PM | 3:00 AM (13 Nov) | 9:30 PM | 11:30 PM |

## 6. Booking after the fix

When the user submits the form (`useNexHealthBooking.ts`):

1. Create/update the contact in GHL.
2. Fetch GHL free-slots again for the mapped calendar.
3. If a GHL slot starts at the same time → book normally.
4. Otherwise, if the whole slot fits a continuous free window → book with `ignoreFreeSlotValidation: true` (GHL would otherwise reject an off-grid start time).
5. Otherwise → show *"Unfortunately, this time slot was just booked by someone else."*

**Two users, same slot:** if user A books and user B submits the same slot a few seconds later, B's re-check fails (step 5) and only one appointment is created.

**Known risk (existed before this fix):** if both submit within about 1–2 seconds, both re-checks can pass before either booking is saved. Off-grid bookings skip GHL's own validation, so a double booking is possible. More off-grid slots are now shown, so this may happen slightly more often.

## 7. Comparison with production (`main`)

Production does **not** have the GHL check in the slot list, so the "missing slots" bug does not exist there. It has a different risk:

| | Production (`main`) | This branch |
|---|---|---|
| Slot list | All NexHealth slots, no GHL check | GHL check with fit rule |
| Booking when the slot is not in GHL free-slots | Always books with `ignoreFreeSlotValidation: true` | Books only if the slot fits GHL free time |
| Double booking when a time is busy in GHL but not yet in NexHealth | **Possible** | Prevented |

This branch is based on `feat/message-nexHealth-sync`, which has 20+ commits that are not in production yet. The fix depends on that code, so deploying it means deploying the whole branch.

## 8. Testing

### Automated scenario tests — 8 / 8 pass

Run against the real compiled `dateUtils` functions with the same match rule as `useNexHealthSlots`.

| # | Case | Before | After | Result |
|---|---|---|---|---|
| 1 | 12 Nov, real API data | 0 | 6 | PASS |
| 2 | 6 Nov, real API data | 3 | 5 | PASS |
| 3 | GHL 1:00 / 1:45 / 2:30 free | 0 | 1:15, 2:00 | PASS |
| 4 | Same, 1:45 – 2:30 booked | 0 | none | PASS |
| 5 | GHL 1:00 – 4:00 free (4 slots) | 0 | 1:15, 2:00, 2:45 | PASS |
| 6 | Same, 2:30 – 3:15 booked | 0 | 1:15 | PASS |
| 7 | Grids already aligned | 3 | 3 (unchanged) | PASS |
| 8 | GHL returns no slots | 0 | 0 | PASS |

### Build checks

- `tsc -b` passes.
- `npm run build` passes.
- Lint: only 3 warnings that already existed in untouched lines.

### Browser checks (local, live APIs)

| Test | Status |
|---|---|
| 12 Nov shows all 6 slots (EST, IST, Western European, Eastern European) | ✅ Done |
| Book an off-grid slot end to end | ⏸ Not run: no permission to create bookings in the live GHL calendar. Verify in production. |
| Two users book the same slot | ⏸ Not run: same reason. Verify in production. |

## 9. Known limitations and follow-ups

- **Free time between GHL grid points is not seen.** After an off-grid booking (e.g. 4:30 – 5:15), GHL removes its 4:00 slot, so GHL free time ends at 4:00 and NexHealth 3:45 – 4:30 is hidden even though it is free. This is safe (never overlaps) but hides some slots.
- **Free-time length is guessed** from the gap between GHL slots. Correct for PMS 4 (duration = interval = 45). If a calendar's interval is shorter than its duration, free time can be under-counted. Reading `slotDuration` from the GHL calendar API would fix this.
- **GHL weekly hours:** PMS 4 has weekly hours only for Tue, Wed and Thu. On Mondays and Fridays GHL returns no slots, so the widget shows nothing (6 Nov worked only because of a date override). This is a GHL calendar setting.
- **Optional GHL setting:** `slotInterval` = 15 minutes (duration stays 45) would make GHL list 1:15, 2:00, etc. itself, so more bookings use GHL's own validation instead of `ignoreFreeSlotValidation`.
- **Small UX items:** after the "just booked" error the slot list is not refreshed; the GHL contact is created before the availability re-check.

## 10. Debugging API calls

Replace the `<...>` values. Tokens come from the location config API or from the widget's network requests.

```bash
# Location config (tokens, IDs, calendar mappings)
curl "https://dentalapi.varianceinfotech.com/api/LocationConfiguration/locationconfig?locationId=<LOCATION_ID>"

# NexHealth slots — start_date is the day BEFORE the date you want, days=3
curl "https://nexhealth.info/available_slots?subdomain=ashwood&start_date=2026-11-11&days=3&lids[]=357204&pids[]=517549764&operatory_ids[]=300130&slot_length=45" \
  -H "Authorization: Bearer <NEXHEALTH_TOKEN>" -H "Accept: application/json" -H "Nex-Api-Version: v3.0.0"

# GHL free slots — epoch ms, same ±48 h window the widget uses (here: 12 Nov 2026)
curl "https://services.leadconnectorhq.com/calendars/B6Z0t4Ey9C3uN6WE55dI/free-slots?startDate=1794312000000&endDate=1794657600000&timezone=UTC" \
  -H "Authorization: Bearer <GHL_TOKEN>" -H "Version: 2021-07-28"

# GHL calendar settings (slotDuration, slotInterval, openHours)
curl "https://services.leadconnectorhq.com/calendars/B6Z0t4Ey9C3uN6WE55dI" \
  -H "Authorization: Bearer <GHL_TOKEN>" -H "Version: 2021-07-28"
```

To get epoch ms for another date, run this in the browser console: `new Date('2026-11-12T00:00:00Z').getTime()`.
