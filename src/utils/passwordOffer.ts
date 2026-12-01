// P-04 (7.6, team answer Q16): when Forgot password says "This account uses Google
// (Apple, Facebook) sign-in" and the user goes on to sign in with it, the app opens
// "Set a password" straight after that sign-in, with a "Not now" option.
// Kept in memory only: it is used by the next social sign-in in this app session.
let offerPending = false;

export const requestSetPasswordOffer = () => { offerPending = true; };

export const cancelSetPasswordOffer = () => { offerPending = false; };

// True once, for the sign-in that follows the request.
export const takeSetPasswordOffer = () => {
  const pending = offerPending;
  offerPending = false;
  return pending;
};
