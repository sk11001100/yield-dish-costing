import { Link, useRouter, type ErrorComponentProps } from '@tanstack/react-router'
import { TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'

/** Shown when a page can't load, e.g. a role without access or a deleted item. Uses the server's message. */
export function ErrorView({ error, reset }: ErrorComponentProps) {
  const router = useRouter()
  const message = error instanceof Error && error.message ? error.message : 'Something went wrong while loading this page.'
  return (
    <div className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-3 px-6 text-center">
      <span className="grid size-10 place-items-center rounded-full bg-destructive-soft text-destructive">
        <TriangleAlert className="size-5" />
      </span>
      <h1 className="text-lg font-semibold">This page couldn’t be shown</h1>
      <p className="text-sm text-muted-foreground">{message}</p>
      <div className="mt-2 flex gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            reset()
            void router.invalidate()
          }}
        >
          Try again
        </Button>
        <Button asChild size="sm">
          <Link to="/dashboard">Dashboard</Link>
        </Button>
      </div>
    </div>
  )
}
