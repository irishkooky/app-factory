import { useEffect } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { Center, Loader } from '@mantine/core'
import { Authenticated, AuthLoading, Unauthenticated } from 'convex/react'
import { Landing } from '../components/Landing'
import { Workspace } from '../components/Workspace'
import { savePendingInvite } from '../lib/pendingInvite'

type Search = { w?: string; c?: string; t?: string; join?: string }

export const Route = createFileRoute('/')({
  validateSearch: (search: Record<string, unknown>): Search => ({
    w: typeof search.w === 'string' ? search.w : undefined,
    c: typeof search.c === 'string' ? search.c : undefined,
    t: typeof search.t === 'string' ? search.t : undefined,
    join: typeof search.join === 'string' ? search.join : undefined,
  }),
  component: HomeComponent,
})

function HomeComponent() {
  const search = Route.useSearch()
  const navigate = useNavigate({ from: '/' })
  const setSearch = (next: Search) => navigate({ search: next, replace: true })

  // ログインで ?join= が落ちても参加できるよう、先に控えておく
  useEffect(() => {
    if (search.join) savePendingInvite(search.join)
  }, [search.join])

  return (
    <>
      <AuthLoading>
        <Center h="100dvh">
          <Loader />
        </Center>
      </AuthLoading>
      <Unauthenticated>
        <Landing joining={search.join !== undefined} />
      </Unauthenticated>
      <Authenticated>
        <Workspace search={search} setSearch={setSearch} />
      </Authenticated>
    </>
  )
}
