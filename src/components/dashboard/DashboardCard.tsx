import type { IconComponent } from './icons'
import Card from '@/components/ui/Card'

type Tone = 'marine' | 'brass' | 'danger' | 'warning' | 'info'

const TONE_STYLES: Record<Tone, { badgeBg: string; badgeIcon: string }> = {
  marine: { badgeBg: 'bg-marine/10', badgeIcon: 'text-marine' },
  brass: { badgeBg: 'bg-brass/10', badgeIcon: 'text-brass' },
  danger: { badgeBg: 'bg-danger/10', badgeIcon: 'text-danger' },
  warning: { badgeBg: 'bg-warning/10', badgeIcon: 'text-warning' },
  info: { badgeBg: 'bg-info/10', badgeIcon: 'text-info' },
}

export default function DashboardCard({
  title,
  icon: Icon,
  tone,
  action,
  className,
  children,
}: {
  title: string
  icon: IconComponent
  tone: Tone
  action?: React.ReactNode
  className?: string
  children: React.ReactNode
}) {
  const styles = TONE_STYLES[tone]
  return (
    <Card className={className}>
      <div className="mb-3 flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5">
          <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${styles.badgeBg}`}>
            <Icon className={`h-4 w-4 ${styles.badgeIcon}`} />
          </span>
          <h2 className="text-lg font-medium text-ink">{title}</h2>
        </div>
        {action}
      </div>
      {children}
    </Card>
  )
}
