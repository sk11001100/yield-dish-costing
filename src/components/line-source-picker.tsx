import { Check, ChevronsUpDown, CookingPot } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'

export interface SourceOption {
  id: string
  name: string
  kind: 'ingredient' | 'recipe'
  hint?: string
  disabled?: boolean
}

/** Searchable picker for a recipe line: an ingredient or a batch recipe. */
export function LineSourcePicker({
  value,
  options,
  onChange,
  disabled,
  invalid,
}: {
  value: SourceOption | null
  options: SourceOption[]
  onChange: (option: SourceOption) => void
  disabled?: boolean
  invalid?: boolean
}) {
  const [open, setOpen] = useState(false)
  const ingredients = options.filter((o) => o.kind === 'ingredient')
  const recipes = options.filter((o) => o.kind === 'recipe')
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          disabled={disabled}
          aria-invalid={invalid || undefined}
          className={cn('h-8 w-full justify-between px-2.5 font-normal', !value && 'text-muted-foreground')}
        >
          <span className="flex min-w-0 items-center gap-1.5">
            {value?.kind === 'recipe' && <CookingPot className="size-3.5 shrink-0 text-brand" />}
            <span className="truncate">{value?.name ?? 'Choose an ingredient'}</span>
          </span>
          <ChevronsUpDown className="size-3.5 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[320px] p-0" align="start">
        <Command
          filter={(itemValue, search) => {
            const name = itemValue.split('::')[1] ?? itemValue
            return name.toLowerCase().includes(search.toLowerCase()) ? 1 : 0
          }}
        >
          <CommandInput placeholder="Search ingredients and batch recipes" />
          <CommandList className="max-h-72">
            <CommandEmpty>No match. Add the ingredient first.</CommandEmpty>
            {recipes.length > 0 && (
              <CommandGroup heading="Batch recipes">
                {recipes.map((o) => (
                  <Item key={o.id} option={o} selected={value?.id === o.id} onSelect={() => (onChange(o), setOpen(false))} />
                ))}
              </CommandGroup>
            )}
            <CommandGroup heading="Ingredients">
              {ingredients.map((o) => (
                <Item key={o.id} option={o} selected={value?.id === o.id} onSelect={() => (onChange(o), setOpen(false))} />
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

function Item({ option, selected, onSelect }: { option: SourceOption; selected: boolean; onSelect: () => void }) {
  return (
    <CommandItem value={`${option.id}::${option.name}`} disabled={option.disabled} onSelect={onSelect} className="gap-2">
      <Check className={cn('size-3.5', selected ? 'opacity-100' : 'opacity-0')} />
      <span className="min-w-0 flex-1 truncate">{option.name}</span>
      {option.hint && <span className="text-xs text-muted-foreground">{option.hint}</span>}
    </CommandItem>
  )
}
