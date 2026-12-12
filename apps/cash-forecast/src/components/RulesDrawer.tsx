import { useState, type FormEvent } from 'react'
import {
  Button,
  Card,
  Drawer,
  FieldError,
  Input,
  Label,
  NumberField,
  Spinner,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
} from '@heroui/react'
import { useMutation } from 'convex/react'
import { api } from '../../convex/_generated/api'
import type { Doc } from '../../convex/_generated/dataModel'
import type { Kind } from '../lib/money'
import { KindYen, kindTone } from './Amount'
import type { RulePreset } from '../lib/rulePresets'
import { addMonths, formatMonthLabel, monthOf, todayJST } from '../lib/date'
import { upsertRuleChange, type RuleDayChange } from '../lib/ruleSchedule'
import { notifyDeleted, notifyError, notifySaved } from '../lib/notify'
import { UpgradeButton, usePlan } from './BillingControls'
import { useConfirm } from './ConfirmDialog'
import { RulePresetButtons } from './GettingStartedCard'
import { MoneyField } from './MoneyField'

// convex/rules.ts の FREE_RULE_LIMIT と同じ値。UI表示用の写しであり、
// 実際の上限判定は常にサーバー側（rules.create）で行われる。
const FREE_RULE_LIMIT = 3

type RulesDrawerProps = {
  opened: boolean
  onClose: () => void
  rules: Doc<'rules'>[] | undefined
  /** ホームの導線から開くとき、そのプリセットでいきなりフォームを開く */
  preset?: RulePreset | null
}

export function RulesDrawer({ opened, onClose, rules, preset }: RulesDrawerProps) {
  return (
    <Drawer.Backdrop isOpen={opened} onOpenChange={(open) => { if (!open) onClose() }}>
      <Drawer.Content placement="bottom">
        <Drawer.Dialog>
          <Drawer.CloseTrigger />
          <Drawer.Header>
            <Drawer.Heading>ルール管理</Drawer.Heading>
          </Drawer.Header>
          <Drawer.Body>
            {opened && <RulesDrawerContent key={preset?.id ?? 'list'} rules={rules} preset={preset} />}
          </Drawer.Body>
        </Drawer.Dialog>
      </Drawer.Content>
    </Drawer.Backdrop>
  )
}

function RulesDrawerContent({
  rules,
  preset,
}: {
  rules: Doc<'rules'>[] | undefined
  preset?: RulePreset | null
}) {
  const [mode, setMode] = useState<'list' | 'form'>(preset ? 'form' : 'list')
  const [editingRule, setEditingRule] = useState<Doc<'rules'> | null>(null)
  const [formPreset, setFormPreset] = useState<RulePreset | null>(preset ?? null)
  const removeRule = useMutation(api.rules.remove)
  const { plan } = usePlan()
  const confirm = useConfirm()
  const atFreeLimit = plan === 'free' && (rules?.length ?? 0) >= FREE_RULE_LIMIT

  const handleAdd = (p?: RulePreset) => {
    setEditingRule(null)
    setFormPreset(p ?? null)
    setMode('form')
  }

  const handleEdit = (rule: Doc<'rules'>) => {
    setEditingRule(rule)
    setMode('form')
  }

  const doDelete = async (rule: Doc<'rules'>) => {
    try {
      await removeRule({ id: rule._id })
      notifyDeleted()
    } catch (err) {
      notifyError(err, '削除に失敗しました')
    }
  }

  const handleDelete = async (rule: Doc<'rules'>) => {
    const ok = await confirm({
      title: '削除の確認',
      description: `「${rule.name}」を削除しますか？確定済みの過去分は残ります。`,
      confirmLabel: '削除',
      isDestructive: true,
    })
    if (!ok) return
    await doDelete(rule)
  }

  if (mode === 'form') {
    return (
      <RuleForm
        rule={editingRule}
        preset={editingRule ? null : formPreset}
        onDone={() => setMode('list')}
        onCancel={() => setMode('list')}
      />
    )
  }

  return (
    <div className="flex flex-col gap-4">
      {rules === undefined ? (
        <div className="flex justify-center py-8">
          <Spinner />
        </div>
      ) : rules.length === 0 ? (
        <div className="flex flex-col gap-4 py-4">
          <p className="text-center text-muted">
            給与や毎月の引き落としをルールにすると、未来の残高が自動で予測されます。
          </p>
          <RulePresetButtons onSelect={handleAdd} />
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-3">
            {rules.map((rule) => (
              <Card key={rule._id}>
                <Card.Content className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="font-medium">{rule.name}</span>
                    <span className={`text-sm ${kindTone(rule.kind)}`}><KindYen kind={rule.kind} amount={rule.amount} /></span>
                    <span className="text-xs text-muted">
                      毎月{rule.dayOfMonth}日
                      {rule.endDate ? `（${rule.endDate}まで）` : ''}
                      {rule.closingDay !== undefined ? `・締め${rule.closingDay}日` : ''}
                    </span>
                    {(rule.changes ?? []).map((change) => (
                      <span key={change.fromMonth} className="text-xs text-muted">
                        {formatRuleChange(change)}
                      </span>
                    ))}
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <Button variant="tertiary" size="sm" onPress={() => handleEdit(rule)}>
                      編集
                    </Button>
                    <Button variant="tertiary" size="sm" onPress={() => handleDelete(rule)}>
                      削除
                    </Button>
                  </div>
                </Card.Content>
              </Card>
            ))}
          </div>
          <Button onPress={() => handleAdd()} isDisabled={atFreeLimit}>
            ＋ルールを追加
          </Button>
          {atFreeLimit && (
            <div className="flex flex-col gap-1.5">
              <p className="text-sm text-muted">
                Freeプランはルール{FREE_RULE_LIMIT}件まで。Proプランなら無制限です
              </p>
              <UpgradeButton size="sm" />
            </div>
          )}
        </>
      )}
    </div>
  )
}

function formatRuleChange(change: RuleDayChange): string {
  return `${formatMonthLabel(change.fromMonth)}から毎月${change.dayOfMonth}日${
    change.closingDay !== undefined ? `・締め${change.closingDay}日` : ''
  }`
}

function RuleForm({
  rule,
  preset,
  onDone,
  onCancel,
}: {
  rule: Doc<'rules'> | null
  /** rule が null のときだけ初期値として使う（編集時はルールの既存値を優先） */
  preset?: RulePreset | null
  onDone: () => void
  onCancel: () => void
}) {
  const createRule = useMutation(api.rules.create)
  const updateRule = useMutation(api.rules.update)
  const [submitting, setSubmitting] = useState(false)

  const [name, setName] = useState(rule?.name ?? preset?.name ?? '')
  const [kind, setKind] = useState<Kind>(rule?.kind ?? preset?.kind ?? 'expense')
  const [amount, setAmount] = useState<number | undefined>(rule?.amount)
  const [dayOfMonth, setDayOfMonth] = useState<number | undefined>(rule?.dayOfMonth ?? preset?.dayOfMonth ?? 1)
  const [endDate, setEndDate] = useState(rule?.endDate ?? '')
  const [closingDay, setClosingDay] = useState<number | undefined>(rule?.closingDay)
  const [changes, setChanges] = useState<RuleDayChange[]>(rule?.changes ?? [])

  const [errors, setErrors] = useState<{ name?: string; amount?: string; dayOfMonth?: string; closingDay?: string }>({})

  const handleNameChange = (v: string) => {
    setName(v)
    if (v.trim().length > 0) setErrors((prev) => (prev.name ? { ...prev, name: undefined } : prev))
  }

  const handleAmountChange = (v: number | undefined) => {
    setAmount(v)
    if (v !== undefined) setErrors((prev) => (prev.amount ? { ...prev, amount: undefined } : prev))
  }

  const handleDayOfMonthChange = (v: number) => {
    // react-aria の NumberField は空入力を onChange(NaN) で通知してくる。NaN のまま state に
    // 入れると NaN < 1 / NaN > 31 がどちらも false になり検証をすり抜けてしまうため、
    // closingDay と同様に undefined に変換して「未設定」を表す。
    const next = Number.isNaN(v) ? undefined : v
    setDayOfMonth(next)
    if (next !== undefined && next >= 1 && next <= 31) {
      setErrors((prev) => (prev.dayOfMonth ? { ...prev, dayOfMonth: undefined } : prev))
    }
  }

  const handleClosingDayChange = (v: number) => {
    const next = Number.isNaN(v) ? undefined : v
    setClosingDay(next)
    if (next === undefined || (next >= 1 && next <= 31)) {
      setErrors((prev) => (prev.closingDay ? { ...prev, closingDay: undefined } : prev))
    }
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const nextErrors: typeof errors = {}
    if (name.trim().length === 0) nextErrors.name = '名前を入力してください'
    if (amount === undefined) nextErrors.amount = '金額を入力してください'
    if (dayOfMonth === undefined || dayOfMonth < 1 || dayOfMonth > 31) {
      nextErrors.dayOfMonth = '日は1から31の間で入力してください'
    }
    if (closingDay !== undefined && (closingDay < 1 || closingDay > 31)) {
      nextErrors.closingDay = '締め日は1から31の間で入力してください'
    }
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0 || amount === undefined || dayOfMonth === undefined) return

    setSubmitting(true)
    try {
      const args = {
        name,
        kind,
        amount: Math.round(amount),
        dayOfMonth: Math.round(dayOfMonth),
        endDate: endDate.length > 0 ? endDate : undefined,
        closingDay: closingDay !== undefined ? Math.round(closingDay) : undefined,
        // 締め日を外したら、変更側の締め日も意味が無いので落とす
        changes: changes.map((c) =>
          closingDay !== undefined ? c : { fromMonth: c.fromMonth, dayOfMonth: c.dayOfMonth },
        ),
      }
      if (rule) {
        await updateRule({ id: rule._id, ...args })
      } else {
        await createRule(args)
      }
      notifySaved()
      onDone()
    } catch (err) {
      notifyError(err, '保存に失敗しました')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <TextField isInvalid={!!errors.name} isDisabled={submitting}>
        <Label>名前</Label>
        <Input placeholder="例: 給与" value={name} onChange={(e) => handleNameChange(e.target.value)} />
        {errors.name && <FieldError>{errors.name}</FieldError>}
      </TextField>

      <ToggleButtonGroup
        selectionMode="single"
        disallowEmptySelection
        selectedKeys={[kind]}
        onSelectionChange={(keys) => {
          const value = Array.from(keys)[0]
          if (value === 'income' || value === 'expense') setKind(value)
        }}
        isDisabled={submitting}
      >
        <ToggleButton id="expense">支出</ToggleButton>
        <ToggleButton id="income">
          <ToggleButtonGroup.Separator />
          収入
        </ToggleButton>
      </ToggleButtonGroup>

      <MoneyField
        label="金額"
        value={amount}
        onChange={handleAmountChange}
        error={errors.amount}
        isDisabled={submitting}
      />

      <NumberField
        isInvalid={!!errors.dayOfMonth}
        isDisabled={submitting}
        minValue={1}
        maxValue={31}
        // closingDay と同じく、空（未設定）は NaN で渡す。undefined を渡すと非制御モードに
        // 落ちて、一度クリアしたあと値を入れ直せなくなる。
        value={dayOfMonth ?? Number.NaN}
        onChange={handleDayOfMonthChange}
      >
        <Label>毎月◯日</Label>
        <NumberField.Group>
          <NumberField.DecrementButton />
          <NumberField.Input className="flex-1" />
          <NumberField.IncrementButton />
        </NumberField.Group>
        {errors.dayOfMonth && <FieldError>{errors.dayOfMonth}</FieldError>}
      </NumberField>

      <div className="flex items-end gap-2">
        <label className="flex flex-1 flex-col gap-1.5 text-sm">
          終了日（任意）
          <input
            type="date"
            disabled={submitting}
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="rounded-lg border border-border bg-surface px-3 py-2 text-sm"
          />
        </label>
        {endDate.length > 0 && (
          <Button variant="tertiary" onPress={() => setEndDate('')} isDisabled={submitting}>
            クリア
          </Button>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <div className="flex items-end gap-2">
          <NumberField
            className="flex-1"
            isInvalid={!!errors.closingDay}
            isDisabled={submitting}
            minValue={1}
            maxValue={31}
            // react-aria の NumberField は「空」を NaN で表現する。undefined を渡すと
            // 非制御モードに落ちてクリアが効かず、空入力の確定は onChange(NaN) で飛んでくる。
            // NaN <-> undefined を境界で変換し、常に制御下のまま「未設定」を扱えるようにする。
            value={closingDay ?? Number.NaN}
            onChange={handleClosingDayChange}
          >
            <Label>締め日（任意）</Label>
            <NumberField.Group>
              <NumberField.DecrementButton />
              <NumberField.Input className="flex-1" />
              <NumberField.IncrementButton />
            </NumberField.Group>
            {errors.closingDay && <FieldError>{errors.closingDay}</FieldError>}
          </NumberField>
          {closingDay !== undefined && (
            <Button
              variant="tertiary"
              onPress={() => {
                setClosingDay(undefined)
                setErrors((prev) => (prev.closingDay ? { ...prev, closingDay: undefined } : prev))
              }}
              isDisabled={submitting}
            >
              クリア
            </Button>
          )}
        </div>
        <p className="text-xs text-muted">
          クレカ等で設定すると、一覧の項目名に利用期間（例: 8/19-9/18）が表示されます
        </p>
      </div>

      {rule && (
        <RuleChangesField
          changes={changes}
          onChange={setChanges}
          hasClosingDay={closingDay !== undefined}
          isDisabled={submitting}
        />
      )}

      <div className="mt-2 flex justify-between">
        <Button variant="tertiary" onPress={onCancel} isDisabled={submitting}>
          キャンセル
        </Button>
        <Button type="submit" isPending={submitting} isDisabled={submitting}>
          {submitting && <Spinner color="current" size="sm" />}
          保存
        </Button>
      </div>
    </form>
  )
}

/** 「◯月から変更」: 既存の変更の一覧と削除、開始月と新しい日の追加。保存はフォームの「保存」でまとめて行う。 */
function RuleChangesField({
  changes,
  onChange,
  hasClosingDay,
  isDisabled,
}: {
  changes: RuleDayChange[]
  onChange: (changes: RuleDayChange[]) => void
  hasClosingDay: boolean
  isDisabled: boolean
}) {
  const [fromMonth, setFromMonth] = useState(() => addMonths(monthOf(todayJST()), 1))
  const [day, setDay] = useState<number | undefined>(undefined)
  const [closing, setClosing] = useState<number | undefined>(undefined)
  const [error, setError] = useState<string | undefined>(undefined)

  const isDay = (n: number | undefined): n is number => n !== undefined && Number.isInteger(n) && n >= 1 && n <= 31

  const handleAdd = () => {
    if (!/^\d{4}-\d{2}$/.test(fromMonth)) return setError('開始月を選んでください')
    if (!isDay(day)) return setError('日は1から31の整数で入力してください')
    if (hasClosingDay && closing !== undefined && !isDay(closing)) {
      return setError('締め日は1から31の整数で入力してください')
    }
    onChange(
      upsertRuleChange(changes, {
        fromMonth,
        dayOfMonth: day,
        ...(hasClosingDay && closing !== undefined ? { closingDay: closing } : {}),
      }),
    )
    setDay(undefined)
    setClosing(undefined)
    setError(undefined)
  }

  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm">◯月から変更（任意）</span>
      {changes.map((change) => (
        <div key={change.fromMonth} className="flex items-center justify-between gap-2 text-sm">
          <span>{formatRuleChange(change)}</span>
          <Button
            variant="tertiary"
            size="sm"
            isDisabled={isDisabled}
            onPress={() => onChange(changes.filter((c) => c.fromMonth !== change.fromMonth))}
          >
            削除
          </Button>
        </div>
      ))}
      <div className="flex items-end gap-2">
        <label className="flex flex-1 flex-col gap-1.5 text-sm">
          開始月
          <input
            type="month"
            disabled={isDisabled}
            value={fromMonth}
            onChange={(e) => setFromMonth(e.target.value)}
            className="rounded-lg border border-border bg-surface px-3 py-2 text-sm"
          />
        </label>
        <NumberField
          className="w-20"
          isDisabled={isDisabled}
          minValue={1}
          maxValue={31}
          value={day ?? Number.NaN}
          onChange={(v) => setDay(Number.isNaN(v) ? undefined : v)}
        >
          <Label>日</Label>
          <NumberField.Group>
            <NumberField.Input className="flex-1" />
          </NumberField.Group>
        </NumberField>
        {hasClosingDay && (
          <NumberField
            className="w-20"
            isDisabled={isDisabled}
            minValue={1}
            maxValue={31}
            value={closing ?? Number.NaN}
            onChange={(v) => setClosing(Number.isNaN(v) ? undefined : v)}
          >
            <Label>締め日</Label>
            <NumberField.Group>
              <NumberField.Input className="flex-1" />
            </NumberField.Group>
          </NumberField>
        )}
        <Button variant="secondary" onPress={handleAdd} isDisabled={isDisabled}>
          追加
        </Button>
      </div>
      {error ? (
        <p className="text-xs text-danger">{error}</p>
      ) : (
        <p className="text-xs text-muted">
          例: 2月から26日に変わる引き落とし。{hasClosingDay ? '締め日は空なら今の締め日のまま。' : ''}保存で反映されます
        </p>
      )}
    </div>
  )
}
