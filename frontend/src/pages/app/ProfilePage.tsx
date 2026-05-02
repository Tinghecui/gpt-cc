import { useEffect, useState } from 'react';
import {
  Stack,
  Typography,
  Card,
  CardContent,
  TextField,
  Button,
  Alert,
  Avatar,
  Box,
} from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useMe, useUpdateMe } from '../../api/queries';
import { useAuthStore } from '../../store/auth';
import { useApiErrorMessage } from '../../hooks/useApiError';

export default function ProfilePage() {
  const { t } = useTranslation();
  const { data: me, isLoading } = useMe();
  const updateMe = useUpdateMe();
  const setUser = useAuthStore((s) => s.setUser);
  const errorToMessage = useApiErrorMessage();

  const [displayName, setDisplayName] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    if (me) {
      setDisplayName(me.display_name ?? '');
      setAvatarUrl(me.avatar_url ?? '');
    }
  }, [me]);

  const handleSave = async () => {
    setError(null);
    setSuccess(false);
    try {
      const updated = await updateMe.mutateAsync({
        display_name: displayName,
        avatar_url: avatarUrl,
      });
      setUser(updated);
      setSuccess(true);
    } catch (err) {
      setError(errorToMessage(err));
    }
  };

  const initial = (displayName || me?.email || '?').slice(0, 1).toUpperCase();

  return (
    <Stack spacing={3} sx={{ maxWidth: 640 }}>
      <Stack spacing={0.5}>
        <Typography variant="h4" fontWeight={700}>
          {t('app_pages.profile.title')}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {t('app_pages.profile.subtitle')}
        </Typography>
      </Stack>

      <Card variant="outlined">
        <CardContent>
          <Stack spacing={2.5}>
            {error ? <Alert severity="error">{error}</Alert> : null}
            {success ? (
              <Alert severity="success">{t('app_pages.profile.saveSuccess')}</Alert>
            ) : null}

            <Stack direction="row" spacing={2} alignItems="center">
              <Avatar
                src={avatarUrl || undefined}
                sx={{ width: 64, height: 64, bgcolor: 'primary.main', fontSize: 24 }}
              >
                {initial}
              </Avatar>
              <Box sx={{ flex: 1 }}>
                <Typography variant="subtitle1" fontWeight={600}>
                  {me?.display_name || me?.email}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  {me?.email}
                </Typography>
              </Box>
            </Stack>

            <TextField
              label={t('app_pages.profile.emailLabel')}
              value={me?.email ?? ''}
              fullWidth
              disabled
              InputProps={{ readOnly: true }}
            />
            <TextField
              label={t('app_pages.profile.displayNameLabel')}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              fullWidth
              disabled={isLoading}
            />
            <TextField
              label={t('app_pages.profile.avatarUrlLabel')}
              value={avatarUrl}
              onChange={(e) => setAvatarUrl(e.target.value)}
              fullWidth
              disabled={isLoading}
            />

            <Stack direction="row" justifyContent="flex-end">
              <Button
                variant="contained"
                onClick={handleSave}
                disabled={updateMe.isPending || isLoading}
              >
                {updateMe.isPending ? t('common.saving') : t('common.save')}
              </Button>
            </Stack>
          </Stack>
        </CardContent>
      </Card>
    </Stack>
  );
}
