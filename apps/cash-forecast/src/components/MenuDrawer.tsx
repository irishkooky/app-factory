import { Button, Drawer, Separator } from '@heroui/react'
import { BillingButton } from './BillingControls'

export const MENU_ITEMS = [
  { id: 'reconcile', label: '残高を合わせる' },
  { id: 'rules', label: 'ルール管理' },
  { id: 'pdfImport', label: 'PDFから取り込む' },
  { id: 'threshold', label: 'しきい値' },
  { id: 'pastMonths', label: '過去の月' },
  { id: 'monthlySummary', label: '月次サマリー' },
  { id: 'forecastCheck', label: '予測の答え合わせ' },
] as const

export type MenuItemId = (typeof MENU_ITEMS)[number]['id']
export type MenuActionHandlers = Record<MenuItemId, () => void>

export function HeaderMenuNav({ handlers }: { handlers: MenuActionHandlers }) {
  return (
    <nav aria-label="操作" className="mr-auto ml-2 hidden flex-wrap gap-0.5 xl:flex">
      {MENU_ITEMS.map((item) => (
        <Button key={item.id} variant="ghost" size="sm" onPress={handlers[item.id]}>
          {item.label}
        </Button>
      ))}
    </nav>
  )
}

type MenuDrawerProps = {
  opened: boolean
  onClose: () => void
  handlers: MenuActionHandlers
}

export function MenuDrawer({ opened, onClose, handlers }: MenuDrawerProps) {
  return (
    <Drawer.Backdrop isOpen={opened} onOpenChange={(open) => { if (!open) onClose() }}>
      <Drawer.Content placement="right">
        <Drawer.Dialog>
          <Drawer.CloseTrigger />
          <Drawer.Header>
            <Drawer.Heading>メニュー</Drawer.Heading>
          </Drawer.Header>
          <Drawer.Body>
            <div className="flex flex-col gap-2">
              {MENU_ITEMS.map((item) => (
                <Button
                  key={item.id}
                  variant="secondary"
                  onPress={() => {
                    onClose()
                    handlers[item.id]()
                  }}
                >
                  {item.label}
                </Button>
              ))}
              <Separator className="my-1" />
              <BillingButton variant="secondary" />
            </div>
          </Drawer.Body>
        </Drawer.Dialog>
      </Drawer.Content>
    </Drawer.Backdrop>
  )
}
