'use server';

import { redirect } from 'next/navigation';
import { checkPassword, createSession } from '@/lib/auth';

export type LoginState = {
  error: string | null;
};

export async function loginAction(
  _previous: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const password = formData.get('password');
  const value = typeof password === 'string' ? password : '';

  if (!value) {
    return { error: 'Password likhein.' };
  }

  const result = checkPassword(value);

  if (result === null) {
    return {
      error:
        'APP_PASSWORD server par set nahi hai. .env.local (ya Vercel Environment Variables) check karein.',
    };
  }

  if (!result) {
    return { error: 'Ghalat password. Dobara koshish karein.' };
  }

  await createSession();
  redirect('/dashboard');
}
