import { Link } from 'react-router-dom'
import type { LucideIcon } from 'lucide-react'
import {
  ArrowRight,
  Clock,
  Inbox,
  MessagesSquare,
  MessageSquarePlus,
  Search,
  ShieldCheck,
} from 'lucide-react'

type Step = {
  icon: LucideIcon
  title: string
  description: string
}

const steps: Step[] = [
  {
    icon: MessageSquarePlus,
    title: 'Submit',
    description: 'Share an idea, concern or improvement in under a minute — anonymously or with your name.',
  },
  {
    icon: Search,
    title: 'Track',
    description: 'Keep your reference number and follow the status of your suggestion as it moves forward.',
  },
  {
    icon: MessagesSquare,
    title: 'Communicate',
    description: 'Read management replies and continue the conversation right from your workspace.',
  },
]

const chips = [
  { icon: Clock, label: 'Under a minute to submit' },
  { icon: ShieldCheck, label: 'Anonymous option available' },
  { icon: Inbox, label: 'Track with a reference number' },
]

export default function Home() {
  return (
    <main className="w-full">
      <div className="mx-auto w-full max-w-[1080px] px-4 sm:px-6">
        <section className="relative mt-8 overflow-hidden rounded-[28px] border border-[var(--border-light)] bg-[var(--surface)] px-6 py-12 shadow-[var(--shadow-card)] sm:px-12 sm:py-16">
          <div
            className="pointer-events-none absolute -right-24 -top-28 h-72 w-72 rounded-full bg-[var(--primary-soft)] opacity-80 blur-3xl"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute -bottom-24 -left-16 h-56 w-56 rounded-full bg-[var(--gold-soft)] opacity-70 blur-3xl"
            aria-hidden="true"
          />

          <div className="relative max-w-2xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-[var(--border-light)] bg-[var(--surface-muted)] px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--text-secondary)]">
              <Inbox className="h-3.5 w-3.5" aria-hidden="true" />
              Employee feedback
            </span>

            <h1 className="mt-5 text-[2.4rem] font-bold leading-[1.05] tracking-tight text-[var(--text-primary)] sm:text-[3.25rem]">
              Your voice matters.
            </h1>
            <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-[var(--text-secondary)] sm:text-base">
              Share your ideas and suggestions to help improve our workplace. Submit
              anonymously or with your name, then follow the conversation with management.
            </p>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              <Link to="/submit" className="btn btn-primary gap-2 px-6 py-3 text-sm">
                <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
                Submit a Suggestion
              </Link>
              <Link to="/my-suggestions" className="btn btn-secondary gap-2 px-6 py-3 text-sm">
                <Search className="h-4 w-4" aria-hidden="true" />
                Track my suggestions
              </Link>
            </div>

            <ul className="mt-7 flex flex-wrap gap-x-5 gap-y-2 text-xs text-[var(--text-muted)]">
              {chips.map(({ icon: Icon, label }) => (
                <li key={label} className="inline-flex items-center gap-1.5">
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  {label}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section aria-label="How it works" className="mt-6 grid gap-4 sm:grid-cols-3">
          {steps.map(({ icon: Icon, title, description }, index) => (
            <div
              key={title}
              className="card flex flex-col gap-3 p-5 transition-colors duration-150 hover:border-[var(--accent-border)]"
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--primary-soft)] text-[var(--accent-ink)]">
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <p className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
                  <span className="text-[var(--text-muted)]">{String(index + 1).padStart(2, '0')}</span>
                  {title}
                </p>
                <p className="mt-1 text-[13px] leading-relaxed text-[var(--text-secondary)]">
                  {description}
                </p>
              </div>
            </div>
          ))}
        </section>

        <section className="mt-6 overflow-hidden rounded-2xl border border-[var(--border-light)] bg-[var(--surface-muted)] p-5 sm:p-6">
          <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--surface)] text-[var(--accent-ink)] shadow-[var(--shadow-soft)]">
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <p className="text-sm font-semibold text-[var(--text-primary)]">Your privacy is respected.</p>
                <p className="mt-1 max-w-md text-[13px] leading-relaxed text-[var(--text-secondary)]">
                  Choose to stay anonymous. Only you can see your suggestion and its
                  conversation when you hold the reference number.
                </p>
              </div>
            </div>
            <Link
              to="/submit"
              className="btn btn-secondary shrink-0 gap-1.5 text-[13px]"
            >
              Get started
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </section>
      </div>
    </main>
  )
}
