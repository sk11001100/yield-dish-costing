import { useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute, Link, Outlet, redirect, useRouter, useRouterState } from '@tanstack/react-router'
import {
  BookOpenText, ChevronsUpDown, FlaskConical, Grid2x2, LayoutDashboard, LogOut, Carrot, ReceiptText, Settings2, Upload,
} from 'lucide-react'
import { can, ROLE_INFO, type Permission } from '@/core/permissions'
import { CommandMenu } from '@/components/command-menu'
import { LogoMark } from '@/components/logo'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader, SidebarInset,
  SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarProvider, SidebarTrigger,
} from '@/components/ui/sidebar'
import { authClient } from '@/lib/auth-client'
import { initials } from '@/lib/format'
import { viewerQuery } from '@/lib/queries'

export const Route = createFileRoute('/_app')({
  beforeLoad: async ({ context, location }) => {
    const viewer = await context.queryClient.ensureQueryData(viewerQuery)
    if (!viewer) throw redirect({ to: '/sign-in', search: { redirect: location.href } })
    return { viewer }
  },
  component: AppLayout,
})

interface NavItem {
  to: string
  label: string
  icon: typeof LayoutDashboard
  needs?: Permission
}

const NAV: { label: string; items: NavItem[] }[] = [
  {
    label: 'Kitchen',
    items: [
      { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { to: '/ingredients', label: 'Ingredients', icon: Carrot },
      { to: '/recipes', label: 'Recipes', icon: BookOpenText },
      { to: '/import', label: 'Price import', icon: Upload },
    ],
  },
  {
    label: 'Menu',
    items: [
      { to: '/menu', label: 'Menu pricing', icon: ReceiptText, needs: 'seeMargins' },
      { to: '/engineering', label: 'Menu engineering', icon: Grid2x2, needs: 'seeMargins' },
      { to: '/what-if', label: 'What-if', icon: FlaskConical, needs: 'seeMargins' },
    ],
  },
]

function AppLayout() {
  const { data: viewer } = useSuspenseQuery(viewerQuery)
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  if (!viewer) return null
  const groups = NAV.map((g) => ({ ...g, items: g.items.filter((i) => !i.needs || can(viewer.role, i.needs)) })).filter((g) => g.items.length > 0)
  const pages = [...groups.flatMap((g) => g.items), { to: '/team', label: 'Team & settings', icon: Settings2 }]
  const isActive = (to: string) => pathname === to || pathname.startsWith(`${to}/`)

  return (
    <SidebarProvider>
      <Sidebar variant="inset" collapsible="offcanvas" className="border-none">
        <SidebarHeader className="gap-3 px-3 pt-4 pb-1">
          <Link to="/dashboard" className="flex items-center gap-2.5 rounded-lg px-1 py-1">
            <LogoMark className="size-8" />
            <span className="min-w-0">
              <span className="block truncate text-[14px] leading-tight font-semibold text-foreground">{viewer.organization.name}</span>
              <span className="mt-0.5 block text-[12px] leading-tight text-muted-foreground">{ROLE_INFO[viewer.role].label} workspace</span>
            </span>
          </Link>
          <CommandMenu pages={pages} />
        </SidebarHeader>
        <SidebarContent className="px-1">
          {groups.map((group) => (
            <SidebarGroup key={group.label}>
              <SidebarGroupLabel className="label text-[10.5px] text-muted-foreground/70">{group.label}</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu className="gap-0.5">
                  {group.items.map((item) => (
                    <SidebarMenuItem key={item.to}>
                      <SidebarMenuButton
                        asChild
                        isActive={isActive(item.to)}
                        className="h-8 rounded-sm text-[13.5px] text-sidebar-foreground data-[active=true]:bg-white/[0.06] data-[active=true]:font-medium data-[active=true]:text-foreground data-[active=true]:shadow-[inset_3px_0_0_var(--brand)] data-[active=true]:[&>svg]:text-brand"
                      >
                        <Link to={item.to}>
                          <item.icon />
                          <span>{item.label}</span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          ))}
          <SidebarGroup className="mt-auto">
            <SidebarGroupContent>
              <SidebarMenu>
                <SidebarMenuItem>
                  <SidebarMenuButton
                    asChild
                    isActive={isActive('/team')}
                    className="h-8 rounded-sm text-[13.5px] text-sidebar-foreground data-[active=true]:bg-white/[0.06] data-[active=true]:font-medium data-[active=true]:text-foreground data-[active=true]:shadow-[inset_3px_0_0_var(--brand)] data-[active=true]:[&>svg]:text-brand"
                  >
                    <Link to="/team">
                      <Settings2 />
                      <span>Team & settings</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>
        <SidebarFooter className="p-3">
          <UserMenu name={viewer.user.name} email={viewer.user.email} />
        </SidebarFooter>
      </Sidebar>
      <SidebarInset className="min-w-0 border bg-background md:peer-data-[variant=inset]:rounded-md md:peer-data-[variant=inset]:shadow-none">
        <header className="sticky top-0 z-20 flex h-12 items-center gap-2 border-b bg-background/80 px-4 backdrop-blur md:hidden">
          <SidebarTrigger />
          <span className="truncate text-sm font-medium">{viewer.organization.name}</span>
        </header>
        <Outlet />
      </SidebarInset>
    </SidebarProvider>
  )
}

function UserMenu({ name, email }: { name: string; email: string }) {
  const router = useRouter()
  const queryClient = useQueryClient()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="flex w-full items-center gap-2.5 rounded-lg p-1.5 text-left outline-none hover:bg-white/[0.05] focus-visible:ring-2 focus-visible:ring-ring">
        <Avatar className="size-8">
          <AvatarFallback className="bg-brand/15 text-xs font-medium text-brand">{initials(name)}</AvatarFallback>
        </Avatar>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-medium">{name}</span>
          <span className="block truncate text-xs text-muted-foreground">{email}</span>
        </span>
        <ChevronsUpDown className="size-4 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="w-56">
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Signed in as {email}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to="/team">
            <Settings2 /> Team & settings
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={async () => {
            await authClient.signOut()
            queryClient.clear()
            await router.navigate({ to: '/sign-in' })
          }}
        >
          <LogOut /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
