export const SITE = process.env.E2E_BASE_URL || 'https://dev.inkpup.ca';
export const ADMIN = process.env.E2E_ADMIN_URL || 'https://dev.admin.inkpup.ca';
/** The dev site sends booking notifications here (wrangler.toml, env.dev CONTACT_EMAIL). */
export const SHOP_MAILBOX = 'inkpup-e2e@notify.inkpup.ca';

/** A short id for this run, so each test finds only its own bookings and emails. */
export const RUN_ID = (process.env.GITHUB_RUN_ID || Date.now().toString(36)).slice(-8) + Math.random().toString(36).slice(2, 6);

/** A client address that the test mailbox accepts (it takes any +tag). */
export const clientMailbox = (tag: string) => `inkpup-e2e+${tag}-${RUN_ID}@notify.inkpup.ca`;

export function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} must be set to run the live browser tests`);
  return value;
}
