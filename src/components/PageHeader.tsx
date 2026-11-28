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
    <header className="mb-7 text-center sm:mb-9">
      <span className="portal-pill">{eyebrow}</span>
      <span
        className={`mx-auto mt-4 flex h-12 w-12 items-center justify-center rounded-2xl neu-icon ${iconClass}`}
      >
        <Icon className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
      </span>
      <h1 className="page-title mt-4 text-[24px] font-bold tracking-tight sm:text-[28px]">
        {title}
      </h1>
      <p className="page-subtitle mx-auto mt-2 max-w-xl">{subtitle}</p>
    </header>
  )
}
