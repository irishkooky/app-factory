import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { Button, Drawer, Spinner } from '@heroui/react'
import { IconMenu2, IconPlus } from '@tabler/icons-react'
import { Authenticated, AuthLoading, Unauthenticated, useMutation, useQuery } from 'convex/react'
import { SignInButton, UserButton } from '@clerk/clerk-react'
import { api } from '../../convex/_generated/api'
import type { Doc } from '../../convex/_generated/dataModel'
import { addMonthsToDateClamped, formatDateShort, todayJST } from '../lib/date'
import { buildForecast, type ForecastRow } from '../lib/forecast'
import { currentPosition, lowestBalanceAhead } from '../lib/forecastList'
import { buildHistoryRows, type HistoryRow } from '../lib/history'
import { buildBalanceSeries } from '../lib/chart'
import { formatYen } from '../lib/money'
import { notifyError, notifyQueue, notifySaved } from '../lib/notify'
import { OnboardingView } from '../components/OnboardingView'
import { ForecastList } from '../components/ForecastList'
import { TransactionDrawer } from '../components/TransactionDrawer'
import { HistoryEditDrawer } from '../components/HistoryEditDrawer'
import type { ReparentCandidate } from '../components/ReparentTargetPicker'
import {
  buildForecastReparentCandidates,
  buildHistoryReparentCandidates,
} from '../lib/reparentCandidates'
import { ReconcileDrawer } from '../components/ReconcileDrawer'
import { RulesDrawer } from '../components/RulesDrawer'
import { MonthlySummaryDrawer } from '../components/MonthlySummaryDrawer'
import { PastMonthsDrawer } from '../components/PastMonthsDrawer'
import { ForecastCheckDrawer } from '../components/ForecastCheckDrawer'
import { BalanceChart } from '../components/BalanceChart'
import { MenuDrawer } from '../components/MenuDrawer'
import { PdfImportDrawer } from '../components/PdfImportDrawer'
import { MoneyField } from '../components/MoneyField'
import { GettingStartedCard } from '../components/GettingStartedCard'
import type { RulePreset } from '../lib/rulePresets'
import { PlanBadge, ProGate } from '../components/BillingControls'

export const Route = createFileRoute('/')({
  component: HomeComponent,
})

// Stripe Checkoutから戻ったときの案内。?billing=success/cancel を読み取り、
// successなら通知を出して、いずれの場合もクエリはURLから取り除く（SSR時はwindowに触れない）。
function useBillingReturnNotice() {
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const billing = params.get('billing')
    if (billing === null) return

    if (billing === 'success') {
      notifyQueue.add({
        title: '決済を受け付けました',
        description: 'プランへの反映まで数秒かかることがあります。',
        variant: 'success',
      }, { timeout: 8000 })
    }
    params.delete('billing')
    const query = params.toString()
    const newUrl = `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`
    window.history.replaceState(null, '', newUrl)
  }, [])
}

function HomeComponent() {
  useBillingReturnNotice()

  return (
    // 予測画面だけPCで2カラムに広げる。ログイン前・初期設定はスマホ幅の1列のまま
    <div className="mx-auto max-w-sm px-4 py-4 lg:max-w-6xl lg:px-8 lg:py-6">
      <div className="flex flex-col gap-6">
        <AuthLoading>
          <div className="flex justify-center py-8">
            <Spinner />
          </div>
        </AuthLoading>

        <Unauthenticated>
          <UnauthenticatedView />
        </Unauthenticated>

        <Authenticated>
          <AuthenticatedView />
        </Authenticated>
      </div>
    </div>
  )
}

function UnauthenticatedView() {
  return (
    <div className="mx-auto flex w-full max-w-sm flex-col gap-6">
      <h1 className="text-3xl font-bold">残高予測</h1>
      <p className="text-muted">基準残高と毎月の予定から、これから12ヶ月の残高推移を予測します。</p>
      <SignInButton mode="modal">
        <Button size="lg">Googleでログイン</Button>
      </SignInButton>
    </div>
  )
}

function AuthenticatedView() {
  const settings = useQuery(api.settings.get)

  if (settings === undefined) {
    return (
      <div className="flex justify-center py-8">
        <Spinner />
      </div>
    )
  }

  if (settings === null) {
    return (
      <div className="mx-auto w-full max-w-sm">
        <OnboardingView />
      </div>
    )
  }

  return <ForecastView settings={settings} />
}

function ForecastView({ settings }: { settings: Doc<'settings'> }) {
  const today = todayJST()
  const horizonEnd = addMonthsToDateClamped(today, 12)

  const transactions = useQuery(api.transactions.listAfter, { after: settings.anchorDate })
  const rules = useQuery(api.rules.list)
  const historyTxs = useQuery(api.transactions.listHistory)

  const [txDrawerOpen, setTxDrawerOpen] = useState(false)
  const [txDrawerTarget, setTxDrawerTarget] = useState<ForecastRow | null>(null)
  const [historyDrawerOpen, setHistoryDrawerOpen] = useState(false)
  const [historyDrawerTarget, setHistoryDrawerTarget] = useState<HistoryRow | null>(null)
  const [reconcileOpen, setReconcileOpen] = useState(false)
  const [rulesOpen, setRulesOpen] = useState(false)
  const [rulesPreset, setRulesPreset] = useState<RulePreset | null>(null)
  const [thresholdOpen, setThresholdOpen] = useState(false)
  const [monthlySummaryOpen, setMonthlySummaryOpen] = useState(false)
  const [pastMonthsOpen, setPastMonthsOpen] = useState(false)
  const [forecastCheckOpen, setForecastCheckOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [pdfImportOpen, setPdfImportOpen] = useState(false)

  const existingImportKeys = useMemo(() => {
    const keys = new Set<string>()
    for (const tx of transactions ?? []) {
      if (tx.importKey !== undefined) keys.add(tx.importKey)
    }
    for (const tx of historyTxs ?? []) {
      if (tx.importKey !== undefined) keys.add(tx.importKey)
    }
    return keys
  }, [transactions, historyTxs])

  const forecast = useMemo(() => {
    if (transactions === undefined || rules === undefined || historyTxs === undefined) return undefined
    return buildForecast({
      anchorDate: settings.anchorDate,
      anchorBalance: settings.anchorBalance,
      threshold: settings.threshold,
      rules,
      transactions,
      historyTransactions: historyTxs,
      horizonEnd,
    })
  }, [transactions, rules, historyTxs, settings.anchorDate, settings.anchorBalance, settings.threshold, horizonEnd])

  const historyRows = useMemo(() => {
    if (historyTxs === undefined) return undefined
    return buildHistoryRows({ anchorBalance: settings.anchorBalance, txs: historyTxs })
  }, [historyTxs, settings.anchorBalance])

  // 内訳移動先: 単発 / 定期・未確定（仮想行）/ 定期・確定済み。kind はフォーム側で絞る。
  const forecastReparentCandidates = useMemo((): ReparentCandidate[] => {
    if (transactions === undefined || forecast === undefined || rules === undefined) return []
    return buildForecastReparentCandidates({
      transactions,
      forecast,
      rules,
      anchorDate: settings.anchorDate,
      horizonEnd,
    })
  }, [transactions, forecast, rules, settings.anchorDate, horizonEnd])

  const historyReparentCandidates = useMemo((): ReparentCandidate[] => {
    if (historyTxs === undefined) return []
    return buildHistoryReparentCandidates(historyTxs)
  }, [historyTxs])

  const balancePoints = useMemo(() => {
    if (forecast === undefined) return undefined
    return buildBalanceSeries({
      anchorDate: settings.anchorDate,
      anchorBalance: settings.anchorBalance,
      rows: forecast,
      today,
      horizonEnd,
    })
  }, [forecast, settings.anchorDate, settings.anchorBalance, today, horizonEnd])

  if (forecast === undefined || balancePoints === undefined || historyRows === undefined) {
    return (
      <div className="flex justify-center py-8">
        <Spinner />
      </div>
    )
  }

  // 現在残高: today時点のbalance。無ければ anchorBalance。
  const position = currentPosition({
    rows: forecast,
    today,
    anchorDate: settings.anchorDate,
    anchorBalance: settings.anchorBalance,
  })
  const currentBalance = position.balance
  const lowest = lowestBalanceAhead(forecast, today, currentBalance)

  // Drawerを開いたまま上乗せの追加・削除等で予測が更新されても、
  // 内訳・合計の表示が追従するよう、対象行のライブ版を引き直して渡す
  const liveDrawerTarget = txDrawerTarget
    ? (forecast.find((row) => row.key === txDrawerTarget.key) ?? txDrawerTarget)
    : null
  const liveHistoryDrawerTarget = historyDrawerTarget
    ? (historyRows.find((row) => row.txId === historyDrawerTarget.txId) ?? historyDrawerTarget)
    : null

  // 「残高を合わせる」対象: 基準日より後・今日以下の予定・確定・手入力行（=まだ実績化されていない過去分）
  const pendingRows = forecast.filter((row) => settings.anchorDate < row.date && row.date <= today)

  const openNewTransaction = () => {
    setTxDrawerTarget(null)
    setTxDrawerOpen(true)
  }

  // 横幅に余裕がある xl 以上ではメニューの項目をヘッダーに並べる（それ未満は従来どおりメニューのドロワー）。
  // 項目と順序は MenuDrawer と揃える
  const headerActions = [
    { label: '残高を合わせる', onPress: () => setReconcileOpen(true) },
    { label: 'ルール管理', onPress: () => { setRulesPreset(null); setRulesOpen(true) } },
    { label: 'PDFから取り込む', onPress: () => setPdfImportOpen(true) },
    { label: 'しきい値', onPress: () => setThresholdOpen(true) },
    { label: '過去の月', onPress: () => setPastMonthsOpen(true) },
    { label: '月次サマリー', onPress: () => setMonthlySummaryOpen(true) },
    { label: '予測の答え合わせ', onPress: () => setForecastCheckOpen(true) },
  ]

  // lg 以上でだけ付くカードの枠。スマホでは枠なしの従来の見た目を保つ
  const pcCard = 'lg:rounded-2xl lg:border lg:border-border lg:bg-surface lg:p-6'

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-4">
        <h4 className="text-lg font-semibold lg:text-xl">残高予測</h4>
        <nav aria-label="操作" className="mr-auto ml-2 hidden flex-wrap gap-0.5 xl:flex">
          {headerActions.map((action) => (
            <Button key={action.label} variant="ghost" size="sm" onPress={action.onPress}>
              {action.label}
            </Button>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <Button className="hidden lg:inline-flex" onPress={openNewTransaction}>
            <IconPlus size={18} stroke={2.5} />
            取引を追加
          </Button>
          <PlanBadge />
          <UserButton />
          <Button
            isIconOnly
            variant="tertiary"
            aria-label="メニュー"
            className="xl:hidden"
            onPress={() => setMenuOpen(true)}
          >
            <IconMenu2 size={20} />
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[340px_minmax(0,1fr)] lg:items-start">
        <div className="flex flex-col gap-6 lg:sticky lg:top-6 lg:gap-4">
          <div className={`flex flex-col gap-1 ${pcCard}`}>
            <span className="text-sm text-muted">今日 {formatDateShort(today)} 時点の残高</span>
            <span className={`text-4xl font-bold tabular-nums ${currentBalance < 0 ? 'text-red-600' : ''}`}>
              {formatYen(currentBalance)}
            </span>
            <span className={`text-sm tabular-nums ${lowest.balance < settings.threshold ? 'text-warning' : 'text-muted'}`}>
              今後12ヶ月の最低残高 {formatYen(lowest.balance)}（{formatDateShort(lowest.date)}）
            </span>
            <span className="hidden text-sm text-muted tabular-nums lg:inline">
              しきい値 {formatYen(settings.threshold)}
            </span>
            <Button variant="secondary" className="mt-4 hidden w-full lg:inline-flex" onPress={() => setReconcileOpen(true)}>
              残高を合わせる
            </Button>
          </div>

          {(rules ?? []).length === 0 && (
            <GettingStartedCard
              onSelectPreset={(p) => {
                setRulesPreset(p)
                setRulesOpen(true)
              }}
            />
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-6 lg:gap-4">
          <div className={pcCard}>
            <h2 className="mb-3 hidden text-sm font-semibold lg:block">残高推移（月ごとの最低残高）</h2>
            <ProGate title="残高推移グラフ" description="グラフ表示はProプラン限定です">
              <BalanceChart points={balancePoints} threshold={settings.threshold} today={today} />
            </ProGate>
          </div>

          <div className={pcCard}>
            <h2 className="mb-1 hidden text-sm font-semibold lg:block">予定と残高</h2>
            <ForecastList
              rows={forecast}
              today={today}
              anchorDate={settings.anchorDate}
              anchorBalance={settings.anchorBalance}
              onRowClick={(row) => {
                setTxDrawerTarget(row)
                setTxDrawerOpen(true)
              }}
              onTodayClick={() => setReconcileOpen(true)}
            />
          </div>
        </div>
      </div>

      <Button
        isIconOnly
        size="lg"
        aria-label="取引を追加"
        className="fixed right-6 bottom-6 rounded-full shadow-lg lg:hidden"
        onPress={openNewTransaction}
      >
        <IconPlus size={28} stroke={2.5} />
      </Button>

      <TransactionDrawer
        opened={txDrawerOpen}
        onClose={() => setTxDrawerOpen(false)}
        anchorDate={settings.anchorDate}
        today={today}
        target={liveDrawerTarget}
        reparentCandidates={forecastReparentCandidates}
      />

      <HistoryEditDrawer
        opened={historyDrawerOpen}
        onClose={() => setHistoryDrawerOpen(false)}
        anchorDate={settings.anchorDate}
        target={liveHistoryDrawerTarget}
        reparentCandidates={historyReparentCandidates}
      />

      <ReconcileDrawer
        opened={reconcileOpen}
        onClose={() => setReconcileOpen(false)}
        currentBalance={currentBalance}
        anchorDate={settings.anchorDate}
        anchorBalance={settings.anchorBalance}
        pendingRows={pendingRows}
      />

      <RulesDrawer
        opened={rulesOpen}
        onClose={() => { setRulesOpen(false); setRulesPreset(null) }}
        rules={rules}
        preset={rulesPreset}
      />

      <MonthlySummaryDrawer
        opened={monthlySummaryOpen}
        onClose={() => setMonthlySummaryOpen(false)}
        rows={forecast}
        historyRows={historyRows}
        anchorDate={settings.anchorDate}
        threshold={settings.threshold}
      />

      <PastMonthsDrawer
        opened={pastMonthsOpen}
        onClose={() => setPastMonthsOpen(false)}
        historyRows={historyRows}
        today={today}
        onHistoryRowClick={(row) => {
          setPastMonthsOpen(false)
          setHistoryDrawerTarget(row)
          setHistoryDrawerOpen(true)
        }}
      />

      <ForecastCheckDrawer
        opened={forecastCheckOpen}
        onClose={() => setForecastCheckOpen(false)}
        today={today}
      />

      <ThresholdDrawer
        opened={thresholdOpen}
        onClose={() => setThresholdOpen(false)}
        currentThreshold={settings.threshold}
      />

      <MenuDrawer
        opened={menuOpen}
        onClose={() => setMenuOpen(false)}
        onReconcile={() => { setMenuOpen(false); setReconcileOpen(true) }}
        onRules={() => { setMenuOpen(false); setRulesPreset(null); setRulesOpen(true) }}
        onThreshold={() => { setMenuOpen(false); setThresholdOpen(true) }}
        onPastMonths={() => { setMenuOpen(false); setPastMonthsOpen(true) }}
        onMonthlySummary={() => { setMenuOpen(false); setMonthlySummaryOpen(true) }}
        onForecastCheck={() => { setMenuOpen(false); setForecastCheckOpen(true) }}
        onPdfImport={() => { setMenuOpen(false); setPdfImportOpen(true) }}
      />

      <PdfImportDrawer
        opened={pdfImportOpen}
        onClose={() => setPdfImportOpen(false)}
        anchorDate={settings.anchorDate}
        existingImportKeys={existingImportKeys}
      />
    </div>
  )
}

function ThresholdDrawer({
  opened,
  onClose,
  currentThreshold,
}: {
  opened: boolean
  onClose: () => void
  currentThreshold: number
}) {
  return (
    <Drawer.Backdrop isOpen={opened} onOpenChange={(open) => { if (!open) onClose() }}>
      <Drawer.Content placement="bottom">
        <Drawer.Dialog>
          <Drawer.CloseTrigger />
          <Drawer.Header>
            <Drawer.Heading>しきい値</Drawer.Heading>
          </Drawer.Header>
          <Drawer.Body>
            {opened && <ThresholdForm currentThreshold={currentThreshold} onClose={onClose} />}
          </Drawer.Body>
        </Drawer.Dialog>
      </Drawer.Content>
    </Drawer.Backdrop>
  )
}

function ThresholdForm({
  currentThreshold,
  onClose,
}: {
  currentThreshold: number
  onClose: () => void
}) {
  const setThreshold = useMutation(api.settings.setThreshold)
  const [submitting, setSubmitting] = useState(false)
  const [threshold, setThresholdValue] = useState<number | undefined>(currentThreshold)
  const [error, setError] = useState<string | null>(null)

  const handleThresholdChange = (v: number | undefined) => {
    setThresholdValue(v)
    if (v !== undefined) setError(null)
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (threshold === undefined) {
      setError('しきい値を入力してください')
      return
    }
    setError(null)
    setSubmitting(true)
    try {
      await setThreshold({ threshold: Math.round(threshold) })
      notifySaved()
      onClose()
    } catch (err) {
      notifyError(err, 'しきい値の更新に失敗しました')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <p className="text-sm text-muted">残高がこの金額を下回る行を強調表示します。</p>

      <MoneyField
        label="しきい値"
        value={threshold}
        onChange={handleThresholdChange}
        error={error ?? undefined}
        isDisabled={submitting}
      />

      <Button type="submit" isPending={submitting} isDisabled={submitting}>
        {submitting && <Spinner color="current" size="sm" />}
        保存
      </Button>
    </form>
  )
}
