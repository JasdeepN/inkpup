import { test, expect } from '@playwright/test';

// The webhook-to-inbox path is covered by app/api/webhooks/resend/route.test.ts.
/**
 * Standalone test for realtime worker health endpoint
 * Can run against deployed worker to verify it's operational
 */
test.describe('Realtime Worker Health', () => {
  // Only run when explicitly testing against deployed realtime worker
  const skipWorkerTests = !process.env.REALTIME_WORKER_URL;

  test.skip(skipWorkerTests, 'Set REALTIME_WORKER_URL to test deployed worker');

  test('health endpoint returns status', async ({ request }) => {
    const baseUrl = process.env.REALTIME_WORKER_URL!;
    const response = await request.get(`${baseUrl}/health`);

    expect(response.status()).toBe(200);
    
    const body = await response.json();
    expect(body.ok).toBe(true);
    expect(body).toHaveProperty('timestamp');
  });
});
