import { useEffect, useMemo, useState } from 'react';
import { Link as RouterLink, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CircularProgress,
  Container,
  Divider,
  IconButton,
  MenuItem,
  Select,
  Skeleton,
  Stack,
  Typography,
} from '@mui/material';
import LightModeIcon from '@mui/icons-material/LightMode';
import DarkModeIcon from '@mui/icons-material/DarkMode';
import { useTranslation } from 'react-i18next';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import 'dayjs/locale/zh-cn';
import { useCliAuthApprove, useCliAuthDescribe } from '../api/queries';
import { useAuthStore } from '../store/auth';
import { useApiErrorMessage } from '../hooks/useApiError';
import { ApiException } from '../api/client';
import { useThemePref } from '../hooks/useThemePref';
import { setLanguage } from '../i18n';
import type { CliAuthDecision, CliAuthStatus } from '../types';

dayjs.extend(relativeTime);

const TERMINAL: CliAuthStatus[] = ['approved', 'denied', 'expired', 'consumed'];

/** Normalize the user code: strip dashes, uppercase. */
function normalizeUserCode(raw: string | null): string {
  if (!raw) return '';
  return raw.replace(/-/g, '').toUpperCase();
}

/** Format a normalized 8-char code as `ABCD-1234`. */
function formatUserCode(normalized: string): string {
  if (normalized.length !== 8) return normalized;
  return `${normalized.slice(0, 4)}-${normalized.slice(4)}`;
}

/** Hook returning seconds remaining until `expiresAt`, ticking every 1s. */
function useCountdown(expiresAt: string | undefined | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  if (!expiresAt) return 0;
  const target = dayjs(expiresAt).valueOf();
  return Math.max(0, Math.floor((target - now) / 1000));
}

interface InfoRowProps {
  label: string;
  children: React.ReactNode;
}

function InfoRow({ label, children }: InfoRowProps) {
  return (
    <Stack
      direction={{ xs: 'column', sm: 'row' }}
      spacing={{ xs: 0.5, sm: 2 }}
      sx={{ py: 1 }}
    >
      <Typography
        variant="body2"
        color="text.secondary"
        sx={{ minWidth: 110, flexShrink: 0 }}
      >
        {label}
      </Typography>
      <Box sx={{ flex: 1, minWidth: 0 }}>{children}</Box>
    </Stack>
  );
}

export default function CliAuthPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { mode, setPref } = useThemePref();
  const errorToMessage = useApiErrorMessage();

  const rawCode = searchParams.get('code');
  const userCode = useMemo(() => normalizeUserCode(rawCode), [rawCode]);
  const displayCode = formatUserCode(userCode);

  const token = useAuthStore((s) => s.token);

  const describe = useCliAuthDescribe(userCode || null);
  const approve = useCliAuthApprove();

  const [actionError, setActionError] = useState<string | null>(null);

  // Sync dayjs locale with i18n
  useEffect(() => {
    dayjs.locale(i18n.language?.startsWith('zh') ? 'zh-cn' : 'en');
  }, [i18n.language]);

  const status = describe.data?.status;
  const secondsLeft = useCountdown(describe.data?.expires_at);
  const localExpired = !!describe.data && status === 'pending' && secondsLeft <= 0;
  const effectiveStatus: CliAuthStatus | undefined = localExpired ? 'expired' : status;

  const toggleMode = () => setPref(mode === 'dark' ? 'light' : 'dark');

  const handleDecision = async (decision: CliAuthDecision) => {
    setActionError(null);
    if (!userCode) return;
    if (!token) {
      const target = `/cli-auth?code=${encodeURIComponent(displayCode)}`;
      navigate(`/login?redirect=${encodeURIComponent(target)}`);
      return;
    }
    try {
      await approve.mutateAsync({ user_code: userCode, decision });
    } catch (err) {
      setActionError(errorToMessage(err));
    }
  };

  // ----- Render branches -----

  const isNotFound =
    describe.error instanceof ApiException &&
    describe.error.code === 'cli_session_not_found';

  const showButtons =
    effectiveStatus === 'pending' && !approve.isPending && !localExpired;

  return (
    <Box
      sx={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        bgcolor: 'background.default',
      }}
    >
      <Stack
        direction="row"
        spacing={1}
        alignItems="center"
        justifyContent="flex-end"
        sx={{ p: 2 }}
      >
        <Select
          size="small"
          value={i18n.language?.startsWith('zh') ? 'zh' : 'en'}
          onChange={(e) => setLanguage(e.target.value as 'en' | 'zh')}
          sx={{ minWidth: 100 }}
        >
          <MenuItem value="en">English</MenuItem>
          <MenuItem value="zh">中文</MenuItem>
        </Select>
        <IconButton onClick={toggleMode} aria-label="toggle theme">
          {mode === 'dark' ? <LightModeIcon /> : <DarkModeIcon />}
        </IconButton>
      </Stack>

      <Box
        sx={{
          flex: 1,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          px: 2,
          pb: 6,
        }}
      >
        <Container maxWidth="sm" sx={{ width: '100%', px: 0 }}>
          <Stack spacing={3} alignItems="center">
            {/* Logo + brand */}
            <Stack alignItems="center" spacing={0.5}>
              <Box
                sx={{
                  width: 48,
                  height: 48,
                  borderRadius: 2,
                  bgcolor: 'primary.main',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'primary.contrastText',
                  fontWeight: 700,
                  fontSize: 20,
                }}
              >
                r
              </Box>
              <Typography variant="h5" fontWeight={700}>
                {t('app.name')}
              </Typography>
            </Stack>

            <Card variant="outlined" sx={{ width: '100%' }}>
              <CardContent sx={{ p: { xs: 3, sm: 4 } }}>
                <Stack spacing={2.5}>
                  <Typography variant="h5" fontWeight={700} align="center">
                    {t('cli_auth.title')}
                  </Typography>

                  {/* Loading skeleton */}
                  {describe.isLoading ? (
                    <Stack spacing={1.5}>
                      <Skeleton height={28} />
                      <Skeleton height={28} />
                      <Skeleton height={56} />
                      <Skeleton height={28} />
                    </Stack>
                  ) : isNotFound ? (
                    <Stack spacing={2} alignItems="center">
                      <Alert severity="error" sx={{ width: '100%' }}>
                        {t('cli_auth.not_found')}
                      </Alert>
                      <Stack direction="row" spacing={1.5}>
                        {token ? (
                          <Button
                            component={RouterLink}
                            to="/dashboard"
                            variant="contained"
                          >
                            {t('cli_auth.back_to_dashboard')}
                          </Button>
                        ) : (
                          <Button
                            component={RouterLink}
                            to="/login"
                            variant="contained"
                          >
                            {t('cli_auth.back_to_login')}
                          </Button>
                        )}
                      </Stack>
                    </Stack>
                  ) : describe.error ? (
                    <Alert severity="error">
                      {errorToMessage(describe.error)}
                    </Alert>
                  ) : describe.data ? (
                    <>
                      {/* Big user_code display */}
                      <Box
                        sx={{
                          textAlign: 'center',
                          py: 2,
                          borderRadius: 2,
                          bgcolor: (theme) =>
                            theme.palette.mode === 'dark'
                              ? 'rgba(236,126,91,0.08)'
                              : 'rgba(236,126,91,0.06)',
                          border: '1px dashed',
                          borderColor: 'primary.main',
                        }}
                      >
                        <Typography
                          variant="caption"
                          color="text.secondary"
                          sx={{ display: 'block', mb: 0.5 }}
                        >
                          {t('cli_auth.user_code')}
                        </Typography>
                        <Typography
                          variant="h3"
                          fontWeight={700}
                          color="primary.main"
                          sx={{
                            fontFamily: 'monospace',
                            letterSpacing: 4,
                          }}
                        >
                          {formatUserCode(describe.data.user_code)}
                        </Typography>
                      </Box>

                      <Divider />

                      {/* Device info */}
                      <Box>
                        <InfoRow label={t('cli_auth.device_name')}>
                          <Typography variant="body1" fontWeight={500}>
                            {describe.data.device_name}
                          </Typography>
                        </InfoRow>
                        {describe.data.client_version ? (
                          <InfoRow label={t('cli_auth.client_version')}>
                            <Typography
                              variant="body2"
                              sx={{ fontFamily: 'monospace' }}
                            >
                              {describe.data.client_version}
                            </Typography>
                          </InfoRow>
                        ) : null}
                        <InfoRow label={t('cli_auth.created_at')}>
                          <Typography variant="body2" color="text.secondary">
                            {dayjs(describe.data.created_at).fromNow()}
                          </Typography>
                        </InfoRow>
                        {effectiveStatus === 'pending' ? (
                          <Stack
                            direction="row"
                            justifyContent="center"
                            sx={{ pt: 1 }}
                          >
                            <Typography
                              variant="body2"
                              color={secondsLeft <= 30 ? 'error.main' : 'text.secondary'}
                            >
                              {t('cli_auth.expires_in', { seconds: secondsLeft })}
                            </Typography>
                          </Stack>
                        ) : null}
                      </Box>

                      {/* Status banner */}
                      {effectiveStatus === 'pending' ? (
                        <Alert severity="info">{t('cli_auth.status_pending')}</Alert>
                      ) : effectiveStatus === 'approved' ? (
                        <Alert severity="success">
                          {t('cli_auth.status_approved')}
                        </Alert>
                      ) : effectiveStatus === 'denied' ? (
                        <Alert severity="warning">
                          {t('cli_auth.status_denied')}
                        </Alert>
                      ) : effectiveStatus === 'expired' ? (
                        <Alert severity="error">
                          {t('cli_auth.status_expired')}
                        </Alert>
                      ) : effectiveStatus === 'consumed' ? (
                        <Alert severity="info">
                          {t('cli_auth.status_consumed')}
                        </Alert>
                      ) : null}

                      {/* Login hint when not authed and pending */}
                      {effectiveStatus === 'pending' && !token ? (
                        <Alert severity="info" variant="outlined">
                          {t('cli_auth.must_login')}
                        </Alert>
                      ) : null}

                      {/* Action error */}
                      {actionError ? (
                        <Alert severity="error">{actionError}</Alert>
                      ) : null}

                      {/* Action buttons */}
                      {showButtons ? (
                        <Stack
                          direction={{ xs: 'column-reverse', sm: 'row' }}
                          spacing={1.5}
                          justifyContent="flex-end"
                        >
                          <Button
                            variant="outlined"
                            onClick={() => handleDecision('deny')}
                            disabled={approve.isPending}
                          >
                            {t('cli_auth.deny')}
                          </Button>
                          <Button
                            variant="contained"
                            color="primary"
                            onClick={() => handleDecision('approve')}
                            disabled={approve.isPending}
                          >
                            {t('cli_auth.approve')}
                          </Button>
                        </Stack>
                      ) : null}

                      {approve.isPending ? (
                        <Stack
                          direction="row"
                          spacing={1}
                          justifyContent="center"
                          alignItems="center"
                        >
                          <CircularProgress size={18} />
                          <Typography variant="body2" color="text.secondary">
                            {t('common.loading')}
                          </Typography>
                        </Stack>
                      ) : null}

                      {/* Terminal-state navigation */}
                      {effectiveStatus &&
                      TERMINAL.includes(effectiveStatus) ? (
                        <Stack direction="row" justifyContent="center">
                          <Button
                            component={RouterLink}
                            to={token ? '/dashboard' : '/login'}
                            variant="text"
                          >
                            {token
                              ? t('cli_auth.back_to_dashboard')
                              : t('cli_auth.back_to_login')}
                          </Button>
                        </Stack>
                      ) : null}
                    </>
                  ) : null}
                </Stack>
              </CardContent>
            </Card>
          </Stack>
        </Container>
      </Box>
    </Box>
  );
}
