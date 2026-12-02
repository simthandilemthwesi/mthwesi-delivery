import { test, expect } from '@playwright/test';

test.describe('Driver Flow E2E', () => {
  const TEST_DRIVER_EMAIL = 'testdriver@mthwesi.co.za';
  const TEST_DRIVER_PASSWORD = 'DriverPass123!';

  test.beforeEach(async ({ page }) => {
    await page.goto('/login');
    await page.waitForLoadState('networkidle');
  });

  test('full driver flow: login, toggle online, accept job, deliver', async ({ page }) => {
    await page.fill('[formcontrolname="email"]', TEST_DRIVER_EMAIL);
    await page.fill('[formcontrolname="password"]', TEST_DRIVER_PASSWORD);
    await page.click('button[type="submit"]');
    await page.waitForURL(/\/driver\/dashboard/);
    await expect(page.locator('.driver-header')).toBeVisible({ timeout: 10000 });

    const toggleSwitch = page.locator('.online-toggle, .availability-switch');
    if (await toggleSwitch.isVisible()) {
      const isOnline = await toggleSwitch.isChecked();
      if (!isOnline) {
        await toggleSwitch.click();
        await expect(page.locator('text=Online')).toBeVisible({ timeout: 5000 });
      }
    }

    await page.click('text=Available Jobs');
    await page.waitForURL(/\/driver\/jobs/);
    await expect(page.locator('.job-card')).toBeVisible({ timeout: 10000 });

    await page.click('.job-card:first-child');
    await page.waitForURL(/\/driver\/jobs\/\w+/);
    await expect(page.locator('.job-detail')).toBeVisible();

    await page.click('text=Accept');
    await expect(page.locator('text=Accepted')).toBeVisible({ timeout: 5000 });

    await expect(page.locator('.route-map, #map')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('.pickup-info')).toBeVisible();
    await expect(page.locator('.dropoff-info')).toBeVisible();

    await page.click('text=Mark as Picked Up');
    await expect(page.locator('text=Picked Up')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('.delivery-progress')).toBeVisible();

    const fileInput = page.locator('input[type="file"]');
    if (await fileInput.isVisible()) {
      await fileInput.setInputFiles({
        name: 'proof.jpg',
        mimeType: 'image/jpeg',
        buffer: Buffer.from('fake-image-data'),
      });
      await expect(page.locator('.upload-success')).toBeVisible({ timeout: 5000 });
    }

    const signaturePad = page.locator('.signature-pad, #signature');
    if (await signaturePad.isVisible()) {
      const canvas = await signaturePad.elementHandle();
      if (canvas) {
        await canvas.dispatchEvent('mousedown');
        await canvas.dispatchEvent('mousemove');
        await canvas.dispatchEvent('mouseup');
      }
      await page.click('text=Confirm Signature');
    }

    await page.click('text=Mark as Delivered');
    await expect(page.locator('text=Delivered')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('.delivery-success')).toBeVisible();
  });

  test('view updated earnings after delivery', async ({ page }) => {
    await page.fill('[formcontrolname="email"]', TEST_DRIVER_EMAIL);
    await page.fill('[formcontrolname="password"]', TEST_DRIVER_PASSWORD);
    await page.click('button[type="submit"]');
    await page.waitForURL(/\/driver\/dashboard/);

    await page.click('text=Earnings');
    await page.waitForURL(/\/driver\/earnings/);
    await expect(page.locator('.earnings-total')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('.earnings-breakdown')).toBeVisible();
  });

  test('driver can decline a job', async ({ page }) => {
    await page.fill('[formcontrolname="email"]', TEST_DRIVER_EMAIL);
    await page.fill('[formcontrolname="password"]', TEST_DRIVER_PASSWORD);
    await page.click('button[type="submit"]');
    await page.waitForURL(/\/driver\/dashboard/);

    await page.click('text=Available Jobs');
    await page.waitForURL(/\/driver\/jobs/);
    const declineBtn = page.locator('text=Decline');
    if (await declineBtn.isVisible()) {
      await declineBtn.click();
      await expect(page.locator('.job-declined')).toBeVisible({ timeout: 5000 });
    }
  });

  test('driver history shows completed deliveries', async ({ page }) => {
    await page.fill('[formcontrolname="email"]', TEST_DRIVER_EMAIL);
    await page.fill('[formcontrolname="password"]', TEST_DRIVER_PASSWORD);
    await page.click('button[type="submit"]');
    await page.waitForURL(/\/driver\/dashboard/);

    await page.click('text=Delivery History');
    await page.waitForURL(/\/driver\/history/);
    await expect(page.locator('.history-card')).toBeVisible({ timeout: 10000 });
  });

  test('driver can view their rating', async ({ page }) => {
    await page.fill('[formcontrolname="email"]', TEST_DRIVER_EMAIL);
    await page.fill('[formcontrolname="password"]', TEST_DRIVER_PASSWORD);
    await page.click('button[type="submit"]');
    await page.waitForURL(/\/driver\/dashboard/);

    await page.click('text=Profile');
    await page.waitForURL(/\/driver\/profile/);
    await expect(page.locator('.rating-display')).toBeVisible({ timeout: 10000 });
  });
});
