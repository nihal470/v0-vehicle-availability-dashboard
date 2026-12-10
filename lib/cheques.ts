export type ChequeFieldKey = 'date' | 'payee' | 'words' | 'figures'

export interface ChequeFieldPosition {
  x: number
  y: number
}

export interface ChequePrintSettings {
  widthMm: number
  heightMm: number
  topMarginMm: number
  leftMarginMm: number
  fontSizePt: number
  fontFamily: 'Arial' | 'Georgia' | 'Times New Roman' | 'Courier New'
  printerSelection: string
  paperFeed: 'Manual Feed' | 'Automatic Feed'
  orientation: 'landscape' | 'portrait'
  fields: Record<ChequeFieldKey, ChequeFieldPosition>
}

export const CHEQUE_PROFILE_KEY = 'bank-muscat-najahi-business-2026'

// Starting values are for preview only and must be calibrated against the user's cheque stock.
export const DEFAULT_CHEQUE_SETTINGS: ChequePrintSettings = {
  widthMm: 180,
  heightMm: 85,
  topMarginMm: 0,
  leftMarginMm: 0,
  fontSizePt: 11,
  fontFamily: 'Arial',
  printerSelection: 'Other Printer',
  paperFeed: 'Manual Feed',
  orientation: 'landscape',
  fields: {
    date: { x: 142, y: 12 },
    payee: { x: 32, y: 25 },
    words: { x: 32, y: 40 },
    figures: { x: 142, y: 57 },
  },
}

const SMALL_NUMBERS = [
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine',
  'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen',
  'seventeen', 'eighteen', 'nineteen',
]
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']

function integerToWords(value: number): string {
  if (value < 20) return SMALL_NUMBERS[value]
  if (value < 100) return `${TENS[Math.floor(value / 10)]}${value % 10 ? `-${SMALL_NUMBERS[value % 10]}` : ''}`
  if (value < 1000) return `${SMALL_NUMBERS[Math.floor(value / 100)]} hundred${value % 100 ? ` ${integerToWords(value % 100)}` : ''}`
  for (const [unit, label] of [[1_000_000_000, 'billion'], [1_000_000, 'million'], [1_000, 'thousand']] as const) {
    if (value >= unit) {
      const whole = Math.floor(value / unit)
      const remainder = value % unit
      return `${integerToWords(whole)} ${label}${remainder ? ` ${integerToWords(remainder)}` : ''}`
    }
  }
  return 'zero'
}

export function amountInWords(amount: number): string {
  const totalBaisa = Math.round((Number.isFinite(amount) ? amount : 0) * 1000)
  const rials = Math.floor(totalBaisa / 1000)
  const baisa = totalBaisa % 1000
  return `${integerToWords(rials)} Omani Rial${rials === 1 ? '' : 's'}${baisa ? ` and ${integerToWords(baisa)} Baisa` : ''} Only`
}

export function formatOmr(amount: number): string {
  return `OMR ${Math.max(0, Number.isFinite(amount) ? amount : 0).toFixed(3)}`
}

export function formatChequeDate(date: string): string {
  if (!date) return ''
  const [year, month, day] = date.split('-')
  return `${day}/${month}/${year}`
}

export function mergeChequeSettings(value: unknown): ChequePrintSettings {
  if (!value || typeof value !== 'object') return DEFAULT_CHEQUE_SETTINGS
  const incoming = value as Partial<ChequePrintSettings>
  return {
    ...DEFAULT_CHEQUE_SETTINGS,
    ...incoming,
    fields: {
      ...DEFAULT_CHEQUE_SETTINGS.fields,
      ...(incoming.fields ?? {}),
    },
  }
}
