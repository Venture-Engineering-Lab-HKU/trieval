'use client'

import { useEffect, useState } from 'react'
import {
  DEFAULT_REPORT_OUTPUT_FIELDS,
  normalizeReportOutputFields,
  REPORT_DISPLAY_STORAGE_KEY,
  REPORT_OUTPUT_OPTIONS,
  type ReportOutputField,
} from '@/lib/evaluation/reports/display-preferences'

export function useReportDisplayPreferences() {
  const [visibleOutputFields, setVisibleOutputFields] = useState<ReportOutputField[]>(() => [...DEFAULT_REPORT_OUTPUT_FIELDS])

  useEffect(() => {
    try {
      const savedFields = window.localStorage.getItem(REPORT_DISPLAY_STORAGE_KEY)
      if (savedFields !== null) setVisibleOutputFields(normalizeReportOutputFields(JSON.parse(savedFields)))
    } catch {
      // Keep the complete default layout when browser storage is unavailable or malformed.
    }
  }, [])

  const toggleOutputField = (field: ReportOutputField) => {
    setVisibleOutputFields((currentFields) => {
      const nextFields = currentFields.includes(field)
        ? currentFields.filter((currentField) => currentField !== field)
        : REPORT_OUTPUT_OPTIONS.map(({ value }) => value).filter((value) => value === field || currentFields.includes(value))

      try {
        window.localStorage.setItem(REPORT_DISPLAY_STORAGE_KEY, JSON.stringify(nextFields))
      } catch {
        // The UI preference still applies for this session when storage is unavailable.
      }

      return nextFields
    })
  }

  return { visibleOutputFields, toggleOutputField }
}
