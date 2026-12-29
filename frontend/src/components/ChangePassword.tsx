import { useState, type FormEvent } from 'react'
import { useMutation } from '@tanstack/react-query'
import { api, ApiError, type User } from '../api/client'
import { waitText } from '../lib/format'
import { Button, ErrorState, Field, Input, Modal, useToast } from './ui'

export function ChangePassword({ user, onClose }: { user: User; onClose: () => void }) {
  const toast = useToast()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [show, setShow] = useState(false)
  const [err, setErr] = useState<{ current?: string; next?: string }>({})
  const change = useMutation({
    mutationFn: () => api.changePassword({ current_password: current, new_password: next }),
    onSuccess: () => {
      toast('Password changed. Everywhere else is logged out.')
      onClose()
    },
    onError: (e) => { if ((e as ApiError).status === 422) setErr({ current: 'That is not your current password.' }) },
  })
  function submit(e: FormEvent) {
    e.preventDefault()
    const bytes = new TextEncoder().encode(next).length // the server counts bytes
    const er: typeof err = {}
    if (!current) er.current = 'Enter your current password.'
    if (bytes < 10 || bytes > 128) er.next = 'Use 10 to 128 characters.'
    else if (next === current) er.next = 'Pick one that differs from the current password.'
    setErr(er)
    if (!Object.keys(er).length) change.mutate()
  }
  const failed = change.error as ApiError | null
  const type = show ? 'text' : 'password'
  return (
    <Modal title="Change password" description="You stay logged in here. Every other browser has to log in again." onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-4">
        {failed && failed.status !== 422 && <ErrorState compact message={failed.status === 429 ? `Too many attempts. Try again in ${waitText(failed.retryAfter)}.` : failed.message} />}
        {/* Tells password managers which login this is. */}
        <input type="text" name="username" autoComplete="username" value={user.email} readOnly hidden />
        <Field label="Current password" error={err.current}>
          {(p) => <Input {...p} invalid={p.invalid} data-autofocus type={type} value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" />}
        </Field>
        <Field label="New password" error={err.next} hint="At least 10 characters. A short sentence works well.">
          {(p) => <Input {...p} invalid={p.invalid} type={type} value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" />}
        </Field>
        <label className="flex min-h-10 w-fit cursor-pointer items-center gap-2.5"><input type="checkbox" className="size-4 accent-[var(--accent)]" checked={show} onChange={(e) => setShow(e.target.checked)} />Show passwords</label>
        <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={change.isPending}>{change.isPending ? 'Changing…' : 'Change password'}</Button>
        </div>
      </form>
    </Modal>
  )
}
