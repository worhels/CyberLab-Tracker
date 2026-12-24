import { Eye, EyeOff } from 'lucide-react'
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
  const [showPassword, setShowPassword] = useState(false)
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
    setShowPassword(false)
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
          <div>
            <label className="auth-label" htmlFor="login-password">Password</label>
            <div className="login-control">
              <input
                id="login-password"
                name="password"
                autoComplete="current-password"
                className="auth-field"
                type={showPassword ? 'text' : 'password'}
                placeholder="Enter your password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
              <button
                type="button"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword(value => !value)}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>
        </div>

        {error ? <p role="alert" className="auth-error">{error}</p> : null}

        <button type="submit" className="auth-submit" disabled={isSubmitting}>
          {isSubmitting ? 'Signing in…' : 'Sign in'}
        </button>
        <div className="login-actions">
          <button className="auth-secondary-action" type="button" disabled={isSubmitting} onClick={useDemoAccount}>
            Demo account
          </button>
          <Link className="auth-text-link" to="/register">Create account</Link>
        </div>
      </form>
    </AuthShell>
  )
}
