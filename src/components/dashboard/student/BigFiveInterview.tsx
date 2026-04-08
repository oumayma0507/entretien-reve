'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  BarChart3,
  CheckCircle2,
  Mic,
  MessageCircle,
  Play,
  RefreshCw,
  Send,
  Sparkles,
  Square,
  Timer,
} from 'lucide-react'

import { Card, CardContent } from '@/components/ui/card'

/* ----------------------------- types & data ----------------------------- */

type Trait = 'O' | 'C' | 'E' | 'A' | 'N'

type Question = {
  id: number
  trait: Trait
  text: string
}

type Exchange = {
  id: string
  role: 'assistant' | 'user'
  content: string
  at: number
}

type Scores = Record<Trait, number>

const TRAIT_META: Record<
  Trait,
  { label: string; subtitle: string; color: string; barFrom: string; barTo: string }
> = {
  O: {
    label: 'Ouverture',
    subtitle: 'Curiosité, imagination, créativité',
    color: 'text-violet-700',
    barFrom: 'from-violet-500',
    barTo: 'to-indigo-400',
  },
  C: {
    label: 'Conscienciosité',
    subtitle: 'Organisation, discipline, fiabilité',
    color: 'text-indigo-700',
    barFrom: 'from-indigo-500',
    barTo: 'to-sky-400',
  },
  E: {
    label: 'Extraversion',
    subtitle: 'Sociabilité, énergie, enthousiasme',
    color: 'text-fuchsia-700',
    barFrom: 'from-fuchsia-500',
    barTo: 'to-pink-400',
  },
  A: {
    label: 'Agréabilité',
    subtitle: 'Empathie, coopération, bienveillance',
    color: 'text-emerald-700',
    barFrom: 'from-emerald-500',
    barTo: 'to-teal-400',
  },
  N: {
    label: 'Névrosisme',
    subtitle: 'Sensibilité au stress, émotivité',
    color: 'text-rose-700',
    barFrom: 'from-rose-500',
    barTo: 'to-orange-400',
  },
}

const QUESTIONS: Question[] = [
  { id: 1, trait: 'O', text: "Parlez-moi d'une expérience récente qui a stimulé votre curiosité ou votre imagination." },
  { id: 2, trait: 'C', text: "Comment organisez-vous vos études et vos tâches au quotidien ? Donnez un exemple concret." },
  { id: 3, trait: 'E', text: "Dans quel type de situations sociales vous sentez-vous le plus à l'aise ? Pourquoi ?" },
  { id: 4, trait: 'A', text: "Racontez un moment où vous avez aidé quelqu'un qui en avait besoin. Qu'avez-vous ressenti ?" },
  { id: 5, trait: 'N', text: "Comment réagissez-vous face à une période de stress ou d'incertitude importante ?" },
  { id: 6, trait: 'O', text: "Quel sujet, œuvre ou idée vous passionne en ce moment, et qu'est-ce qui vous attire dedans ?" },
  { id: 7, trait: 'C', text: "Décrivez un objectif à long terme que vous poursuivez et les étapes que vous avez mises en place." },
  { id: 8, trait: 'E', text: "Préférez-vous travailler en groupe ou seul ? Expliquez ce qui vous donne le plus d'énergie." },
  { id: 9, trait: 'A', text: "Face à un désaccord avec un proche, comment essayez-vous habituellement de résoudre la situation ?" },
  { id: 10, trait: 'N', text: "Quand vous repensez à une erreur passée, comment cela vous affecte-t-il aujourd'hui ?" },
]

const POSITIVE_WORDS = [
  'aime',
  'adore',
  'passionne',
  'curieux',
  'créatif',
  'organisé',
  'rigoureux',
  'planifie',
  'ami',
  'groupe',
  'ensemble',
  'aide',
  'écoute',
  'empathie',
  'calme',
  'serein',
  'confiance',
]

const NEGATIVE_WORDS = ['stress', 'anxieux', 'peur', 'triste', 'fatigué', 'seul', 'colère', 'inquiet']

/* ----------------------------- helpers ----------------------------- */

function formatDuration(seconds: number) {
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
}

function computeScores(exchanges: Exchange[]): Scores {
  const base: Scores = { O: 40, C: 40, E: 40, A: 40, N: 40 }
  const answers = exchanges.filter((e) => e.role === 'user')

  answers.forEach((ans, idx) => {
    const q = QUESTIONS[idx]
    if (!q) return
    const text = ans.content.toLowerCase()
    const length = Math.min(text.length, 320)
    const lengthBonus = Math.round((length / 320) * 25)

    const positives = POSITIVE_WORDS.reduce((acc, w) => acc + (text.includes(w) ? 1 : 0), 0)
    const negatives = NEGATIVE_WORDS.reduce((acc, w) => acc + (text.includes(w) ? 1 : 0), 0)

    if (q.trait === 'N') {
      base.N += lengthBonus / 2 + negatives * 6 - positives * 3
    } else {
      base[q.trait] += lengthBonus + positives * 4 - negatives * 2
    }
  })

  // clamp 5..95
  ;(Object.keys(base) as Trait[]).forEach((k) => {
    base[k] = Math.max(5, Math.min(95, Math.round(base[k])))
  })

  return base
}

/* ----------------------------- component ----------------------------- */

type Stage = 'idle' | 'running' | 'analyzing' | 'done'

export function BigFiveInterview() {
  const [stage, setStage] = useState<Stage>('idle')
  const [exchanges, setExchanges] = useState<Exchange[]>([])
  const [questionIndex, setQuestionIndex] = useState(0)
  const [draft, setDraft] = useState('')
  const [elapsed, setElapsed] = useState(0)
  const [micAllowed, setMicAllowed] = useState(false)
  const [listening, setListening] = useState(false)
  const [scores, setScores] = useState<Scores | null>(null)

  const recognitionRef = useRef<any>(null)
  const scrollRef = useRef<HTMLDivElement>(null)

  /* timer */
  useEffect(() => {
    if (stage !== 'running') return
    const id = setInterval(() => setElapsed((s) => s + 1), 1000)
    return () => clearInterval(id)
  }, [stage])

  /* autoscroll chat */
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [exchanges, stage])

  /* analyzing -> done transition */
  useEffect(() => {
    if (stage !== 'analyzing') return
    const timeout = setTimeout(() => {
      setScores(computeScores(exchanges))
      setStage('done')
    }, 1600)
    return () => clearTimeout(timeout)
  }, [stage, exchanges])

  /* actions */
  const askQuestion = useCallback((index: number) => {
    const q = QUESTIONS[index]
    if (!q) return
    setExchanges((prev) => [
      ...prev,
      {
        id: `a-${Date.now()}-${index}`,
        role: 'assistant',
        content: `Question ${index + 1} / ${QUESTIONS.length} — ${q.text}`,
        at: Date.now(),
      },
    ])
  }, [])

  const startSession = useCallback(() => {
    setStage('running')
    setExchanges([
      {
        id: `intro-${Date.now()}`,
        role: 'assistant',
        content:
          "Bonjour, je suis votre assistant d'entretien. Je vais vous poser quelques questions pour évaluer vos traits de personnalité (Big Five / OCEAN). Répondez naturellement, en voix ou par écrit.",
        at: Date.now(),
      },
    ])
    setQuestionIndex(0)
    setTimeout(() => askQuestion(0), 400)
  }, [askQuestion])

  const resetSession = useCallback(() => {
    setStage('idle')
    setExchanges([])
    setQuestionIndex(0)
    setDraft('')
    setElapsed(0)
    setScores(null)
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop()
      } catch {}
    }
    setListening(false)
  }, [])

  const sendAnswer = useCallback(() => {
    const text = draft.trim()
    if (!text || stage !== 'running') return

    setExchanges((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: 'user', content: text, at: Date.now() },
    ])
    setDraft('')

    const nextIndex = questionIndex + 1
    if (nextIndex >= QUESTIONS.length) {
      setTimeout(() => {
        setExchanges((prev) => [
          ...prev,
          {
            id: `end-${Date.now()}`,
            role: 'assistant',
            content:
              "Merci pour vos réponses ! J'analyse maintenant votre profil Big Five, cela prend quelques secondes…",
            at: Date.now(),
          },
        ])
        setStage('analyzing')
      }, 300)
      return
    }

    setQuestionIndex(nextIndex)
    setTimeout(() => askQuestion(nextIndex), 600)
  }, [draft, stage, questionIndex, askQuestion])

  /* speech recognition */
  const requestMic = useCallback(async () => {
    try {
      await navigator.mediaDevices.getUserMedia({ audio: true })
      setMicAllowed(true)
    } catch {
      setMicAllowed(false)
      alert("Impossible d'accéder au micro. Vérifiez les autorisations du navigateur.")
    }
  }, [])

  const toggleListening = useCallback(() => {
    if (typeof window === 'undefined') return
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
    if (!SpeechRecognition) {
      alert("La reconnaissance vocale n'est pas supportée par ce navigateur.")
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

    let finalText = ''
    rec.onresult = (event: any) => {
      let interim = ''
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0].transcript
        if (event.results[i].isFinal) finalText += transcript
        else interim += transcript
      }
      setDraft((finalText + interim).trim())
    }
    rec.onerror = () => setListening(false)
    rec.onend = () => setListening(false)

    recognitionRef.current = rec
    rec.start()
    setListening(true)
  }, [listening])

  /* derived */
  const progress = useMemo(() => {
    const answered = exchanges.filter((e) => e.role === 'user').length
    return Math.round((answered / QUESTIONS.length) * 100)
  }, [exchanges])

  const currentStepIndex = stage === 'idle' || stage === 'running' ? 0 : stage === 'analyzing' ? 1 : 2

  /* ----------------------------- render ----------------------------- */

  return (
    <div className="space-y-6">
      {/* ------------------ Header : brand + stepper + session badge ------------------ */}
      <Card className="overflow-hidden rounded-[28px] border border-white/60 bg-white/85 shadow-[0_8px_30px_rgba(148,163,184,0.12)]">
        <CardContent className="flex flex-col gap-4 p-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-400 text-white shadow-md">
              <MessageCircle className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-violet-500">
                Entretien<span className="italic">AI</span>
              </p>
              <p className="text-sm text-slate-500">Évaluation Big Five · OCEAN</p>
            </div>
          </div>

          <Stepper currentIndex={currentStepIndex} />

          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium ${
                stage === 'running'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  : stage === 'done'
                    ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                    : 'border-slate-200 bg-slate-50 text-slate-500'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  stage === 'running'
                    ? 'animate-pulse bg-emerald-500'
                    : stage === 'done'
                      ? 'bg-indigo-500'
                      : 'bg-slate-400'
                }`}
              />
              {stage === 'running'
                ? 'Session active'
                : stage === 'analyzing'
                  ? 'Analyse en cours'
                  : stage === 'done'
                    ? 'Session terminée'
                    : 'En attente'}
            </span>
            <button
              onClick={resetSession}
              className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Nouvelle session
            </button>
          </div>
        </CardContent>
      </Card>

      {/* ------------------ Main grid ------------------ */}
      <div className="grid gap-6 xl:grid-cols-3">
        {/* --- left : interview panel --- */}
        <div className="xl:col-span-2">
          <Card className="flex h-[620px] flex-col rounded-[28px] border border-white/60 bg-white/85 shadow-[0_8px_30px_rgba(148,163,184,0.12)]">
            <CardContent className="flex h-full flex-col gap-4 p-6">
              {/* header row */}
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-violet-500">
                    Entretien en cours
                  </p>
                  <h2 className="mt-1 text-xl font-semibold text-slate-800">Séance d&apos;entretien</h2>
                  <p className="mt-1 text-sm text-slate-500">
                    Parlez ou écrivez — corrigez avant d&apos;envoyer
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    onClick={requestMic}
                    disabled={micAllowed}
                    className={`inline-flex items-center gap-2 rounded-full border px-3 py-2 text-xs font-medium transition ${
                      micAllowed
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {micAllowed ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                    {micAllowed ? 'Micro prêt' : 'Autoriser le micro'}
                  </button>

                  {stage === 'idle' && (
                    <button
                      onClick={startSession}
                      className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-indigo-500 to-violet-400 px-4 py-2 text-xs font-semibold text-white shadow-md transition hover:opacity-95"
                    >
                      <Play className="h-3.5 w-3.5 fill-white" />
                      Démarrer
                    </button>
                  )}
                  {stage !== 'idle' && (
                    <div className="inline-flex items-center gap-1.5 rounded-full bg-slate-50 px-3 py-2 text-xs font-medium text-slate-600">
                      <Timer className="h-3.5 w-3.5 text-violet-500" />
                      Durée : <span className="tabular-nums">{formatDuration(elapsed)}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* progress bar */}
              {stage !== 'idle' && (
                <div>
                  <div className="mb-1.5 flex items-center justify-between text-[11px] font-medium text-slate-500">
                    <span>
                      Progression · {exchanges.filter((e) => e.role === 'user').length} /{' '}
                      {QUESTIONS.length}
                    </span>
                    <span>{progress}%</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-400 transition-all duration-500"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                </div>
              )}

              {/* chat area */}
              <div
                ref={scrollRef}
                className="flex-1 overflow-y-auto rounded-2xl bg-gradient-to-b from-slate-50/60 to-white p-4"
              >
                {exchanges.length === 0 ? (
                  <EmptyState />
                ) : (
                  <div className="space-y-4">
                    {exchanges.map((ex) => (
                      <ChatBubble key={ex.id} exchange={ex} />
                    ))}
                    {stage === 'analyzing' && (
                      <div className="flex items-center gap-2 text-xs text-slate-500">
                        <Sparkles className="h-4 w-4 animate-pulse text-violet-500" />
                        L&apos;IA analyse vos réponses…
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* input bar */}
              <div className="rounded-2xl border border-slate-100 bg-slate-50/70 p-3">
                <div className="mb-2 flex items-center gap-2 text-xs text-slate-500">
                  <button
                    onClick={toggleListening}
                    disabled={stage !== 'running'}
                    className={`inline-flex h-8 w-8 items-center justify-center rounded-full transition ${
                      listening
                        ? 'bg-rose-500 text-white shadow-md'
                        : 'bg-white text-violet-600 shadow-sm hover:bg-violet-50'
                    } disabled:cursor-not-allowed disabled:opacity-50`}
                    title={listening ? 'Arrêter' : 'Appuyer pour parler'}
                  >
                    {listening ? <Square className="h-3.5 w-3.5 fill-white" /> : <Mic className="h-3.5 w-3.5" />}
                  </button>
                  <div>
                    <p className="font-medium text-slate-600">
                      {listening ? 'Écoute en cours…' : 'Appuyer pour parler'}
                    </p>
                    <p className="text-[11px] text-slate-400">La transcription apparaîtra ci-dessous</p>
                  </div>
                </div>

                <div className="flex items-end gap-2">
                  <textarea
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault()
                        sendAnswer()
                      }
                    }}
                    disabled={stage !== 'running'}
                    rows={2}
                    placeholder="Tapez ou parlez... (Entrée pour envoyer)"
                    className="flex-1 resize-none rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 placeholder:text-slate-400 focus:border-violet-300 focus:outline-none focus:ring-2 focus:ring-violet-100 disabled:opacity-60"
                  />
                  <button
                    onClick={sendAnswer}
                    disabled={!draft.trim() || stage !== 'running'}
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

        {/* --- right : big five analysis panel --- */}
        <div>
          <Card className="flex h-[620px] flex-col rounded-[28px] border border-white/60 bg-white/85 shadow-[0_8px_30px_rgba(148,163,184,0.12)]">
            <CardContent className="flex h-full flex-col gap-4 p-6">
              <div className="flex items-start justify-between border-b border-slate-100 pb-4">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-violet-500">
                    Résultats IA
                  </p>
                  <h2 className="mt-1 text-xl font-semibold text-slate-800">Analyse Big Five</h2>
                  <p className="mt-1 text-sm text-slate-500">Évaluation de personnalité OCEAN</p>
                </div>
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-50 text-violet-500">
                  <BarChart3 className="h-4 w-4" />
                </div>
              </div>

              <div className="flex-1 overflow-y-auto">
                {stage === 'done' && scores ? (
                  <div className="space-y-4">
                    {(Object.keys(scores) as Trait[]).map((trait) => (
                      <TraitBar key={trait} trait={trait} value={scores[trait]} />
                    ))}
                  </div>
                ) : (
                  <SkeletonAnalysis stage={stage} />
                )}
              </div>

              <button
                onClick={resetSession}
                className="inline-flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-600 transition hover:bg-slate-50"
              >
                <RefreshCw className="h-4 w-4" />
                Relancer un entretien
              </button>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}

/* ----------------------------- sub components ----------------------------- */

function Stepper({ currentIndex }: { currentIndex: number }) {
  const steps = ['Démarrer', 'Analyser', 'Résultats']
  return (
    <div className="flex items-center gap-2">
      {steps.map((label, idx) => {
        const active = idx === currentIndex
        const done = idx < currentIndex
        return (
          <div key={label} className="flex items-center gap-2">
            <div
              className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                active
                  ? 'border-violet-200 bg-violet-50 text-violet-700'
                  : done
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : 'border-slate-200 bg-white text-slate-500'
              }`}
            >
              <span
                className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold ${
                  active
                    ? 'bg-violet-500 text-white'
                    : done
                      ? 'bg-emerald-500 text-white'
                      : 'bg-slate-200 text-slate-500'
                }`}
              >
                {done ? '✓' : idx + 1}
              </span>
              {label}
            </div>
            {idx < steps.length - 1 && <span className="text-slate-300">›</span>}
          </div>
        )
      })}
    </div>
  )
}

function EmptyState() {
  return (
    <div className="flex h-full flex-col items-center justify-center py-10 text-center">
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-violet-100">
        <MessageCircle className="h-6 w-6 text-violet-500" />
      </div>
      <p className="text-base font-medium text-slate-700">Aucun échange pour le moment</p>
      <p className="mt-1 text-sm text-slate-500">
        Autorisez le micro, puis cliquez sur{' '}
        <span className="font-semibold text-violet-600">Démarrer</span>.
      </p>
    </div>
  )
}

function ChatBubble({ exchange }: { exchange: Exchange }) {
  const isUser = exchange.role === 'user'
  return (
    <div className={`flex gap-3 ${isUser ? 'flex-row-reverse' : 'flex-row'}`}>
      <div
        className={`flex h-8 w-8 flex-none items-center justify-center rounded-full text-xs font-bold ${
          isUser
            ? 'bg-gradient-to-br from-indigo-500 to-violet-400 text-white'
            : 'bg-violet-100 text-violet-600'
        }`}
      >
        {isUser ? 'Moi' : 'IA'}
      </div>
      <div
        className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed shadow-sm ${
          isUser
            ? 'bg-gradient-to-br from-indigo-500 to-violet-400 text-white'
            : 'border border-slate-100 bg-white text-slate-700'
        }`}
      >
        {exchange.content}
      </div>
    </div>
  )
}

function SkeletonAnalysis({ stage }: { stage: Stage }) {
  return (
    <div className="flex h-full flex-col">
      <div className="space-y-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="space-y-2 rounded-2xl bg-violet-50/60 p-4">
            <div className="h-2 w-24 animate-pulse rounded-full bg-violet-200/70" />
            <div className="h-2 w-full animate-pulse rounded-full bg-violet-200/50" />
          </div>
        ))}
      </div>
      <div className="mt-auto flex flex-col items-center gap-2 pb-2 pt-6 text-center">
        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-violet-100">
          <Sparkles
            className={`h-4 w-4 text-violet-500 ${stage === 'analyzing' ? 'animate-spin' : ''}`}
          />
        </div>
        <p className="max-w-[220px] text-xs leading-relaxed text-slate-500">
          L&apos;analyse Big Five s&apos;affichera ici une fois l&apos;entretien terminé.
        </p>
      </div>
    </div>
  )
}

function TraitBar({ trait, value }: { trait: Trait; value: number }) {
  const meta = TRAIT_META[trait]
  return (
    <div className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm">
      <div className="mb-1 flex items-baseline justify-between">
        <div>
          <p className={`text-sm font-semibold ${meta.color}`}>{meta.label}</p>
          <p className="text-[11px] text-slate-400">{meta.subtitle}</p>
        </div>
        <p className="text-lg font-bold tabular-nums text-slate-700">{value}</p>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-slate-100">
        <div
          className={`h-full rounded-full bg-gradient-to-r ${meta.barFrom} ${meta.barTo} transition-all duration-700`}
          style={{ width: `${value}%` }}
        />
      </div>
    </div>
  )
}