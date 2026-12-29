// DSH 0.4.0-rc.1, Chinese page-fixtures in a disposable profile. Supply a Playwright Page.
// Start on a freshly mounted main probe. This helper never starts DSH or changes the theme.
import assert from 'node:assert/strict'

export async function checkPageStyle(page) {
  const box = page.locator('[data-dsh-probe="main"]:visible')
  await box.waitFor({ timeout: 5000 })
  const field = box.getByLabel('筛选样例')
  const button = box.getByRole('button', { name: /^计数 / })
  const modal = page.getByRole('dialog', { name: '树种筛选' })
  const trigger = page.getByRole('button', { name: '弹层实验', exact: true })
  const focused = locator => locator.evaluate(el => document.activeElement === el)
  assert.equal(await button.innerText(), '计数 0', 'Reopen the main probe before each test')
  assert.ok(await box.evaluate(el => el.scrollWidth <= el.clientWidth + 1))
  const input = await field.evaluate(el => ({
    wrapper: el.parentElement.getBoundingClientRect().height,
    field: el.getBoundingClientRect().height,
    icon: el.parentElement.querySelector('svg use')?.getAttribute('href'),
    dpr: devicePixelRatio,
  }))
  assert.ok(input.icon?.startsWith('#dsw-icon-'))
  assert.ok(input.wrapper >= input.field && input.field > 0)
  await field.fill('不存在')
  await box.getByRole('status').waitFor()
  await field.fill('')
  await page.keyboard.press('Tab')
  assert.ok(await focused(button))
  const style = await button.evaluate(el => {
    const css = getComputedStyle(el)
    return {
      dark: document.body.hasAttribute('data-ds-dark-theme'),
      height: el.getBoundingClientRect().height,
      font: css.fontSize, line: css.lineHeight,
      background: css.backgroundColor, color: css.color,
      visible: el.matches(':focus-visible'), outline: css.outlineStyle,
      width: css.outlineWidth, ring: css.outlineColor, offset: css.outlineOffset,
    }
  })
  assert.ok(style.visible && style.outline !== 'none' && parseFloat(style.width) > 0, 'Missing focus ring')
  assert.doesNotMatch(style.ring, /^(transparent|rgba\([^)]*, 0\))$/)
  await page.keyboard.press('Enter')
  await box.getByRole('button', { name: '计数 1' }).waitFor()
  const toggle = box.getByRole('switch')
  await toggle.click()
  assert.ok(await button.isDisabled())
  await toggle.click()
  assert.ok(await button.isEnabled())
  const reverse = box.getByRole('checkbox')
  await reverse.press('Space')
  assert.ok(await reverse.isChecked())
  assert.equal(await box.locator('li').first().innerText(), '银杏')
  await reverse.press('Space')
  await box.getByRole('tab', { name: '全部' }).press('ArrowRight')
  assert.equal(await box.locator('li').count(), 1)
  const active = box.getByRole('tab', { name: '常绿', selected: true })
  assert.equal(await box.getByRole('tabpanel').getAttribute('id'), await active.getAttribute('aria-controls'))
  await page.keyboard.press('ArrowLeft')
  assert.equal(await box.locator('li').count(), 3)
  await trigger.press('Enter')
  await modal.waitFor()
  assert.ok(await focused(modal.getByLabel('筛选样例')))
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('Tab')
    assert.ok(await modal.evaluate(el => el.contains(document.activeElement)))
  }
  await page.keyboard.press('Escape')
  await modal.waitFor({ state: 'hidden' })
  assert.ok(await focused(trigger))
  await trigger.press('Enter')
  await modal.getByRole('button', { name: '完成' }).click()
  await modal.waitFor({ state: 'hidden' })
  return { input, style }
}
