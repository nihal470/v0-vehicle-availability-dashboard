import type { Metadata } from 'next'
import { ChequePrinting } from '@/components/accounting/cheque-printing'

export const metadata: Metadata = {
  title: 'Cheque Printing | Travz Accounting',
  description: 'Create outgoing payment vouchers and prepare Bank Muscat cheque printing.',
}

export default function ChequePrintingPage() {
  return <ChequePrinting />
}
