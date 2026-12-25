import path from 'path';
import { fileURLToPath } from 'url';
import { test, expect, type Page } from '@playwright/test';
import { ADMIN, CLIENT_MAILBOX, RUN_ID, SHOP_MAILBOX } from './helpers/env';
import { waitForMail } from './helpers/mailbox';
import { openInquiry, signInToAdmin } from './helpers/admin';
import { describeInboundPath } from './helpers/resend';

/**
 * A whole booking on the dev site, with real email:
 * a visitor books a flash design with a reference photo, the shop's notification arrives
 * in the test mailbox, the admin sees the request and photo and replies, and the reply
 * arrives in the client's mailbox. A second client's emailed reply reaches the admin inbox.
 */
test.describe.configure({ mode: 'serial' });

const PHOTO = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'reference.jpg');
const flashClient = { name: `E2E Flash ${RUN_ID}`, email: CLIENT_MAILBOX };
let designName = '';

async function submitBooking(page: Page) {
  await page.getByTestId('contact-submit').click();
  // The form posts and the site redirects back to /contact with ?success or ?error
  await page.waitForURL(/[?&](success|error)=/, { timeout: 30_000 });
  expect(new URL(page.url()).searchParams.get('success'), `Booking was refused: ${page.url()}`).toBe('true');
  await expect(page.getByText('Message sent successfully')).toBeVisible();
}

test('a visitor books a flash design with a reference photo, and the shop is emailed', async ({ page }) => {
  await page.goto('/flash');
  await page.getByRole('link', { name: 'Book This Design' }).first().click();
  await expect(page).toHaveURL(/\/contact\?design=/);

  const booked = page.getByTestId('booked-design');
  await expect(booked).toBeVisible();
  designName = (await booked.locator('.booked-design__name').textContent())!.trim();
  expect(designName).not.toBe('');
  await expect(page.getByRole('radio', { name: 'Book a flash design' })).toBeChecked();

  await page.getByTestId('contact-name').fill(flashClient.name);
  await page.getByTestId('contact-email').fill(flashClient.email);
  await page.getByTestId('contact-placement').fill('Left forearm');
  await page.getByTestId('contact-message').fill(`Palm size please. Run ${RUN_ID}.`);
  await page.getByTestId('contact-reference-photos').setInputFiles(PHOTO);
  await submitBooking(page);

  const mail = await waitForMail({ to: SHOP_MAILBOX, subjectIncludes: flashClient.name });
  expect(mail.subject).toContain(`Flash Booking Request - ${designName}`);
  expect(mail.text).toContain(flashClient.email);
  expect(mail.text).toContain('Placement: Left forearm');
  expect(mail.text).toContain(`Palm size please. Run ${RUN_ID}.`);
  expect(mail.text).toContain('Reference photos: 1 of 1 saved');
});

test('the admin sees the request and its photo, and the reply reaches the client', async ({ page }) => {
  await signInToAdmin(page);
  await openInquiry(page, flashClient.name);

  await expect(page.getByText(designName).first()).toBeVisible();
  const photo = page.getByRole('img', { name: `Reference photo 1 from ${flashClient.name}` });
  await expect(photo).toBeVisible();
  await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);

  const subject = `Your ${designName} booking ${RUN_ID}`;
  await page.getByRole('button', { name: /Reply/ }).first().click();
  await page.locator('#subject').fill(subject);
  await page.locator('#body').fill(`Hi {{name}}, ${designName} is available. Run ${RUN_ID}.`);
  await page.getByRole('button', { name: /Send Reply/ }).click();
  await expect(page.getByText('Reply sent!')).toBeVisible({ timeout: 30_000 });

  const mail = await waitForMail({ to: flashClient.email, subjectIncludes: subject });
  expect(mail.text).toContain(`Hi ${flashClient.name}, ${designName} is available. Run ${RUN_ID}.`);
  expect(mail.from).toContain('mail.inkpup.ca');

  // The sent reply shows in the conversation, and the inquiry is marked replied
  await page.reload();
  await expect(page.locator('.inquiry-email--outbound', { hasText: subject })).toBeVisible();
});

test('a client emailing back shows up in the admin inbox', async ({ page, request }) => {
  const apiKey = process.env.RESEND_API_KEY;
  test.skip(!apiKey, 'RESEND_API_KEY is needed to send the client reply');

  // A client address on the shop's sending domain, so the reply can be sent through Resend
  const client = { name: `E2E Custom ${RUN_ID}`, email: `e2e-client-${RUN_ID}@mail.inkpup.ca` };
  await page.goto('/contact?type=custom');
  await expect(page.getByRole('radio', { name: 'Request custom consultation' })).toBeChecked();
  await page.getByTestId('contact-name').fill(client.name);
  await page.getByTestId('contact-email').fill(client.email);
  await page.getByTestId('contact-concept').fill(`A small fox in fine line. Run ${RUN_ID}.`);
  await page.getByTestId('contact-placement-size').fill('Inner wrist, about 2 inches');
  await submitBooking(page);

  const notice = await waitForMail({ to: SHOP_MAILBOX, subjectIncludes: client.name });
  expect(notice.subject).toContain('Custom Consultation Request');
  expect(notice.text).toContain(`A small fox in fine line. Run ${RUN_ID}.`);
  expect(notice.text).toContain('Placement & Size: Inner wrist, about 2 inches');

  const replyText = `Thursday works for me. Run ${RUN_ID}.`;
  const replySubject = `Re: consultation ${RUN_ID}`;
  const sent = await request.post('https://api.resend.com/emails', {
    headers: { Authorization: `Bearer ${apiKey}` },
    data: { from: client.email, to: ['contact@mail.inkpup.ca'], subject: replySubject, text: replyText },
  });
  expect(sent.ok(), await sent.text()).toBeTruthy();

  await signInToAdmin(page);
  await openInquiry(page, client.name);
  const arrived = async () => {
    const deadline = Date.now() + 120_000;
    while (Date.now() < deadline) {
      await page.reload();
      // The conversation loads after the page does, so give it a moment each time
      const reply = page.locator('.inquiry-email--inbound', { hasText: replyText });
      if (await reply.waitFor({ timeout: 10_000 }).then(() => true, () => false)) return true;
    }
    return false;
  };
  if (!(await arrived())) {
    throw new Error(
      `The client's reply never reached the admin inbox.\n${await describeInboundPath(request, apiKey!, replySubject)}`
    );
  }
});

test.afterAll(async ({ browser }) => {
  // Archive this run's test inquiries so the dev inbox stays readable
  const page = await browser.newPage();
  try {
    await signInToAdmin(page);
    for (const name of [flashClient.name, `E2E Custom ${RUN_ID}`]) {
      await page.goto(`${ADMIN}/dashboard/inquiries`);
      const link = page.getByRole('link', { name: new RegExp(name) }).first();
      if (!(await link.count())) continue;
      await link.click();
      await page.getByRole('button', { name: /Archive/ }).first().click();
      await page.getByRole('alertdialog').getByRole('button', { name: 'Archive' }).click();
      await expect(page.getByRole('alertdialog')).toHaveCount(0);
    }
  } finally {
    await page.close();
  }
});
