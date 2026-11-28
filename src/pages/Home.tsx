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
  'group flex items-center gap-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_3px_rgba(15,23,42,0.05)] transition duration-200 hover:-translate-y-0.5 hover:border-blue-200 hover:shadow-[0_10px_24px_rgba(37,99,235,0.10)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 sm:gap-5 sm:p-5'

function NavCard({ to, title, description, icon: Icon, iconClass, badge, badgeClass }: NavCardProps) {
  return (
    <Link to={to} className={navCardClass}>
      <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl sm:h-12 sm:w-12 ${iconClass}`}>
        <Icon className="h-5 w-5 sm:h-[22px] sm:w-[22px]" strokeWidth={1.8} />
      </span>

      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-[15px] font-semibold tracking-tight text-slate-900 sm:text-base">
            {title}
          </span>
          <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${badgeClass}`}>
            {badge}
          </span>
        </span>
        <span className="mt-1 block text-[13px] leading-relaxed text-slate-500">
          {description}
        </span>
      </span>

      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-400 transition group-hover:border-blue-200 group-hover:bg-blue-50 group-hover:text-blue-600">
        <ArrowRight className="h-4 w-4" strokeWidth={2} />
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
    <main className="w-full">
      <div className="mx-auto w-full max-w-[840px] px-3 pb-10 pt-9 sm:px-5 sm:pb-14 sm:pt-12">
        <header className="mb-7 text-center sm:mb-9">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-lg shadow-blue-500/20 sm:h-14 sm:w-14">
            <MessageSquarePlus className="h-6 w-6 sm:h-7 sm:w-7" strokeWidth={1.8} />
          </div>

          <span className="portal-pill mt-4">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            Employee Feedback Portal
          </span>

          <h1 className="mt-4 text-[26px] font-bold leading-tight tracking-tight text-slate-900 sm:text-[32px]">
            Welcome to Smart Suggestion Box
          </h1>
          <p className="mx-auto mt-2 max-w-xl text-[13px] leading-relaxed text-slate-600 sm:text-sm">
            Share your ideas, feedback, and suggestions to help improve our workplace,
            services, and operations. Your voice matters.
          </p>
        </header>

        <section aria-label="Quick actions" className="flex flex-col gap-3 sm:gap-3.5">
          <NavCard
            to="/submit"
            title="Submit a Suggestion"
            description="Share your ideas quickly and easily. Submit anonymously or with your identity."
            icon={MessageSquarePlus}
            iconClass="bg-blue-50 text-blue-600"
            badge="Open to all"
            badgeClass="bg-emerald-50 text-emerald-700"
          />
          <NavCard
            to="/track"
            title="Track Your Suggestion"
            description="Check the status and responses to your submitted suggestions using your reference number."
            icon={Search}
            iconClass="bg-sky-50 text-sky-600"
            badge="Reference required"
            badgeClass="bg-blue-50 text-blue-700"
          />
          <NavCard
            to="/admin/login"
            title="Management Access"
            description="For administrators to review, manage, and respond to employee suggestions."
            icon={ShieldCheck}
            iconClass="bg-indigo-50 text-indigo-600"
            badge="Admin access"
            badgeClass="bg-slate-100 text-slate-600"
          />
        </section>

        <section className="mt-5 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_3px_rgba(15,23,42,0.05)] sm:mt-6 sm:p-6">
          <div className="mb-4 flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
              <ListOrdered className="h-4 w-4" strokeWidth={2} />
            </span>
            <h2 className="text-[15px] font-semibold tracking-tight text-slate-900 sm:text-base">
              How it works
            </h2>
          </div>

          <ol className="grid gap-3 sm:grid-cols-2 sm:gap-x-6">
            {steps.map((step, index) => (
              <li key={step} className="flex items-start gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-blue-50 text-[11px] font-bold text-blue-700">
                  {index + 1}
                </span>
                <span className="pt-0.5 text-[13px] leading-relaxed text-slate-600">{step}</span>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </main>
  )
}
