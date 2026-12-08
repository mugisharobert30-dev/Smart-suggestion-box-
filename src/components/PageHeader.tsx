import type { LucideIcon } from 'lucide-react'

type PageHeaderProps = {
  icon: LucideIcon
  eyebrow: string
  title: string
  subtitle: string
  iconClass?: string
}

export default function PageHeader({
  icon: Icon,
  eyebrow,
  title,
  subtitle,
  iconClass = 'bg-[var(--primary-soft)] text-[color:var(--accent-ink)]',
}: PageHeaderProps) {
  return (
    <header className="mb-6 border-b border-[var(--border-light)] pb-5">
      <p className="ql-kicker">{eyebrow}</p>
      <div className="mt-2 flex items-start gap-3">
        <span
          className={`neu-icon flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${iconClass}`}
        >
          <Icon className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h1 className="ql-title">{title}</h1>
          <p className="ql-support mt-1.5">{subtitle}</p>
        </div>
      </div>
    </header>
  )
}
