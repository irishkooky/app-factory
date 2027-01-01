import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, within } from '@testing-library/react'
import {
  HeaderMenuNav,
  MENU_ITEMS,
  MenuDrawer,
  type MenuActionHandlers,
  type MenuItemId,
} from './MenuDrawer'

vi.mock('./BillingControls', () => ({
  BillingButton: () => null,
}))

afterEach(cleanup)

function createSpyHandlers(): Record<MenuItemId, ReturnType<typeof vi.fn<() => void>>> {
  return {
    reconcile: vi.fn(),
    rules: vi.fn(),
    pdfImport: vi.fn(),
    threshold: vi.fn(),
    pastMonths: vi.fn(),
    monthlySummary: vi.fn(),
    forecastCheck: vi.fn(),
  }
}

describe('HeaderMenuNav / MenuDrawer', () => {
  it('デスクトップヘッダーとモバイルドロワーが MENU_ITEMS と同じラベル・順序を描画する', () => {
    const handlers: MenuActionHandlers = createSpyHandlers()
    const header = render(<HeaderMenuNav handlers={handlers} />)
    const navButtons = within(header.getByRole('navigation', { name: '操作' }))
      .getAllByRole('button')
      .map((btn) => btn.textContent)

    const drawer = render(<MenuDrawer opened onClose={() => {}} handlers={handlers} />)
    const expectedLabels = MENU_ITEMS.map((item) => item.label)
    const drawerLabels = within(drawer.getByRole('dialog'))
      .getAllByRole('button')
      .map((btn) => btn.textContent?.trim() ?? '')
      .filter((label) => label.length > 0)

    expect(navButtons).toEqual(expectedLabels)
    expect(drawerLabels).toEqual(expectedLabels)
  })

  it('HeaderMenuNav の各ボタンを押すと対応するハンドラだけが呼ばれる', () => {
    const handlers = createSpyHandlers()
    const { getByRole } = render(<HeaderMenuNav handlers={handlers} />)
    const nav = getByRole('navigation', { name: '操作' })

    for (const item of MENU_ITEMS) {
      fireEvent.click(within(nav).getByRole('button', { name: item.label }))
      expect(handlers[item.id]).toHaveBeenCalledTimes(1)
    }
  })

  it('MenuDrawer の各ボタンを押すと onClose と対応するハンドラが呼ばれる', () => {
    const handlers = createSpyHandlers()
    const onClose = vi.fn()
    const { getByRole } = render(<MenuDrawer opened onClose={onClose} handlers={handlers} />)
    const dialog = getByRole('dialog')

    for (const item of MENU_ITEMS) {
      fireEvent.click(within(dialog).getByRole('button', { name: item.label }))
      expect(handlers[item.id]).toHaveBeenCalledTimes(1)
    }
    expect(onClose).toHaveBeenCalledTimes(MENU_ITEMS.length)
  })
})
