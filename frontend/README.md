# GHL Custom Calendar Frontend

## Overview
This is a custom React application built with Vite and TailwindCSS that provides a beautiful, modern, Calendly-style booking experience for GoHighLevel (GHL) calendars. 

It completely replaces the standard GHL calendar widget to offer better UI/UX, timezone support, and advanced edge-case handling, while still relying on GHL for availability and actual form submission.

---

## 🛠 Installation & Setup

1. **Install Dependencies**
   Navigate to the `frontend` directory and install the packages:
   ```bash
   npm install
   ```

2. **Start Development Server**
   ```bash
   npm run dev
   ```
   The app will typically run at `http://localhost:5173`. 
   To test the calendar, you MUST append a valid Location ID to the URL, for example: `http://localhost:5173/YOUR_LOCATION_ID`

3. **Build for Production**
   ```bash
   npm run build
   ```
   This will output optimized static files into the `dist` directory, ready to be hosted on Vercel, Netlify, or any static file server.

---

## 🏗 Architecture & How It Works

### 1. Initialization (The Location ID)
The app is entirely dynamic and tenant-based. It requires a `LocationId` to function. 
When the app loads, `App.tsx` extracts the Location ID directly from the URL path (e.g., `yourdomain.com/{LocationId}`). If it is missing, a friendly error screen is shown.

### 2. Backend Configuration Sync (`apiUtils.ts`)
Using the Location ID, the app calls the `.NET` backend (`https://dentalapi.varianceinfotech.com`) to fetch the configuration for that specific clinic. 
This configuration includes:
- The **GoHighLevel API Token**
- The **Target Calendar IDs**
- The **Form ID** (used for the patient details step)

### 3. Fetching Slots (`useSlots.ts`)
When a user selects a date on the calendar, the app talks directly to the GoHighLevel API (`/free-slots`).
- It translates the user's local timezone into UTC.
- It asks GHL for slots on that date.
- It translates the returned UTC slots back into the user's selected timezone for display.
- *Note: Weekends, business hours, and holidays are 100% controlled by GHL calendar settings. If GHL returns no slots, the UI displays an empty state.*

### 4. The Booking Flow & "Redirect Hack" (`useBooking.ts`)
Because the actual patient detail form is an embedded GoHighLevel iframe, browser cross-origin security rules block us from reading the form data or intercepting the "Submit" button. 

To bypass this securely, we use a redirect architecture:
1. When a user clicks a time slot, we save that exact slot to the browser's `localStorage` (as `pending_ghl_slot`).
2. The user fills out the GHL form in the iframe.
3. The GHL form is configured (inside GHL) to redirect back to our app upon success, appending URL parameters: `?booking_completed=true&name={{contact.name}}&email={{contact.email}}`
4. Our `App.tsx` detects the `booking_completed` URL parameter.
5. It immediately cleans the URL (to prevent accidental double-bookings on refresh), pulls the selected slot out of `localStorage`, and silently calls the GoHighLevel API in the background to officially lock in the appointment.
6. The user sees a "Securing your appointment..." spinner, followed by the Success Screen.

---

## ⚙️ GoHighLevel Form Configuration (Required!)

For this app to actually work, the embedded GoHighLevel form **MUST** be configured to redirect back to this React app with the patient's data. 

To set this up inside GoHighLevel:
1. Open your GoHighLevel dashboard and navigate to **Sites > Forms > Builder**.
2. Open the form you are using for the calendar.
3. Click on the **Options** tab (or Settings gear).
4. Under the **"On Submit"** action, change it from "Message" to **"Open URL"**.
5. In the URL box, enter your frontend app's domain with the following query variables exactly:
   ```text
   https://your-react-app-domain.com/?booking_completed=true&name={{contact.name}}&email={{contact.email}}&phone={{contact.phone}}
   ```
   *(Note: Replace `https://your-react-app-domain.com` with your actual live frontend domain, or `http://localhost:5173` if testing locally).*

When the user submits the GHL form, GHL will automatically swap those `{{contact}}` tags with the actual names and emails they typed in, redirect them back to our app, and trigger our background booking process!

---

## 🛡️ Edge Cases Handled

This application has been hardened to handle numerous edge cases gracefully without crashing or showing technical errors to patients:

- **Missing Location ID:** Shows a friendly "Booking Page Not Found" screen with an example URL format.
- **Duplicate Booking Prevention:** The redirect URL parameters are erased from the browser history within milliseconds. If a user mashes the F5 Refresh button during booking, it will not double-book them.
- **Expired Sessions:** If a user is using strict privacy browsers (like Brave) or clears their `localStorage` mid-booking, the app gracefully returns them to the calendar with a "Session Expired" message instead of crashing.
- **Missing Redirect Data:** If GHL fails to pass the email in the redirect URL, the booking is aborted safely.
- **Slot Sniping:** If another user books the exact same time slot while the current user is typing in their name in the form, the booking API will throw an error and we show a friendly "This slot was just taken by someone else" screen.
- **Network Failures:** If the `.NET` server goes offline or the user loses Wi-Fi, friendly network error messages are displayed while technical details are logged to the developer console.

---

## ⚠️ Critical Developer Precautions

If you are modifying this codebase in the future, please adhere to these strict rules to avoid breaking the core functionality:

1. **Do NOT touch the GHL Redirect URL format**
   The entire booking engine relies on the GoHighLevel form redirecting back to us with very specific query parameters. If someone changes the GHL Form settings and accidentally deletes `?booking_completed=true` or removes the `&email={{contact.email}}` part, the app will completely fail to secure the appointment.

2. **Don't mess with `localStorage` keys**
   During the redirect process, we temporarily save the user's selected time slot into their browser's memory using the key `"pending_ghl_slot"`. If you try to clear `localStorage` aggressively (e.g., calling `localStorage.clear()` randomly on page load), it will wipe out the user's selected slot and crash the booking process.

3. **Never try to manually calculate Timezones**
   The code in `dateUtils.ts` (specifically `convertLocalToUTC`) handles complex timezone math and Daylight Savings Time (DST) seamlessly. If a bug ever occurs with times being off by 1 hour, **do not try to fix it by manually adding/subtracting hours in code**. It is almost always a configuration error inside the GoHighLevel dashboard's calendar timezone settings!
