import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select'
import { UNITS, type Unit } from '@/core/units'
import { cn } from '@/lib/utils'

const UNIT_GROUPS: { label: string; units: Unit[] }[] = [
  { label: 'Weight', units: ['g', 'kg', 'oz', 'lb'] },
  { label: 'Volume', units: ['ml', 'l', 'tsp', 'tbsp', 'fl_oz', 'cup', 'qt', 'gal'] },
  { label: 'Count', units: ['ea', 'dozen'] },
]

/** Unit picker. Pass `units` to limit the choice (e.g. to units a recipe line can convert). */
export function UnitSelect({
  id,
  value,
  onChange,
  disabled,
  units,
  className,
  size,
}: {
  id?: string
  value: Unit
  onChange: (u: Unit) => void
  disabled?: boolean
  units?: Unit[]
  className?: string
  size?: "sm" | "default"
}) {
  const allowed = units ? new Set(units) : null
  return (
    <Select value={value} onValueChange={(v) => onChange(v as Unit)} disabled={disabled}>
      <SelectTrigger id={id} size={size} className={cn("w-full", className)}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {UNIT_GROUPS.map((g) => ({ ...g, units: g.units.filter((u) => !allowed || allowed.has(u)) })).filter((g) => g.units.length > 0).map((g) => (
          <SelectGroup key={g.label}>
            <SelectLabel>{g.label}</SelectLabel>
            {g.units.map((u) => (
              <SelectItem key={u} value={u}>
                {UNITS[u].label}
              </SelectItem>
            ))}
          </SelectGroup>
        ))}
      </SelectContent>
    </Select>
  )
}

