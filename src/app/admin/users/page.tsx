'use client'

import { ShieldCheck, UserCog, UsersRound } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { useRequireRole } from '@/hooks/use-require-role'
import { PageLoader } from '@/components/page-loader'

const roleCards = [
  {
    title: 'Entrepreneurs',
    description: 'Submit pitch files, create versions, and view their own evaluation reports.',
    icon: UsersRound,
  },
  {
    title: 'Evaluators',
    description: 'Receive assigned reviews and submit human evaluation feedback.',
    icon: UserCog,
  },
  {
    title: 'Admins',
    description: 'Manage operations, judges, review groups, settings, and user roles.',
    icon: ShieldCheck,
  },
]

export default function AdminUsersPage() {
  const { checking, authorized } = useRequireRole(['admin'])

  if (checking) {
    return <PageLoader label="Opening users" />
  }

  if (!authorized) {
    return null
  }

  return (
    <div className="min-h-screen bg-[#fbfcf8] px-6 py-8 text-[#0e0f0c] sm:px-8 lg:px-12">
      <div className="mx-auto w-full max-w-[1720px] space-y-8">
        <section className="rounded-[36px] bg-[#0e0f0c] p-8 text-white md:p-10">
          <div className="flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <p className="text-sm font-black uppercase tracking-wide text-[#9fe870]">Admin users</p>
              <h1 className="mt-5 max-w-4xl text-5xl font-black leading-[0.95] tracking-normal md:text-6xl">
                Manage who can submit, review, and operate the system.
              </h1>
              <p className="mt-5 max-w-2xl text-base font-bold leading-7 text-white/70">
                Full role promotion, activation, and account controls are scheduled for the users phase.
              </p>
            </div>
            <Badge className="w-fit rounded-full bg-[#9fe870] px-5 py-2 text-sm font-black text-[#163300] hover:bg-[#9fe870]">
              Phase 6 target
            </Badge>
          </div>
        </section>

        <div className="grid gap-5 md:grid-cols-3">
          {roleCards.map((card) => {
            const Icon = card.icon
            return (
              <Card key={card.title} className="rounded-[28px] border-[rgba(14,15,12,0.10)] bg-white">
                <CardContent className="p-6">
                  <div className="grid size-12 place-items-center rounded-full bg-[#e2f6d5] text-[#163300]">
                    <Icon className="size-6" />
                  </div>
                  <h2 className="mt-6 text-2xl font-black">{card.title}</h2>
                  <p className="mt-3 text-sm font-semibold leading-6 text-[#454745]">{card.description}</p>
                </CardContent>
              </Card>
            )
          })}
        </div>
      </div>
    </div>
  )
}
