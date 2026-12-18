import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createBrowserRouter, Outlet, RouterProvider, ScrollRestoration } from 'react-router'
import { AuthGate } from '@/components/AuthGate'
import { Loading } from '@/components/EmptyState'
import { MeGate } from '@/components/MeGate'
import { TopBar } from '@/components/TopBar'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useLiveUpdates } from '@/lib/live'
import ContactPage from '@/crm/pages/ContactPage'
import Contacts from '@/crm/pages/Contacts'
import Dashboard from '@/crm/pages/Dashboard'
import DealPage from '@/crm/pages/DealPage'
import Deals from '@/crm/pages/Deals'
import OrganizationPage from '@/crm/pages/OrganizationPage'
import Organizations from '@/crm/pages/Organizations'
import People from '@/pages/People'
import Pipeline from '@/crm/pages/Pipeline'
import RecentlyDeleted from '@/crm/pages/RecentlyDeleted'

const queryClient = new QueryClient({
  defaultOptions: {
    // Data is shown from the cache at once and refreshed in the background.
    queries: { staleTime: 30_000, refetchOnWindowFocus: false, retry: 1 },
  },
})

function Layout() {
  const ready = useLiveUpdates()
  return (
    <div className="mx-auto max-w-[1440px] px-6 pt-6 pb-12 lg:px-10">
      <TopBar />
      <main>{ready ? <Outlet /> : <Loading />}</main>
      <ScrollRestoration />
    </div>
  )
}

const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { path: '/', element: <Dashboard /> },
      { path: '/pipeline', element: <Pipeline /> },
      { path: '/deals', element: <Deals /> },
      { path: '/deals/:id', element: <DealPage /> },
      { path: '/contacts', element: <Contacts /> },
      { path: '/contacts/:id', element: <ContactPage /> },
      { path: '/organizations', element: <Organizations /> },
      { path: '/organizations/:id', element: <OrganizationPage /> },
      { path: '/deleted', element: <RecentlyDeleted /> },
      { path: '/people', element: <People /> },
    ],
  },
])

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider delayDuration={200}>
        <AuthGate>
          <MeGate>
            <RouterProvider router={router} />
          </MeGate>
        </AuthGate>
        <Toaster position="bottom-center" />
      </TooltipProvider>
    </QueryClientProvider>
  )
}
