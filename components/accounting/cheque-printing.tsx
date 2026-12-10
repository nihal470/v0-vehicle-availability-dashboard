'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import useSWR from 'swr'
import { AlertCircle, Check, ChevronDown, Loader2, Printer, Save, ShieldCheck, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { AccountingNav } from '@/components/accounting/accounting-nav'
import { ChequePreview } from '@/components/accounting/cheque-preview'
import {
  CHEQUE_PROFILE_KEY,
  DEFAULT_CHEQUE_SETTINGS,
  formatOmr,
  mergeChequeSettings,
  type ChequePrintSettings,
  type ChequeFieldKey,
} from '@/lib/cheques'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

interface ChequeVoucher {
  id: string
  voucher_no: string
  cheque_no: string
  cheque_date: string
  payee_name: string
  amount: number
  remarks: string | null
  status: 'draft' | 'printed' | 'cancelled'
  created_at: string
}

interface PrintHistory {
  voucher_id: string
  action: 'printed' | 'reprinted' | 'cancelled'
  printed_at: string
}

interface WorkspaceData {
  userId: string
  vouchers: ChequeVoucher[]
  history: PrintHistory[]
  savedSettings: ChequePrintSettings | null
}

const SWR_KEY = 'bank-muscat-cheque-workspace'
const FIELD_NAMES: Record<ChequeFieldKey, string> = {
  date: 'Cheque date',
  payee: 'Payee name',
  words: 'Amount in words',
  figures: 'Amount in figures',
}

function localDate() {
  const date = new Date()
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset())
  return date.toISOString().slice(0, 10)
}

async function loadWorkspace(): Promise<WorkspaceData> {
  const supabase = createClient()
  const { data: authData, error: authError } = await supabase.auth.getUser()
  if (authError) throw authError
  if (!authData.user) throw new Error('Sign in to access cheque vouchers.')

  const [vouchersResult, historyResult, profileResult] = await Promise.all([
    supabase
      .from('cheque_vouchers')
      .select('id, voucher_no, cheque_no, cheque_date, payee_name, amount, remarks, status, created_at')
      .order('created_at', { ascending: false })
      .limit(50),
    supabase.from('cheque_print_history').select('voucher_id, action, printed_at').order('printed_at', { ascending: false }),
    supabase
      .from('cheque_print_profiles')
      .select('settings')
      .eq('profile_key', CHEQUE_PROFILE_KEY)
      .eq('updated_by', authData.user.id)
      .maybeSingle(),
  ])

  if (vouchersResult.error) throw vouchersResult.error
  if (historyResult.error) throw historyResult.error
  if (profileResult.error) throw profileResult.error

  return {
    userId: authData.user.id,
    vouchers: (vouchersResult.data ?? []) as ChequeVoucher[],
    history: (historyResult.data ?? []) as PrintHistory[],
    savedSettings: profileResult.data?.settings ? mergeChequeSettings(profileResult.data.settings) : null,
  }
}

function statusBadge(status: ChequeVoucher['status']) {
  if (status === 'printed') return <Badge variant="secondary">Printed</Badge>
  if (status === 'cancelled') return <Badge variant="destructive">Cancelled</Badge>
  return <Badge variant="secondary">Draft</Badge>
}

export function ChequePrinting() {
  const { data, error, isLoading, mutate } = useSWR<WorkspaceData>(SWR_KEY, loadWorkspace)
  const [settings, setSettings] = useState<ChequePrintSettings>(DEFAULT_CHEQUE_SETTINGS)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [chequeNo, setChequeNo] = useState('')
  const [chequeDate, setChequeDate] = useState(localDate)
  const [payeeName, setPayeeName] = useState('')
  const [amount, setAmount] = useState('')
  const [remarks, setRemarks] = useState('')
  const [message, setMessage] = useState('')
  const [failure, setFailure] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (data?.savedSettings) setSettings(data.savedSettings)
  }, [data?.savedSettings])

  const selectedVoucher = data?.vouchers.find((voucher) => voucher.id === selectedId) ?? null
  const previewData = selectedVoucher
    ? {
        chequeNo: selectedVoucher.cheque_no,
        chequeDate: selectedVoucher.cheque_date,
        payeeName: selectedVoucher.payee_name,
        amount: Number(selectedVoucher.amount),
      }
    : {
        chequeNo,
        chequeDate,
        payeeName,
        amount: Number(amount) || 0,
      }
  const historyCount = useMemo(() => {
    const counts = new Map<string, number>()
    for (const event of data?.history ?? []) counts.set(event.voucher_id, (counts.get(event.voucher_id) ?? 0) + 1)
    return counts
  }, [data?.history])

  function updateSetting<K extends keyof ChequePrintSettings>(key: K, value: ChequePrintSettings[K]) {
    setSettings((current) => ({ ...current, [key]: value }))
  }

  function updatePosition(field: ChequeFieldKey, axis: 'x' | 'y', value: string) {
    const parsed = Number(value)
    setSettings((current) => ({
      ...current,
      fields: {
        ...current.fields,
        [field]: { ...current.fields[field], [axis]: Number.isFinite(parsed) ? parsed : 0 },
      },
    }))
  }

  async function saveSettings() {
    if (!data?.userId) return
    setBusy(true)
    setMessage('')
    setFailure('')
    const supabase = createClient()
    const { error: saveError } = await supabase.from('cheque_print_profiles').upsert(
      { profile_key: CHEQUE_PROFILE_KEY, settings, updated_by: data.userId },
      { onConflict: 'profile_key,updated_by' },
    )
    setBusy(false)
    if (saveError) {
      setFailure(saveError.message)
      return
    }
    setMessage('Cheque layout and printer profile saved.')
    await mutate()
  }

  async function createVoucher(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setMessage('')
    setFailure('')
    const parsedAmount = Number(amount)
    const amountHasValidScale = /^\d+(?:\.\d{1,3})?$/.test(amount)
    if (
      !chequeNo.trim() || chequeNo.trim().length > 40 ||
      !payeeName.trim() || payeeName.trim().length > 160 ||
      !chequeDate ||
      !Number.isFinite(parsedAmount) || parsedAmount <= 0 || parsedAmount > 999999999.999 || !amountHasValidScale ||
      remarks.length > 500
    ) {
      setFailure('Check the cheque number, date, payee, amount (up to three decimals), and description lengths.')
      return
    }
    if (!data?.userId) {
      setFailure('Sign in before creating a cheque voucher.')
      return
    }

    setBusy(true)
    const supabase = createClient()
    const { data: savedRows, error: saveError } = await supabase.rpc('create_cheque_voucher', {
      p_cheque_no: chequeNo.trim(),
      p_cheque_date: chequeDate,
      p_payee_name: payeeName.trim(),
      p_amount: parsedAmount,
      p_remarks: remarks.trim() || null,
    })
    setBusy(false)
    if (saveError) {
      setFailure(saveError.code === '23505' ? 'That cheque number is already in use.' : saveError.message)
      return
    }
    const savedVoucher = savedRows?.[0]
    if (!savedVoucher) {
      setFailure('The voucher could not be saved. Please try again.')
      return
    }
    setSelectedId(savedVoucher.id)
    setMessage('Outgoing payment voucher saved. It has not changed receipt or ledger entries.')
    await mutate()
  }

  async function printVoucher(voucher: ChequeVoucher) {
    setBusy(true)
    setMessage('')
    setFailure('')
    const supabase = createClient()
    const { error: printError } = await supabase.rpc('record_cheque_print', { p_voucher_id: voucher.id })
    setBusy(false)
    if (printError) {
      setFailure(printError.message)
      return
    }
    setSelectedId(voucher.id)
    await mutate()
    window.print()
  }

  async function cancelVoucher(voucher: ChequeVoucher) {
    if (!window.confirm(`Cancel voucher ${voucher.voucher_no}? This will not delete it or release its cheque number.`)) return
    setBusy(true)
    setMessage('')
    setFailure('')
    const supabase = createClient()
    const { error: cancelError } = await supabase.rpc('cancel_cheque_voucher', { p_voucher_id: voucher.id })
    setBusy(false)
    if (cancelError) {
      setFailure(cancelError.message)
      return
    }
    setMessage(`Voucher ${voucher.voucher_no} was cancelled and recorded in history.`)
    await mutate()
  }

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background">
        <AccountingNav />
        <div className="flex items-center justify-center py-28 text-muted-foreground"><Loader2 className="mr-2 h-5 w-5 animate-spin" />Loading cheque workspace</div>
      </div>
    )
  }

  if (error) {
    const requiresSignIn = error.message.includes('Sign in')
    return (
      <div className="min-h-screen bg-background">
        <AccountingNav />
        <main className="mx-auto max-w-4xl p-6">
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>{requiresSignIn ? 'Sign in required' : 'Cheque workspace unavailable'}</AlertTitle>
            <AlertDescription>
              {requiresSignIn ? <Link className="underline" href="/auth/login">Sign in to continue</Link> : error.message}
            </AlertDescription>
          </Alert>
        </main>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-background">
      <AccountingNav />
      <main className="mx-auto max-w-[1400px] space-y-6 p-4 md:p-6 print:p-0">
        <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-sm font-medium uppercase tracking-[0.14em] text-muted-foreground">Accounting · Disbursements</p>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight text-foreground">Cheque printing</h1>
            <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted-foreground">Issue outgoing payment vouchers, tune the Bank Muscat cheque layout, and keep a print and cancellation trail.</p>
          </div>
          <div className="flex items-center gap-2 rounded-lg border border-border bg-muted px-3 py-2 text-xs font-medium text-foreground">
            <ShieldCheck className="h-4 w-4" /> Separate from customer receipts
          </div>
        </div>

        <Alert className="border-border bg-muted text-foreground">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>First print: calibrate on plain paper</AlertTitle>
          <AlertDescription className="leading-relaxed">
            The attached cheque is a scanned reference and does not provide reliable physical measurements here. The on-screen starting size and positions are unverified. Adjust them with the controls below, print a test on plain paper, and compare it against your cheque stock before loading original cheques. In the print dialog choose <strong>Other Printer</strong>, <strong>Manual Feed</strong>, and <strong>100% / Actual size</strong>.
          </AlertDescription>
        </Alert>

        {message && <Alert className="border-border bg-muted text-foreground"><Check className="h-4 w-4" /><AlertDescription>{message}</AlertDescription></Alert>}
        {failure && <Alert variant="destructive"><AlertCircle className="h-4 w-4" /><AlertDescription>{failure}</AlertDescription></Alert>}

        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(420px,0.95fr)]">
          <Card className="border-border shadow-sm">
            <CardHeader>
              <CardTitle className="text-xl">New outgoing voucher</CardTitle>
              <CardDescription>Voucher numbers are generated automatically; cheque numbers are unique and cannot be reused after cancellation.</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={createVoucher} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="cheque-number">Cheque number</Label>
                    <Input id="cheque-number" value={chequeNo} onChange={(event) => setChequeNo(event.target.value)} maxLength={40} autoComplete="off" required />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="cheque-date">Cheque date</Label>
                    <Input id="cheque-date" type="date" value={chequeDate} onChange={(event) => setChequeDate(event.target.value)} required />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="payee-name">Pay to the order of</Label>
                  <Input id="payee-name" value={payeeName} onChange={(event) => setPayeeName(event.target.value)} maxLength={160} autoComplete="off" required />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="cheque-amount">Amount (OMR)</Label>
                    <Input id="cheque-amount" type="number" inputMode="decimal" min="0.001" max="999999999.999" step="0.001" value={amount} onChange={(event) => setAmount(event.target.value)} required />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="voucher-remarks">Description / reference</Label>
                    <Input id="voucher-remarks" value={remarks} onChange={(event) => setRemarks(event.target.value)} maxLength={500} />
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                  <p className="text-sm text-muted-foreground">Preview amount: <span className="font-semibold text-foreground">{formatOmr(Number(amount) || 0)}</span></p>
                  <Button type="submit" disabled={busy} className="gap-2">
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                    Save voucher
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          <Card className="overflow-hidden border-border shadow-sm">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-xl">Live cheque preview</CardTitle>
                  <CardDescription className="mt-1">Only cheque fields are sent to print.</CardDescription>
                </div>
                {selectedVoucher && statusBadge(selectedVoucher.status)}
              </div>
            </CardHeader>
            <CardContent className="space-y-4 overflow-x-auto">
              <div className="flex min-h-64 items-center justify-center rounded-lg bg-muted p-4">
                <ChequePreview data={previewData} settings={settings} />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs leading-relaxed text-muted-foreground">{settings.printerSelection} · {settings.paperFeed} · 100% scale</div>
                <Button type="button" variant="outline" className="gap-2" disabled={!selectedVoucher || selectedVoucher.status === 'cancelled' || busy} onClick={() => selectedVoucher && printVoucher(selectedVoucher)}>
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Printer className="h-4 w-4" />}
                  {selectedVoucher?.status === 'printed' ? 'Reprint cheque' : 'Print cheque'}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>

        <details className="group rounded-xl border border-border bg-white shadow-sm">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 font-semibold text-foreground">
            <span>Cheque layout and printer setup</span>
            <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" />
          </summary>
          <div className="grid gap-6 border-t border-border p-5 xl:grid-cols-[1fr_1fr]">
            <div className="space-y-5">
              <div>
                <h2 className="font-semibold text-foreground">Stock dimensions and print settings</h2>
                <p className="mt-1 text-sm text-muted-foreground">Measurements are millimetres from the upper-left corner of the loaded cheque.</p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <NumberSetting label="Stock width (mm)" value={settings.widthMm} min={50} max={320} step={0.1} onChange={(value) => updateSetting('widthMm', value)} />
                <NumberSetting label="Stock height (mm)" value={settings.heightMm} min={30} max={220} step={0.1} onChange={(value) => updateSetting('heightMm', value)} />
                <NumberSetting label="Top margin (mm)" value={settings.topMarginMm} min={0} max={100} step={0.1} onChange={(value) => updateSetting('topMarginMm', value)} />
                <NumberSetting label="Left margin (mm)" value={settings.leftMarginMm} min={0} max={100} step={0.1} onChange={(value) => updateSetting('leftMarginMm', value)} />
                <div className="space-y-2">
                  <Label htmlFor="printer-selection">Printer preference</Label>
                  <select id="printer-selection" className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={settings.printerSelection} onChange={(event) => updateSetting('printerSelection', event.target.value)}>
                    <option>Other Printer</option>
                    <option>Microsoft Print to PDF</option>
                    <option>System default printer</option>
                  </select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="paper-feed">Paper feed preference</Label>
                  <select id="paper-feed" className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={settings.paperFeed} onChange={(event) => updateSetting('paperFeed', event.target.value as ChequePrintSettings['paperFeed'])}>
                    <option>Manual Feed</option>
                    <option>Automatic Feed</option>
                  </select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="print-orientation">Print orientation</Label>
                  <select id="print-orientation" className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={settings.orientation} onChange={(event) => updateSetting('orientation', event.target.value as ChequePrintSettings['orientation'])}>
                    <option value="landscape">Landscape</option>
                    <option value="portrait">Portrait</option>
                  </select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="print-font">Print font</Label>
                  <select id="print-font" className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={settings.fontFamily} onChange={(event) => updateSetting('fontFamily', event.target.value as ChequePrintSettings['fontFamily'])}>
                    <option>Arial</option><option>Georgia</option><option>Times New Roman</option><option>Courier New</option>
                  </select>
                </div>
                <NumberSetting label="Font size (pt)" value={settings.fontSizePt} min={6} max={18} step={0.5} onChange={(value) => updateSetting('fontSizePt', value)} />
                <div className="rounded-md border border-border bg-background p-3 text-sm text-foreground sm:col-span-2">
                  <div className="font-medium">Paper feed and scale</div>
                  <div className="mt-1">{settings.paperFeed} · Fixed 100% / Actual size</div>
                  <div className="mt-1 text-xs text-muted-foreground">The preferred printer and feed are reminders only. Select the actual device, manual feed, and 100% in the browser print dialog.</div>
                </div>
              </div>
            </div>
            <div className="space-y-4">
              <div>
                <h2 className="font-semibold text-foreground">Field positions</h2>
                <p className="mt-1 text-sm text-muted-foreground">Set each field's X and Y position in millimetres. Adjust the live preview as you tune it.</p>
              </div>
              <div className="space-y-3">
                {(Object.keys(FIELD_NAMES) as ChequeFieldKey[]).map((field) => (
                  <div key={field} className="grid grid-cols-[minmax(0,1fr)_88px_88px] items-end gap-3 rounded-lg border border-border p-3">
                    <div className="pb-2 text-sm font-medium text-foreground">{FIELD_NAMES[field]}</div>
                    <NumberSetting inputId={`position-${field}-x`} label="X (mm)" value={settings.fields[field].x} min={0} max={320} step={0.1} onChange={(value) => updatePosition(field, 'x', String(value))} />
                    <NumberSetting inputId={`position-${field}-y`} label="Y (mm)" value={settings.fields[field].y} min={0} max={220} step={0.1} onChange={(value) => updatePosition(field, 'y', String(value))} />
                  </div>
                ))}
              </div>
              <Button type="button" onClick={saveSettings} disabled={busy} className="gap-2">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                Save layout profile
              </Button>
            </div>
          </div>
        </details>

        <Card className="border-border shadow-sm">
          <CardHeader>
            <CardTitle className="text-xl">Outgoing vouchers &amp; print history</CardTitle>
            <CardDescription>Separate, user-owned cheque records. No customer receipts or existing accounting entries are modified.</CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto p-0">
            <table className="w-full min-w-[900px] text-sm">
              <thead className="border-y border-border bg-background text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr><th className="px-5 py-3 font-medium">Voucher</th><th className="px-5 py-3 font-medium">Cheque no.</th><th className="px-5 py-3 font-medium">Payee</th><th className="px-5 py-3 font-medium">Date</th><th className="px-5 py-3 text-right font-medium">Amount</th><th className="px-5 py-3 font-medium">Status / trail</th><th className="px-5 py-3 text-right font-medium">Actions</th></tr>
              </thead>
              <tbody className="divide-y divide-border">
                {(data?.vouchers ?? []).map((voucher) => (
                  <tr key={voucher.id} className={selectedId === voucher.id ? 'bg-accent/40' : 'bg-white'}>
                    <td className="px-5 py-3 font-medium text-foreground">{voucher.voucher_no}</td>
                    <td className="px-5 py-3 tabular-nums text-foreground">{voucher.cheque_no}</td>
                    <td className="px-5 py-3 text-foreground">{voucher.payee_name}</td>
                    <td className="px-5 py-3 text-foreground">{voucher.cheque_date}</td>
                    <td className="px-5 py-3 text-right font-medium tabular-nums text-foreground">{formatOmr(Number(voucher.amount))}</td>
                    <td className="px-5 py-3"><div className="flex items-center gap-2">{statusBadge(voucher.status)}<span className="text-xs text-muted-foreground">{historyCount.get(voucher.id) ?? 0} events</span></div></td>
                    <td className="px-5 py-3">
                      <div className="flex justify-end gap-2">
                        <Button type="button" variant="ghost" size="sm" onClick={() => setSelectedId(voucher.id)}>Preview</Button>
                        {voucher.status !== 'cancelled' && <Button type="button" variant="outline" size="sm" className="gap-1" disabled={busy} onClick={() => printVoucher(voucher)}><Printer className="h-3.5 w-3.5" />{voucher.status === 'printed' ? 'Reprint' : 'Print'}</Button>}
                        {voucher.status !== 'cancelled' && <Button type="button" variant="ghost" size="sm" className="text-destructive" aria-label={`Cancel voucher ${voucher.voucher_no}`} disabled={busy} onClick={() => cancelVoucher(voucher)}><X className="h-4 w-4" /></Button>}
                      </div>
                    </td>
                  </tr>
                ))}
                {!data?.vouchers.length && <tr><td colSpan={7} className="px-5 py-12 text-center text-muted-foreground">No outgoing cheque vouchers yet. Create one above to see it here.</td></tr>}
              </tbody>
            </table>
            <div className="border-t border-border px-5 py-3 text-xs text-muted-foreground">Print history records each print/reprint request and cancellation; cheque number duplicates are rejected by the database.</div>
          </CardContent>
        </Card>
      </main>
    </div>
  )
}

function NumberSetting({
  label,
  value,
  min,
  max,
  step,
  onChange,
  inputId,
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  onChange: (value: number) => void
  inputId?: string
}) {
  const resolvedInputId = inputId ?? `setting-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
  return (
    <div className="space-y-2">
      <Label htmlFor={resolvedInputId} className="text-xs text-muted-foreground">{label}</Label>
      <Input id={resolvedInputId} type="number" inputMode="decimal" min={min} max={max} step={step} value={value} onChange={(event) => onChange(Number(event.target.value))} className="h-9" />
    </div>
  )
}
