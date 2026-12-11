import { useMutation, useQueryClient } from '@tanstack/react-query'
import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import { Loader2 } from 'lucide-react'
import { AuthShell } from '@/components/auth-shell'
import { Button } from '@/components/ui/button'
import { ROLE_INFO, isRole } from '@/core/permissions'
import { acceptInviteFn, getInviteFn } from '@/functions/team'
import { toastError } from '@/lib/errors'
import { viewerQuery } from '@/lib/queries'

export const Route = createFileRoute('/invite/$id')({
  loader: async ({ params, context }) => {
    const [invite, viewer] = await Promise.all([getInviteFn({ data: { id: params.id } }), context.queryClient.ensureQueryData(viewerQuery)])
    return { invite, viewer }
  },
  head: () => ({ meta: [{ title: 'Join a team · Yield' }] }),
  component: InvitePage,
})

function InvitePage() {
  const { invite, viewer } = Route.useLoaderData()
  const { id } = Route.useParams()
  const router = useRouter()
  const queryClient = useQueryClient()
  const accept = useMutation({
    mutationFn: () => acceptInviteFn({ data: { invitationId: id } }),
    onSuccess: async () => {
      // Remove cached data: the viewer's organization and role just changed.
      queryClient.clear()
      await router.navigate({ to: '/dashboard' })
    },
    onError: toastError,
  })

  if (!invite || !invite.usable) {
    return (
      <AuthShell>
        <h1 className="display text-[40px]">This invitation has expired</h1>
        <p className="mt-2 text-sm text-muted-foreground">Ask the owner to send you a new link.</p>
        <Button asChild variant="outline" className="mt-6 w-fit">
          <Link to="/sign-in">Sign in</Link>
        </Button>
      </AuthShell>
    )
  }

  const role = isRole(invite.role) ? ROLE_INFO[invite.role].label.toLowerCase() : 'member'
  const sameEmail = viewer?.user.email.toLowerCase() === invite.email.toLowerCase()

  return (
    <AuthShell>
      <p className="text-sm text-muted-foreground">You’re invited to</p>
      <h1 className="display mt-1 text-[40px]">{invite.orgName}</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        as a <span className="font-medium text-foreground">{role}</span>, using {invite.email}.
      </p>
      <div className="mt-7 grid gap-2">
        {viewer && sameEmail ? (
          <Button onClick={() => accept.mutate()} disabled={accept.isPending}>
            {accept.isPending && <Loader2 className="animate-spin" />} Join {invite.orgName}
          </Button>
        ) : viewer ? (
          <p className="rounded-md bg-muted px-3 py-2 text-[13px] text-muted-foreground">
            You’re signed in as {viewer.user.email}. Sign out and use {invite.email} to accept.
          </p>
        ) : (
          <>
            <Button asChild>
              <Link to="/sign-up" search={{ invite: id, email: invite.email }}>
                Create your account
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/sign-in" search={{ redirect: `/invite/${id}` }}>
                I already have an account
              </Link>
            </Button>
          </>
        )}
      </div>
    </AuthShell>
  )
}
