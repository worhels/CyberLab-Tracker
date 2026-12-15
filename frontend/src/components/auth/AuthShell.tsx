import { lazy, Suspense, type ReactNode } from 'react'
import { TriggerQuestion } from './TriggerQuestion'

const AuthGenerativeVisual = lazy(() =>
  import('./AuthGenerativeVisual').then((module) => ({ default: module.AuthGenerativeVisual })),
)

export type AuthMode = 'login' | 'register'

interface AuthShellProps {
  children: ReactNode
  mode: AuthMode
}

export function AuthShell({ children, mode }: AuthShellProps) {
  return (
    <main className={`auth-shell auth-shell--${mode}`}>
      <section className="auth-visual" aria-hidden="true">
        <Suspense fallback={<div className="auth-visual-fallback" />}>
          <AuthGenerativeVisual mode={mode} />
        </Suspense>
      </section>
      <TriggerQuestion />
      <section className="auth-panel">{children}</section>
    </main>
  )
}
