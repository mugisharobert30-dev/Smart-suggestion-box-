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
  iconClass = 'bg-blue-50 text-blue-600',
}: PageHeaderProps) {
  return (
    <header className="mb-7 text-center sm:mb-8">
      <span className={`mx-auto flex h-11 w-11 items-center justify-center rounded-2xl ${iconClass}`}>
        <Icon className="h-5 w-5" strokeWidth={1.8} />
      </span>
      <span className="portal-pill mt-3">{eyebrow}</span>
      <h1 className="mt-3 text-[24px] font-bold leading-tight tracking-tight text-slate-900 sm:text-[28px]">
        {title}
      </h1>
      <p className="mx-auto mt-2 max-w-xl text-[13px] leading-relaxed text-slate-600">
        {subtitle}
      </p>
    </header>
  )
}
