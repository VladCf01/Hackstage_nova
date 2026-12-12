/** Small things the Db implementations and the lib code share. No imports, so no cycles. */

/** Round trips sent to the database by this process (both drivers; BEGIN/COMMIT count too). */
export const stats = { statements: 0 };

/**
 * Transaction-bound Db objects carry a settings cache under this key (see lib/settings.ts).
 * It lives exactly as long as the transaction, so a setting is read once per transaction.
 */
export const SETTINGS_CACHE = Symbol.for("superurzi.settingsCache");
