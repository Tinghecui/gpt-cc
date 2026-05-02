import { Stack, Typography, Alert, Link } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

export default function ForgotPasswordPage() {
  const { t } = useTranslation();
  return (
    <Stack spacing={2.5}>
      <Stack spacing={0.5}>
        <Typography variant="h5" fontWeight={700}>
          {t('auth.forgot.title')}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {t('auth.forgot.subtitle')}
        </Typography>
      </Stack>
      <Alert severity="info">{t('auth.forgot.comingSoon')}</Alert>
      <Typography variant="body2" align="center">
        <Link component={RouterLink} to="/login">
          {t('auth.forgot.backToLogin')}
        </Link>
      </Typography>
    </Stack>
  );
}
