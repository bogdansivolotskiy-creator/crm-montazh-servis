import { useState } from 'react'
import { supabase } from '../lib/supabase'

interface LoginProps {
  onSuccess?: () => void
}

export default function Login({ onSuccess }: LoginProps) {
  const [isSignUp, setIsSignUp] = useState(false)
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [infoMsg, setInfoMsg] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setErrorMsg(null)
    setInfoMsg(null)
    setLoading(true)

    try {
      const cleanEmail = email.trim()

      if (isSignUp) {
        const cleanName = fullName.trim() || cleanEmail.split('@')[0]
        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            data: { full_name: cleanName },
          },
        })

        if (error) {
          setErrorMsg(error.message)
          return
        }

        if (!data.session) {
          setInfoMsg(
            'Акаунт створено. Перевірте пошту для підтвердження (якщо увімкнено Confirm email у Supabase) або увійдіть.'
          )
          return
        }

        onSuccess?.()
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        })

        if (error) {
          setErrorMsg(error.message)
          return
        }

        onSuccess?.()
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Невідома помилка авторизації')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 flex items-center justify-center p-4">
      <div className="w-full max-w-sm bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="space-y-1">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            CRM Монтаж та Сервіс
          </div>
          <h1 className="text-xl font-bold text-slate-900">
            {isSignUp ? 'Реєстрація користувача' : 'Вхід у систему'}
          </h1>
          <p className="text-xs text-slate-500">
            {isSignUp
              ? 'Створіть обліковий запис для роботи з об’єктами та заявками'
              : 'Введіть email та пароль для доступу до робочого простору'}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {isSignUp && (
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700">
                Ім’я та прізвище
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Наприклад, Олександр Коваль"
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg outline-none focus:border-slate-900"
              />
            </div>
          )}

          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-700">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@company.com"
              className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg outline-none focus:border-slate-900"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-700">Пароль</label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Мінімум 6 символів"
              className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg outline-none focus:border-slate-900"
            />
          </div>

          {errorMsg && (
            <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2.5">
              {errorMsg}
            </div>
          )}

          {infoMsg && (
            <div className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2.5">
              {infoMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full h-10 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-lg transition disabled:opacity-50 cursor-pointer"
          >
            {loading
              ? 'Виконується...'
              : isSignUp
                ? 'Зареєструватися'
                : 'Увійти'}
          </button>
        </form>

        <div className="pt-2 border-t border-slate-100 text-center">
          <button
            type="button"
            onClick={() => {
              setIsSignUp((prev) => !prev)
              setErrorMsg(null)
              setInfoMsg(null)
            }}
            className="text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
          >
            {isSignUp
              ? 'Вже маєте акаунт? Увійти'
              : 'Немає акаунту? Зареєструватися'}
          </button>
        </div>
      </div>
    </div>
  )
}