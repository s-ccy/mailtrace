import { expect, test } from '@playwright/test'

test('theme follows the system by default and persists explicit overrides', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('./#/settings')

  const root = page.locator('html')
  const theme = page.getByRole('group', { name: 'Theme', exact: true })
  const system = theme.getByRole('radio', { name: /^System default/ })
  await expect(system).toBeChecked()
  await expect(root).toHaveAttribute('data-theme', 'dark')
  await page.emulateMedia({ colorScheme: 'light' })
  await expect(root).toHaveAttribute('data-theme', 'light')

  const dark = theme.getByRole('radio', { name: /^Dark/ })
  await dark.check()
  await page.reload()
  await expect(dark).toBeChecked()
  await expect(root).toHaveAttribute('data-theme', 'dark')

  await theme.getByRole('radio', { name: /^Light/ }).check()
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect(root).toHaveAttribute('data-theme', 'light')
  await system.check()
  await expect(root).toHaveAttribute('data-theme', 'dark')
})

test('analyses pasted headers through the browser worker and clears the result', async ({ page }) => {
  await page.goto('./#/analyser')
  await page.getByRole('button', { name: 'Paste headers', exact: true }).click()
  await page.getByRole('textbox', { name: 'Raw email headers or complete raw message' }).fill(
    'From: Alice <alice@example.org>\nTo: Bob <bob@example.net>\nSubject: MailTrace fixture\nDate: Tue, 1 Apr 2025 10:00:00 +0000',
  )
  await page.getByRole('button', { name: 'Analyse', exact: true }).click()

  const rawTab = page.getByRole('tab', { name: 'Raw Data' })
  await rawTab.click()
  await expect(page.getByRole('tabpanel').getByText('Subject: MailTrace fixture', { exact: false })).toBeVisible()
  await expect.poll(() => page.locator('html').evaluate(root =>
    root.scrollWidth - root.clientWidth,
  )).toBeLessThanOrEqual(0)

  await page.getByRole('button', { name: 'Analyse another email' }).click()
  await expect(rawTab).toHaveCount(0)
  await expect(page.getByRole('textbox', { name: 'Raw email headers or complete raw message' })).toBeVisible()
})
