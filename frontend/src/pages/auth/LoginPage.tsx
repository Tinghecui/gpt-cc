import { useState } from 'react';
import { Link as RouterLink, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Stack,
  TextField,
  Typography,
  Button,
  Alert,
  Link,
} from '@mui/material';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useTranslation } from 'react-i18next';
import { useLogin } from '../../api/queries';
import { useAuthStore } from '../../store/auth';
import { useApiErrorMessage } from '../../hooks/useApiError';

/**
 * Validate a redirect target to prevent open-redirect attacks.
 * Allowed: relative path starting with `/` and NOT containing `//` (which
 * could be parsed as a protocol-relative external URL like `//evil.com`).
 */
function safeRedirect(target: string | null): string {
  if (!target) return '/dashboard';
  if (!target.startsWith('/')) return '/dashboard';
  if (target.includes('//')) return '/dashboard';
  return target;
}

export default function LoginPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const setAuth = useAuthStore((s) => s.setAuth);
  const login = useLogin();
  const errorToMessage = useApiErrorMessage();
  const [submitError, setSubmitError] = useState<string | null>(null);

  const redirectTo = safeRedirect(searchParams.get('redirect'));

  const schema = z.object({
    email: z
      .string()
      .min(1, t('errors.fields.emailRequired'))
      .email(t('errors.fields.emailInvalid')),
    password: z.string().min(1, t('errors.fields.passwordRequired')),
  });
  type FormValues = z.infer<typeof schema>;

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    setSubmitError(null);
    try {
      const result = await login.mutateAsync(values);
      setAuth(result.token, result.user);
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setSubmitError(errorToMessage(err));
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate>
      <Stack spacing={2.5}>
        <Stack spacing={0.5}>
          <Typography variant="h5" fontWeight={700}>
            {t('auth.login.title')}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {t('auth.login.subtitle')}
          </Typography>
        </Stack>

        {submitError ? <Alert severity="error">{submitError}</Alert> : null}

        <TextField
          label={t('auth.login.emailLabel')}
          type="email"
          autoComplete="email"
          fullWidth
          {...register('email')}
          error={!!errors.email}
          helperText={errors.email?.message}
        />
        <TextField
          label={t('auth.login.passwordLabel')}
          type="password"
          autoComplete="current-password"
          fullWidth
          {...register('password')}
          error={!!errors.password}
          helperText={errors.password?.message}
        />

        <Stack direction="row" justifyContent="flex-end">
          <Link component={RouterLink} to="/forgot-password" variant="body2">
            {t('auth.login.forgotPassword')}
          </Link>
        </Stack>

        <Button
          type="submit"
          variant="contained"
          size="large"
          disabled={login.isPending}
          fullWidth
        >
          {login.isPending ? t('auth.login.submitting') : t('auth.login.submit')}
        </Button>

        <Typography variant="body2" color="text.secondary" align="center">
          {t('auth.login.noAccount')}{' '}
          <Link component={RouterLink} to="/register">
            {t('auth.login.registerLink')}
          </Link>
        </Typography>
      </Stack>
    </form>
  );
}
