import { expect, type Page } from '@playwright/test';
import { ADMIN, required } from './env';

export async function signInToAdmin(page: Page) {
  await page.goto(`${ADMIN}/`);
  await page.locator('#password').fill(required('E2E_ADMIN_PASSWORD'));
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/dashboard/);
}

/** Opens the inquiry from this client in the admin inbox. */
export async function openInquiry(page: Page, clientName: string) {
  await page.goto(`${ADMIN}/dashboard/inquiries`);
  await page.getByRole('link', { name: new RegExp(clientName) }).first().click();
  await expect(page.getByRole('heading', { name: new RegExp(clientName) }).first()).toBeVisible();
}
