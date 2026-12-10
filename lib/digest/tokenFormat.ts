/** The shape of an unsubscribe token (lib/digest/token.ts): checked in the browser and before any work on the server. */
export const UNSUBSCRIBE_TOKEN_FORMAT = /^([A-Za-z0-9_-]{1,128})\.([A-Za-z0-9_-]{43})$/;
