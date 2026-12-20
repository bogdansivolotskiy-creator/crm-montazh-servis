import { useEffect, useMemo, useRef, useState } from 'react'
import type { ProjectMessageRow, ProjectSubmoduleRow } from '../services/largeProjectService'

interface PlanfixProjectChatProps {
  projectId: string
  activeSubmoduleId: string
  submodules: ProjectSubmoduleRow[]
  messages: ProjectMessageRow[]
  currentUserId?: string
  userName?: string
  onSendMessage: (input: {
    body: string
    submoduleId: string | null
  }) => Promise<ProjectMessageRow | void>
  onCreateTaskFromMessage: (prefillTitle: string, prefillDesc?: string) => void
  onError?: (msg: string) => void
}

type StreamFilter = 'all' | 'comments' | 'events'

interface ChatMetaState {
  pinnedIds: string[]
  ackedByMsg: Record<string, string[]>
}

const EMPTY_META: ChatMetaState = {
  pinnedIds: [],
  ackedByMsg: {},
}

function getStorageKey(projectId: string): string {
  return `planfix_chat_meta_${projectId}`
}

function loadChatMeta(projectId: string): ChatMetaState {
  if (!projectId || typeof window === 'undefined') return EMPTY_META
  try {
    const raw = window.localStorage.getItem(getStorageKey(projectId))
    if (!raw) return EMPTY_META
    const parsed = JSON.parse(raw) as Partial<ChatMetaState>
    return {
      pinnedIds: Array.isArray(parsed.pinnedIds) ? parsed.pinnedIds : [],
      ackedByMsg:
        parsed.ackedByMsg && typeof parsed.ackedByMsg === 'object'
          ? parsed.ackedByMsg
          : {},
    }
  } catch {
    return EMPTY_META
  }
}

function saveChatMeta(projectId: string, meta: ChatMetaState): void {
  if (!projectId || typeof window === 'undefined') return
  try {
    window.localStorage.setItem(getStorageKey(projectId), JSON.stringify(meta))
  } catch {
    // ігноруємо помилки квоти сховища
  }
}

export default function PlanfixProjectChat({
  projectId,
  activeSubmoduleId,
  submodules,
  messages,
  currentUserId,
  userName = 'Користувач',
  onSendMessage,
  onCreateTaskFromMessage,
  onError,
}: PlanfixProjectChatProps) {
  const [chatInput, setChatInput] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [streamFilter, setStreamFilter] = useState<StreamFilter>('all')
  const [replyTo, setReplyTo] = useState<ProjectMessageRow | null>(null)
  const [showPinnedBar, setShowPinnedBar] = useState(true)
  const [sendingMsg, setSendingMsg] = useState(false)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [meta, setMeta] = useState<ChatMetaState>(() => loadChatMeta(projectId))

  const listRef = useRef<HTMLDivElement | null>(null)
  const bottomRef = useRef<HTMLDivElement | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const prevProjectIdRef = useRef<string>(projectId)
  const prevCountRef = useRef<number>(messages.length)

  useEffect(() => {
    setMeta(loadChatMeta(projectId))
    setReplyTo(null)
    setSearchQuery('')
  }, [projectId])

  useEffect(() => {
    saveChatMeta(projectId, meta)
  }, [projectId, meta])

  const submoduleMap = useMemo(() => {
    const map = new Map<string, ProjectSubmoduleRow>()
    for (const s of submodules) map.set(s.id, s)
    return map
  }, [submodules])

  const baseSubmoduleMessages = useMemo(() => {
    if (activeSubmoduleId === 'all') return messages
    return messages.filter((m) => m.submodule_id === activeSubmoduleId)
  }, [messages, activeSubmoduleId])

  const pinnedMessages = useMemo(() => {
    if (!meta.pinnedIds.length) return []
    const pinnedSet = new Set(meta.pinnedIds)
    return baseSubmoduleMessages.filter((m) => pinnedSet.has(m.id))
  }, [baseSubmoduleMessages, meta.pinnedIds])

  const visibleMessages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return baseSubmoduleMessages.filter((msg) => {
      const isSystem =
        msg.msg_type === 'status_change' ||
        msg.msg_type === 'system' ||
        msg.msg_type === 'task_created'

      if (streamFilter === 'comments' && isSystem) return false
      if (streamFilter === 'events' && !isSystem) return false

      if (!q) return true
      const subName = msg.submodule_id
        ? submoduleMap.get(msg.submodule_id)?.title || ''
        : ''
      const hay = [msg.body, msg.author_name || '', subName].join(' ').toLowerCase()
      return hay.includes(q)
    })
  }, [baseSubmoduleMessages, streamFilter, searchQuery, submoduleMap])

  useEffect(() => {
    const isProjectChanged = prevProjectIdRef.current !== projectId
    const isNewMessageAdded = messages.length > prevCountRef.current

    prevProjectIdRef.current = projectId
    prevCountRef.current = messages.length

    if (isProjectChanged) {
      bottomRef.current?.scrollIntoView({ behavior: 'auto' })
      return
    }

    if (!isNewMessageAdded || !listRef.current) return

    const el = listRef.current
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight
    const lastMsg = messages[messages.length - 1]
    const isOwnMessage =
      Boolean(currentUserId && lastMsg?.author_id === currentUserId) ||
      lastMsg?.author_name === userName

    if (isOwnMessage || distanceFromBottom < 180) {
      bottomRef.current?.scrollIntoView({
        behavior: distanceFromBottom > 600 ? 'auto' : 'smooth',
      })
    }
  }, [messages, projectId, currentUserId, userName])

  function togglePin(messageId: string) {
    setMeta((prev) => {
      const exists = prev.pinnedIds.includes(messageId)
      return {
        ...prev,
        pinnedIds: exists
          ? prev.pinnedIds.filter((id) => id !== messageId)
          : [...prev.pinnedIds, messageId],
      }
    })
  }

  function toggleAck(messageId: string) {
    const actor = currentUserId || userName || 'user'
    setMeta((prev) => {
      const currentList = prev.ackedByMsg[messageId] || []
      const exists = currentList.includes(actor)
      const nextList = exists
        ? currentList.filter((x) => x !== actor)
        : [...currentList, actor]
      return {
        ...prev,
        ackedByMsg: {
          ...prev.ackedByMsg,
          [messageId]: nextList,
        },
      }
    })
  }

  async function handleCopy(msg: ProjectMessageRow) {
    try {
      await navigator.clipboard.writeText(msg.body)
      setCopiedId(msg.id)
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === msg.id ? null : prev))
      }, 1500)
    } catch {
      // ігноруємо, якщо clipboard заблоковано браузером
    }
  }

  function handleReply(msg: ProjectMessageRow) {
    setReplyTo(msg)
    textareaRef.current?.focus()
  }

  async function submitCurrentInput() {
    const trimmed = chatInput.trim()
    if (!projectId || !trimmed || sendingMsg) return

    const finalBody = replyTo
      ? `> ${replyTo.author_name || 'Учасник'}: ${replyTo.body
          .replace(/\n+/g, ' ')
          .slice(0, 140)}\n\n${trimmed}`
      : trimmed

    setSendingMsg(true)
    try {
      await onSendMessage({
        body: finalBody,
        submoduleId: activeSubmoduleId !== 'all' ? activeSubmoduleId : null,
      })
      setChatInput('')
      setReplyTo(null)
    } catch (err) {
      onError?.(
        err instanceof Error ? err.message : 'Не вдалося надіслати повідомлення'
      )
    } finally {
      setSendingMsg(false)
    }
  }

  async function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault()
    await submitCurrentInput()
  }

  function handleTextareaKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault()
      void submitCurrentInput()
    }
  }

  const activeSubTitle =
    activeSubmoduleId !== 'all'
      ? submoduleMap.get(activeSubmoduleId)?.title || ''
      : ''

  return (
    <div className="lg:col-span-7 flex flex-col rounded-2xl border border-slate-200 bg-white overflow-hidden h-[580px]">
      <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-800 truncate">
              Хроніка об’єкта
              {activeSubTitle ? ` · ${activeSubTitle}` : ''}
            </span>
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-600 font-medium">
              {visibleMessages.length}
            </span>
          </div>

          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setStreamFilter('all')}
              className={`px-2 py-0.5 rounded-md font-medium cursor-pointer ${
                streamFilter === 'all'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              Усе
            </button>
            <button
              type="button"
              onClick={() => setStreamFilter('comments')}
              className={`px-2 py-0.5 rounded-md font-medium cursor-pointer ${
                streamFilter === 'comments'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              Коментарі
            </button>
            <button
              type="button"
              onClick={() => setStreamFilter('events')}
              className={`px-2 py-0.5 rounded-md font-medium cursor-pointer ${
                streamFilter === 'events'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              Події задач
            </button>
          </div>
        </div>

        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Пошук у хроніці (текст, автор, підмодуль)..."
          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-800 placeholder:text-slate-400"
        />
      </div>

      {pinnedMessages.length > 0 && (
        <div className="border-b border-amber-200 bg-amber-50/80 px-3.5 py-2 space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-bold text-amber-900">
            <span>📌 Закріплене ({pinnedMessages.length})</span>
            <button
              type="button"
              onClick={() => setShowPinnedBar((v) => !v)}
              className="text-amber-800 hover:underline cursor-pointer"
            >
              {showPinnedBar ? 'Згорнути' : 'Показати'}
            </button>
          </div>

          {showPinnedBar && (
            <div className="space-y-1 max-h-24 overflow-y-auto pr-1">
              {pinnedMessages.map((pm) => (
                <div
                  key={pm.id}
                  className="flex items-start justify-between gap-2 rounded-lg bg-white/90 border border-amber-200/80 px-2.5 py-1.5 text-xs text-slate-800"
                >
                  <div className="min-w-0">
                    <span className="font-semibold text-slate-900">
                      {pm.author_name || 'Учасник'}:{' '}
                    </span>
                    <span className="line-clamp-2">{pm.body}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => togglePin(pm.id)}
                    title="Відкріпити"
                    className="text-[11px] text-slate-400 hover:text-slate-700 shrink-0 cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div
        ref={listRef}
        className="flex-1 overflow-y-auto p-3.5 space-y-2.5 bg-slate-50/40"
      >
        {visibleMessages.length === 0 ? (
          <div className="text-center text-xs text-slate-400 py-12">
            {searchQuery.trim()
              ? 'За вашим запитом у хроніці нічого не знайдено.'
              : 'У цій стрічці ще немає повідомлень. Напишіть оновлення по об’єкту або поставте задачу.'}
          </div>
        ) : (
          visibleMessages.map((msg) => {
            const subTitle = msg.submodule_id
              ? submoduleMap.get(msg.submodule_id)?.title
              : null
            const isSystem =
              msg.msg_type === 'status_change' ||
              msg.msg_type === 'system' ||
              msg.msg_type === 'task_created'
            const isPinned = meta.pinnedIds.includes(msg.id)
            const acks = meta.ackedByMsg[msg.id] || []
            const actorKey = currentUserId || userName || 'user'
            const isAckedByMe = acks.includes(actorKey)

            const formattedTime = new Date(msg.created_at).toLocaleString('uk-UA', {
              day: '2-digit',
              month: '2-digit',
              hour: '2-digit',
              minute: '2-digit',
            })

            if (isSystem) {
              return (
                <div
                  key={msg.id}
                  className="rounded-xl border border-slate-200/90 bg-slate-100/85 px-3 py-2 text-xs text-slate-700 flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <span className="font-semibold text-slate-900">
                      {msg.author_name || 'Система'}:
                    </span>{' '}
                    <span>{msg.body}</span>
                    {subTitle && (
                      <span className="ml-2 inline-block px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-semibold text-slate-700">
                        {subTitle}
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] text-slate-400 shrink-0">
                    {formattedTime}
                  </span>
                </div>
              )
            }

            return (
              <div
                key={msg.id}
                className={`group rounded-2xl border p-3 transition space-y-1.5 ${
                  isPinned
                    ? 'border-amber-300 bg-amber-50/30'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-xs font-bold text-slate-900 truncate">
                      {msg.author_name || 'Учасник'}
                    </span>
                    {subTitle && (
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-semibold shrink-0">
                        {subTitle}
                      </span>
                    )}
                    {isPinned && (
                      <span className="text-[10px] font-semibold text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded">
                        Закріплено
                      </span>
                    )}
                  </div>

                  <span className="text-[10px] text-slate-400 shrink-0">
                    {formattedTime}
                  </span>
                </div>

                <p className="text-xs sm:text-sm text-slate-800 whitespace-pre-wrap break-words">
                  {msg.body}
                </p>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100 text-[11px]">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => handleReply(msg)}
                      className="text-slate-500 hover:text-slate-900 font-medium cursor-pointer"
                    >
                      ↩ Відповісти
                    </button>

                    <button
                      type="button"
                      onClick={() => toggleAck(msg.id)}
                      className={`font-medium cursor-pointer ${
                        isAckedByMe
                          ? 'text-emerald-700 font-semibold'
                          : 'text-slate-500 hover:text-emerald-700'
                      }`}
                    >
                      ✓ Прийнято{acks.length > 0 ? ` (${acks.length})` : ''}
                    </button>

                    <button
                      type="button"
                      onClick={() => togglePin(msg.id)}
                      className="text-slate-500 hover:text-amber-700 font-medium cursor-pointer"
                    >
                      {isPinned ? 'Відкріпити' : 'Закріпити'}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleCopy(msg)}
                      className="text-slate-500 hover:text-slate-900 font-medium cursor-pointer"
                    >
                      {copiedId === msg.id ? 'Скопійовано' : 'Копіювати'}
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => onCreateTaskFromMessage(msg.body)}
                    className="font-semibold text-blue-600 hover:text-blue-800 hover:underline cursor-pointer"
                  >
                    → Зробити задачею
                  </button>
                </div>
              </div>
            )
          })
        )}
        <div ref={bottomRef} />
      </div>

      <form
        onSubmit={handleFormSubmit}
        className="p-2.5 bg-white border-t border-slate-200 space-y-2"
      >
        {replyTo && (
          <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-100 border border-slate-200 px-3 py-1.5 text-xs text-slate-700">
            <div className="truncate">
              <span className="font-semibold text-slate-900">
                Відповідь для {replyTo.author_name || 'Учасника'}:{' '}
              </span>
              <span>{replyTo.body}</span>
            </div>
            <button
              type="button"
              onClick={() => setReplyTo(null)}
              className="text-slate-500 hover:text-slate-900 font-bold shrink-0 cursor-pointer"
            >
              ✕
            </button>
          </div>
        )}

        <div className="flex items-end gap-2">
          <textarea
            ref={textareaRef}
            rows={2}
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
            onKeyDown={handleTextareaKeyDown}
            placeholder={
              activeSubTitle
                ? `Написати в підмодуль «${activeSubTitle}»... (Ctrl+Enter — надіслати)`
                : 'Написати в хроніку об’єкта... (Ctrl+Enter — надіслати)'
            }
            className="flex-1 resize-none rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm text-slate-900 focus:outline-none focus:border-slate-500"
          />
          <button
            type="submit"
            disabled={sendingMsg || !chatInput.trim()}
            className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs sm:text-sm font-semibold shrink-0 cursor-pointer"
          >
            {sendingMsg ? '...' : 'Надіслати'}
          </button>
        </div>
      </form>
    </div>
  )
}