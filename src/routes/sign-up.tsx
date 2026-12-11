import { useForm } from '@tanstack/react-form'
import { useQueryClient } from '@tanstack/react-query'
import { createFileRoute, Link, redirect, useRouter } from '@tanstack/react-router'
import { Loader2 } from 'lucide-react'
import { useState } from 'react'
import { z } from 'zod'
import { AuthShell } from '@/components/auth-shell'
import { Field } from '@/components/form'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { acceptInviteFn } from '@/functions/team'
import { createKitchenFn } from '@/functions/viewer'
import { authClient } from '@/lib/auth-client'
import { viewerQuery } from '@/lib/queries'

const searchSchema = z.object({ invite: z.string().optional(), email: z.string().optional() })

export const Route = createFileRoute('/sign-up')({
  validateSearch: searchSchema,
  beforeLoad: async ({ context, search }) => {
    const viewer = await context.queryClient.ensureQueryData(viewerQuery)
    if (viewer && !search.invite) throw redirect({ to: '/dashboard' })
  },
  head: () => ({ meta: [{ title: 'Create an account · Yield' }] }),
  component: SignUp,
})

function SignUp() {
  const { invite, email: invitedEmail } = Route.useSearch()
  const router = useRouter()
  const queryClient = useQueryClient()
  const [error, setError] = useState<string | null>(null)

  const schema = z.object({
    name: z.string().trim().min(1, 'Enter your name'),
    business: invite ? z.string() : z.string().trim().min(1, 'Enter your business name'),
    email: z.email('Enter a valid email address'),
    password: z.string().min(8, 'Use at least 8 characters'),
  })

  const form = useForm({
    defaultValues: { name: '', business: '', email: invitedEmail ?? '', password: '' },
    validators: { onSubmit: schema },
    onSubmit: async ({ value }) => {
      setError(null)
      const { error } = await authClient.signUp.email({ name: value.name, email: value.email, password: value.password })
      if (error) {
        setError(error.code === 'USER_ALREADY_EXISTS' || error.status === 422 ? 'An account with this email already exists. Sign in instead.' : (error.message ?? 'Could not create the account.'))
        return
      }
      try {
        if (invite) await acceptInviteFn({ data: { invitationId: invite } })
        else await createKitchenFn({ data: { name: value.business } })
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Your account was created, but setting up the kitchen failed.')
        return
      }
      // Remove (not just invalidate): route guards read the cached viewer with ensureQueryData.
      queryClient.removeQueries({ queryKey: ['viewer'] })
      await router.navigate({ to: '/dashboard' })
    },
  })

  return (
    <AuthShell>
      <div className="space-y-1.5">
        <h1 className="display text-[40px]">{invite ? 'Join your team' : 'Create your account'}</h1>
        <p className="text-sm text-muted-foreground">
          {invite
            ? 'Set a password to accept the invitation.'
            : 'Your kitchen starts with a sample menu you can edit or clear. No card needed.'}
        </p>
      </div>

      <form
        className="mt-7 grid gap-4"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          void form.handleSubmit()
        }}
      >
        <form.Field name="name">
          {(field) => (
            <Field label="Your name" htmlFor="name" errors={field.state.meta.errors}>
              <Input id="name" autoComplete="name" value={field.state.value} onBlur={field.handleBlur} onChange={(e) => field.handleChange(e.target.value)} />
            </Field>
          )}
        </form.Field>
        {!invite && (
          <form.Field name="business">
            {(field) => (
              <Field label="Restaurant or café" htmlFor="business" errors={field.state.meta.errors}>
                <Input id="business" autoComplete="organization" placeholder="e.g. Corner Table Café" value={field.state.value} onBlur={field.handleBlur} onChange={(e) => field.handleChange(e.target.value)} />
              </Field>
            )}
          </form.Field>
        )}
        <form.Field name="email">
          {(field) => (
            <Field label="Email" htmlFor="email" errors={field.state.meta.errors}>
              <Input id="email" type="email" autoComplete="email" readOnly={!!invitedEmail} value={field.state.value} onBlur={field.handleBlur} onChange={(e) => field.handleChange(e.target.value)} />
            </Field>
          )}
        </form.Field>
        <form.Field name="password">
          {(field) => (
            <Field label="Password" htmlFor="password" hint="At least 8 characters." errors={field.state.meta.errors}>
              <Input id="password" type="password" autoComplete="new-password" value={field.state.value} onBlur={field.handleBlur} onChange={(e) => field.handleChange(e.target.value)} />
            </Field>
          )}
        </form.Field>
        {error && (
          <p role="alert" className="rounded-md bg-destructive-soft px-3 py-2 text-[13px] text-destructive">
            {error}
          </p>
        )}
        <form.Subscribe selector={(s) => s.isSubmitting}>
          {(submitting) => (
            <Button type="submit" className="mt-1 w-full" disabled={submitting}>
              {submitting && <Loader2 className="animate-spin" />}
              {invite ? 'Join the team' : 'Create account'}
            </Button>
          )}
        </form.Subscribe>
      </form>

      <p className="mt-5 text-center text-sm text-muted-foreground">
        Already have an account?{' '}
        <Link to="/sign-in" className="font-medium text-foreground underline-offset-4 hover:underline">
          Sign in
        </Link>
      </p>
    </AuthShell>
  )
}
