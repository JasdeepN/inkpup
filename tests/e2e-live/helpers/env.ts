export const SITE = process.env.E2E_BASE_URL || 'https://dev.inkpup.ca';
export const ADMIN = process.env.E2E_ADMIN_URL || 'https://dev.admin.inkpup.ca';
/** The dev site sends booking notifications here (wrangler.toml, env.dev CONTACT_EMAIL). */
export const SHOP_MAILBOX = 'inkpup-e2e@notify.inkpup.ca';

/** A short id for this run, so each test finds only its own bookings and emails. */
export const RUN_ID = (process.env.GITHUB_RUN_ID || Date.now().toString(36)).slice(-8) + Math.random().toString(36).slice(2, 6);

/**
 * The test client's address. Email Routing doesn't pass on +tags for this address, so the
 * client uses the same mailbox as the shop, and each test finds its own mail by the run id
 * in the subject.
 */
export const CLIENT_MAILBOX = SHOP_MAILBOX;

export function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} must be set to run the live browser tests`);
  return value;
}
