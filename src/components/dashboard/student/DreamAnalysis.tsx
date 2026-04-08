'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Film,
  Mic,
  Moon,
  RefreshCw,
  Send,
  Sparkles,
  Square,
  Video,
} from 'lucide-react'

import { Card, CardContent } from '@/components/ui/card'

/* ----------------------------- config ----------------------------- */

const N8N_BASE =
  process.env.NEXT_PUBLIC_N8N_BASE_URL?.replace(/\/$/, '') || 'http://localhost:5678'

const CONFIG = {
  webhookUrl: `${N8N_BASE}/webhook/dream-analysis`,
  videoStatusUrl: `${N8N_BASE}/webhook/dream-video-status`,
  saveVideoUrl: `${N8N_BASE}/webhook/save-dream-video`,
  pollInterval: 10000,
  pollMaxAttempts: 30,
}

/* ----------------------------- types ----------------------------- */

type Role = 'user' | 'ai'

type Message = {
  id: string
  role: Role
  content: string
}

type StressLevel = 'none' | 'low' | 'moderate' | 'high'

type AnalysisPayload = {
  output?: string
  stress_level?: StressLevel
  key_themes?: string[]
  summary?: string
  videoStatus?: 'generating' | 'ready' | string
  videoUrl?: string
}

type VideoState =
  | { kind: 'idle' }
  | { kind: 'loading'; attempt: number }
  | { kind: 'ready'; url: string }
  | { kind: 'error'; message: string }

type Status =
  | { kind: 'idle'; text: string }
  | { kind: 'processing'; text: string }
  | { kind: 'connected'; text: string }
  | { kind: 'error'; text: string }

/* ----------------------------- suggestions ----------------------------- */

const SUGGESTIONS = [
  {
    emoji: '💭',
    label: 'Examen stressant',
    text: "J'ai rêvé que je passais un examen mais je ne trouvais pas la salle de classe et je courais partout dans les couloirs en panique.",
  },
  {
    emoji: '🦋',
    label: 'Rêve de vol',
    text: "J'ai rêvé que je volais au-dessus d'une forêt immense avec des arbres lumineux, je me sentais libre et heureux.",
  },
  {
    emoji: '🌀',
    label: 'Poursuite',
    text: "J'ai rêvé que j'étais poursuivi dans un labyrinthe sombre par une ombre, j'avais très peur et je ne trouvais pas la sortie.",
  },
]

const STRESS_META: Record<StressLevel, { label: string; percent: number; tone: string }> = {
  none: { label: 'Aucun', percent: 5, tone: 'from-emerald-500 to-teal-400' },
  low: { label: 'Faible', percent: 25, tone: 'from-emerald-500 to-amber-300' },
  moderate: { label: 'Modéré', percent: 55, tone: 'from-amber-400 to-orange-400' },
  high: { label: 'Élevé', percent: 85, tone: 'from-orange-500 to-rose-500' },
}

/* ----------------------------- component ----------------------------- */

export function DreamAnalysis() {
  const [messages, setMessages] = useState<Message[]>([])
  const [draft, setDraft] = useState('')
  const [isProcessing, setIsProcessing] = useState(false)
  const [isTyping, setIsTyping] = useState(false)
  const [status, setStatus] = useState<Status>({ kind: 'idle', text: 'Prêt' })
  const [video, setVideo] = useState<VideoState>({ kind: 'idle' })
  const [analysis, setAnalysis] = useState<{
    stress_level?: StressLevel
    key_themes?: string[]
    summary?: string
  }>({})

  const chatRef = useRef<HTMLDivElement>(null)
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const recognitionRef = useRef<any>(null)
  const [listening, setListening] = useState(false)

  /* autoscroll */
  useEffect(() => {
    if (chatRef.current) {
      chatRef.current.scrollTop = chatRef.current.scrollHeight
    }
  }, [messages, isTyping])

  /* cleanup poll timer */
  useEffect(() => {
    return () => {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current)
    }
  }, [])

  /* ----------------------------- helpers ----------------------------- */

  const stopVideoPolling = useCallback(() => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current)
      pollTimerRef.current = null
    }
  }, [])

  const appendMessage = useCallback((role: Role, content: string) => {
    setMessages((prev) => [
      ...prev,
      { id: `${role}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, role, content },
    ])
  }, [])

  const resetPanels = useCallback(() => {
    setVideo({ kind: 'idle' })
    setAnalysis({})
  }, [])

  const startVideoPolling = useCallback(() => {
    stopVideoPolling()
    let attempt = 0
    setVideo({ kind: 'loading', attempt: 0 })

    pollTimerRef.current = setInterval(async () => {
      attempt += 1
      setVideo({ kind: 'loading', attempt })
      try {
        const resp = await fetch(CONFIG.videoStatusUrl)
        if (!resp.ok) throw new Error(`Status ${resp.status}`)
        const data = await resp.json()
        if (data?.ready && data?.videoUrl) {
          stopVideoPolling()
          setVideo({ kind: 'ready', url: data.videoUrl })
          setStatus({ kind: 'connected', text: 'Analyse + vidéo terminées' })
          appendMessage(
            'ai',
            '🎬 La vidéo de votre rêve est prête ! Regardez-la dans le panneau de droite.',
          )
          return
        }
      } catch (err) {
        // silent — continue polling
      }
      if (attempt >= CONFIG.pollMaxAttempts) {
        stopVideoPolling()
        setVideo({
          kind: 'error',
          message: 'La génération de la vidéo prend plus de temps que prévu.',
        })
        setStatus({ kind: 'connected', text: 'Analyse terminée — vidéo en attente' })
      }
    }, CONFIG.pollInterval)
  }, [stopVideoPolling, appendMessage])

  /* ----------------------------- send ----------------------------- */

  const sendDream = useCallback(
    async (override?: string) => {
      const text = (override ?? draft).trim()
      if (!text || isProcessing) return

      setIsProcessing(true)
      stopVideoPolling()
      resetPanels()

      // reset saved video URL on backend (fire & forget)
      fetch(CONFIG.saveVideoUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ videoUrl: null }),
      }).catch(() => {})

      appendMessage('user', text)
      setDraft('')
      if (textareaRef.current) textareaRef.current.style.height = 'auto'
      setIsTyping(true)
      setStatus({ kind: 'processing', text: 'Analyse en cours...' })

      try {
        const response = await fetch(CONFIG.webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chatInput: text }),
        })
        if (!response.ok) throw new Error(`Erreur serveur: ${response.status}`)
        const data: AnalysisPayload = await response.json()

        setIsTyping(false)
        appendMessage('ai', data.output || JSON.stringify(data))

        if (data.stress_level || data.key_themes || data.summary) {
          setAnalysis({
            stress_level: data.stress_level,
            key_themes: data.key_themes,
            summary: data.summary,
          })
        }

        if (data.videoStatus === 'generating') {
          setStatus({ kind: 'processing', text: 'Analyse terminée — vidéo en cours...' })
          startVideoPolling()
        } else if (data.videoUrl) {
          setVideo({ kind: 'ready', url: data.videoUrl })
          setStatus({ kind: 'connected', text: 'Analyse + vidéo terminées' })
        } else {
          setStatus({ kind: 'connected', text: 'Analyse terminée' })
        }
      } catch (err: any) {
        setIsTyping(false)
        appendMessage(
          'ai',
          `Erreur de connexion : ${err?.message ?? 'inconnue'}\n\nVérifiez que n8n est démarré et que le workflow est activé.`,
        )
        setStatus({ kind: 'error', text: 'Erreur de connexion' })
      } finally {
        setIsProcessing(false)
      }
    },
    [draft, isProcessing, stopVideoPolling, resetPanels, appendMessage, startVideoPolling],
  )

  const resetSession = useCallback(() => {
    stopVideoPolling()
    setMessages([])
    setDraft('')
    setIsProcessing(false)
    setIsTyping(false)
    setStatus({ kind: 'idle', text: 'Prêt' })
    resetPanels()
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop()
      } catch {}
    }
    setListening(false)
  }, [stopVideoPolling, resetPanels])

  /* speech recognition */
  const toggleListening = useCallback(() => {
    if (typeof window === 'undefined') return
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
    if (!SpeechRecognition) {
      alert(
        "La reconnaissance vocale n'est pas supportée par ce navigateur. Essayez Chrome ou Edge.",
      )
      return
    }

    if (listening && recognitionRef.current) {
      recognitionRef.current.stop()
      setListening(false)
      return
    }

    const rec = new SpeechRecognition()
    rec.lang = 'fr-FR'
    rec.continuous = true
    rec.interimResults = true

    let finalText = draft ? draft + ' ' : ''
    rec.onresult = (event: any) => {
      let interim = ''
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0].transcript
        if (event.results[i].isFinal) finalText += transcript + ' '
        else interim += transcript
      }
      const combined = (finalText + interim).trim()
      setDraft(combined)
      if (textareaRef.current) {
        textareaRef.current.style.height = 'auto'
        textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 140)}px`
      }
    }
    rec.onerror = () => setListening(false)
    rec.onend = () => setListening(false)

    recognitionRef.current = rec
    rec.start()
    setListening(true)
  }, [listening, draft])

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      sendDream()
    }
  }

  const onInput = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setDraft(e.target.value)
    const el = e.target
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`
  }

  /* ----------------------------- derived ----------------------------- */

  const statusBadge = useMemo(() => {
    const base =
      'inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium'
    switch (status.kind) {
      case 'processing':
        return {
          className: `${base} border-violet-200 bg-violet-50 text-violet-700`,
          dotClassName: 'h-2 w-2 animate-pulse rounded-full bg-violet-500',
        }
      case 'connected':
        return {
          className: `${base} border-emerald-200 bg-emerald-50 text-emerald-700`,
          dotClassName: 'h-2 w-2 rounded-full bg-emerald-500',
        }
      case 'error':
        return {
          className: `${base} border-rose-200 bg-rose-50 text-rose-700`,
          dotClassName: 'h-2 w-2 rounded-full bg-rose-500',
        }
      default:
        return {
          className: `${base} border-slate-200 bg-slate-50 text-slate-500`,
          dotClassName: 'h-2 w-2 rounded-full bg-slate-400',
        }
    }
  }, [status])

  /* ----------------------------- render ----------------------------- */

  return (
    <div className="space-y-6">
      {/* ------------------ Header card ------------------ */}
      <Card className="overflow-hidden rounded-[28px] border border-white/60 bg-white/85 shadow-[0_8px_30px_rgba(148,163,184,0.12)]">
        <CardContent className="flex flex-col gap-4 p-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-400 text-white shadow-md">
              <Moon className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-violet-500">
                Dream<span className="italic">Scope</span>
              </p>
              <p className="text-sm text-slate-500">Analyse psychologique assistée par IA</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className={statusBadge.className}>
              <span className={statusBadge.dotClassName} />
              {status.text}
            </span>
            <button
              onClick={resetSession}
              className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Nouvelle analyse
            </button>
          </div>
        </CardContent>
      </Card>

      {/* ------------------ Main grid ------------------ */}
      <div className="grid gap-6 xl:grid-cols-3">
        {/* --- LEFT : chat --- */}
        <div className="xl:col-span-2">
          <Card className="flex h-[620px] flex-col rounded-[28px] border border-white/60 bg-white/85 shadow-[0_8px_30px_rgba(148,163,184,0.12)]">
            <CardContent className="flex h-full flex-col gap-4 p-6">
              <div className="border-b border-slate-100 pb-4">
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-violet-500">
                  Récit du rêve
                </p>
                <h2 className="mt-1 text-xl font-semibold text-slate-800">Décrivez votre rêve</h2>
                <p className="mt-1 text-sm text-slate-500">
                  Racontez les lieux, les émotions, les personnes ou objets présents
                </p>
              </div>

              {/* chat area */}
              <div
                ref={chatRef}
                className="flex-1 space-y-4 overflow-y-auto rounded-2xl bg-gradient-to-b from-slate-50/60 to-white p-4"
              >
                {messages.length === 0 ? (
                  <WelcomeState onPick={(text) => sendDream(text)} />
                ) : (
                  messages.map((m) => <ChatBubble key={m.id} message={m} />)
                )}
                {isTyping && <TypingBubble />}
              </div>

              {/* input */}
              <div className="rounded-2xl border border-slate-100 bg-slate-50/70 p-3">
                <div className="mb-2 flex items-center gap-2 text-xs text-slate-500">
                  <button
                    onClick={toggleListening}
                    disabled={isProcessing}
                    className={`inline-flex h-8 w-8 items-center justify-center rounded-full transition ${
                      listening
                        ? 'bg-rose-500 text-white shadow-md'
                        : 'bg-white text-violet-600 shadow-sm hover:bg-violet-50'
                    } disabled:cursor-not-allowed disabled:opacity-50`}
                    title={listening ? 'Arrêter la dictée' : 'Dicter votre rêve'}
                  >
                    {listening ? (
                      <Square className="h-3.5 w-3.5 fill-white" />
                    ) : (
                      <Mic className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <div>
                    <p className="font-medium text-slate-600">
                      {listening ? 'Dictée en cours…' : 'Dicter votre rêve'}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      La transcription apparaîtra dans le champ ci-dessous
                    </p>
                  </div>
                </div>

                <div className="flex items-end gap-2">
                  <textarea
                    ref={textareaRef}
                    rows={2}
                    value={draft}
                    onChange={onInput}
                    onKeyDown={onKeyDown}
                    disabled={isProcessing}
                    placeholder="Décrivez votre rêve ici... (Entrée pour envoyer, Shift+Entrée pour un saut de ligne)"
                    className="flex-1 resize-none rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 placeholder:text-slate-400 focus:border-violet-300 focus:outline-none focus:ring-2 focus:ring-violet-100 disabled:opacity-60"
                  />
                  <button
                    onClick={() => sendDream()}
                    disabled={!draft.trim() || isProcessing}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-400 px-4 py-2.5 text-sm font-medium text-white shadow-md transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Send className="h-4 w-4" />
                    Envoyer
                  </button>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* --- RIGHT : video + analysis --- */}
        <div>
          <Card className="flex h-[620px] flex-col rounded-[28px] border border-white/60 bg-white/85 shadow-[0_8px_30px_rgba(148,163,184,0.12)]">
            <CardContent className="flex h-full flex-col gap-4 p-6">
              <div className="flex items-start justify-between border-b border-slate-100 pb-4">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-violet-500">
                    Résultats IA
                  </p>
                  <h2 className="mt-1 text-xl font-semibold text-slate-800">Vidéo &amp; analyse</h2>
                  <p className="mt-1 text-sm text-slate-500">Généré à partir de votre récit</p>
                </div>
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-50 text-violet-500">
                  <Sparkles className="h-4 w-4" />
                </div>
              </div>

              <div className="flex-1 space-y-4 overflow-y-auto pr-1">
                <VideoPanel state={video} />
                <AnalysisPanel analysis={analysis} />
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}

/* ----------------------------- sub components ----------------------------- */

function WelcomeState({ onPick }: { onPick: (text: string) => void }) {
  return (
    <div className="flex h-full flex-col items-center justify-center py-10 text-center">
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-violet-100">
        <Moon className="h-6 w-6 text-violet-500" />
      </div>
      <p className="text-base font-medium text-slate-700">Bienvenue dans DreamScope</p>
      <p className="mt-1 max-w-md text-sm text-slate-500">
        Décrivez votre rêve en détail et l&apos;IA analysera votre récit pour en révéler les
        significations.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        {SUGGESTIONS.map((s) => (
          <button
            key={s.label}
            onClick={() => onPick(s.text)}
            className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:border-violet-200 hover:bg-violet-50 hover:text-violet-700"
          >
            <span>{s.emoji}</span>
            {s.label}
          </button>
        ))}
      </div>
    </div>
  )
}

function ChatBubble({ message }: { message: Message }) {
  const isUser = message.role === 'user'
  return (
    <div className={`flex gap-3 ${isUser ? 'flex-row-reverse' : 'flex-row'}`}>
      <div
        className={`flex h-8 w-8 flex-none items-center justify-center rounded-full text-[11px] font-bold ${
          isUser
            ? 'bg-gradient-to-br from-indigo-500 to-violet-400 text-white'
            : 'bg-violet-100 text-violet-600'
        }`}
      >
        {isUser ? 'Moi' : 'IA'}
      </div>
      <div
        className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-sm leading-relaxed shadow-sm ${
          isUser
            ? 'bg-gradient-to-br from-indigo-500 to-violet-400 text-white'
            : 'border border-slate-100 bg-white text-slate-700'
        }`}
      >
        {message.content}
      </div>
    </div>
  )
}

function TypingBubble() {
  return (
    <div className="flex gap-3">
      <div className="flex h-8 w-8 flex-none items-center justify-center rounded-full bg-violet-100 text-[11px] font-bold text-violet-600">
        IA
      </div>
      <div className="flex items-center gap-1 rounded-2xl border border-slate-100 bg-white px-4 py-3 shadow-sm">
        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-violet-400 [animation-delay:-0.3s]" />
        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-violet-400 [animation-delay:-0.15s]" />
        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-violet-400" />
      </div>
    </div>
  )
}

function VideoPanel({ state }: { state: VideoState }) {
  return (
    <div>
      <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
        <Film className="h-3.5 w-3.5 text-violet-500" />
        Vidéo du rêve
      </p>
      <div className="flex aspect-video w-full items-center justify-center overflow-hidden rounded-2xl border border-slate-100 bg-gradient-to-br from-violet-50 to-indigo-50">
        {state.kind === 'idle' && (
          <div className="flex flex-col items-center gap-2 px-4 text-center">
            <Video className="h-8 w-8 text-violet-300" />
            <p className="text-xs text-slate-500">
              La vidéo apparaîtra ici après l&apos;analyse
            </p>
          </div>
        )}
        {state.kind === 'loading' && (
          <div className="flex flex-col items-center gap-3 px-4 text-center">
            <div className="h-8 w-8 animate-spin rounded-full border-[3px] border-violet-200 border-t-violet-500" />
            <p className="text-xs font-medium text-slate-600">Génération en cours...</p>
            <p className="text-[10px] text-slate-400">
              Tentative {state.attempt}/{CONFIG.pollMaxAttempts}
            </p>
          </div>
        )}
        {state.kind === 'error' && (
          <div className="flex flex-col items-center gap-2 px-4 text-center">
            <AlertTriangle className="h-8 w-8 text-amber-500" />
            <p className="text-xs text-slate-600">{state.message}</p>
          </div>
        )}
        {state.kind === 'ready' && (
          <video
            key={state.url}
            src={state.url}
            controls
            className="h-full w-full object-cover"
          />
        )}
      </div>
    </div>
  )
}

function AnalysisPanel({
  analysis,
}: {
  analysis: { stress_level?: StressLevel; key_themes?: string[]; summary?: string }
}) {
  const hasSomething =
    analysis.stress_level || (analysis.key_themes && analysis.key_themes.length > 0) || analysis.summary

  if (!hasSomething) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 p-4 text-center">
        <p className="text-xs text-slate-400">
          Le résumé, les thèmes et le niveau de stress apparaîtront ici après l&apos;analyse.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {analysis.stress_level && (
        <div className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm">
          <div className="mb-1 flex items-baseline justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Niveau de stress
            </p>
            <p className="text-sm font-semibold text-slate-700">
              {STRESS_META[analysis.stress_level].label}
            </p>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
            <div
              className={`h-full rounded-full bg-gradient-to-r transition-all duration-700 ${
                STRESS_META[analysis.stress_level].tone
              }`}
              style={{ width: `${STRESS_META[analysis.stress_level].percent}%` }}
            />
          </div>
        </div>
      )}

      {analysis.key_themes && analysis.key_themes.length > 0 && (
        <div className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Thèmes psychologiques
          </p>
          <div className="flex flex-wrap gap-1.5">
            {analysis.key_themes.map((t) => (
              <span
                key={t}
                className="rounded-full bg-violet-50 px-3 py-1 text-xs font-medium text-violet-700"
              >
                {t}
              </span>
            ))}
          </div>
        </div>
      )}

      {analysis.summary && (
        <div className="rounded-2xl border border-slate-100 bg-gradient-to-br from-white to-violet-50/50 p-4 shadow-sm">
          <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            <CheckCircle2 className="h-3 w-3 text-emerald-500" />
            Résumé du rêve
          </p>
          <p className="text-xs leading-relaxed text-slate-600">{analysis.summary}</p>
        </div>
      )}
    </div>
  )
}