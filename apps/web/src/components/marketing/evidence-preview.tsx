import { cn } from '@/lib/utils'

export function EvidencePreview({ variant = 'landing' }: { variant?: 'landing' | 'auth' }) {
  const auth = variant === 'auth'
  return (
    <div aria-hidden="true" className={cn('relative shrink-0 overflow-hidden', auth ? 'h-[28.4375rem] w-[34.875rem]' : 'h-[39.125rem] w-[36rem]')}>
      {/* These are exact, high-density crops of the supplied decorative scenes.
          Keeping the scene as one asset preserves its source geometry and type. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        alt=""
        draggable={false}
        src={auth ? '/marketing/evidence-preview-auth@2x.png' : '/marketing/evidence-preview-landing@2x.png'}
        className="block size-full select-none object-contain"
      />
    </div>
  )
}
