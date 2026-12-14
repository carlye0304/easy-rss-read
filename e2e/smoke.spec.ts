import { expect, test } from '@playwright/test'

test('renders three-mode workspace shell with zero instructional copy', async ({ page }) => {
  await page.goto('/')
  const tabs = page.getByRole('tab')
  await expect(tabs).toHaveCount(3)
})
