import { useCallback, useEffect, useMemo, useState } from 'react'
import type { User } from '@supabase/supabase-js'
import { bucket, supabase } from '../lib/supabase'
import type { Picanha, PicanhaLabel, PicanhaStatus, StatusSummary } from '../types'

const LABELS: PicanhaLabel[] = ['GOURMET', 'CONFRARIA', 'TRADICIONAL', 'SE']
const PAGE_SIZE = 1000
const GALLERY_PAGE_SIZE = 60
const TIME_ZONE = 'America/Sao_Paulo'

type MainView = 'PENDENTE' | 'AVALIADA' | 'INVALIDA'
type LabelFilter = PicanhaLabel | 'TODAS'

interface EvaluationProps {
  user: User
}

interface DateGroup {
  dateKey: string
  count: number
  firstCapturedAt: string
  lastCapturedAt: string
}

const LABEL_NAMES: Record<PicanhaLabel, string> = {
  GOURMET: 'Gourmet',
  CONFRARIA: 'Confraria',
  TRADICIONAL: 'Tradicional',
  SE: 'SE',
}

function normalizeStoragePath(value: string) {
  return value.trim().replace(/^\/+/, '').replace(/^picanhas\//, '')
}

function getDateKey(value: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(value))

  const year = parts.find((part) => part.type === 'year')?.value ?? '0000'
  const month = parts.find((part) => part.type === 'month')?.value ?? '00'
  const day = parts.find((part) => part.type === 'day')?.value ?? '00'
  return `${year}-${month}-${day}`
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: TIME_ZONE,
    dateStyle: 'short',
    timeStyle: 'medium',
  }).format(new Date(value))
}

function formatTime(value: string) {
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))
}

function formatDateKey(value: string) {
  const [year, month, day] = value.split('-').map(Number)
  return new Intl.DateTimeFormat('pt-BR', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(new Date(year, month - 1, day, 12))
}

function groupByDate(rows: Picanha[]): DateGroup[] {
  const groups = new Map<string, DateGroup>()

  for (const row of rows) {
    const dateKey = getDateKey(row.captured_at)
    const current = groups.get(dateKey)

    if (!current) {
      groups.set(dateKey, {
        dateKey,
        count: 1,
        firstCapturedAt: row.captured_at,
        lastCapturedAt: row.captured_at,
      })
      continue
    }

    current.count += 1
    if (new Date(row.captured_at) < new Date(current.firstCapturedAt)) {
      current.firstCapturedAt = row.captured_at
    }
    if (new Date(row.captured_at) > new Date(current.lastCapturedAt)) {
      current.lastCapturedAt = row.captured_at
    }
  }

  return [...groups.values()].sort((a, b) => b.dateKey.localeCompare(a.dateKey))
}

function getLabelClass(label: PicanhaLabel | null) {
  return label ? `label-${label.toLowerCase()}` : ''
}

export function Evaluation({ user }: EvaluationProps) {
  const [rows, setRows] = useState<Picanha[]>([])
  const [mainView, setMainView] = useState<MainView>('PENDENTE')
  const [selectedDate, setSelectedDate] = useState<string | null>(null)
  const [selectedLabelFilter, setSelectedLabelFilter] = useState<LabelFilter>('TODAS')
  const [visibleCount, setVisibleCount] = useState(GALLERY_PAGE_SIZE)
  const [imageUrls, setImageUrls] = useState<Record<string, string>>({})
  const [imageErrors, setImageErrors] = useState<Record<string, string>>({})
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [sessionQueueIds, setSessionQueueIds] = useState<string[]>([])
  const [label, setLabel] = useState<PicanhaLabel>('GOURMET')
  const [evaluator, setEvaluator] = useState(user.email?.split('@')[0] || '')
  const [notes, setNotes] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState('')
  const [toast, setToast] = useState('')

  const selectedItem = useMemo(
    () => rows.find((row) => row.id === selectedId) ?? null,
    [rows, selectedId],
  )

  const summary = useMemo<StatusSummary>(() => {
    const result: StatusSummary = {}
    for (const row of rows) {
      result[row.status] = (result[row.status] ?? 0) + 1
    }
    return result
  }, [rows])

  const rowsForMainView = useMemo(
    () => rows.filter((row) => row.status === mainView),
    [rows, mainView],
  )

  const dateGroups = useMemo(() => groupByDate(rowsForMainView), [rowsForMainView])

  const selectedDateRows = useMemo(() => {
    if (!selectedDate) return []

    const filtered = rows
      .filter((row) => row.status === mainView && getDateKey(row.captured_at) === selectedDate)
      .sort((a, b) => {
        const difference = new Date(a.captured_at).getTime() - new Date(b.captured_at).getTime()
        return mainView === 'PENDENTE' ? difference : -difference
      })

    if (mainView === 'AVALIADA' && selectedLabelFilter !== 'TODAS') {
      return filtered.filter((row) => row.label === selectedLabelFilter)
    }

    return filtered
  }, [rows, mainView, selectedDate, selectedLabelFilter])

  const allEvaluatedRowsForDate = useMemo(() => {
    if (!selectedDate || mainView !== 'AVALIADA') return []
    return rows.filter(
      (row) => row.status === 'AVALIADA' && getDateKey(row.captured_at) === selectedDate,
    )
  }, [rows, mainView, selectedDate])

  const labelStats = useMemo(() => {
    const counts = Object.fromEntries(LABELS.map((item) => [item, 0])) as Record<
      PicanhaLabel,
      number
    >

    for (const row of allEvaluatedRowsForDate) {
      if (row.label) counts[row.label] += 1
    }

    const total = LABELS.reduce((sum, item) => sum + counts[item], 0)
    return { counts, total }
  }, [allEvaluatedRowsForDate])

  const pieGradient = useMemo(() => {
    if (labelStats.total === 0) return 'conic-gradient(#dfe5df 0 100%)'

    let cursor = 0
    const segments: string[] = []
    const colorVariables: Record<PicanhaLabel, string> = {
      GOURMET: 'var(--chart-gourmet)',
      CONFRARIA: 'var(--chart-confraria)',
      TRADICIONAL: 'var(--chart-tradicional)',
      SE: 'var(--chart-se)',
    }

    for (const currentLabel of LABELS) {
      const percentage = (labelStats.counts[currentLabel] / labelStats.total) * 100
      if (percentage <= 0) continue
      const end = cursor + percentage
      segments.push(`${colorVariables[currentLabel]} ${cursor}% ${end}%`)
      cursor = end
    }

    return `conic-gradient(${segments.join(', ')})`
  }, [labelStats])

  const visibleGalleryRows = useMemo(
    () => selectedDateRows.slice(0, visibleCount),
    [selectedDateRows, visibleCount],
  )

  const navigationIds = useMemo(() => {
    if (mainView === 'PENDENTE') return sessionQueueIds
    return selectedDateRows.map((row) => row.id)
  }, [mainView, sessionQueueIds, selectedDateRows])

  const selectedNavigationIndex = selectedId ? navigationIds.indexOf(selectedId) : -1
  const previousId = selectedNavigationIndex > 0 ? navigationIds[selectedNavigationIndex - 1] : null
  const nextId =
    selectedNavigationIndex >= 0 && selectedNavigationIndex < navigationIds.length - 1
      ? navigationIds[selectedNavigationIndex + 1]
      : null

  const loadData = useCallback(async () => {
    setLoading(true)
    setError('')

    const allRows: Picanha[] = []
    let from = 0

    while (true) {
      const { data, error: queryError } = await supabase
        .from('picanhas')
        .select(
          'id,captured_at,lote,turno,storage_path,crop_path,status,label,evaluator,notes,evaluated_at',
        )
        .order('captured_at', { ascending: false })
        .range(from, from + PAGE_SIZE - 1)

      if (queryError) {
        setError(`Erro ao carregar as picanhas: ${queryError.message}`)
        setRows([])
        setLoading(false)
        return
      }

      const page = (data ?? []) as Picanha[]
      allRows.push(...page)
      if (page.length < PAGE_SIZE) break
      from += PAGE_SIZE
    }

    setRows(allRows)
    setLoading(false)
  }, [])

  useEffect(() => {
    void loadData()
  }, [loadData])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(''), 3500)
    return () => window.clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    if (!selectedItem) return
    setLabel(selectedItem.label ?? 'GOURMET')
    setEvaluator(selectedItem.evaluator || user.email?.split('@')[0] || '')
    setNotes(selectedItem.notes ?? '')
    setError('')
  }, [selectedItem, user.email])

  useEffect(() => {
    const itemsNeeded = [...visibleGalleryRows]
    if (selectedItem && !itemsNeeded.some((row) => row.id === selectedItem.id)) {
      itemsNeeded.push(selectedItem)
    }

    const missing = itemsNeeded.filter((row) => !imageUrls[row.id] && !imageErrors[row.id])
    if (missing.length === 0) return

    let active = true

    async function loadSignedUrls() {
      const results = await Promise.all(
        missing.map(async (row) => {
          const rawPath = row.crop_path || row.storage_path
          if (!rawPath) {
            return { id: row.id, url: '', error: 'Caminho da imagem não informado.' }
          }

          const path = normalizeStoragePath(rawPath)
          const { data, error: signedUrlError } = await supabase.storage
            .from(bucket)
            .createSignedUrl(path, 60 * 60)

          return {
            id: row.id,
            url: data?.signedUrl ?? '',
            error: signedUrlError?.message ?? '',
          }
        }),
      )

      if (!active) return

      const urls: Record<string, string> = {}
      const errors: Record<string, string> = {}

      for (const result of results) {
        if (result.url) urls[result.id] = result.url
        if (result.error) errors[result.id] = result.error
      }

      if (Object.keys(urls).length > 0) {
        setImageUrls((current) => ({ ...current, ...urls }))
      }
      if (Object.keys(errors).length > 0) {
        setImageErrors((current) => ({ ...current, ...errors }))
      }
    }

    void loadSignedUrls()
    return () => {
      active = false
    }
  }, [visibleGalleryRows, selectedItem, imageUrls, imageErrors])

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (!selectedItem) return
      if (event.key === 'Escape') setSelectedId(null)
      if (event.key === 'ArrowLeft' && previousId) setSelectedId(previousId)
      if (event.key === 'ArrowRight' && nextId) setSelectedId(nextId)
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [selectedItem, previousId, nextId])

  function chooseMainView(view: MainView) {
    setMainView(view)
    setSelectedDate(null)
    setSelectedLabelFilter('TODAS')
    setVisibleCount(GALLERY_PAGE_SIZE)
    setSelectedId(null)
    setSessionQueueIds([])
    setError('')
  }

  function chooseDate(dateKey: string) {
    setSelectedDate(dateKey)
    setSelectedLabelFilter('TODAS')
    setVisibleCount(GALLERY_PAGE_SIZE)
    setSelectedId(null)
    setError('')

    if (mainView === 'PENDENTE') {
      const queue = rows
        .filter(
          (row) => row.status === 'PENDENTE' && getDateKey(row.captured_at) === dateKey,
        )
        .sort(
          (a, b) => new Date(a.captured_at).getTime() - new Date(b.captured_at).getTime(),
        )
        .map((row) => row.id)
      setSessionQueueIds(queue)
    } else {
      setSessionQueueIds([])
    }
  }

  function openItem(id: string) {
    setSelectedId(id)
    setError('')
  }

  function openFirstPending() {
    const firstId = sessionQueueIds.find(
      (id) => rows.find((row) => row.id === id)?.status === 'PENDENTE',
    )
    if (firstId) openItem(firstId)
  }

  function goBackToDates() {
    setSelectedDate(null)
    setSelectedId(null)
    setSelectedLabelFilter('TODAS')
    setVisibleCount(GALLERY_PAGE_SIZE)
  }

  async function saveEvaluation(status: Extract<PicanhaStatus, 'AVALIADA' | 'INVALIDA'>) {
    if (!selectedItem) return
    if (!evaluator.trim()) {
      setError('Informe o avaliador.')
      return
    }

    setSaving(true)
    setError('')

    const payload = {
      status,
      label: status === 'AVALIADA' ? label : null,
      evaluator: evaluator.trim(),
      notes: notes.trim(),
      evaluated_at: new Date().toISOString(),
    }

    const { error: updateError } = await supabase
      .from('picanhas')
      .update(payload)
      .eq('id', selectedItem.id)

    if (updateError) {
      setSaving(false)
      setError(`Não foi possível salvar: ${updateError.message}`)
      return
    }

    const updatedRows = rows.map((row) =>
      row.id === selectedItem.id
        ? {
            ...row,
            ...payload,
            status,
            label: payload.label as PicanhaLabel | null,
          }
        : row,
    )

    setRows(updatedRows)
    setSaving(false)
    setToast(
      status === 'AVALIADA'
        ? selectedItem.status === 'INVALIDA'
          ? 'Imagem reclassificada e movida para avaliadas.'
          : 'Avaliação salva com sucesso.'
        : 'Imagem marcada como inválida.',
    )

    if (mainView === 'PENDENTE') {
      const currentIndex = sessionQueueIds.indexOf(selectedItem.id)
      const nextPendingId = sessionQueueIds
        .slice(currentIndex + 1)
        .find((id) => updatedRows.find((row) => row.id === id)?.status === 'PENDENTE')

      setSelectedId(nextPendingId ?? null)
      return
    }

    const remainsInCurrentView =
      status === mainView &&
      (mainView !== 'AVALIADA' ||
        selectedLabelFilter === 'TODAS' ||
        payload.label === selectedLabelFilter)

    if (!remainsInCurrentView) {
      const currentIndex = navigationIds.indexOf(selectedItem.id)
      const otherIds = navigationIds.filter((id) => id !== selectedItem.id)
      const candidateIndex = Math.min(Math.max(currentIndex, 0), otherIds.length - 1)
      setSelectedId(otherIds[candidateIndex] ?? null)
    }
  }

  async function deleteInvalidItem(item: Picanha) {
    if (item.status !== 'INVALIDA') {
      setError('Somente imagens inválidas podem ser apagadas por esta opção.')
      return
    }

    const confirmed = window.confirm(
      'Excluir definitivamente esta imagem inválida? O registro e os arquivos serão removidos.',
    )

    if (!confirmed) return

    setDeleting(true)
    setError('')

    const { error: deleteError } = await supabase
      .from('picanhas')
      .delete()
      .eq('id', item.id)
      .eq('status', 'INVALIDA')

    if (deleteError) {
      setDeleting(false)
      setError(`Não foi possível apagar o registro: ${deleteError.message}`)
      return
    }

    const storagePaths = [...new Set(
      [item.crop_path, item.storage_path]
        .filter((value): value is string => Boolean(value))
        .map(normalizeStoragePath),
    )]

    let storageWarning = ''

    if (storagePaths.length > 0) {
      const { error: storageError } = await supabase.storage
        .from(bucket)
        .remove(storagePaths)

      if (storageError) {
        storageWarning = ` Registro apagado, mas os arquivos não foram removidos do Storage: ${storageError.message}`
      }
    }

    const currentIndex = navigationIds.indexOf(item.id)
    const remainingNavigationIds = navigationIds.filter((id) => id !== item.id)
    const nextSelectedId =
      remainingNavigationIds[Math.min(Math.max(currentIndex, 0), remainingNavigationIds.length - 1)] ??
      null

    setRows((current) => current.filter((row) => row.id !== item.id))
    setImageUrls((current) => {
      const updated = { ...current }
      delete updated[item.id]
      return updated
    })
    setImageErrors((current) => {
      const updated = { ...current }
      delete updated[item.id]
      return updated
    })

    if (selectedId === item.id) {
      setSelectedId(nextSelectedId)
    }

    setDeleting(false)
    setToast(`Imagem inválida apagada.${storageWarning}`)
  }

  const pending = summary.PENDENTE ?? 0
  const evaluated = summary.AVALIADA ?? 0
  const invalid = summary.INVALIDA ?? 0
  const total = rows.length
  const selectedImageUrl = selectedItem ? imageUrls[selectedItem.id] : ''
  const remainingPendingForDate = selectedDateRows.length

  return (
    <main className="app-shell">
      <header className="topbar">
        <div>
          <p className="eyebrow">Controle de Classificação • P&amp;D</p>
          <h1>Avaliação de Picanhas</h1>
          <p className="page-subtitle">Organize as capturas por data, avalie e revise os resultados.</p>
        </div>
        <div className="user-actions">
          <div className="user-chip">
            <span className="user-avatar">{user.email?.charAt(0).toUpperCase() || 'U'}</span>
            <span>{user.email}</span>
          </div>
          <button className="ghost-button" onClick={() => void supabase.auth.signOut()}>
            Sair
          </button>
        </div>
      </header>

      <section className="summary-grid" aria-label="Resumo das avaliações">
        <button
          className={`summary-card summary-action pending-card ${mainView === 'PENDENTE' ? 'active' : ''}`}
          onClick={() => chooseMainView('PENDENTE')}
        >
          <span className="summary-icon">⌛</span>
          <span className="summary-copy"><small>Pendentes</small><strong>{pending}</strong></span>
          <span className="summary-link">Abrir fila →</span>
        </button>

        <button
          className={`summary-card summary-action evaluated-card ${mainView === 'AVALIADA' ? 'active' : ''}`}
          onClick={() => chooseMainView('AVALIADA')}
        >
          <span className="summary-icon">✓</span>
          <span className="summary-copy"><small>Avaliadas</small><strong>{evaluated}</strong></span>
          <span className="summary-link">Ver resultados →</span>
        </button>

        <button
          className={`summary-card summary-action invalid-card ${mainView === 'INVALIDA' ? 'active' : ''}`}
          onClick={() => chooseMainView('INVALIDA')}
        >
          <span className="summary-icon">!</span>
          <span className="summary-copy"><small>Inválidas</small><strong>{invalid}</strong></span>
          <span className="summary-link">Revisar inválidas →</span>
        </button>

        <article className="summary-card total-card">
          <span className="summary-icon">▦</span>
          <span className="summary-copy"><small>Total capturado</small><strong>{total}</strong></span>
          <span className="summary-note">Todas as datas</span>
        </article>
      </section>

      {toast && <div className="toast" role="status">{toast}</div>}
      {error && !selectedItem && <div className="alert error page-alert">{error}</div>}

      {loading ? (
        <section className="empty-card"><div className="spinner" />Carregando dados...</section>
      ) : !selectedDate ? (
        <section className="date-section">
          <div className="section-heading">
            <div>
              <p className="eyebrow">{mainView === 'PENDENTE' ? 'Fila de trabalho' : mainView === 'AVALIADA' ? 'Histórico e indicadores' : 'Revisão de imagens inválidas'}</p>
              <h2>{mainView === 'PENDENTE' ? 'Escolha uma data para avaliar' : mainView === 'AVALIADA' ? 'Escolha uma data para analisar' : 'Escolha uma data para revisar as inválidas'}</h2>
              <p>
                {mainView === 'PENDENTE'
                  ? 'As imagens são agrupadas pelo dia em que foram capturadas.'
                  : mainView === 'AVALIADA'
                    ? 'Veja a distribuição das classes e revise qualquer avaliação.'
                    : 'Abra as imagens inválidas para reclassificar ou excluir definitivamente.'}
              </p>
            </div>
            <button className="ghost-button" onClick={() => void loadData()}>Atualizar dados</button>
          </div>

          {dateGroups.length === 0 ? (
            <section className="empty-card">
              <h2>{mainView === 'PENDENTE' ? 'Nenhuma imagem pendente' : mainView === 'AVALIADA' ? 'Nenhuma imagem avaliada' : 'Nenhuma imagem inválida'}</h2>
              <p>Assim que houver registros, as datas aparecerão aqui.</p>
            </section>
          ) : (
            <div className="date-grid">
              {dateGroups.map((group) => (
                <button className={`date-card ${mainView === 'AVALIADA' ? 'evaluated-date' : mainView === 'INVALIDA' ? 'invalid-date' : ''}`} key={group.dateKey} onClick={() => chooseDate(group.dateKey)}>
                  <div className="date-card-top">
                    <span className="date-calendar">{group.dateKey.slice(-2)}</span>
                    <span className="date-count">{group.count} {group.count === 1 ? 'imagem' : 'imagens'}</span>
                  </div>
                  <h3>{formatDateKey(group.dateKey)}</h3>
                  <p>Das {formatTime(group.firstCapturedAt)} às {formatTime(group.lastCapturedAt)}</p>
                  <span className="date-open">{mainView === 'PENDENTE' ? 'Abrir para avaliar' : mainView === 'AVALIADA' ? 'Abrir painel do dia' : 'Abrir inválidas do dia'} →</span>
                </button>
              ))}
            </div>
          )}
        </section>
      ) : (
        <section className="day-workspace">
          <div className="workspace-header">
            <div>
              <button className="back-button" onClick={goBackToDates}>← Voltar para as datas</button>
              <p className="eyebrow">{mainView === 'PENDENTE' ? 'Avaliação do dia' : mainView === 'AVALIADA' ? 'Resultado do dia' : 'Revisão de inválidas'}</p>
              <h2>{formatDateKey(selectedDate)}</h2>
              <p>
                {mainView === 'PENDENTE'
                  ? `${remainingPendingForDate} imagens ainda aguardam avaliação.`
                  : mainView === 'AVALIADA'
                    ? `${labelStats.total} imagens avaliadas nesta data.`
                    : `${selectedDateRows.length} imagens inválidas nesta data.`}
              </p>
            </div>
            <div className="workspace-actions">
              {mainView === 'PENDENTE' && remainingPendingForDate > 0 && (
                <button className="primary-button" onClick={openFirstPending}>Iniciar avaliação</button>
              )}
              <button className="ghost-button" onClick={() => void loadData()}>Atualizar</button>
            </div>
          </div>

          {mainView === 'AVALIADA' && (
            <section className="analytics-card">
              <div className="pie-panel">
                <div className="pie-chart" style={{ background: pieGradient }} aria-label="Gráfico de distribuição das classificações">
                  <div className="pie-hole">
                    <strong>{labelStats.total}</strong>
                    <span>avaliadas</span>
                  </div>
                </div>
              </div>

              <div className="analytics-copy">
                <p className="eyebrow">Distribuição por classificação</p>
                <h3>Percentual e quantidade do dia</h3>
                <p className="analytics-help">Clique em uma classe para filtrar a galeria.</p>

                <div className="chart-legend">
                  <button className={`legend-row all-row ${selectedLabelFilter === 'TODAS' ? 'active' : ''}`} onClick={() => setSelectedLabelFilter('TODAS')}>
                    <span className="legend-dot all-dot" />
                    <span><strong>Todas</strong><small>Galeria completa</small></span>
                    <b>{labelStats.total}</b>
                  </button>

                  {LABELS.map((currentLabel) => {
                    const count = labelStats.counts[currentLabel]
                    const percentage = labelStats.total > 0 ? (count / labelStats.total) * 100 : 0
                    return (
                      <button
                        className={`legend-row ${getLabelClass(currentLabel)} ${selectedLabelFilter === currentLabel ? 'active' : ''}`}
                        key={currentLabel}
                        onClick={() => {
                          setSelectedLabelFilter(currentLabel)
                          setVisibleCount(GALLERY_PAGE_SIZE)
                          setSelectedId(null)
                        }}
                      >
                        <span className="legend-dot" />
                        <span><strong>{LABEL_NAMES[currentLabel]}</strong><small>{percentage.toFixed(1)}%</small></span>
                        <b>{count}</b>
                      </button>
                    )
                  })}
                </div>
              </div>
            </section>
          )}

          <section className="gallery-section">
            <div className="gallery-header">
              <div>
                <h3>
                  {mainView === 'PENDENTE'
                    ? 'Imagens para avaliar'
                    : mainView === 'INVALIDA'
                      ? 'Galeria de imagens inválidas'
                      : selectedLabelFilter === 'TODAS'
                        ? 'Galeria de avaliadas'
                        : `Galeria: ${LABEL_NAMES[selectedLabelFilter]}`}
                </h3>
                <p>
                  {mainView === 'PENDENTE'
                    ? 'Clique em uma imagem para abrir, navegar e avaliar.'
                    : mainView === 'INVALIDA'
                      ? 'Clique para reclassificar ou use a lixeira para apagar definitivamente.'
                      : 'Clique em uma imagem para abrir, navegar e editar a classificação.'}
                </p>
              </div>
              <span className="gallery-count">{selectedDateRows.length} registros</span>
            </div>

            {selectedDateRows.length === 0 ? (
              <div className="empty-gallery">
                <h3>Nenhuma imagem neste filtro</h3>
                <p>Escolha outra classe ou volte para as datas.</p>
              </div>
            ) : (
              <>
                <div className="photo-grid">
                  {visibleGalleryRows.map((row) => (
                    <div className="photo-card-shell" key={row.id}>
                      <button className="photo-card" onClick={() => openItem(row.id)}>
                        <div className="photo-thumb">
                          {imageUrls[row.id] ? (
                            <img src={imageUrls[row.id]} alt={`Picanha ${row.id}`} loading="lazy" />
                          ) : imageErrors[row.id] ? (
                            <span className="image-error">Imagem indisponível</span>
                          ) : (
                            <span className="image-loader"><i /></span>
                          )}
                          <span className={`status-badge ${row.status.toLowerCase()}`}>{row.status}</span>
                          {row.label && <span className={`photo-label ${getLabelClass(row.label)}`}>{LABEL_NAMES[row.label]}</span>}
                        </div>
                        <div className="photo-info">
                          <strong>{formatTime(row.captured_at)}</strong>
                          <span>{row.lote || 'Sem lote'} • Turno {row.turno || '-'}</span>
                        </div>
                      </button>

                      {mainView === 'INVALIDA' && (
                        <button
                          className="photo-delete-button"
                          type="button"
                          title="Apagar imagem inválida"
                          aria-label={`Apagar imagem inválida ${row.id}`}
                          disabled={deleting}
                          onClick={() => void deleteInvalidItem(row)}
                        >
                          🗑
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                {visibleCount < selectedDateRows.length && (
                  <button className="load-more-button" onClick={() => setVisibleCount((current) => current + GALLERY_PAGE_SIZE)}>
                    Carregar mais imagens
                  </button>
                )}
              </>
            )}
          </section>
        </section>
      )}

      {selectedItem && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setSelectedId(null)
        }}>
          <section className="review-modal" role="dialog" aria-modal="true" aria-label="Avaliação da picanha">
            <div className="modal-toolbar">
              <div className="modal-nav">
                <button className="nav-button" disabled={!previousId} onClick={() => previousId && setSelectedId(previousId)}>← Anterior</button>
                <span>{selectedNavigationIndex >= 0 ? selectedNavigationIndex + 1 : 1} de {Math.max(navigationIds.length, 1)}</span>
                <button className="nav-button" disabled={!nextId} onClick={() => nextId && setSelectedId(nextId)}>Próxima →</button>
              </div>
              <button className="modal-close" onClick={() => setSelectedId(null)} aria-label="Fechar">×</button>
            </div>

            <div className="modal-content">
              <article className="modal-image-column">
                <div className="modal-image-frame">
                  {selectedImageUrl ? (
                    <img src={selectedImageUrl} alt={`Picanha ${selectedItem.id}`} />
                  ) : imageErrors[selectedItem.id] ? (
                    <div className="image-error-large">Não foi possível abrir esta imagem.<small>{imageErrors[selectedItem.id]}</small></div>
                  ) : (
                    <div className="image-loader large"><i /></div>
                  )}
                </div>

                <div className="modal-metadata">
                  <div><span>Capturada em</span><strong>{formatDate(selectedItem.captured_at)}</strong></div>
                  <div><span>Lote</span><strong>{selectedItem.lote || '-'}</strong></div>
                  <div><span>Turno</span><strong>{selectedItem.turno || '-'}</strong></div>
                  <div><span>Status atual</span><strong>{selectedItem.status}</strong></div>
                </div>
              </article>

              <aside className="modal-form-column">
                <div>
                  <p className="eyebrow">
                    {selectedItem.status === 'PENDENTE'
                      ? 'Nova avaliação'
                      : selectedItem.status === 'INVALIDA'
                        ? 'Revisão de imagem inválida'
                        : 'Revisão de avaliação'}
                  </p>
                  <h2>
                    {selectedItem.status === 'PENDENTE'
                      ? 'Classificar picanha'
                      : selectedItem.status === 'INVALIDA'
                        ? 'Reclassificar imagem inválida'
                        : 'Editar classificação'}
                  </h2>
                  <p className="modal-piece-id">Peça {selectedItem.id}</p>
                </div>

                <label>
                  Avaliador
                  <input value={evaluator} onChange={(event) => setEvaluator(event.target.value)} />
                </label>

                <fieldset>
                  <legend>Classificação</legend>
                  <div className="label-options modal-label-options">
                    {LABELS.map((option) => (
                      <label className={`label-option ${getLabelClass(option)} ${label === option ? 'selected' : ''}`} key={option}>
                        <input
                          type="radio"
                          name="classification"
                          value={option}
                          checked={label === option}
                          onChange={() => setLabel(option)}
                        />
                        <span>{LABEL_NAMES[option]}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>

                <label>
                  Observações
                  <textarea rows={5} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Opcional" />
                </label>

                {error && <div className="alert error">{error}</div>}

                <div className="modal-actions">
                  <button
                    className="primary-button"
                    disabled={saving || deleting}
                    onClick={() => void saveEvaluation('AVALIADA')}
                  >
                    {saving
                      ? 'Salvando...'
                      : selectedItem.status === 'PENDENTE'
                        ? 'Salvar e abrir próxima'
                        : selectedItem.status === 'INVALIDA'
                          ? 'Reclassificar como avaliada'
                          : 'Salvar alteração'}
                  </button>

                  <button
                    className="danger-button"
                    disabled={saving || deleting}
                    onClick={() => void saveEvaluation('INVALIDA')}
                  >
                    {selectedItem.status === 'INVALIDA'
                      ? 'Manter como inválida'
                      : 'Marcar como imagem inválida'}
                  </button>

                  {selectedItem.status === 'INVALIDA' && (
                    <button
                      className="trash-button"
                      disabled={saving || deleting}
                      onClick={() => void deleteInvalidItem(selectedItem)}
                    >
                      {deleting ? 'Apagando...' : '🗑 Apagar definitivamente'}
                    </button>
                  )}
                </div>

                <div className="modal-navigation-hint">
                  Use ← e → no teclado para navegar. Você pode voltar à imagem anterior e alterar a classificação.
                </div>
              </aside>
            </div>
          </section>
        </div>
      )}
    </main>
  )
}
