// MonCash environment. 'sandbox' = test money only (sandbox Client Id / Secret).
// Switch to 'live' only after the sandbox tests pass AND the live Client Id / Secret are stored
// with: firebase functions:secrets:set MONCASH_CLIENT_ID / MONCASH_CLIENT_SECRET
export const MONCASH_MODE = 'sandbox'
