import { test, expect } from '@playwright/test';

/**
 * The price estimator on /pricing, in a real browser on desktop and phone.
 * Regression: once a style was picked, the colour type radio snapped back to the style's
 * suggestion, so visitors couldn't choose Monochrome or Color.
 */
test.describe('Pricing estimator', () => {
  test('visitor can pick size, style and either colour type, and the estimate follows', async ({ page }) => {
    await page.goto('/pricing');

    const options = page.getByRole('group', { name: 'Tattoo pricing options' });
    const estimate = page.getByTestId('pricing-estimate');
    const mono = options.getByRole('radio', { name: 'Monochrome' });
    const color = options.getByRole('radio', { name: 'Color', exact: true });

    await options.getByLabel('Size Category').selectOption('small');
    await expect(estimate).toHaveCount(0);
    await options.getByLabel('Style').selectOption('traditional');

    // Traditional suggests colour, and an estimate appears
    await expect(color).toBeChecked();
    await expect(estimate).toBeVisible();
    const colourEstimate = (await estimate.textContent())?.trim();

    // The visitor can still choose monochrome, by the radio itself...
    await mono.check();
    await expect(mono).toBeChecked();
    await expect(color).not.toBeChecked();
    await expect(estimate).not.toHaveText(colourEstimate!);
    await expect(options.getByLabel('Color Profile')).toHaveValue(/monochrome|grey/);

    // ...or by tapping the word next to it
    await options.getByText('Color', { exact: true }).click();
    await expect(color).toBeChecked();
    await options.getByLabel('Color Profile').selectOption({ label: 'Full Color' });
    await expect(estimate).toHaveText(/\$\d/);

    // Changing the style again re-suggests a colour type, which can again be overridden
    await options.getByLabel('Style').selectOption('fine_line');
    await expect(mono).toBeChecked();
    await color.check();
    await expect(color).toBeChecked();
  });
});
