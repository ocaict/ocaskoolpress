'use client'

import { Printer } from 'lucide-react'

import { Button } from '@/components/ui/button'

/** Opens the browser print dialog, where "Save as PDF" is one choice. */
export function PrintButton() {
  return (
    <Button onClick={() => window.print()} className="print:hidden">
      <Printer className="h-4 w-4" />
      Print / Save as PDF
    </Button>
  )
}
