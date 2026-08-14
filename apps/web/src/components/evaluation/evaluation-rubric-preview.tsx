import type { EvaluationProfile } from '@trieval/evaluation-contracts'

type EvaluationRubricPreviewProps = {
  profile?: EvaluationProfile | null
}

export function EvaluationRubricPreview({ profile }: EvaluationRubricPreviewProps) {
  const dimensions = profile?.dimensions || []
  if (dimensions.length === 0) return null

  const anchorSource = dimensions.find((dimension) => dimension.score_anchors?.length)
  const anchors = anchorSource?.score_anchors || []
  const minScore = Math.min(...dimensions.map((dimension) => dimension.score_min))
  const maxScore = Math.max(...dimensions.map((dimension) => dimension.score_max))

  return (
    <details open className="overflow-hidden rounded-[22px] border border-[rgba(14,15,12,0.12)] bg-white">
      <summary className="cursor-pointer list-none px-5 py-4 marker:hidden">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-xs font-black uppercase tracking-[0.16em] text-[#6b6f69]">Rubric preview</div>
            <div className="mt-1 text-lg font-black text-[#163300]">{profile?.rubric_name || profile?.name || 'Evaluation rubric'}</div>
            <p className="mt-1 text-sm font-semibold leading-5 text-[#454745]">
              The evaluator scores each area independently, using the weights below.
            </p>
          </div>
          <div className="rounded-full bg-[#e2f6d5] px-3 py-1.5 text-xs font-black text-[#163300]">
            {dimensions.length} areas · {minScore}–{maxScore} scale
          </div>
        </div>
      </summary>

      <div className="space-y-4 border-t border-[rgba(14,15,12,0.08)] bg-[#fbfcf8] px-5 py-5">
        <div className="grid gap-3 sm:grid-cols-2">
          {dimensions.map((dimension) => (
            <div key={dimension.dimension_id} className="rounded-[18px] border border-[rgba(14,15,12,0.10)] bg-white p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="font-black text-[#0e0f0c]">{dimension.name}</div>
                <div className="shrink-0 text-sm font-black text-[#163300]">{dimension.weight}%</div>
              </div>
              <p className="mt-2 text-sm font-semibold leading-5 text-[#454745]">{dimension.description}</p>
              {dimension.subcriteria?.length ? (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {dimension.subcriteria.map((subcriterion) => (
                    <span key={subcriterion.subcriterion_id} className="rounded-full bg-[#f2fde8] px-2.5 py-1 text-[11px] font-black text-[#454745]">
                      {subcriterion.name}
                    </span>
                  ))}
                </div>
              ) : null}
            </div>
          ))}
        </div>

        {anchors.length > 0 ? (
          <div className="rounded-[18px] border border-[rgba(14,15,12,0.10)] bg-white p-4">
            <div className="text-xs font-black uppercase tracking-[0.14em] text-[#6b6f69]">Score anchors</div>
            <div className="mt-3 grid gap-2 sm:grid-cols-5">
              {anchors.map((anchor) => (
                <div key={anchor.score} className="rounded-[14px] bg-[#fbfcf8] p-3">
                  <div className="text-base font-black text-[#163300]">{anchor.score} · {anchor.label}</div>
                  <p className="mt-1 text-xs font-semibold leading-4 text-[#454745]">{anchor.description}</p>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        <p className="text-xs font-semibold leading-5 text-[#6b6f69]">
          Evidence is judged relative to the startup’s stage. Missing evidence is distinguished from evidence that is weak or contradicted, and communication quality is only a supporting factor.
        </p>
      </div>
    </details>
  )
}
