import { useForm } from '@tanstack/react-form'
import { useQueryClient } from '@tanstack/react-query'
import { createFileRoute, Link, redirect, useRouter } from '@tanstack/react-router'
import { ArrowRight, ChefHat, Eye, Loader2, Store } from 'lucide-react'
import { useState } from 'react'
import { z } from 'zod'
import { AuthShell } from '@/components/auth-shell'
import { Field } from '@/components/form'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { authClient } from '@/lib/auth-client'
import { viewerQuery } from '@/lib/queries'

const searchSchema = z.object({ redirect: z.string().optional() })

const signInSchema = z.object({
  email: z.email('Enter your email address'),
  password: z.string().min(1, 'Enter your password'),
})

const DEMO_PASSWORD = 'yield-demo-2026'
const DEMO_ACCOUNTS = [
  { email: 'owner@harborstreet.demo', name: 'Maya Torres', role: 'Owner', note: 'Sees everything, including margins', icon: Store },
  { email: 'chef@harborstreet.demo', name: 'Daniel Reyes', role: 'Chef', note: 'Edits recipes, no menu prices or margins', icon: ChefHat },
  { email: 'viewer@harborstreet.demo', name: 'Priya Shah', role: 'Viewer', note: 'Reads everything, changes nothing', icon: Eye },
]

export const Route = createFileRoute('/sign-in')({
  validateSearch: searchSchema,
  beforeLoad: async ({ context }) => {
    const viewer = await context.queryClient.ensureQueryData(viewerQuery)
    if (viewer) throw redirect({ to: '/dashboard' })
  },
  head: () => ({ meta: [{ title: 'Sign in · Yield' }] }),
  component: SignIn,
})

/** Only follow redirects inside this app. */
function safeRedirect(target: string | undefined): string {
  return target && target.startsWith('/') && !target.startsWith('//') ? target : '/dashboard'
}

function SignIn() {
  const search = Route.useSearch()
  const router = useRouter()
  const queryClient = useQueryClient()
  const [error, setError] = useState<string | null>(null)
  const [demoLoading, setDemoLoading] = useState<string | null>(null)

  async function finish() {
    // Remove (not just invalidate): route guards read the cached viewer with ensureQueryData.
    queryClient.removeQueries({ queryKey: ['viewer'] })
    await router.navigate({ href: safeRedirect(search.redirect) })
  }

  async function signIn(email: string, password: string) {
    setError(null)
    const { error } = await authClient.signIn.email({ email, password })
    if (error) {
      setError(error.status === 429 ? 'Too many attempts. Wait a minute and try again.' : 'That email and password don’t match.')
      return false
    }
    await finish()
    return true
  }

  const form = useForm({
    defaultValues: { email: '', password: '' },
    validators: { onSubmit: signInSchema },
    onSubmit: async ({ value }) => {
      await signIn(value.email, value.password)
    },
  })

  return (
    <AuthShell>
      <div className="space-y-1.5">
        <h1 className="display text-[40px]">Sign in</h1>
        <p className="text-sm text-muted-foreground">Welcome back. Pick up where your kitchen left off.</p>
      </div>

      <form
        className="mt-7 grid gap-4"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          void form.handleSubmit()
        }}
      >
        <form.Field name="email">
          {(field) => (
            <Field label="Email" htmlFor="email" errors={field.state.meta.errors}>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.value)}
              />
            </Field>
          )}
        </form.Field>
        <form.Field name="password">
          {(field) => (
            <Field label="Password" htmlFor="password" errors={field.state.meta.errors}>
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.value)}
              />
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
              Sign in
            </Button>
          )}
        </form.Subscribe>
      </form>

      <p className="mt-5 text-center text-sm text-muted-foreground">
        New to Yield?{' '}
        <Link to="/sign-up" className="font-medium text-foreground underline-offset-4 hover:underline">
          Create an account
        </Link>
      </p>

      <div className="mt-9">
        <div className="flex items-center gap-3 text-xs font-medium uppercase tracking-wider text-muted-foreground">
          <span className="h-px flex-1 bg-border" />
          Or try the demo kitchen
          <span className="h-px flex-1 bg-border" />
        </div>
        <ul className="mt-4 grid gap-2">
          {DEMO_ACCOUNTS.map((account) => (
            <li key={account.email}>
              <button
                type="button"
                disabled={demoLoading !== null}
                onClick={async () => {
                  setDemoLoading(account.email)
                  const ok = await signIn(account.email, DEMO_PASSWORD)
                  if (!ok) setDemoLoading(null)
                }}
                className="group surface flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left transition-colors hover:border-brand/40 disabled:opacity-60"
              >
                <span className="grid size-9 place-items-center rounded-lg border border-white/[0.06] bg-white/[0.03] text-muted-foreground transition-colors group-hover:border-brand/30 group-hover:text-brand">
                  {demoLoading === account.email ? <Loader2 className="size-4 animate-spin" /> : <account.icon className="size-4" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">
                    {account.role} <span className="font-normal text-muted-foreground">· {account.name}</span>
                  </span>
                  <span className="block truncate text-[13px] text-muted-foreground">{account.note}</span>
                </span>
                <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
              </button>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-center text-xs text-muted-foreground">
          Harbor Street Kitchen is a sample bistro. Changes you make stay on this computer.
        </p>
      </div>
    </AuthShell>
  )
}
