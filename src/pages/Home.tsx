import { Link } from 'react-router-dom'
import { ArrowRight, ListOrdered, MessageSquarePlus, Search, ShieldCheck } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

type NavCardProps = {
  to: string
  title: string
  description: string
  icon: LucideIcon
  iconClass: string
  badge: string
  badgeClass: string
}

const navCardClass =
  'card card--interactive group flex min-w-0 items-center gap-3 p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--page-bg)] sm:gap-4 sm:p-5'

function NavCard({ to, title, description, icon: Icon, iconClass, badge, badgeClass }: NavCardProps) {
  return (
    <Link to={to} className={navCardClass}>
      <span
        className={`neu-icon flex h-11 w-11 shrink-0 items-center justify-center rounded-xl sm:h-12 sm:w-12 ${iconClass}`}
      >
        <Icon className="h-5 w-5 sm:h-[22px] sm:w-[22px]" strokeWidth={1.8} aria-hidden="true" />
      </span>

      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-[15px] font-semibold tracking-tight text-[color:var(--text-primary)] sm:text-base">
            {title}
          </span>
          <span className={`shrink-0 ${badgeClass}`}>{badge}</span>
        </span>
        <span className="mt-1 block text-[13px] leading-relaxed text-[color:var(--text-secondary)]">
          {description}
        </span>
      </span>

      <span className="neu-icon flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[color:var(--text-secondary)] transition group-hover:bg-[var(--primary-soft)] group-hover:text-[color:var(--accent-ink)]">
        <ArrowRight className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
      </span>
    </Link>
  )
}

const steps = [
  'Submit your suggestion in under a minute',
  'Choose to remain anonymous or identified',
  'Get a reference number to track progress',
  'Management reviews and responds to suggestions',
  'Track updates on the status of your ideas',
]

export default function Home() {
  return (
    <div className="w-full">
      <div className="mx-auto w-full max-w-[840px] px-3 pb-10 pt-9 sm:px-5 sm:pb-14 sm:pt-12">
        <header className="relative isolate mb-7 overflow-hidden text-center sm:mb-9">
          <span
            className="pointer-events-none absolute -left-12 top-0 h-36 w-36 rounded-full bg-[rgba(15,78,81,0.12)] blur-3xl"
            aria-hidden="true"
          />
          <span
            className="pointer-events-none absolute -right-12 bottom-0 h-36 w-36 rounded-full bg-[var(--accent-veil)] blur-3xl"
            aria-hidden="true"
          />

          <span className="portal-pill relative">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" aria-hidden="true" />
            Employee Feedback Portal
          </span>

          <div className="relative mt-5 flex justify-center">
            <span className="neu-icon flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--primary-soft)] text-[color:var(--accent-ink)] sm:h-14 sm:w-14">
              <MessageSquarePlus
                className="h-6 w-6 sm:h-7 sm:w-7"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            </span>
          </div>

          <h1 className="page-title relative mt-4 text-[26px] font-bold tracking-tight sm:text-[32px]">
            Welcome to <span className="text-[color:var(--accent-ink)]">Smart Suggestion Box</span>
          </h1>
          <p className="page-subtitle relative mx-auto mt-2 max-w-xl">
            Share your ideas, feedback, and suggestions to help improve our workplace,
            services, and operations. Your voice matters.
          </p>
          <div className="neu-progress relative mx-auto mt-6 max-w-sm" aria-hidden="true">
            <div className="neu-progress__fill w-full opacity-80" />
          </div>
        </header>

        <section aria-label="Quick actions" className="flex flex-col gap-3 sm:gap-3.5">
          <NavCard
            to="/staff/workspace?tab=submit"
            title="Submit a Suggestion"
            description="Share your ideas quickly and easily. Submit anonymously or with your identity."
            icon={MessageSquarePlus}
            iconClass="bg-[var(--primary-soft)] text-[color:var(--accent-ink)]"
            badge="Open to all"
            badgeClass="neu-badge neu-badge--accent"
          />
          <NavCard
            to="/staff/workspace"
            title="Track & Workspace"
            description="Check status, view replies, and continue the conversation using your reference number."
            icon={Search}
            iconClass="bg-[var(--primary-soft)] text-[color:var(--accent-ink)]"
            badge="Reference required"
            badgeClass="neu-badge"
          />
          <NavCard
            to="/admin/login"
            title="Management Access"
            description="For administrators to review, manage, and respond to employee suggestions."
            icon={ShieldCheck}
            iconClass="bg-[var(--surface-muted)] text-[color:var(--text-primary)]"
            badge="Admin access"
            badgeClass="neu-badge"
          />
        </section>

        <section className="card mt-5 sm:mt-6">
          <div className="mb-4 flex items-center gap-2.5">
            <span className="neu-icon flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--primary-soft)] text-[color:var(--accent-ink)]">
              <ListOrdered className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            </span>
            <h2 className="section-title">How it works</h2>
          </div>

          <ol className="grid gap-3 sm:grid-cols-2">
            {steps.map((step, index) => (
              <li key={step} className="neu-inset-sm flex min-w-0 items-start gap-3 p-3">
                <span
                  className="neu-icon flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-[color:var(--accent-ink)]"
                  aria-hidden="true"
                >
                  {index + 1}
                </span>
                <span className="pt-0.5 text-[13px] leading-relaxed text-[color:var(--text-primary)]">
                  {step}
                </span>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  )
}
