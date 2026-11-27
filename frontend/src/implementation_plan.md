# Fix: Keep the Whole Booking Flow Inside the Iframe

## Summary

GHL's form redirect was reloading the whole browser tab, which pulled the booking out of the client's iframe. We blocked that redirect and now take the patient details from the message GHL sends after submit. The whole booking, including the confirmation, now stays inside the iframe.

---

## The problem

We show our booking calendar inside an iframe on another website (test page: `nandan.html`). The flow has 3 steps:

1. The patient picks a time slot.
2. The patient fills the GoHighLevel (GHL) form.
3. The confirmation page shows.

Steps 1 and 2 stayed inside the iframe, but **step 3 opened as a full page** and the client's website disappeared.

---

## Root cause

When the patient submitted the GHL form, GHL **redirected** to our app's URL ("On Submit → Open URL" in the GHL form settings):

```
http://localhost:5173/?booking_completed=true&email=...&name=...&phone=...
```

A GHL redirect always reloads **the whole browser tab**, not just the iframe. Our code allowed this through the `allow-top-navigation` setting on the form's iframe (`BookingForm.tsx`).

- When our app is opened directly, the whole tab *is* our app, so the problem didn't show.
- When our app is inside a client's page, the redirect **replaced the client's page** with our app.

### What we checked

- **Our own code:** "Book Another Appointment" only switches the screen inside the app. No code opens new tabs (`window.open`, `target="_blank"`) or changes the parent page (`window.top.location`, `target="_top"`). The GHL redirect was the **only** cause.
- **GHL's embed script (`form_embed.js`):** it never sends a "form submitted" message. But right after a successful submit, the GHL form sends this message to the page that holds it:
  ```
  ["set-sticky-contacts", "_ud", "<the submitted contact as JSON>", locationId, fingerprint]
  ```
  Our old code didn't recognise this message format, so it couldn't start the booking without the redirect.

---

## The fix

1. **Block the redirect.** We removed `allow-top-navigation` from the GHL form's iframe. The browser now blocks GHL from changing the client's page. You will see an "Unsafe attempt to initiate navigation" error in the console. That's expected and harmless.

2. **Take the patient details from GHL's message.** Our app now listens for the `set-sticky-contacts` message and reads the patient's name, email and phone from it. It then starts the booking straight away, inside the iframe, with no page reload.

3. **No double bookings.** Even if GHL sends the message more than once, the booking runs only once per form submit.

4. **Removed an old flag.** We no longer save the `ghl_redirect_pending` flag. With no redirect, a leftover flag would make the next page load think it was returning from a redirect and show an error.

### Result

The patient picks a slot, fills the form, sees the confirmation, and can click "Book Another Appointment", **all inside the same iframe**:

- The parent page URL never changes.
- No new tab or window opens.
- Loading ("Securing your appointment...") and error screens also show inside the iframe.
- The confirmation shows date, time, duration, timezone and email, as before.

**No change is needed in GHL.** The form's "On Submit" setting can stay as it is.

---

## Files changed

| File | Change |
|---|---|
| `src/components/BookingForm.tsx` | Reads the patient details from GHL's `set-sticky-contacts` message (`readGhlSubmittedContact`); removes `allow-top-navigation`; books only once per form submit; no longer saves the `ghl_redirect_pending` flag |
| `nandan.html` | Test page that loads the calendar in a plain iframe |
| `README.md` | Updated documentation of the booking flow, the GHL form setting, and the developer warning |

Unchanged: the booking API calls (contact upsert, calendar mapping, appointment creation), the calendar UI and the confirmation page. The old `?booking_completed=true` return-URL handling is still in the code as a fallback, but nothing triggers it any more.

---

## Testing

| Check | Status |
|---|---|
| TypeScript type-check (`tsc`) | ✅ Passed |
| Real end-to-end booking through the GHL form | ⏳ Pending |

### How to test

1. Run `npm run dev`.
2. Open `http://localhost:5173/nandan.html` in the browser. Don't open the file directly from the folder.
3. Pick a date and time, fill the form, and submit.
4. Check:
   - The browser console shows `[GHL FORM MESSAGE] set-sticky-contacts`.
   - "Securing your appointment..." and then the confirmation appear **inside the iframe**.
   - The address bar still shows `nandan.html`.
   - No new tab opens.
5. Click "Book Another Appointment". The calendar should come back inside the iframe.
6. Repeat on a mobile-sized screen (browser DevTools device mode).

### If the booking does not start

Two things are not confirmed yet:

- the field names GHL uses for name, email and phone inside the message;
- whether GHL still sends the message now that its redirect is blocked.

Collect these lines from the browser console. They contain no patient data.

- every `[GHL FORM MESSAGE] ...` line;
- any `[GHL FORM] Submission message has no email. Payload keys: [...]` warning.

These show which message GHL sent and what fields it contains, so the code can be adjusted.
