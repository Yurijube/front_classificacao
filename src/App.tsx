import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { Evaluation } from './components/Evaluation'
import { Login } from './components/Login'
import { supabase } from './lib/supabase'

export default function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setLoading(false)
    })

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession)
      setLoading(false)
    })

    return () => listener.subscription.unsubscribe()
  }, [])

  if (loading) return <main className="centered-page">Carregando...</main>
  if (!session) return <Login />

  return <Evaluation user={session.user} />
}
