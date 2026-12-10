'use client'

import {
  amountInWords,
  formatChequeDate,
  formatOmr,
  type ChequeFieldKey,
  type ChequePrintSettings,
} from '@/lib/cheques'

export interface ChequePreviewData {
  chequeNo: string
  chequeDate: string
  payeeName: string
  amount: number
}

const FIELD_LABELS: Record<ChequeFieldKey, string> = {
  date: 'Date',
  payee: 'Pay to the order of',
  words: 'Amount in words',
  figures: 'Amount',
}

export function ChequePreview({
  data,
  settings,
  printId = 'cheque-print-stage',
}: {
  data: ChequePreviewData
  settings: ChequePrintSettings
  printId?: string
}) {
  const values: Record<ChequeFieldKey, string> = {
    date: formatChequeDate(data.chequeDate),
    payee: data.payeeName || 'Payee name',
    words: data.amount > 0 ? amountInWords(data.amount) : 'Amount written in words',
    figures: data.amount > 0 ? formatOmr(data.amount) : 'OMR 0.000',
  }

  const outputWidthMm = settings.orientation === 'landscape' ? settings.widthMm : settings.heightMm
  const outputHeightMm = settings.orientation === 'landscape' ? settings.heightMm : settings.widthMm
  const positionPercent = (axis: 'x' | 'y', field: ChequeFieldKey) => {
    const margin = axis === 'x' ? settings.leftMarginMm : settings.topMarginMm
    const dimension = axis === 'x' ? outputWidthMm : outputHeightMm
    return `${(((margin + settings.fields[field][axis]) / dimension) * 100).toFixed(3)}%`
  }

  return (
    <>
      <style>{`
        @media print {
          @page { size: ${outputWidthMm}mm ${outputHeightMm}mm; margin: 0; }
          body * { visibility: hidden !important; }
          #${printId}, #${printId} * { visibility: visible !important; }
          #${printId} {
            position: fixed !important;
            top: 0 !important;
            left: 0 !important;
            width: ${outputWidthMm}mm !important;
            height: ${outputHeightMm}mm !important;
            margin: 0 !important;
            overflow: hidden !important;
            box-shadow: none !important;
            border: 0 !important;
            background: white !important;
          }
          .cheque-placeholder { display: none !important; }
        }
      `}</style>
      <div
        id={printId}
        className="relative overflow-hidden border border-dashed border-border bg-card text-card-foreground shadow-sm"
        style={{
          width: '100%',
          height: 'auto',
          aspectRatio: `${outputWidthMm} / ${outputHeightMm}`,
          maxWidth: `${outputWidthMm}mm`,
          fontFamily: settings.fontFamily,
          fontSize: `${settings.fontSizePt}pt`,
          printColorAdjust: 'exact',
        }}
      >
        <div className="cheque-placeholder pointer-events-none absolute inset-x-0 top-1 flex justify-center">
          <span className="rounded bg-muted px-2 py-0.5 text-[8px] font-medium tracking-wide text-muted-foreground">
            BANK MUSCAT · NAJAHI BUSINESS · ALIGNMENT PREVIEW
          </span>
        </div>
        <div
          className="absolute right-3 top-3 text-[8px] tracking-wide text-muted-foreground"
          style={{ left: positionPercent('x', 'date'), top: positionPercent('y', 'date') }}
        >
          {values.date || 'DD/MM/YYYY'}
        </div>
        <div
          className="absolute whitespace-nowrap"
          style={{ left: positionPercent('x', 'payee'), top: positionPercent('y', 'payee') }}
        >
          {values.payee}
        </div>
        <div
          className="absolute max-w-[78%] leading-snug"
          style={{ left: positionPercent('x', 'words'), top: positionPercent('y', 'words') }}
        >
          {values.words}
        </div>
        <div
          className="absolute whitespace-nowrap font-semibold"
          style={{ left: positionPercent('x', 'figures'), top: positionPercent('y', 'figures') }}
        >
          {values.figures}
        </div>
        <div className="cheque-placeholder absolute bottom-2 right-3 text-[8px] text-muted-foreground">
          {data.chequeNo ? `Cheque no. ${data.chequeNo}` : 'Cheque number will print from bank stock'}
        </div>
      </div>
      <span className="sr-only">
        {FIELD_LABELS.date}, {FIELD_LABELS.payee}, {FIELD_LABELS.words}, and {FIELD_LABELS.figures} preview
      </span>
    </>
  )
}
