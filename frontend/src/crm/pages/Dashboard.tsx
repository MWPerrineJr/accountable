import { useQuery } from '@tanstack/react-query'
import { format } from 'date-fns'
import { crmApi } from '@/crm/api'
import { Loading } from '@/components/EmptyState'
import { PageHeader } from '@/components/PageHeader'
import { DealsWonChart, PipelineByStage, RevenueChart } from '@/crm/dashboard/Charts'
import { FollowUps } from '@/crm/dashboard/FollowUps'
import { Funnel } from '@/crm/dashboard/Funnel'
import { RecentActivity } from '@/crm/dashboard/RecentActivity'
import { Tiles } from '@/crm/dashboard/Tiles'
import { parseIsoDate } from '@/lib/periods'

export default function Dashboard() {
  const dashboard = useQuery({ queryKey: ['dashboard'], queryFn: crmApi.dashboard })
  if (!dashboard.data) return <Loading error={dashboard.error} />
  const data = dashboard.data
  const today = parseIsoDate(data.today)
  return (
    <>
      <PageHeader title="Dashboard" subtitle={format(today, 'EEEE d MMMM yyyy')} />
      <Tiles dashboard={data} />
      <div className="mb-6 grid grid-cols-[2fr_1fr] gap-6">
        <RevenueChart months={data.months} />
        <DealsWonChart months={data.months} />
      </div>
      {/* Below 1280 px the funnel gives up a little width so all four stage names fit beside it. */}
      <div className="mb-6 grid grid-cols-[3fr_2fr] gap-6 xl:grid-cols-[2fr_1fr]">
        <Funnel today={today} />
        <PipelineByStage stages={data.pipeline_by_stage} />
      </div>
      <div className="grid grid-cols-2 gap-6">
        <FollowUps overdue={data.overdue} upcoming={data.upcoming} />
        <RecentActivity activities={data.recent} />
      </div>
    </>
  )
}
