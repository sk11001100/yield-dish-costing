import { toast } from 'sonner'

/** The message to show for a failed server call. */
export function errorMessage(err: unknown): string {
  if (err instanceof Error && err.message) return err.message
  if (typeof err === 'string') return err
  return 'Something went wrong. Please try again.'
}

export function toastError(err: unknown) {
  toast.error(errorMessage(err))
}
