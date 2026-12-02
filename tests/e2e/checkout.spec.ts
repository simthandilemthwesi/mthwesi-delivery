import { test, expect } from '@playwright/test';

test.describe('Checkout E2E Flow', () => {
  const TEST_CUSTOMER_EMAIL = 'testcustomer@mthwesi.co.za';
  const TEST_CUSTOMER_PASSWORD = 'TestPass123!';

  test.beforeEach(async ({ page }) => {
    await page.goto('/login');
    await page.waitForLoadState('networkidle');
  });

  test('full checkout flow: login, browse, add items, apply coupon, place order', async ({ page }) => {
    await page.fill('[formcontrolname="email"]', TEST_CUSTOMER_EMAIL);
    await page.fill('[formcontrolname="password"]', TEST_CUSTOMER_PASSWORD);
    await page.click('button[type="submit"]');
    await page.waitForURL(/\/home|\/dashboard/);
    await expect(page.locator('text=Merchants')).toBeVisible({ timeout: 10000 });

    await page.click('text=Restaurants');
    await page.waitForURL(/\/merchants/);
    await expect(page.locator('.merchant-card')).toBeVisible({ timeout: 10000 });

    await page.click('.merchant-card:first-child');
    await page.waitForURL(/\/merchant\/\w+/);

    await page.click('.menu-item:first-child .add-to-cart');
    await expect(page.locator('.cart-count')).toBeVisible();

    await page.click('.menu-item:nth-child(2) .add-to-cart');
    await page.click('.cart-icon, .view-cart');
    await page.waitForURL(/\/cart/);
    await expect(page.locator('.cart-item')).toHaveCount(2);

    const couponInput = page.locator('[placeholder="Enter coupon code"]');
    if (await couponInput.isVisible()) {
      await couponInput.fill('SAVE10');
      await page.click('text=Apply');
      await expect(page.locator('.discount-line')).toBeVisible({ timeout: 5000 });
    }

    await page.click('text=Proceed to Checkout');
    await page.waitForURL(/\/checkout/);

    await page.fill('[formcontrolname="street"]', '15 Main Street');
    await page.fill('[formcontrolname="suburb"]', 'Sandton');
    await page.fill('[formcontrolname="city"]', 'Johannesburg');
    await page.fill('[formcontrolname="province"]', 'Gauteng');
    await page.fill('[formcontrolname="postalCode"]', '2196');
    await page.click('text=Save Address');

    await page.click('text=PayFast');
    await page.click('text=Place Order');

    await page.waitForURL(/\/order\/\w+/, { timeout: 15000 });
    await expect(page.locator('.order-status')).toBeVisible();
    await expect(page.locator('.order-id')).toBeVisible();
  });

  test('order appears in order history after placement', async ({ page }) => {
    await page.fill('[formcontrolname="email"]', TEST_CUSTOMER_EMAIL);
    await page.fill('[formcontrolname="password"]', TEST_CUSTOMER_PASSWORD);
    await page.click('button[type="submit"]');
    await page.waitForURL(/\/home|\/dashboard/);

    await page.click('text=Order History');
    await page.waitForURL(/\/orders/);
    await expect(page.locator('.order-card')).toBeVisible({ timeout: 10000 });
  });

  test('guest user redirected to login on checkout', async ({ page }) => {
    await page.goto('/checkout');
    await page.waitForURL(/\/login/);
    await expect(page.locator('text=Login')).toBeVisible();
  });

  test('empty cart shows error on checkout attempt', async ({ page }) => {
    await page.fill('[formcontrolname="email"]', TEST_CUSTOMER_EMAIL);
    await page.fill('[formcontrolname="password"]', TEST_CUSTOMER_PASSWORD);
    await page.click('button[type="submit"]');
    await page.waitForURL(/\/home|\/dashboard/);

    await page.goto('/checkout');
    await expect(page.locator('text=Your cart is empty')).toBeVisible({ timeout: 10000 });
  });

  test('invalid coupon shows error message', async ({ page }) => {
    await page.fill('[formcontrolname="email"]', TEST_CUSTOMER_EMAIL);
    await page.fill('[formcontrolname="password"]', TEST_CUSTOMER_PASSWORD);
    await page.click('button[type="submit"]');
    await page.waitForURL(/\/home|\/dashboard/);

    await page.goto('/cart');
    await page.fill('[placeholder="Enter coupon code"]', 'INVALID123');
    await page.click('text=Apply');
    await expect(page.locator('.error-message, .toast-error')).toBeVisible({ timeout: 5000 });
  });
});
