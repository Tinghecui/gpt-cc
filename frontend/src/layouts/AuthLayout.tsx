import { Outlet } from 'react-router-dom';
import { Box, Card, Stack, Typography, IconButton, MenuItem, Select } from '@mui/material';
import LightModeIcon from '@mui/icons-material/LightMode';
import DarkModeIcon from '@mui/icons-material/DarkMode';
import { useTranslation } from 'react-i18next';
import { useThemePref } from '../hooks/useThemePref';
import { setLanguage } from '../i18n';

export default function AuthLayout() {
  const { t, i18n } = useTranslation();
  const { mode, setPref } = useThemePref();

  const toggleMode = () => setPref(mode === 'dark' ? 'light' : 'dark');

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
        <Stack spacing={3} sx={{ width: '100%', maxWidth: 420 }}>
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
            <Typography variant="body2" color="text.secondary">
              {t('app.tagline')}
            </Typography>
          </Stack>
          <Card sx={{ p: { xs: 3, sm: 4 } }} variant="outlined">
            <Outlet />
          </Card>
        </Stack>
      </Box>
    </Box>
  );
}
