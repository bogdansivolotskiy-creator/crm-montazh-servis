import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { TEAM_ROLE_LABELS, type TeamRole } from '../services/teamService'

interface GrantWorkerAccessModalProps {
  isOpen: boolean
  onClose: () => void
  onCreated: () => Promise<void> | void
}

export default function GrantWorkerAccessModal({
  isOpen,
  onClose,
  onCreated,
}: GrantWorkerAccessModalProps) {
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [role, setRole] = useState<TeamRole>('worker')
  const [specialization, setSpecialization] = useState('')
  const [dailyRate, setDailyRate] = useState('0')
  const [tempPassword, setTempPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [infoMsg, setInfoMsg] = useState<string | null>(null)

  if (!isOpen) return null

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setErrorMsg(null)
    setInfoMsg(null)

    const cleanName = fullName.trim()
    const cleanEmail = email.trim().toLowerCase()
    if (!cleanName || !cleanEmail) {
      setErrorMsg('Вкажіть ім’я та email працівника для доступу в кабінет')
      return
    }

    setSubmitting(true)
    try {
      const { data: fnData, error: fnError } = await supabase.functions.invoke(
        'invite-worker',
        {
          body: {
            email: cleanEmail,
            password: tempPassword.trim() || undefined,
            full_name: cleanName,
            phone: phone.trim() || null,
            role,
            specialization: specialization.trim() || null,
            daily_rate: Number(dailyRate) || 0,
          },
        }
      )

      if (!fnError && fnData?.ok) {
        setInfoMsg(
          `Доступ створено для ${cleanEmail}. Працівник може увійти через форму входу.`
        )
        setFullName('')
        setEmail('')
        setPhone('')
        setSpecialization('')
        setTempPassword('')
        await onCreated()
        return
      }

      const newId = crypto.randomUUID()
      const { error: insertErr } = await supabase.from('profiles').insert({
        id: newId,
        email: cleanEmail,
        full_name: cleanName,
        phone: phone.trim() || null,
        role,
        specialization: specialization.trim() || null,
        daily_rate: Number(dailyRate) || 0,
        is_active: true,
      })

      if (insertErr) {
        throw new Error(insertErr.message)
      }

      setInfoMsg(
        `Профіль створено (${cleanEmail}, роль: ${TEAM_ROLE_LABELS[role]}). Створіть для цього email акаунт у Supabase → Authentication → Users (або розгорніть Edge Function invite-worker) для активації входу.`
      )
      setFullName('')
      setEmail('')
      setPhone('')
      setSpecialization('')
      setTempPassword('')
      await onCreated()
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Не вдалося надати доступ працівнику'
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full p-5 sm:p-6 space-y-4 shadow-xl">
        <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Особистий кабінет
            </div>
            <h3 className="text-lg font-bold text-slate-900">
              Надати доступ працівнику
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-xs px-3 py-1.5 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Закрити
          </button>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">
            {errorMsg}
          </div>
        )}

        {infoMsg && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs">
            {infoMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700">Ім’я та прізвище *</span>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Напр., Олександр Коваль"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Email для входу *</span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="worker@company.com"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Телефон</span>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+380..."
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Роль у кабінеті</span>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as TeamRole)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {(Object.keys(TEAM_ROLE_LABELS) as TeamRole[]).map((r) => (
                  <option key={r} value={r}>
                    {TEAM_ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Денна ставка</span>
              <input
                type="number"
                min="0"
                step="1"
                value={dailyRate}
                onChange={(e) => setDailyRate(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700">Спеціалізація</span>
            <input
              type="text"
              value={specialization}
              onChange={(e) => setSpecialization(e.target.value)}
              placeholder="Монтаж кондиціонерів, сервіс, електрика..."
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700">
              Тимчасовий пароль (необов’язково)
            </span>
            <input
              type="password"
              value={tempPassword}
              onChange={(e) => setTempPassword(e.target.value)}
              placeholder="Мінімум 6 символів (для invite-worker)"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm text-slate-700 cursor-pointer"
            >
              Закрити
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs sm:text-sm font-medium cursor-pointer"
            >
              {submitting ? 'Надання доступу...' : 'Надати доступ'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}