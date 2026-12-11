import { useQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { BookOpenText, Carrot, CookingPot, CornerDownLeft, Search } from 'lucide-react'
import { useEffect, useState, type ComponentType } from 'react'
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { ingredientsQuery, recipesQuery } from '@/lib/queries'

export interface PageLink {
  to: string
  label: string
  icon: ComponentType<{ className?: string }>
}

/** ⌘K / Ctrl+K: jump to any screen, dish, batch recipe or ingredient. */
export function CommandMenu({ pages }: { pages: PageLink[] }) {
  const [open, setOpen] = useState(false)
  const navigate = useNavigate()
  // Loaded only once the menu is opened.
  const recipes = useQuery({ ...recipesQuery, enabled: open })
  const ingredients = useQuery({ ...ingredientsQuery, enabled: open })

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        setOpen((o) => !o)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const go = (to: string, params?: Record<string, string>) => {
    setOpen(false)
    void navigate({ to, params } as never)
  }

  const dishes = recipes.data?.items.filter((r) => r.kind === 'dish') ?? []
  const preps = recipes.data?.items.filter((r) => r.kind === 'prep') ?? []

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="group flex h-9 w-full items-center gap-2 rounded-lg border bg-white/[0.03] px-2.5 text-[13px] text-muted-foreground transition-colors hover:border-border-strong hover:text-foreground"
      >
        <Search className="size-3.5" />
        <span className="flex-1 text-left">Search</span>
        <kbd className="num rounded border bg-white/[0.04] px-1.5 py-px text-[10.5px] text-muted-foreground">Ctrl K</kbd>
      </button>
      <CommandDialog open={open} onOpenChange={setOpen} title="Search Yield" description="Jump to a screen, dish, batch recipe or ingredient">
        <CommandInput placeholder="Search dishes, ingredients, screens…" />
        <CommandList className="max-h-[420px]">
          <CommandEmpty>Nothing matches.</CommandEmpty>
          <CommandGroup heading="Go to">
            {pages.map((p) => (
              <CommandItem key={p.to} value={`page ${p.label}`} onSelect={() => go(p.to)}>
                <p.icon className="size-4" />
                {p.label}
              </CommandItem>
            ))}
          </CommandGroup>
          {dishes.length > 0 && (
            <CommandGroup heading="Dishes">
              {dishes.map((r) => (
                <CommandItem key={r.id} value={`dish ${r.name}`} onSelect={() => go('/recipes/$id', { id: r.id })}>
                  <BookOpenText className="size-4" />
                  {r.name}
                  <span className="ml-auto text-xs text-muted-foreground">{r.category}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          )}
          {preps.length > 0 && (
            <CommandGroup heading="Batch recipes">
              {preps.map((r) => (
                <CommandItem key={r.id} value={`batch ${r.name}`} onSelect={() => go('/recipes/$id', { id: r.id })}>
                  <CookingPot className="size-4" />
                  {r.name}
                </CommandItem>
              ))}
            </CommandGroup>
          )}
          {(ingredients.data?.items.length ?? 0) > 0 && (
            <CommandGroup heading="Ingredients">
              {ingredients.data!.items.map((i) => (
                <CommandItem key={i.id} value={`ingredient ${i.name} ${i.supplierSku ?? ''}`} onSelect={() => go('/ingredients/$id', { id: i.id })}>
                  <Carrot className="size-4" />
                  {i.name}
                  <span className="ml-auto text-xs text-muted-foreground">{i.supplierName}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          )}
        </CommandList>
        <div className="flex items-center gap-3 border-t px-3 py-2 text-[11.5px] text-muted-foreground">
          <span className="flex items-center gap-1">
            <CornerDownLeft className="size-3" /> open
          </span>
          <span>Esc to close</span>
        </div>
      </CommandDialog>
    </>
  )
}
