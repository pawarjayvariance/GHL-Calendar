# GHL & NexHealth Custom Calendar Frontend

## Overview
This is a custom React application built with Vite and TailwindCSS that provides a beautiful, modern, Calendly-style booking experience.

It features a **hybrid architecture** that combines the best of two systems:
1. **NexHealth** for fetching highly accurate available time slots and operatories.
2. **GoHighLevel (GHL)** for rendering patient intake forms, capturing leads, and finalizing appointments in the CRM.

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
   The app will run at `http://localhost:5173`. 
   To test the calendar, you MUST append a valid Location ID to the URL, for example: `http://localhost:5173/YOUR_LOCATION_ID`

3. **Build for Production**
   ```bash
   npm run build
   ```
   Outputs optimized static files into the `dist` directory, ready to be hosted.

---

## 🏗 Architecture & How It Works

### 1. Initialization (The Location ID)
The app is entirely dynamic and tenant-based. It requires a `LocationId` to function. 
When the app loads, `App.tsx` extracts the Location ID from the URL path. If missing, a friendly error screen is shown.

### 2. Backend Configuration Sync (`apiUtils.ts`)
The app calls the `.NET` backend (`https://dentalapi.varianceinfotech.com`) to fetch the configuration for that specific clinic. 
Crucially, this configuration includes:
- **`nexhealthToken` & `ghlToken`**: Dynamic authentication tokens (with automatic refresh/retry interceptors on 401 Unauthorized errors).
- **`providerCalendarMappings`**: A critical map linking NexHealth Provider/Operatory IDs to GoHighLevel Calendar IDs.
- **`ghlCustomFormId`**: The specific GHL intake form to render.

### 3. Fetching Slots via NexHealth (`useNexHealthSlots.ts`)
When the `availabilityProvider` is set to `NexHealth`:
- The app talks directly to the NexHealth API (`/available_slots`).
- It iterates over the target NexHealth doctors and fetches their slots.
- **Critical Logic:** As it parses the slots, it securely extracts *both* the `provider_id` and the `operatory_id` directly from the raw NexHealth JSON and stores them in React state for later use.

### 4. The Booking Flow & "Redirect Hack" (`useNexHealthBooking.ts`)
Because the patient detail form is an embedded GoHighLevel iframe, browser cross-origin security rules block us from intercepting the "Submit" button. We bypass this securely:
1. **Save State:** When a user clicks a time slot, we save the exact slot (with its extracted `operatory_id`) to `localStorage` (as `pending_ghl_slot`).
2. **Form Submission:** The user fills out the GHL form in the iframe, which redirects back to our app upon success: `?booking_completed=true&name={{contact.name}}&email={{contact.email}}`
3. **Contact Upsert:** `App.tsx` detects the redirect, cleans the URL, pulls the saved slot from `localStorage`, and triggers `submitBooking`. The code first hits the GHL `/contacts/upsert` API to sync the patient into the CRM.
4. **Calendar Mapping (Waterfall):** The frontend checks *both* the NexHealth Provider ID and Operatory ID against the `.NET` `providerCalendarMappings` array. Once it finds a matching GoHighLevel Calendar ID, it checks `/free-slots` to confirm availability.
5. **Final Booking:** It officially books the appointment in GoHighLevel via `/calendars/events/appointments`.

---

## ⚙️ GoHighLevel Form Configuration (Required!)

For this app to actually work, the embedded GoHighLevel form **MUST** be configured to redirect back to this React app with the patient's data. 

To set this up inside GoHighLevel:
1. Open your GoHighLevel dashboard and navigate to **Sites > Forms > Builder**.
2. Open the form you are using for the calendar.
3. Click on the **Options** tab (or Settings gear).
4. Under the **"On Submit"** action, change it from "Message" to **"Open URL"**.
5. In the URL box, enter your frontend app's domain exactly like this:
   ```text
   https://your-react-app-domain.com/?booking_completed=true&name={{contact.name}}&email={{contact.email}}&phone={{contact.phone}}
   ```
   *(Replace with your actual live frontend domain, or `http://localhost:5173` if testing locally).*

---

## 🛡️ Edge Cases Handled

- **Dynamic Token Refreshing:** Hardcoded tokens expire. Our Axios interceptors (`apiUtils.ts`) catch `401 Unauthorized` errors, silently ask the `.NET` API for fresh tokens, and seamlessly retry the failed request without the user ever noticing.
- **Provider vs Operatory Mapping Mismatches:** Dental PMS systems often confuse Providers and Operatories. The booking logic automatically tests *both* the Provider ID and the Operatory ID against the backend configuration to guarantee a match.
- **String vs Integer Mismatches:** The backend might return IDs as strings (`"123"`) while NexHealth returns them as numbers (`123`). The booking matching algorithm intentionally uses loose equality (`==`) to prevent strict type mismatch bugs.
- **Missing GHL Mappings:** If the `.NET` backend forgets to configure the `providerCalendarMappings`, the UI intercepts the failure and cleanly displays a specific `"Configuration Error"` on the screen so developers know exactly what to fix.
- **State Loss on Refresh:** If a user accidentally refreshes the page mid-booking, the app automatically falls back to `localStorage` to retrieve the `operatory_id` and selected slot so the booking doesn't crash.

---

## ⚠️ Critical Developer Precautions

If you are modifying this codebase, adhere to these strict rules to avoid breaking core functionality:

1. **Do NOT touch the GHL Redirect URL format**
   The booking engine relies on GHL redirecting back with very specific query parameters. Deleting `?booking_completed=true` or removing the `&email={{contact.email}}` merge tags will completely break the app.

2. **Don't mess with `localStorage` keys**
   We temporarily save the user's selected time slot into `localStorage` under the key `"pending_ghl_slot"`. Aggressively clearing localStorage mid-session will crash the booking process.

3. **Never hardcode Authentication Tokens**
   The tokens (`nexhealthToken` and `ghlToken`) MUST be pulled dynamically from the `locationconfig` API. Do not attempt to bypass the `apiUtils.ts` retry interceptor logic.

4. **Always provide `ghlToken` alongside `nexhealthToken`**
   Even when the `availabilityProvider` is set to `"NexHealth"`, the `.NET` API must still provide the `"ghlToken"` because the final step of the pipeline ALWAYS requires authenticating with GoHighLevel to officially schedule the appointment.
