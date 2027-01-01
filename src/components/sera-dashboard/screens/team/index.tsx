'use client'

import React, { useCallback, useEffect, useState } from 'react'
import {
  BellIcon,
  CoinsIcon,
  DownloadIcon,
  FileCheck2Icon,
  FileSpreadsheetIcon,
  FileTextIcon,
  MessageCircleIcon,
  PlusIcon,
  RefreshCwIcon,
  ShieldCheckIcon,
  Trash2Icon,
  TruckIcon,
  UserPlusIcon,
  UsersIcon,
} from 'lucide-react'

import {
  AppShell,
  Badge,
  Button,
  Card,
  Modal,
  PageHeader,
  SelectField,
  TabPanel,
  Tabs,
  TextField,
  type ScreenProps,
} from '../../shared/kit'

type Tab = 'friends' | 'pos' | 'batta' | 'invoices' | 'passes'
type Props = { tab?: Tab } & ScreenProps

type FriendContact = {
  id: string
  name: string
  phone: string
  group: 'FAMILY' | 'FRIEND' | 'TEAM' | 'DRIVER' | 'CLIENT'
  notes?: string | null
  readonly?: boolean
  access_status?: 'ACTIVE' | 'PENDING' | 'SUSPENDED'
  bot_access_enabled?: boolean
  monthly_quota_used?: number
  monthly_quota_limit?: number
  daily_quota_used?: number
  daily_quota_limit?: number
}

type AirForcePass = {
  id: string
  pass_ref?: string
  driver_name: string
  driver_id_card: string
  vehicle_number: string
  driver_phone?: string | null
  visit_date: string
  status: string
  notes?: string | null
}

type PORecord = {
  id: string
  po_number: string
  vendor?: string
  ref_no?: string
  vehicle_no?: string
  status: string
  payment_status?: string
  invoice_number?: string | null
  invoice_amount?: number | null
  documents?: Array<{ doc_type: string }>
}

type BattaRecord = {
  id: string
  driver_name: string
  trip_date: string
  vehicle_no: string
  route: string
  batta_amount: number
  advance_amount: number
  notes?: string | null
}

const TABS: { value: Tab; label: string }[] = [
  { value: 'friends', label: 'Friends & Contacts' },
  { value: 'pos', label: 'Hayleys POs' },
  { value: 'batta', label: 'Driver Batta' },
  { value: 'invoices', label: 'Invoices' },
  { value: 'passes', label: 'SLAF Passes' },
]

const GROUP_BADGE: Record<FriendContact['group'], { label: string; tone?: 'green' | 'amber' | 'red' }> = {
  FAMILY: { label: 'Family', tone: 'green' },
  TEAM: { label: 'Team' },
  DRIVER: { label: 'Driver', tone: 'amber' },
  FRIEND: { label: 'Friend' },
  CLIENT: { label: 'Client' },
}

export default function Team({ tab: firstTab = 'friends', onNavigate }: Props) {
  const [tab, setTab] = useState<Tab>(firstTab)
  const [contacts, setContacts] = useState<FriendContact[]>([])
  const [passes, setPasses] = useState<AirForcePass[]>([])
  const [pos, setPos] = useState<PORecord[]>([])
  const [battaLogs, setBattaLogs] = useState<BattaRecord[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)

  // Add Contact Modal
  const [addContactOpen, setAddContactOpen] = useState(false)
  const [cName, setCName] = useState('')
  const [cPhone, setCPhone] = useState('')
  const [cGroup, setCGroup] = useState<FriendContact['group']>('FRIEND')
  const [cNotes, setCNotes] = useState('')
  const [savingContact, setSavingContact] = useState(false)

  // Message / Reminder Modal
  const [activeContact, setActiveContact] = useState<FriendContact | null>(null)
  const [actionMode, setActionMode] = useState<'message' | 'reminder'>('message')
  const [msgBody, setMsgBody] = useState('')
  const [remindWhen, setRemindWhen] = useState(() => {
    const d = new Date(Date.now() + 60 * 60 * 1000)
    const pad = (n: number) => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
  })
  const [sendingAction, setSendingAction] = useState(false)

  // New Pass Modal
  const [isPassModalOpen, setIsPassModalOpen] = useState(false)
  const [driverName, setDriverName] = useState('B. M. D. K. Bandara')
  const [driverIdCard, setDriverIdCard] = useState('')
  const [vehicleNumber, setVehicleNumber] = useState('WP PP-8993')
  const [driverPhone, setDriverPhone] = useState('')
  const [visitDate, setVisitDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [passNotes, setPassNotes] = useState('Cargo Delivery to SLAF Katunayake Base')
  const [savingPass, setSavingPass] = useState(false)

  useEffect(() => {
    if (firstTab) setTab(firstTab)
  }, [firstTab])

  useEffect(() => {
    if (!statusMsg) return
    const t = setTimeout(() => setStatusMsg(null), 5000)
    return () => clearTimeout(t)
  }, [statusMsg])

  const loadData = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      if (tab === 'friends') {
        const res = await fetch('/api/friends')
        if (!res.ok) throw new Error('Failed to load friends & team contacts')
        const data = await res.json()
        const saved: FriendContact[] = Array.isArray(data.friends) ? data.friends : []
        const seenTails = new Set(saved.map((c) => c.phone.replace(/\D/g, '').slice(-9)).filter(Boolean))
        const driverContacts: FriendContact[] = (Array.isArray(data.drivers) ? data.drivers : [])
          .filter((d: { driver_phone?: string }) => {
            const tail = String(d.driver_phone || '').replace(/\D/g, '').slice(-9)
            return tail.length >= 9 && !seenTails.has(tail)
          })
          .map((d: { id: string; driver_name: string; driver_phone: string; default_vehicle?: string; driver_id_card?: string }) => ({
            id: `driver-${d.id}`,
            name: d.driver_name,
            phone: String(d.driver_phone).replace(/\D/g, ''),
            group: 'DRIVER' as const,
            notes: [d.default_vehicle, d.driver_id_card].filter(Boolean).join(' • ') || null,
            readonly: true,
          }))
        setContacts([...saved, ...driverContacts])
      } else if (tab === 'passes') {
        const res = await fetch('/api/passes')
        if (!res.ok) throw new Error('Failed to load SLAF passes')
        const data = await res.json()
        setPasses(Array.isArray(data.passes) ? data.passes : [])
      } else if (tab === 'pos' || tab === 'invoices') {
        const res = await fetch('/api/po')
        if (!res.ok) throw new Error('Failed to load Purchase Orders')
        const data = await res.json()
        setPos(Array.isArray(data.pos) ? data.pos : [])
      } else if (tab === 'batta') {
        const res = await fetch('/api/driver-batta')
        if (!res.ok) throw new Error('Failed to load driver batta logs')
        const data = await res.json()
        setBattaLogs(Array.isArray(data.logs) ? data.logs : [])
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed loading live data')
    } finally {
      setLoading(false)
    }
  }, [tab])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!cName.trim() || !cPhone.trim()) return
    try {
      setSavingContact(true)
      const res = await fetch('/api/friends', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'CREATE_FRIEND',
          name: cName.trim(),
          phone: cPhone.trim(),
          group: cGroup,
          notes: cNotes.trim() || undefined,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        alert(data.error || 'Failed to add contact')
        return
      }
      setCName('')
      setCPhone('')
      setCNotes('')
      setAddContactOpen(false)
      setStatusMsg(`Saved ${data.friend?.name || 'contact'} to Friends & Team.`)
      await loadData()
    } finally {
      setSavingContact(false)
    }
  }

  const handleDeleteContact = async (id: string, name: string) => {
    if (!confirm(`Remove ${name} from Friends & Team?`)) return
    setContacts((prev) => prev.filter((c) => c.id !== id))
    await fetch('/api/friends', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'DELETE_FRIEND', id }),
    })
  }

  const handleApproveFriend = async (c: FriendContact) => {
    const res = await fetch('/api/friends', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'APPROVE_FRIEND', id: c.id }),
    })
    if (res.ok) {
      setStatusMsg(`Approved ${c.name} & sent WhatsApp login link.`)
      await loadData()
    }
  }

  const handleToggleBot = async (c: FriendContact) => {
    const nextEnabled = c.bot_access_enabled === false
    const res = await fetch('/api/friends', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'UPDATE_FRIEND',
        id: c.id,
        botAccessEnabled: nextEnabled,
        accessStatus: nextEnabled ? 'ACTIVE' : 'SUSPENDED',
      }),
    })
    if (res.ok) {
      setStatusMsg(`${c.name}'s bot access turned ${nextEnabled ? 'ON' : 'OFF'}.`)
      await loadData()
    }
  }

  const handleSendMagicLink = async (c: FriendContact) => {
    const res = await fetch('/api/friends', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'SEND_MAGIC_LINK', id: c.id }),
    })
    if (res.ok) {
      setStatusMsg(`Sent 1-click WhatsApp login link to ${c.name}.`)
    } else {
      alert('Failed to send login link')
    }
  }

  const handleSendContactAction = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!activeContact || !msgBody.trim()) return
    try {
      setSendingAction(true)
      if (actionMode === 'message') {
        const res = await fetch('/api/friends', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'SEND_MESSAGE',
            phone: activeContact.phone,
            message: msgBody.trim(),
          }),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok || !data.success) {
          alert(data.error || 'Failed to send WhatsApp message')
          return
        }
        setStatusMsg(`WhatsApp message sent to ${activeContact.name}.`)
      } else {
        const res = await fetch('/api/friends', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'SEND_REMINDER',
            name: activeContact.name,
            phone: activeContact.phone,
            title: msgBody.trim(),
            remindAt: new Date(remindWhen).toISOString(),
          }),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok || !data.success) {
          alert(data.error || 'Failed to schedule reminder')
          return
        }
        setStatusMsg(`Scheduled WhatsApp reminder for ${activeContact.name}.`)
        if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('sera:refresh'))
      }
      setMsgBody('')
      setActiveContact(null)
    } finally {
      setSendingAction(false)
    }
  }

  const handleCreatePass = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!driverName.trim() || !driverIdCard.trim() || !vehicleNumber.trim()) return
    try {
      setSavingPass(true)
      const res = await fetch('/api/passes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          driverName: driverName.trim(),
          driverIdCard: driverIdCard.trim(),
          vehicleNumber: vehicleNumber.trim(),
          driverPhone: driverPhone.trim() || undefined,
          visitDate,
          notes: passNotes.trim() || undefined,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        alert(data.error || 'Failed to issue pass')
        return
      }
      if (data.pass) {
        setPasses((prev) => [data.pass, ...prev])
      }
      setIsPassModalOpen(false)
    } finally {
      setSavingPass(false)
    }
  }

  const invoicedPos = pos.filter((p) => p.payment_status === 'INVOICED' || p.payment_status === 'PAID' || (p.invoice_amount || 0) > 0)
  const totalUnpaid = pos
    .filter((p) => p.payment_status === 'INVOICED')
    .reduce((sum, p) => sum + (Number(p.invoice_amount) || 0), 0)
  const totalPaid = pos
    .filter((p) => p.payment_status === 'PAID')
    .reduce((sum, p) => sum + (Number(p.invoice_amount) || 0), 0)

  return (
    <AppShell route={tab === 'passes' ? '/passes' : '/team'} onNavigate={onNavigate} width="wide">
      <PageHeader
        title={tab === 'passes' ? 'Air Force Katunayake SLAF Day Passes' : 'Friends, Team & Fleet'}
        subtitle="Manage friends, family, drivers, WhatsApp reminders, Hayleys POs, batta, invoices, and gate passes in one place."
        action={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" icon={RefreshCwIcon} onClick={() => void loadData()}>
              Refresh
            </Button>
            {tab === 'friends' ? (
              <Button icon={UserPlusIcon} onClick={() => setAddContactOpen(true)}>
                Add contact
              </Button>
            ) : tab === 'passes' ? (
              <Button icon={PlusIcon} onClick={() => setIsPassModalOpen(true)}>
                Issue new pass
              </Button>
            ) : (
              <Button icon={TruckIcon} onClick={() => onNavigate?.('/timetable')}>
                Ammi&apos;s routine
              </Button>
            )}
          </div>
        }
      />

      <Tabs label="Friends and Team section" options={TABS} value={tab} onChange={(v) => setTab(v as Tab)} className="mb-6" />

      {statusMsg && (
        <div className="mb-4 rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {statusMsg}
        </div>
      )}

      {error && (
        <div className="mb-4 rounded-2xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <TabPanel tab={tab}>
        {tab === 'friends' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-ink">
                Friends, Family &amp; Team ({contacts.length})
              </span>
              <Button size="sm" icon={UserPlusIcon} onClick={() => setAddContactOpen(true)}>
                Add person
              </Button>
            </div>

            {loading ? (
              <Card className="p-8 text-center text-sm text-muted">Loading contacts…</Card>
            ) : contacts.length === 0 ? (
              <Card className="p-8 text-center">
                <UsersIcon className="mx-auto size-10 text-accent" />
                <h3 className="mt-3 text-base font-semibold text-ink">No friends or team contacts yet</h3>
                <p className="mt-1 text-sm text-body">
                  Add family members, friends, team staff, or drivers to send WhatsApp messages and scheduled reminders directly.
                </p>
                <div className="mt-4">
                  <Button size="sm" icon={UserPlusIcon} onClick={() => setAddContactOpen(true)}>
                    Add first contact
                  </Button>
                </div>
              </Card>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {contacts.map((c) => {
                  const badge = GROUP_BADGE[c.group] || GROUP_BADGE.FRIEND
                  return (
                    <Card key={c.id} className="flex flex-col justify-between gap-4 p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-soft text-sm font-bold text-accent">
                            {c.name.charAt(0).toUpperCase()}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-ink">{c.name}</p>
                            <p className="truncate text-xs text-muted tabular-nums">+{c.phone}</p>
                          </div>
                        </div>
                        <Badge tone={badge.tone}>{badge.label}</Badge>
                      </div>

                      {c.notes && <p className="text-xs text-body">{c.notes}</p>}

                      {!c.readonly && (
                        <div className="space-y-2 rounded-xl bg-field px-3 py-2 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-muted">
                              {c.access_status === 'PENDING'
                                ? '⏳ Pending approval'
                                : c.bot_access_enabled === false || c.access_status === 'SUSPENDED'
                                  ? '⏸ Bot OFF'
                                  : '🟢 Bot ON'}
                            </span>
                            <span className="tabular-nums text-muted">
                              {c.monthly_quota_used ?? 0} / {c.monthly_quota_limit ?? 100} msgs
                            </span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-line">
                            <div
                              className="h-full rounded-full bg-accent transition-all"
                              style={{
                                width: `${Math.min(100, Math.round(((c.monthly_quota_used ?? 0) / Math.max(1, c.monthly_quota_limit ?? 100)) * 100))}%`,
                              }}
                            />
                          </div>
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {c.access_status === 'PENDING' ? (
                              <Button size="sm" onClick={() => void handleApproveFriend(c)}>
                                Approve
                              </Button>
                            ) : (
                              <>
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  onClick={() => void handleToggleBot(c)}
                                >
                                  {c.bot_access_enabled === false ? 'Turn Bot ON' : 'Turn Bot OFF'}
                                </Button>
                                <Button
                                  size="sm"
                                  variant="soft"
                                  onClick={() => void handleSendMagicLink(c)}
                                >
                                  Login Link
                                </Button>
                              </>
                            )}
                          </div>
                        </div>
                      )}

                      <div className="flex items-center gap-2 border-t border-line pt-3">
                        <Button
                          size="sm"
                          variant="soft"
                          icon={MessageCircleIcon}
                          className="flex-1"
                          onClick={() => {
                            setActiveContact(c)
                            setActionMode('message')
                            setMsgBody('')
                          }}
                        >
                          Message
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          icon={BellIcon}
                          className="flex-1"
                          onClick={() => {
                            setActiveContact(c)
                            setActionMode('reminder')
                            setMsgBody('')
                          }}
                        >
                          Remind
                        </Button>
                        {!c.readonly && (
                          <button
                            type="button"
                            aria-label={`Delete ${c.name}`}
                            onClick={() => void handleDeleteContact(c.id, c.name)}
                            className="grid size-8 shrink-0 place-items-center rounded-lg text-muted hover:bg-field hover:text-danger"
                          >
                            <Trash2Icon className="size-4" />
                          </button>
                        )}
                      </div>
                    </Card>
                  )
                })}
              </div>
            )}
          </div>
        )}

        {tab === 'passes' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-ink">Gate Security Passes ({passes.length})</span>
              <Button size="sm" icon={PlusIcon} onClick={() => setIsPassModalOpen(true)}>
                New SLAF Pass
              </Button>
            </div>

            {loading ? (
              <Card className="p-8 text-center text-sm text-muted">Loading SLAF passes…</Card>
            ) : passes.length === 0 ? (
              <Card className="p-8 text-center">
                <ShieldCheckIcon className="mx-auto size-10 text-emerald-600" />
                <h3 className="mt-3 text-base font-semibold text-ink">No Gate Passes Issued</h3>
                <p className="mt-1 text-sm text-body">
                  Issue an official SLAF Air Force Day Pass for your driver and vehicle.
                </p>
              </Card>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {passes.map((p) => (
                  <Card key={p.id} className="p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="grid size-8 place-items-center rounded-lg bg-emerald-100 text-emerald-800">
                          <ShieldCheckIcon className="size-4" />
                        </span>
                        <div>
                          <span className="block text-sm font-semibold text-ink">
                            {p.pass_ref || p.id.slice(0, 8)}
                          </span>
                          <span className="block text-xs text-muted">{p.visit_date}</span>
                        </div>
                      </div>
                      <Badge tone={p.status === 'EMAILED' || p.status === 'APPROVED' ? 'green' : 'amber'}>
                        {p.status}
                      </Badge>
                    </div>
                    <div className="mt-3 space-y-1 border-t border-line pt-2 text-xs text-body">
                      <div className="flex justify-between">
                        <span className="text-muted">Driver:</span>
                        <span className="font-medium text-ink">
                          {p.driver_name} ({p.driver_id_card})
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted">Vehicle:</span>
                        <span className="font-medium text-ink">{p.vehicle_number}</span>
                      </div>
                      {p.notes && <div className="pt-1 italic text-muted">{p.notes}</div>}
                    </div>
                    <div className="mt-3 flex justify-end border-t border-line pt-2">
                      <a
                        href={`/api/passes/${p.id}/download`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink hover:bg-field"
                      >
                        <DownloadIcon className="size-3" /> Download PDF
                      </a>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'pos' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-ink">Purchase Orders &amp; Dispatch Files</span>
              <span className="text-xs text-muted">{pos.length} orders tracked</span>
            </div>

            {loading ? (
              <Card className="p-8 text-center text-sm text-muted">Loading live Purchase Orders…</Card>
            ) : pos.length === 0 ? (
              <Card className="p-8 text-center">
                <FileSpreadsheetIcon className="mx-auto size-10 text-brand" />
                <h3 className="mt-3 text-base font-semibold text-ink">No POs Found</h3>
                <p className="mt-1 text-sm text-body">
                  Sync emails or add a PO from the Classic PO &amp; Transport View.
                </p>
              </Card>
            ) : (
              <div className="space-y-2">
                {pos.slice(0, 50).map((po) => (
                  <Card key={po.id} className="flex flex-wrap items-center justify-between gap-4 p-4">
                    <div className="flex items-center gap-3">
                      <div className="grid size-9 place-items-center rounded-xl bg-brand-soft text-accent">
                        <FileTextIcon className="size-5" />
                      </div>
                      <div>
                        <span className="block text-sm font-semibold text-ink">
                          PO {po.po_number} {po.ref_no ? `• ${po.ref_no}` : ''}
                        </span>
                        <span className="block text-xs text-muted">
                          {po.vendor || 'Hayleys'} • {po.vehicle_no || 'No vehicle'} • {po.documents?.length || 0} doc(s)
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      {po.invoice_amount ? (
                        <span className="text-sm font-semibold tabular-nums text-ink">
                          LKR {Number(po.invoice_amount).toLocaleString()}
                        </span>
                      ) : null}
                      <Badge tone={po.status === 'SUBMITTED' ? 'green' : 'amber'}>{po.status}</Badge>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'batta' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-ink">Driver Trip Allowances &amp; Batta</span>
              <span className="text-xs text-muted">{battaLogs.length} record(s)</span>
            </div>

            {loading ? (
              <Card className="p-8 text-center text-sm text-muted">Loading driver batta logs…</Card>
            ) : battaLogs.length === 0 ? (
              <Card className="p-8 text-center">
                <CoinsIcon className="mx-auto size-10 text-amber-500" />
                <h3 className="mt-3 text-base font-semibold text-ink">No Batta Logs Yet</h3>
                <p className="mt-1 text-sm text-body">Driver trip allowances and advances will appear here.</p>
              </Card>
            ) : (
              <div className="space-y-2">
                {battaLogs.map((log) => (
                  <Card key={log.id} className="flex items-center justify-between gap-3 p-4">
                    <div>
                      <span className="block text-sm font-semibold text-ink">
                        {log.driver_name} • {log.vehicle_no}
                      </span>
                      <span className="block text-xs text-muted">
                        {log.trip_date} • {log.route || log.notes || 'Trip batta'}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="block text-sm font-bold tabular-nums text-success">
                        LKR {Number(log.batta_amount || 0).toLocaleString()}
                      </span>
                      {log.advance_amount > 0 && (
                        <span className="block text-[11px] tabular-nums text-muted">
                          Adv: LKR {Number(log.advance_amount).toLocaleString()}
                        </span>
                      )}
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'invoices' && (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Card className="p-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-muted">Unpaid (Invoiced)</span>
                  <FileCheck2Icon className="size-4 text-accent" />
                </div>
                <div className="mt-3 text-2xl font-bold tabular-nums text-ink">
                  LKR {totalUnpaid.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                </div>
                <div className="mt-1 text-xs text-muted">
                  {pos.filter((p) => p.payment_status === 'INVOICED').length} invoice(s) awaiting payment
                </div>
              </Card>

              <Card className="p-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-muted">Paid / Settled</span>
                  <CoinsIcon className="size-4 text-success" />
                </div>
                <div className="mt-3 text-2xl font-bold tabular-nums text-success">
                  LKR {totalPaid.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                </div>
                <div className="mt-1 text-xs text-muted">
                  {pos.filter((p) => p.payment_status === 'PAID').length} invoice(s) settled
                </div>
              </Card>
            </div>

            {invoicedPos.length > 0 && (
              <div className="space-y-2">
                {invoicedPos.slice(0, 30).map((po) => (
                  <Card key={po.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                    <div>
                      <span className="block text-sm font-semibold text-ink">
                        {po.invoice_number || `PO ${po.po_number}`}
                      </span>
                      <span className="block text-xs text-muted">
                        {po.vendor || 'Hayleys'} • PO {po.po_number} • {po.vehicle_no || '—'}
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-sm font-bold tabular-nums text-ink">
                        LKR {Number(po.invoice_amount || 0).toLocaleString()}
                      </span>
                      <Badge tone={po.payment_status === 'PAID' ? 'green' : 'amber'}>
                        {po.payment_status || 'INVOICED'}
                      </Badge>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </div>
        )}
      </TabPanel>

      {/* Add Friend / Team Contact Modal */}
      <Modal
        open={addContactOpen}
        onClose={() => setAddContactOpen(false)}
        title="Add friend or team member"
        subtitle="Save a contact so Sera can message or remind them on WhatsApp."
        footer={
          <>
            <Button variant="ghost" onClick={() => setAddContactOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleAddContact} disabled={savingContact || !cName.trim() || !cPhone.trim()}>
              {savingContact ? 'Saving…' : 'Save contact'}
            </Button>
          </>
        }
      >
        <form onSubmit={handleAddContact} className="space-y-4">
          <TextField label="Name" value={cName} onChange={(e) => setCName(e.target.value)} required placeholder="e.g. Ammi, Bandara, Kasun" />
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField label="WhatsApp Number" value={cPhone} onChange={(e) => setCPhone(e.target.value)} required placeholder="0774139621" />
            <SelectField label="Group" value={cGroup} onChange={(e) => setCGroup(e.target.value as FriendContact['group'])}>
              <option value="FAMILY">Family</option>
              <option value="FRIEND">Friend</option>
              <option value="TEAM">Team</option>
              <option value="DRIVER">Driver</option>
              <option value="CLIENT">Client</option>
            </SelectField>
          </div>
          <TextField label="Notes (optional)" value={cNotes} onChange={(e) => setCNotes(e.target.value)} placeholder="e.g. Lorry WP PP-8993 driver" />
        </form>
      </Modal>

      {/* Send WhatsApp Message / Reminder Modal */}
      <Modal
        open={Boolean(activeContact)}
        onClose={() => setActiveContact(null)}
        title={actionMode === 'message' ? `Message ${activeContact?.name}` : `Remind ${activeContact?.name}`}
        subtitle={`WhatsApp: +${activeContact?.phone}`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setActiveContact(null)}>
              Cancel
            </Button>
            <Button onClick={handleSendContactAction} disabled={sendingAction || !msgBody.trim()}>
              {sendingAction ? 'Sending…' : actionMode === 'message' ? 'Send WhatsApp' : 'Schedule Reminder'}
            </Button>
          </>
        }
      >
        <form onSubmit={handleSendContactAction} className="space-y-4">
          {actionMode === 'reminder' && (
            <TextField
              label="When"
              type="datetime-local"
              value={remindWhen}
              onChange={(e) => setRemindWhen(e.target.value)}
              required
            />
          )}
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-body">
              {actionMode === 'message' ? 'Message' : 'What to remind them about'}
            </span>
            <textarea
              rows={3}
              required
              value={msgBody}
              onChange={(e) => setMsgBody(e.target.value)}
              placeholder={
                actionMode === 'message'
                  ? 'Type your WhatsApp message…'
                  : 'e.g. Please check tyre pressure before tomorrow trip'
              }
              className="block w-full resize-y rounded-xl border border-slate-200 bg-surface px-3.5 py-2.5 text-sm text-ink"
            />
          </label>
        </form>
      </Modal>

      {/* Issue SLAF Pass Modal */}
      <Modal
        open={isPassModalOpen}
        onClose={() => setIsPassModalOpen(false)}
        title="Issue Air Force SLAF Day Pass"
        subtitle="Security pass for Katunayake Air Force Base"
        footer={
          <>
            <Button variant="ghost" onClick={() => setIsPassModalOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleCreatePass} disabled={savingPass}>
              {savingPass ? 'Issuing…' : 'Issue Pass'}
            </Button>
          </>
        }
      >
        <form onSubmit={handleCreatePass} className="space-y-4">
          <TextField label="Driver Full Name" value={driverName} onChange={(e) => setDriverName(e.target.value)} required />
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField
              label="Driver NIC / ID Card"
              value={driverIdCard}
              onChange={(e) => setDriverIdCard(e.target.value)}
              placeholder="e.g. 870920326V"
              required
            />
            <TextField
              label="Vehicle Registration No."
              value={vehicleNumber}
              onChange={(e) => setVehicleNumber(e.target.value)}
              required
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField label="Driver Phone (optional)" value={driverPhone} onChange={(e) => setDriverPhone(e.target.value)} />
            <TextField label="Date of Visit" type="date" value={visitDate} onChange={(e) => setVisitDate(e.target.value)} required />
          </div>
          <TextField label="Purpose / Notes" value={passNotes} onChange={(e) => setPassNotes(e.target.value)} />
        </form>
      </Modal>
    </AppShell>
  )
}
