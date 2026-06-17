export type PicanhaStatus = 'PENDENTE' | 'AVALIADA' | 'INVALIDA'
export type PicanhaLabel = 'GOURMET' | 'CONFRARIA' | 'TRADICIONAL' | 'SE'

export interface Picanha {
  id: string
  captured_at: string
  lote: string | null
  turno: string | null
  storage_path: string
  crop_path: string | null
  status: PicanhaStatus
  label: PicanhaLabel | null
  evaluator: string | null
  notes: string | null
  evaluated_at: string | null
}

export type StatusSummary = Record<string, number>
