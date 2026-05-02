import {
  Stack,
  Typography,
  Card,
  CardContent,
  Box,
  CircularProgress,
  Alert,
  Chip,
} from '@mui/material';
import Grid from '@mui/material/Grid2';
import AccountCircleIcon from '@mui/icons-material/AccountCircle';
import RouterIcon from '@mui/icons-material/Router';
import TrendingUpIcon from '@mui/icons-material/TrendingUp';
import TokenIcon from '@mui/icons-material/Token';
import { useTranslation } from 'react-i18next';
import { useAdminStats } from '../../api/adminQueries';
import { useApiErrorMessage } from '../../hooks/useApiError';

interface StatCardProps {
  title: string;
  value: string | number;
  icon: React.ReactNode;
  subtitle?: string;
  color?: string;
  chips?: { label: string; color: 'success' | 'warning' | 'error' | 'info' }[];
}

function StatCard({ title, value, icon, subtitle, color, chips }: StatCardProps) {
  return (
    <Card variant="outlined" sx={{ height: '100%' }}>
      <CardContent>
        <Stack spacing={2}>
          <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
            <Typography variant="body2" color="text.secondary" fontWeight={500}>
              {title}
            </Typography>
            <Box
              sx={{
                color: color || 'primary.main',
                display: 'flex',
                alignItems: 'center',
              }}
            >
              {icon}
            </Box>
          </Stack>
          <Typography variant="h3" fontWeight={700}>
            {value}
          </Typography>
          {subtitle && (
            <Typography variant="body2" color="text.secondary">
              {subtitle}
            </Typography>
          )}
          {chips && chips.length > 0 && (
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              {chips.map((chip, i) => (
                <Chip
                  key={i}
                  label={chip.label}
                  color={chip.color}
                  size="small"
                  variant="outlined"
                />
              ))}
            </Stack>
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}

export default function StatsPage() {
  const { t } = useTranslation();
  const { data: stats, isLoading, error } = useAdminStats();
  const errorToMessage = useApiErrorMessage();

  if (isLoading) {
    return (
      <Box sx={{ p: 4, display: 'flex', justifyContent: 'center' }}>
        <CircularProgress size={40} />
      </Box>
    );
  }

  if (error) {
    return <Alert severity="error">{errorToMessage(error)}</Alert>;
  }

  if (!stats) {
    return null;
  }

  const formatNumber = (n: number) => {
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
    if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
    return n.toString();
  };

  const successRatePercent =
    stats.today.success_rate != null
      ? `${(stats.today.success_rate * 100).toFixed(1)}%`
      : '-';

  return (
    <Stack spacing={3}>
      <Stack spacing={0.5}>
        <Typography variant="h4" fontWeight={700}>
          {t('admin.stats.title')}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {t('admin.stats.subtitle')}
        </Typography>
      </Stack>

      <Grid container spacing={3}>
        {/* Accounts card */}
        <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
          <StatCard
            title={t('admin.stats.accounts')}
            value={stats.accounts.total}
            icon={<AccountCircleIcon />}
            chips={[
              {
                label: `${stats.accounts.active} ${t('admin.accounts.status.active')}`,
                color: 'success',
              },
              ...(stats.accounts.cooldown > 0
                ? [
                    {
                      label: `${stats.accounts.cooldown} ${t('admin.accounts.status.cooldown')}`,
                      color: 'warning' as const,
                    },
                  ]
                : []),
              ...(stats.accounts.revoked > 0
                ? [
                    {
                      label: `${stats.accounts.revoked} ${t('admin.accounts.status.revoked')}`,
                      color: 'error' as const,
                    },
                  ]
                : []),
            ]}
          />
        </Grid>

        {/* Proxies card */}
        <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
          <StatCard
            title={t('admin.stats.proxies')}
            value={stats.proxies.total}
            icon={<RouterIcon />}
            color="#5B8DEC"
            chips={[
              {
                label: `${stats.proxies.active} ${t('admin.proxies.status.active')}`,
                color: 'success',
              },
              ...(stats.proxies.dead > 0
                ? [
                    {
                      label: `${stats.proxies.dead} ${t('admin.proxies.status.dead')}`,
                      color: 'error' as const,
                    },
                  ]
                : []),
            ]}
          />
        </Grid>

        {/* Today's requests card */}
        <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
          <StatCard
            title={t('admin.stats.todayRequests')}
            value={formatNumber(stats.today.requests)}
            icon={<TrendingUpIcon />}
            color="#4CAF50"
            subtitle={`${t('admin.stats.successRate')}: ${successRatePercent}`}
          />
        </Grid>

        {/* Today's tokens card */}
        <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
          <StatCard
            title={t('admin.stats.todayTokens')}
            value={formatNumber(stats.today.total_tokens)}
            icon={<TokenIcon />}
            color="#FF9800"
          />
        </Grid>
      </Grid>

      {/* Placeholder for future charts */}
      <Card variant="outlined">
        <CardContent>
          <Stack spacing={2} alignItems="center" sx={{ py: 4 }}>
            <Typography variant="h6" color="text.secondary">
              {t('admin.stats.chartsComingSoon')}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {t('admin.stats.chartsDescription')}
            </Typography>
          </Stack>
        </CardContent>
      </Card>
    </Stack>
  );
}
