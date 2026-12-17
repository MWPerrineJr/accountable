import { useQueryClient } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import type { FieldValues, Path, UseFormSetError } from 'react-hook-form'
import { toast } from 'sonner'
import { ApiError } from '@/api'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'

const CONFLICT = 409
const NOT_FOUND = 404
const OUT_OF_DATE = [CONFLICT, NOT_FOUND]

/** The Add and Edit dialog around a form. */
export function FormDialog({
  open,
  onOpenChange,
  title,
  onSubmit,
  saving,
  formError,
  children,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  onSubmit: () => void
  saving: boolean
  formError?: string
  children: ReactNode
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Radix focuses the first field when the dialog opens, so no field needs autoFocus. */}
      <DialogContent className="sm:max-w-lg">
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault()
            onSubmit()
          }}
          className="grid gap-5"
        >
          <DialogHeader>
            <DialogTitle className="text-lg">{title}</DialogTitle>
            <DialogDescription className="sr-only">Fields marked * are required.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4">{children}</div>
          {formError && (
            <p role="alert" className="text-sm font-medium text-alert-text">
              {formError}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving…' : 'Save'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** A label, the input, and the field's message under it. */
export function Field({
  id,
  label,
  required,
  error,
  className,
  children,
}: {
  id: string
  label: string
  required?: boolean
  error?: string
  className?: string
  children: ReactNode
}) {
  return (
    <div className={`grid gap-1.5 ${className ?? ''}`}>
      <Label htmlFor={id} className="text-xs font-medium text-muted-text">
        {label}
        {required && ' *'}
      </Label>
      {children}
      {error && (
        <p id={`${id}-error`} className="text-xs font-medium text-alert-text">
          {error}
        </p>
      )}
    </div>
  )
}

/** Puts each of the server's messages under its field, and returns any that has no field here. */
export function showFieldErrors<T extends FieldValues>(
  error: ApiError,
  setError: UseFormSetError<T>,
  fields: string[],
): string | undefined {
  const messages = Object.entries(error.fieldErrors)
  if (messages.length === 0) return error.message
  const other: string[] = []
  for (const [field, message] of messages) {
    if (fields.includes(field)) setError(field as Path<T>, { message })
    else other.push(message)
  }
  return other.join(' ') || undefined
}

/**
 * Saves a form: refreshes every query afterwards, and on a 422 puts each message under its
 * field. A save refused because the record changed or went also refreshes, so the page behind
 * the form shows how it is now. Returns the message to show above the buttons when it isn't about one field.
 */
export function useSaveHandler<T extends FieldValues>(
  setError: UseFormSetError<T>,
  fields: string[],
) {
  const queryClient = useQueryClient()
  return async (save: () => Promise<unknown>): Promise<{ ok: boolean; message?: string }> => {
    try {
      await save()
      await queryClient.invalidateQueries()
      return { ok: true }
    } catch (error) {
      if (!(error instanceof ApiError)) throw error
      if (OUT_OF_DATE.includes(error.status)) void queryClient.invalidateQueries()
      if (Object.keys(error.fieldErrors).length === 0) toast.error(error.message)
      return { ok: false, message: showFieldErrors(error, setError, fields) }
    }
  }
}
