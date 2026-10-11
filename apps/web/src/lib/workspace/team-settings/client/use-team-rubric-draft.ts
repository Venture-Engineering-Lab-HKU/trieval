'use client'

import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import type {
  EvaluationMetric,
  EvaluationSubcriterion,
  EvaluationScoreAnchor,
  EvaluationCalibrationExample,
} from '@/lib/types'
import {
  orderedMetrics,
  metricWeightTotal as rubricWeightTotal,
  normalizeMetricOrder,
} from '@/lib/profiles/rubric-draft'
import { nextMetric } from '../draft'

// Local criterion editing only: no request, provider or SDK dependency.
export function useTeamRubricDraft() {
  const [metrics, setMetrics] = useState<EvaluationMetric[]>([])
  const [selectedMetricId, setSelectedMetricId] = useState<string | null>(null)

  useEffect(() => {
    if (metrics.length === 0) {
      setSelectedMetricId(null)
      return
    }

    if (!selectedMetricId || !metrics.some((metric) => metric.id === selectedMetricId)) {
      setSelectedMetricId(orderedMetrics(metrics)[0]?.id ?? null)
    }
  }, [metrics, selectedMetricId])

  const sortedMetrics = useMemo(() => orderedMetrics(metrics), [metrics])
  const selectedMetricIndex = selectedMetricId
    ? metrics.findIndex((metric) => metric.id === selectedMetricId)
    : -1
  const selectedMetric = selectedMetricIndex >= 0 ? metrics[selectedMetricIndex] : null
  const selectedSortedIndex = selectedMetric
    ? sortedMetrics.findIndex((metric) => metric.id === selectedMetric.id)
    : -1
  const totalWeight = rubricWeightTotal(metrics)
  const weightIsValid = Math.abs(totalWeight - 100) <= 0.01

  const addMetric = () => {
    const metric = nextMetric(metrics)
    setMetrics((current) => normalizeMetricOrder([...orderedMetrics(current), metric]))
    setSelectedMetricId(metric.id)
  }

  const updateSelectedMetric = (updated: EvaluationMetric) => {
    if (!selectedMetric) return
    setMetrics((current) =>
      current.map((metric) => metric.id === selectedMetric.id ? updated : metric)
    )
  }

  const updateSelectedMetricPatch = (patch: Partial<EvaluationMetric>) => {
    if (!selectedMetric) return
    updateSelectedMetric({ ...selectedMetric, ...patch })
  }

  const deleteSelectedMetric = () => {
    if (!selectedMetric) return
    if (metrics.length === 1) {
      toast.error('Cannot delete the last criterion')
      return
    }
    if (!confirm(`Delete "${selectedMetric.name}"?`)) return
    const sorted = orderedMetrics(metrics)
    const currentIndex = sorted.findIndex((metric) => metric.id === selectedMetric.id)
    const next = normalizeMetricOrder(sorted.filter((metric) => metric.id !== selectedMetric.id))
    setSelectedMetricId(next[Math.max(0, currentIndex - 1)]?.id ?? next[0]?.id ?? null)
    setMetrics(next)
  }

  const moveSelectedMetric = (direction: 'up' | 'down') => {
    if (!selectedMetric) return
    const next = orderedMetrics(metrics)
    const index = next.findIndex((metric) => metric.id === selectedMetric.id)
    if ((direction === 'up' && index <= 0) || (direction === 'down' && index === next.length - 1)) return
    const target = direction === 'up' ? index - 1 : index + 1
    ;[next[index], next[target]] = [next[target], next[index]]
    setMetrics(normalizeMetricOrder(next))
  }

  const updateSubcriteria = (subcriteria: EvaluationSubcriterion[]) => {
    updateSelectedMetricPatch({ subcriteria })
  }

  const addSubcriterion = () => {
    if (!selectedMetric) return
    const nextIndex = (selectedMetric.subcriteria?.length ?? 0) + 1
    updateSubcriteria([
      ...(selectedMetric.subcriteria ?? []),
      {
        id: `subcriterion_${Date.now()}`,
        name: `Subcriterion ${nextIndex}`,
        description: '',
        weight: undefined,
      },
    ])
  }

  const updateSubcriterion = (index: number, patch: Partial<EvaluationSubcriterion>) => {
    if (!selectedMetric) return
    updateSubcriteria((selectedMetric.subcriteria ?? []).map((item, itemIndex) =>
      itemIndex === index ? { ...item, ...patch } : item
    ))
  }

  const deleteSubcriterion = (index: number) => {
    if (!selectedMetric) return
    updateSubcriteria((selectedMetric.subcriteria ?? []).filter((_, itemIndex) => itemIndex !== index))
  }

  const updateScoreAnchors = (scoreAnchors: EvaluationScoreAnchor[]) => {
    updateSelectedMetricPatch({ score_anchors: scoreAnchors })
  }

  const addScoreAnchor = () => {
    if (!selectedMetric) return
    updateScoreAnchors([
      ...(selectedMetric.score_anchors ?? []),
      {
        score: selectedMetric.max_score ?? 10,
        label: 'Strong',
        description: '',
      },
    ])
  }

  const updateScoreAnchor = (index: number, patch: Partial<EvaluationScoreAnchor>) => {
    if (!selectedMetric) return
    updateScoreAnchors((selectedMetric.score_anchors ?? []).map((item, itemIndex) =>
      itemIndex === index ? { ...item, ...patch } : item
    ))
  }

  const deleteScoreAnchor = (index: number) => {
    if (!selectedMetric) return
    updateScoreAnchors((selectedMetric.score_anchors ?? []).filter((_, itemIndex) => itemIndex !== index))
  }

  const updateCalibrationExamples = (examples: EvaluationCalibrationExample[]) => {
    updateSelectedMetricPatch({ calibration_examples: examples })
  }

  const addCalibrationExample = () => {
    if (!selectedMetric) return
    updateCalibrationExamples([
      ...(selectedMetric.calibration_examples ?? []),
      {
        id: `example_${Date.now()}`,
        label: 'Example',
        score: selectedMetric.max_score ?? 10,
        summary: '',
        evidence: '',
        notes: '',
      },
    ])
  }

  const updateCalibrationExample = (index: number, patch: Partial<EvaluationCalibrationExample>) => {
    if (!selectedMetric) return
    updateCalibrationExamples((selectedMetric.calibration_examples ?? []).map((item, itemIndex) =>
      itemIndex === index ? { ...item, ...patch } : item
    ))
  }

  const deleteCalibrationExample = (index: number) => {
    if (!selectedMetric) return
    updateCalibrationExamples((selectedMetric.calibration_examples ?? []).filter((_, itemIndex) => itemIndex !== index))
  }

  const importMetrics = (nextMetrics: EvaluationMetric[]) => {
    setMetrics(nextMetrics)
    setSelectedMetricId(orderedMetrics(nextMetrics)[0]?.id ?? null)
  }

  return {
    metrics,
    setMetrics,
    selectedMetricId,
    setSelectedMetricId,
    sortedMetrics,
    selectedMetric,
    selectedSortedIndex,
    totalWeight,
    weightIsValid,
    addMetric,
    updateSelectedMetricPatch,
    deleteSelectedMetric,
    moveSelectedMetric,
    addSubcriterion,
    updateSubcriterion,
    deleteSubcriterion,
    addScoreAnchor,
    updateScoreAnchor,
    deleteScoreAnchor,
    addCalibrationExample,
    updateCalibrationExample,
    deleteCalibrationExample,
    importMetrics,
  }
}

export type TeamRubricDraft = ReturnType<typeof useTeamRubricDraft>
