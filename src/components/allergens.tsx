import { allergenLabel, type Allergen } from '@/core/allergens'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

export function AllergenChips({ allergens, max = 6, className }: { allergens: Allergen[]; max?: number; className?: string }) {
  if (allergens.length === 0) return <span className={cn('text-[13px] text-muted-foreground', className)}>None</span>
  const shown = allergens.slice(0, max)
  const rest = allergens.slice(max)
  return (
    <span className={cn('flex flex-wrap gap-1', className)}>
      {shown.map((a) => (
        <span key={a} className="rounded border bg-background px-1.5 py-px text-[11.5px] leading-[18px] text-foreground/80">
          {allergenLabel(a, true)}
        </span>
      ))}
      {rest.length > 0 && (
        <Tooltip>
          <TooltipTrigger asChild>
            <span className="rounded border bg-background px-1.5 py-px text-[11.5px] leading-[18px] text-muted-foreground">+{rest.length}</span>
          </TooltipTrigger>
          <TooltipContent>{rest.map((a) => allergenLabel(a, true)).join(', ')}</TooltipContent>
        </Tooltip>
      )}
    </span>
  )
}
