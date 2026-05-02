import { useEffect, useRef, useState } from 'react';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import {
  Stack,
  TextField,
  Typography,
  Button,
  Alert,
  Link,
  Box,
} from '@mui/material';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useTranslation } from 'react-i18next';
import { useRegister, useRegisterEmailCode } from '../../api/queries';
import { useAuthStore } from '../../store/auth';
import { useApiErrorMessage } from '../../hooks/useApiError';

export default function RegisterPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const setAuth = useAuthStore((s) => s.setAuth);
  const sendCode = useRegisterEmailCode();
  const registerMutation = useRegister();
  const errorToMessage = useApiErrorMessage();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [devCode, setDevCode] = useState<string | null>(null);
  const [resendIn, setResendIn] = useState(0);
  const timerRef = useRef<number | null>(null);

  const schema = z.object({
    email: z
      .string()
      .min(1, t('errors.fields.emailRequired'))
      .email(t('errors.fields.emailInvalid')),
    code: z
      .string()
      .min(1, t('errors.fields.codeRequired'))
      .regex(/^\d{6}$/, t('errors.fields.codeFormat')),
    password: z
      .string()
      .min(1, t('errors.fields.passwordRequired'))
      .min(8, t('errors.fields.passwordTooShort')),
  });
  type FormValues = z.infer<typeof schema>;

  const {
    register,
    handleSubmit,
    getValues,
    trigger,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { email: '', code: '', password: '' },
  });

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
    };
  }, []);

  const startCountdown = (secs: number) => {
    setResendIn(secs);
    if (timerRef.current) window.clearInterval(timerRef.current);
    timerRef.current = window.setInterval(() => {
      setResendIn((prev) => {
        if (prev <= 1) {
          if (timerRef.current) window.clearInterval(timerRef.current);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  };

  const handleSendCode = async () => {
    setCodeError(null);
    setDevCode(null);
    const ok = await trigger('email');
    if (!ok) return;
    const email = getValues('email');
    try {
      const data = await sendCode.mutateAsync(email);
      if (data?.dev_code) setDevCode(data.dev_code);
      startCountdown(60);
    } catch (err) {
      setCodeError(errorToMessage(err));
    }
  };

  const onSubmit = handleSubmit(async (values) => {
    setSubmitError(null);
    try {
      const result = await registerMutation.mutateAsync(values);
      setAuth(result.token, result.user);
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setSubmitError(errorToMessage(err));
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate>
      <Stack spacing={2.5}>
        <Stack spacing={0.5}>
          <Typography variant="h5" fontWeight={700}>
            {t('auth.register.title')}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {t('auth.register.subtitle')}
          </Typography>
        </Stack>

        {submitError ? <Alert severity="error">{submitError}</Alert> : null}
        {codeError ? <Alert severity="error">{codeError}</Alert> : null}
        {devCode ? (
          <Alert severity="info">
            {t('auth.register.devCodeNotice', { code: devCode })}
          </Alert>
        ) : null}

        <TextField
          label={t('auth.register.emailLabel')}
          type="email"
          autoComplete="email"
          fullWidth
          {...register('email')}
          error={!!errors.email}
          helperText={errors.email?.message}
        />

        <Stack direction="row" spacing={1} alignItems="flex-start">
          <Box sx={{ flex: 1 }}>
            <TextField
              label={t('auth.register.codeLabel')}
              fullWidth
              {...register('code')}
              error={!!errors.code}
              helperText={errors.code?.message}
              inputProps={{ maxLength: 6, inputMode: 'numeric' }}
            />
          </Box>
          <Button
            variant="outlined"
            sx={{ height: 56, whiteSpace: 'nowrap' }}
            disabled={resendIn > 0 || sendCode.isPending}
            onClick={handleSendCode}
          >
            {resendIn > 0
              ? t('auth.register.codeResend', { seconds: resendIn })
              : t('auth.register.sendCode')}
          </Button>
        </Stack>

        <TextField
          label={t('auth.register.passwordLabel')}
          type="password"
          autoComplete="new-password"
          fullWidth
          {...register('password')}
          error={!!errors.password}
          helperText={errors.password?.message || t('auth.register.passwordHint')}
        />

        <Button
          type="submit"
          variant="contained"
          size="large"
          disabled={registerMutation.isPending}
          fullWidth
        >
          {registerMutation.isPending
            ? t('auth.register.submitting')
            : t('auth.register.submit')}
        </Button>

        <Typography variant="body2" color="text.secondary" align="center">
          {t('auth.register.haveAccount')}{' '}
          <Link component={RouterLink} to="/login">
            {t('auth.register.loginLink')}
          </Link>
        </Typography>
      </Stack>
    </form>
  );
}
