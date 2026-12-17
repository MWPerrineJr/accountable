import { useRef, useState } from 'react'
import type { PersonWithPassword } from '@/api'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { displayName } from '@/lib/people'

/**
 * The temporary password of someone just added or reset, to pass on. It's shown this once and
 * kept nowhere else, so nothing but Done closes it (R34). The page it's on sees to Back.
 */
export function TemporaryPassword({
  given,
  onDone,
}: {
  given: PersonWithPassword
  onDone: () => void
}) {
  const password = useRef<HTMLElement>(null)
  const [copyMessage, setCopyMessage] = useState('')

  async function copy() {
    try {
      await navigator.clipboard.writeText(given.temporary_password)
      setCopyMessage('Copied.')
    } catch {
      // Refused, or no clipboard at all, as at an address that isn't https.
      getSelection()?.selectAllChildren(password.current!)
      setCopyMessage('Press Ctrl or Cmd and C to copy.')
    }
  }

  return (
    // Escape and a click outside ask to close it through onOpenChange, which isn't given.
    <Dialog open>
      <DialogContent className="sm:max-w-lg" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle className="text-lg">Temporary password</DialogTitle>
        </DialogHeader>
        <DialogDescription asChild>
          <div className="grid gap-3">
            <code
              ref={password}
              className="rounded-md bg-panel px-4 py-3 text-center font-mono text-xl font-medium text-ink"
            >
              {given.temporary_password}
            </code>{' '}
            <p>Pass this on to {displayName(given.person)}. It won't be shown again.</p>
          </div>
        </DialogDescription>
        <DialogFooter className="items-center">
          <p role="status" className="mr-auto text-xs font-medium text-muted-text">
            {copyMessage}
          </p>
          <Button variant="outline" onClick={() => void copy()}>
            Copy
          </Button>
          <Button onClick={onDone}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
