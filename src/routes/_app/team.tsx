import { useForm } from '@tanstack/react-form'
import { useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { Copy, Link2, Loader2, Plus, Trash2, UserPlus, X } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Field } from '@/components/form'
import { Page, PageHeader, Panel } from '@/components/page'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { CURRENCY_CODES, formatMoney, type Currency } from '@/core/money'
import { can, ROLE_INFO, ROLES, type Role } from '@/core/permissions'
import { inviteSchema, settingsSchema, supplierSchema } from '@/core/schemas'
import { cancelInviteFn, changeRoleFn, createInviteFn, getTeamFn, removeMemberFn, saveSupplierFn, updateSettingsFn } from '@/functions/team'
import { toastError } from '@/lib/errors'
import { formatDate, initials } from '@/lib/format'
import { teamQuery } from '@/lib/queries'

export const Route = createFileRoute('/_app/team')({
  loader: ({ context }) => context.queryClient.ensureQueryData(teamQuery),
  head: () => ({ meta: [{ title: 'Team & settings · Yield' }] }),
  component: TeamPage,
})

type TeamData = Awaited<ReturnType<typeof getTeamFn>>

const STEPS = [1, 5, 10, 25, 50, 100] as const

function TeamPage() {
  const { viewer } = Route.useRouteContext()
  const { data } = useSuspenseQuery(teamQuery)
  const isOwner = viewer.role === 'owner'

  return (
    <Page>
      <PageHeader title="Team & settings" description="Who can see and change what, and how prices are worked out." />
      <div className="grid gap-6">
        <SettingsPanel data={data} canEdit={can(viewer.role, 'editSettings')} />
        <MembersPanel data={data} canManage={isOwner} />
        <SuppliersPanel data={data} canEdit={can(viewer.role, 'editIngredients')} />
      </div>
    </Page>
  )
}

function SettingsPanel({ data, canEdit }: { data: TeamData; canEdit: boolean }) {
  const queryClient = useQueryClient()
  const save = useMutation({
    mutationFn: (v: { name: string; currency: string; defaultTargetPct: number; priceStepCents: (typeof STEPS)[number] }) => updateSettingsFn({ data: v }),
    onSuccess: async () => {
      await queryClient.invalidateQueries()
      toast.success('Settings saved. Every price was recalculated.')
    },
    onError: toastError,
  })
  const form = useForm({
    defaultValues: {
      name: data.organization.name,
      currency: data.settings.currency as string,
      target: String(Math.round(data.settings.defaultTargetPct * 1000) / 10),
      step: String(data.settings.priceStepCents),
    },
    validators: {
      onSubmit: ({ value }) => {
        const r = settingsSchema.safeParse({ name: value.name, currency: value.currency, defaultTargetPct: Number(value.target) / 100, priceStepCents: Number(value.step) })
        if (r.success) return undefined
        const fields: Record<string, string> = {}
        for (const i of r.error.issues) fields[i.path[0] === 'defaultTargetPct' ? 'target' : String(i.path[0])] ??= i.message
        return { fields }
      },
    },
    onSubmit: async ({ value }) => {
      await save.mutateAsync({
        name: value.name.trim(),
        currency: value.currency,
        defaultTargetPct: Number(value.target) / 100,
        priceStepCents: Number(value.step) as (typeof STEPS)[number],
      })
    },
  })
  const currency = data.settings.currency

  return (
    <Panel title="Business" description={canEdit ? undefined : 'Only the owner can change these.'}>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          void form.handleSubmit()
        }}
      >
        <fieldset disabled={!canEdit} className="grid gap-4 px-5 py-5 sm:grid-cols-2 lg:grid-cols-4">
          <form.Field name="name">
            {(f) => (
              <Field label="Business name" htmlFor="biz" errors={f.state.meta.errors} className="sm:col-span-2 lg:col-span-1">
                <Input id="biz" value={f.state.value} onChange={(e) => f.handleChange(e.target.value)} />
              </Field>
            )}
          </form.Field>
          <form.Field name="currency">
            {(f) => (
              <Field label="Currency" htmlFor="currency" hint="Changes how money is shown. Prices aren’t converted.">
                <Select value={f.state.value} onValueChange={(v) => f.handleChange(v)} disabled={!canEdit}>
                  <SelectTrigger id="currency" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CURRENCY_CODES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            )}
          </form.Field>
          <form.Field name="target">
            {(f) => (
              <Field label="Target food cost %" htmlFor="target" errors={f.state.meta.errors} hint="Default for dishes without their own target.">
                <Input id="target" inputMode="decimal" className="num" value={f.state.value} onChange={(e) => f.handleChange(e.target.value)} />
              </Field>
            )}
          </form.Field>
          <form.Field name="step">
            {(f) => (
              <Field label="Round suggested prices up to" htmlFor="step">
                <Select value={f.state.value} onValueChange={(v) => f.handleChange(v)} disabled={!canEdit}>
                  <SelectTrigger id="step" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {STEPS.map((s) => (
                      <SelectItem key={s} value={String(s)}>
                        {formatMoney(s, currency as Currency)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            )}
          </form.Field>
        </fieldset>
        {canEdit && (
          <div className="flex justify-end border-t bg-muted/30 px-5 py-3">
            <form.Subscribe selector={(s) => [s.isSubmitting, s.isDirty] as const}>
              {([submitting, dirty]) => (
                <Button type="submit" size="sm" disabled={submitting || !dirty}>
                  {submitting && <Loader2 className="animate-spin" />} Save settings
                </Button>
              )}
            </form.Subscribe>
          </div>
        )}
      </form>
    </Panel>
  )
}

function inviteLink(id: string) {
  return `${window.location.origin}/invite/${id}`
}

function MembersPanel({ data, canManage }: { data: TeamData; canManage: boolean }) {
  const queryClient = useQueryClient()
  const refresh = () => queryClient.invalidateQueries({ queryKey: teamQuery.queryKey })

  // Optimistic role change: the select updates at once and rolls back if the server refuses.
  const changeRole = useMutation({
    mutationFn: (v: { memberId: string; role: Role }) => changeRoleFn({ data: v }),
    onMutate: async (v) => {
      await queryClient.cancelQueries({ queryKey: teamQuery.queryKey })
      const previous = queryClient.getQueryData<TeamData>(teamQuery.queryKey)
      if (previous) queryClient.setQueryData<TeamData>(teamQuery.queryKey, { ...previous, members: previous.members.map((m) => (m.id === v.memberId ? { ...m, role: v.role } : m)) })
      return { previous }
    },
    onError: (err, _v, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(teamQuery.queryKey, ctx.previous)
      toastError(err)
    },
    onSuccess: () => toast.success('Role updated.'),
    onSettled: refresh,
  })
  const remove = useMutation({
    mutationFn: (memberId: string) => removeMemberFn({ data: { memberId } }),
    onSuccess: async () => {
      await refresh()
      toast.success('Removed from the team.')
    },
    onError: toastError,
  })
  const cancel = useMutation({
    mutationFn: (invitationId: string) => cancelInviteFn({ data: { invitationId } }),
    onSuccess: refresh,
    onError: toastError,
  })

  return (
    <Panel title="Team" description="Owners see everything. Chefs edit recipes and prices but never see menu prices or margins. Viewers only read." actions={canManage && <InviteDialog />}>
      <ul className="divide-y">
        {data.members.map((m) => (
          <li key={m.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
            <Avatar className="size-9">
              <AvatarFallback className="bg-muted text-xs">{initials(m.name)}</AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13.5px] font-medium">
                {m.name} {m.isYou && <span className="font-normal text-muted-foreground">(you)</span>}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                {m.email} · joined {formatDate(m.joinedAt)}
              </p>
            </div>
            {canManage && !m.isYou ? (
              <>
                <Select value={m.role} onValueChange={(role) => changeRole.mutate({ memberId: m.id, role: role as Role })}>
                  <SelectTrigger size="sm" className="w-32" aria-label={`Role for ${m.name}`}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent align="end">
                    {ROLES.map((r) => (
                      <SelectItem key={r} value={r}>
                        <span>{ROLE_INFO[r].label}</span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button variant="ghost" size="icon" className="size-8 text-muted-foreground" aria-label={`Remove ${m.name}`} onClick={() => remove.mutate(m.id)}>
                  <Trash2 />
                </Button>
              </>
            ) : (
              <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium">{ROLE_INFO[m.role].label}</span>
            )}
          </li>
        ))}
        {data.invitations.map((inv) => (
          <li key={inv.id} className="flex flex-wrap items-center gap-3 bg-muted/30 px-5 py-3">
            <span className="grid size-9 place-items-center rounded-full border border-dashed text-muted-foreground">
              <Link2 className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13.5px] font-medium">{inv.email}</p>
              <p className="text-xs text-muted-foreground">
                Invited as {ROLE_INFO[inv.role].label.toLowerCase()} · link works until {formatDate(inv.expiresAt)}
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={async () => {
                await navigator.clipboard.writeText(inviteLink(inv.id))
                toast.success('Invitation link copied.')
              }}
            >
              <Copy /> Copy link
            </Button>
            <Button variant="ghost" size="icon" className="size-8 text-muted-foreground" aria-label="Cancel invitation" onClick={() => cancel.mutate(inv.id)}>
              <X />
            </Button>
          </li>
        ))}
      </ul>
    </Panel>
  )
}

function InviteDialog() {
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [link, setLink] = useState<string | null>(null)
  const invite = useMutation({
    mutationFn: (v: { email: string; role: Role }) => createInviteFn({ data: v }),
    onSuccess: async ({ id }) => {
      setLink(inviteLink(id))
      await queryClient.invalidateQueries({ queryKey: teamQuery.queryKey })
    },
    onError: toastError,
  })
  const form = useForm({
    defaultValues: { email: '', role: 'chef' as Role },
    validators: { onSubmit: inviteSchema },
    onSubmit: async ({ value }) => {
      await invite.mutateAsync(value)
    },
  })

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        if (!o) {
          setLink(null)
          form.reset()
        }
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm">
          <UserPlus /> Invite
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Invite someone</DialogTitle>
          <DialogDescription>Yield doesn’t send email. You get a link to send them yourself, by text or email.</DialogDescription>
        </DialogHeader>
        {link ? (
          <div className="grid gap-3">
            <div className="flex gap-2">
              <Input readOnly value={link} className="num text-xs" onFocus={(e) => e.target.select()} />
              <Button
                type="button"
                variant="outline"
                onClick={async () => {
                  await navigator.clipboard.writeText(link)
                  toast.success('Link copied.')
                }}
              >
                <Copy /> Copy
              </Button>
            </div>
            <p className="text-[13px] text-muted-foreground">The link works for 48 hours, for that email address only.</p>
          </div>
        ) : (
          <form
            id="invite-form"
            noValidate
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault()
              void form.handleSubmit()
            }}
          >
            <form.Field name="email">
              {(f) => (
                <Field label="Email" htmlFor="invite-email" errors={f.state.meta.errors}>
                  <Input id="invite-email" type="email" value={f.state.value} onChange={(e) => f.handleChange(e.target.value)} />
                </Field>
              )}
            </form.Field>
            <form.Field name="role">
              {(f) => (
                <Field label="Role" htmlFor="invite-role" hint={ROLE_INFO[f.state.value].summary}>
                  <Select value={f.state.value} onValueChange={(v) => f.handleChange(v as Role)}>
                    <SelectTrigger id="invite-role" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ROLES.map((r) => (
                        <SelectItem key={r} value={r}>
                          {ROLE_INFO[r].label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              )}
            </form.Field>
          </form>
        )}
        <DialogFooter>
          {link ? (
            <Button type="button" onClick={() => setOpen(false)}>
              Done
            </Button>
          ) : (
            <Button type="submit" form="invite-form" disabled={invite.isPending}>
              {invite.isPending && <Loader2 className="animate-spin" />} Create invitation link
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function SuppliersPanel({ data, canEdit }: { data: TeamData; canEdit: boolean }) {
  return (
    <Panel title="Suppliers" actions={canEdit && <SupplierDialog />}>
      <ul className="divide-y">
        {data.suppliers.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 text-[13px]">
            <div className="min-w-0 flex-1">
              <p className="font-medium">{s.name}</p>
              <p className="text-xs text-muted-foreground">
                {[s.contactName, s.email, s.phone].filter(Boolean).join(' · ')}
              </p>
            </div>
            <span className="text-xs text-muted-foreground">{s.deliveryDays ? `Delivers ${s.deliveryDays}` : ''}</span>
            <span className="num w-28 text-right text-xs text-muted-foreground">{s.ingredientCount} ingredients</span>
            {canEdit && <SupplierDialog supplier={s} />}
          </li>
        ))}
      </ul>
    </Panel>
  )
}

function SupplierDialog({ supplier }: { supplier?: TeamData['suppliers'][number] }) {
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const save = useMutation({
    mutationFn: (v: Parameters<typeof saveSupplierFn>[0]['data']) => saveSupplierFn({ data: v }),
    onSuccess: async () => {
      setOpen(false)
      await queryClient.invalidateQueries({ queryKey: teamQuery.queryKey })
      await queryClient.invalidateQueries({ queryKey: ['ingredients'] })
      toast.success(supplier ? 'Supplier saved.' : 'Supplier added.')
    },
    onError: toastError,
  })
  const form = useForm({
    defaultValues: {
      name: supplier?.name ?? '',
      contactName: supplier?.contactName ?? '',
      email: supplier?.email ?? '',
      phone: supplier?.phone ?? '',
      deliveryDays: supplier?.deliveryDays ?? '',
    },
    onSubmit: async ({ value }) => {
      const payload = {
        id: supplier?.id,
        name: value.name,
        contactName: value.contactName || null,
        email: value.email || null,
        phone: value.phone || null,
        deliveryDays: value.deliveryDays || null,
      }
      const r = supplierSchema.safeParse(payload)
      if (!r.success) {
        toast.error(r.error.issues[0]?.message ?? 'Check the form.')
        return
      }
      await save.mutateAsync(r.data)
    },
  })
  const fields = [
    ['name', 'Name'],
    ['contactName', 'Contact'],
    ['email', 'Email'],
    ['phone', 'Phone'],
    ['deliveryDays', 'Delivery days'],
  ] as const
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {supplier ? (
          <Button variant="ghost" size="sm">
            Edit
          </Button>
        ) : (
          <Button variant="outline" size="sm">
            <Plus /> Add supplier
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{supplier ? supplier.name : 'New supplier'}</DialogTitle>
        </DialogHeader>
        <form
          id="supplier-form"
          noValidate
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            void form.handleSubmit()
          }}
        >
          {fields.map(([name, label]) => (
            <form.Field key={name} name={name}>
              {(f) => (
                <Field label={label} htmlFor={`sup-${name}`}>
                  <Input id={`sup-${name}`} value={f.state.value} onChange={(e) => f.handleChange(e.target.value)} />
                </Field>
              )}
            </form.Field>
          ))}
        </form>
        <DialogFooter>
          <Button type="submit" form="supplier-form" disabled={save.isPending}>
            {save.isPending && <Loader2 className="animate-spin" />} Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
