// localStorage keys that carry a booking across the GHL form "Redirect to URL" page reload.
export const PENDING_SLOT_KEY = 'pending_ghl_slot';
export const PENDING_TIMEZONE_KEY = 'pending_ghl_timezone';
export const PENDING_CONTACT_KEY = 'pending_ghl_contact';

// True when this page load is the return trip from the GHL form "Redirect to URL".
// Read it once at first render (useState initializer): the redirect handler later strips
// booking_completed from the URL, so checking again inside an effect gives the wrong answer
// (e.g. React StrictMode re-runs effects in development).
export const isReturningFromForm = () => {
  const urlParams = new URLSearchParams(window.location.search);
  return urlParams.get('booking_completed') === 'true' || localStorage.getItem('ghl_redirect_pending') === 'true';
};

// Remove all saved booking data so the next booking starts clean.
export const clearPendingBooking = () => {
  localStorage.removeItem(PENDING_SLOT_KEY);
  localStorage.removeItem(PENDING_TIMEZONE_KEY);
  localStorage.removeItem(PENDING_CONTACT_KEY);
};
