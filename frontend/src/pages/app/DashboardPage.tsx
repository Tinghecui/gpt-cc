import {
  Stack,
  Typography,
  Card,
  CardContent,
  Box,
  Skeleton,
  Alert,
  Button,
  LinearProgress,
} from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import dayjs from 'dayjs';
import { useMe, useUsage } from '../../api/queries';
import { useApiErrorMessage } from '../../hooks/useApiError';

interface StatCardProps {
  label: string;
  value: string | number;
  loading?: boolean;
}

function StatCard({ label, value, loading }: StatCardProps) {
  return (
    <Card variant="outlined" sx={{ flex: 1, minWidth: 200 }}>
      <CardContent>
        <Typography variant="body2" color="text.secondary" gutterBottom>
          {label}
        </Typography>
        {loading ? (
          <Skeleton width={80} height={32} />
        ) : (
          <Typography variant="h4" fontWeight={700}>
            {typeof value === 'number' ? value.toLocaleString() : value}
          </Typography>
        )}
      </CardContent>
    </Card>
  );
}

export default function DashboardPage() {
  const { t } = useTranslation();
  const { data: me } = useMe();
  const { data: usage, isLoading, error } = useUsage('7d');
  const errorToMessage = useApiErrorMessage();

  const summary = usage?.summary;
  const daily = usage?.daily ?? [];

  const greetName = me?.display_name || me?.email?.split('@')[0] || '';

  const maxRequests = Math.max(...daily.map((d) => d.requests), 1);

  return (
    <Stack spacing={3}>
      <Stack spacing={0.5}>
        <Typography variant="h4" fontWeight={700}>
          {t('app_pages.dashboard.title')}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {greetName
            ? t('app_pages.dashboard.welcome', { name: greetName })
            : t('app_pages.dashboard.subtitle')}
        </Typography>
      </Stack>

      {error ? <Alert severity="error">{errorToMessage(error)}</Alert> : null}

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', lg: 'repeat(4, 1fr)' },
          gap: 2,
        }}
      >
        <StatCard
          label={t('app_pages.dashboard.cards.requests')}
          value={summary?.total_requests ?? 0}
          loading={isLoading}
        />
        <StatCard
          label={t('app_pages.dashboard.cards.inputTokens')}
          value={summary?.input_tokens ?? 0}
          loading={isLoading}
        />
        <StatCard
          label={t('app_pages.dashboard.cards.outputTokens')}
          value={summary?.output_tokens ?? 0}
          loading={isLoading}
        />
        <StatCard
          label={t('app_pages.dashboard.cards.cacheHit')}
          value={summary?.cache_read_input_tokens ?? 0}
          loading={isLoading}
        />
      </Box>

      <Card variant="outlined">
        <CardContent>
          <Typography variant="h6" fontWeight={600} gutterBottom>
            {t('app_pages.dashboard.daily')}
          </Typography>
          {isLoading ? (
            <Stack spacing={1}>
              {[...Array(7)].map((_, i) => (
                <Skeleton key={i} height={28} />
              ))}
            </Stack>
          ) : daily.length === 0 ? (
            <Stack spacing={2} alignItems="flex-start">
              <Typography variant="body2" color="text.secondary">
                {t('app_pages.dashboard.noData')}
              </Typography>
              <Button component={RouterLink} to="/keys" variant="contained">
                {t('app_pages.dashboard.ctaCreateKey')}
              </Button>
            </Stack>
          ) : (
            <Stack spacing={1.5}>
              {daily.map((d) => (
                <Box key={d.date}>
                  <Stack direction="row" justifyContent="space-between" mb={0.5}>
                    <Typography variant="body2" color="text.secondary">
                      {dayjs(d.date).format('MMM D')}
                    </Typography>
                    <Typography variant="body2" fontWeight={500}>
                      {d.requests.toLocaleString()}
                    </Typography>
                  </Stack>
                  <LinearProgress
                    variant="determinate"
                    value={(d.requests / maxRequests) * 100}
                    sx={{ height: 6, borderRadius: 3 }}
                  />
                </Box>
              ))}
            </Stack>
          )}
        </CardContent>
      </Card>
    </Stack>
  );
}
