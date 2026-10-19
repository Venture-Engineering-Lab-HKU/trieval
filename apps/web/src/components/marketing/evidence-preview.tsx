import { FileText, Image as ImageIcon, Layers3 } from 'lucide-react'
import { cn } from '@/lib/utils'

export function EvidencePreview({ variant = 'landing' }: { variant?: 'landing' | 'auth' }) {
  const auth = variant === 'auth'
  return (
    <div aria-hidden="true" className={cn('relative isolate', auth ? 'h-[22rem] w-full max-w-[31rem]' : 'h-[31rem] w-full max-w-[35rem]')}>
      {auth ? <>
        <div className="absolute left-[8%] top-[5%] grid size-28 -rotate-6 place-items-center rounded-[0.75rem] bg-background/15 text-background/70 shadow-2xl"><ImageIcon className="size-12" /></div>
        <div className="absolute left-[22%] top-[18%] z-10 h-28 w-24 rotate-1 rounded-[0.65rem] bg-white p-4 shadow-2xl"><FileText className="size-7 text-foreground" /><div className="mt-4 h-2 w-12 rounded-full bg-foreground" /><div className="mt-2 h-2 w-8 rounded-full bg-muted" /></div>
      </> : null}

      <div className={cn('absolute rounded-[0.9rem] border border-border bg-muted shadow-sm', auth ? 'inset-x-[18%] bottom-[7%] top-[30%]' : 'inset-x-[12%] bottom-[6%] top-[7%] rotate-[4deg]')} />
      <div className={cn('absolute rounded-[0.9rem] border border-border bg-card shadow-sm', auth ? 'inset-x-[14%] bottom-[11%] top-[26%]' : 'inset-x-[8%] bottom-[10%] top-[4%] rotate-[2deg]')} />
      <article className={cn('absolute rounded-[0.9rem] border border-border bg-card text-foreground shadow-xl', auth ? 'inset-x-[10%] bottom-[14%] top-[22%] p-5' : 'inset-x-[4%] bottom-[14%] top-0 p-7')}>
        <div className="flex justify-between text-[0.625rem] font-semibold text-muted-foreground"><span>Submission</span><span>Page 4</span></div>
        <h3 className={cn('mt-5 font-black tracking-[-0.04em]', auth ? 'text-xl' : 'text-3xl')}>The problem</h3>
        <div className="mt-5 space-y-2"><div className="h-2 w-4/5 rounded-full bg-muted" /><div className="h-2 w-3/5 rounded-full bg-muted" /></div>
        <p className={cn('mt-7 inline box-decoration-clone bg-primary px-1 font-bold leading-relaxed', auth ? 'text-xs' : 'text-sm')}>We interviewed 40 studio owners. 31 said missed pickups cost them a sale every week.</p>
        <div className="mt-5 space-y-2"><div className="h-2 w-3/4 rounded-full bg-muted" /><div className="h-2 w-1/2 rounded-full bg-muted" /></div>
      </article>

      <article className={cn('absolute z-20 rounded-[0.85rem] bg-foreground p-5 text-background shadow-[0_22px_45px_rgba(0,0,0,0.28)]', auth ? '-bottom-[2%] right-0 w-52' : 'bottom-0 right-0 w-64')}>
        <div className="flex items-end justify-between"><span className="text-[0.625rem] text-background/65">Evidence quality</span><strong className="text-4xl font-black tracking-[-0.05em]">{auth ? '7.6' : '8.7'}<span className="ml-1 text-xs font-medium text-background/65">/10</span></strong></div>
        <p className="mt-4 border-l-2 border-primary pl-3 text-xs font-bold leading-5">“A clear problem, backed by customer research.”</p>
        <div className="mt-4 border-t border-background/15 pt-3 text-[0.625rem] text-background/65"><FileText className="mr-1 inline size-3" />Submission · Page 4</div>
        <div className="mt-3 flex items-center gap-2 text-xs font-bold"><span className="grid size-7 place-items-center rounded-[0.4rem] bg-primary text-primary-foreground"><Layers3 className="size-4" /></span>Ready for review</div>
      </article>
    </div>
  )
}
