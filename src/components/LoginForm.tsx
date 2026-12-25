'use client';

import { useActionState, useState, type FormEvent } from 'react';
import { loginAction, type LoginState } from '@/app/login/actions';
import { IconAlert, IconArrowRight, IconEye, IconEyeOff, IconLock } from './Icons';

const initialState: LoginState = { error: null };

export default function LoginForm() {
  const [state, formAction, pending] = useActionState(loginAction, initialState);
  const [showPassword, setShowPassword] = useState(false);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    if (pending) event.preventDefault();
  }

  return (
    <form action={formAction} className="login-form" onSubmit={handleSubmit}>
      <div className="field">
        <label htmlFor="password" className="field-label">
          Password
        </label>
        <div className="password-shell">
          <IconLock className="password-icon" />
          <input
            id="password"
            name="password"
            type={showPassword ? 'text' : 'password'}
            className="text-input password-input"
            placeholder="Apna password likhein"
            autoComplete="current-password"
            autoFocus
            required
            suppressHydrationWarning
            aria-invalid={state.error ? true : undefined}
            aria-describedby={state.error ? 'login-error' : undefined}
            disabled={pending}
          />
          <button
            type="button"
            className="password-toggle"
            onClick={() => setShowPassword((visible) => !visible)}
            aria-label={showPassword ? 'Password chhupayen' : 'Password dikhayen'}
            aria-pressed={showPassword}
            tabIndex={-1}
          >
            {showPassword ? <IconEyeOff /> : <IconEye />}
          </button>
        </div>
      </div>

      {state.error ? (
        <p id="login-error" className="form-error" role="alert">
          <IconAlert />
          <span>{state.error}</span>
        </p>
      ) : null}

      <button type="submit" className="btn btn-primary btn-lg login-submit" disabled={pending}>
        {pending ? <span className="spinner" aria-hidden="true" /> : null}
        <span>{pending ? 'Login ho raha hai...' : 'Login'}</span>
        {!pending ? <IconArrowRight /> : null}
      </button>
    </form>
  );
}
