import { useState } from 'react'
import type { FormEvent } from 'react'
import { AuthShell } from '../components/auth/AuthShell'
import { useAuth } from '../context/AuthContext'
import { Link, Navigate, useLocation } from '../router'
import { getErrorMessage } from '../utils/errors'

export function LoginPage() {
  const { login, isAuthenticated } = useAuth()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  if (isAuthenticated) {
    const from = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname || '/dashboard'
    return <Navigate to={from} replace />
  }

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setError('')
    setIsSubmitting(true)
    try {
      await login(email, password)
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setIsSubmitting(false)
    }
  }

  const useDemoAccount = () => {
    setEmail('demo@cyberlab.dev')
    setPassword('password123')
    setError('')
  }

  return (
    <AuthShell mode="login">
      <form onSubmit={onSubmit} className="auth-card" aria-labelledby="login-title">
        <header className="auth-card-heading">
          <p className="auth-brand">CyberLab Tracker</p>
          <h1 id="login-title">Welcome back</h1>
        </header>

        <div className="auth-fields">
          <div>
            <label className="auth-label" htmlFor="login-email">Email</label>
            <input
              id="login-email"
              name="email"
              autoComplete="email"
              className="auth-field"
              type="email"
              placeholder="you@example.com"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </div>
          <label className="block">
            <span className="auth-label">Password</span>
            <input
              required
              autoComplete="current-password"
              className="auth-field"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>
        </div>

        {error ? <p role="alert" className="auth-error">{error}</p> : null}

        <button type="submit" className="auth-submit" disabled={isSubmitting}>
          {isSubmitting ? 'Signing in…' : 'Sign in'}
        </button>

        <button className="auth-secondary-action" type="button" onClick={useDemoAccount}>
          Demo account
        </button>

        <Link className="auth-inline-link" to="/register">
          Create account
        </Link>
      </form>
    </AuthShell>
  )
}
