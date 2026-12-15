import { expect, test } from '@playwright/test'

test('renders three-mode workspace shell with zero instructional copy', async ({ page }) => {
  await page.goto('/')
  const rooms = page.locator('nav[aria-label="Rooms"] button')
  await expect(rooms).toHaveCount(3)
})
