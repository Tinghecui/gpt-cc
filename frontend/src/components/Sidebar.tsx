import {
  Drawer,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Box,
  Typography,
  Stack,
  Divider,
} from '@mui/material';
import DashboardIcon from '@mui/icons-material/Dashboard';
import VpnKeyIcon from '@mui/icons-material/VpnKey';
import DevicesIcon from '@mui/icons-material/Devices';
import PersonIcon from '@mui/icons-material/Person';
import AdminPanelSettingsIcon from '@mui/icons-material/AdminPanelSettings';
import { NavLink, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuthStore } from '../store/auth';

interface Props {
  width: number;
}

export default function Sidebar({ width }: Props) {
  const { t } = useTranslation();
  const location = useLocation();
  const user = useAuthStore((s) => s.user);
  const isAdmin = user?.plan === 'admin';

  const items = [
    { to: '/dashboard', label: t('nav.dashboard'), icon: <DashboardIcon /> },
    { to: '/keys', label: t('nav.keys'), icon: <VpnKeyIcon /> },
    { to: '/devices', label: t('nav.devices'), icon: <DevicesIcon /> },
    { to: '/profile', label: t('nav.profile'), icon: <PersonIcon /> },
  ];

  const adminItem = { to: '/admin/stats', label: t('nav.admin'), icon: <AdminPanelSettingsIcon /> };

  return (
    <Drawer
      variant="permanent"
      anchor="left"
      sx={{
        width,
        flexShrink: 0,
        [`& .MuiDrawer-paper`]: {
          width,
          boxSizing: 'border-box',
          borderRight: 1,
          borderColor: 'divider',
          bgcolor: 'background.paper',
        },
      }}
    >
      <Box sx={{ p: 2, height: 64, display: 'flex', alignItems: 'center' }}>
        <Stack direction="row" spacing={1.25} alignItems="center">
          <Box
            sx={{
              width: 32,
              height: 32,
              borderRadius: 1.25,
              bgcolor: 'primary.main',
              color: 'primary.contrastText',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 700,
              fontSize: 16,
            }}
          >
            r
          </Box>
          <Typography variant="h6" fontWeight={700}>
            {t('app.name')}
          </Typography>
        </Stack>
      </Box>
      <List sx={{ px: 1 }}>
        {items.map((item) => {
          const active = location.pathname === item.to;
          return (
            <ListItemButton
              key={item.to}
              component={NavLink}
              to={item.to}
              selected={active}
              sx={{
                borderRadius: 1.5,
                mb: 0.5,
                '&.Mui-selected': {
                  bgcolor: 'action.selected',
                  '& .MuiListItemIcon-root': { color: 'primary.main' },
                  '& .MuiListItemText-primary': { color: 'primary.main', fontWeight: 600 },
                },
              }}
            >
              <ListItemIcon sx={{ minWidth: 36 }}>{item.icon}</ListItemIcon>
              <ListItemText primary={item.label} />
            </ListItemButton>
          );
        })}
      </List>
      {isAdmin && (
        <>
          <Divider sx={{ my: 1, mx: 2 }} />
          <List sx={{ px: 1 }}>
            <ListItemButton
              component={NavLink}
              to={adminItem.to}
              sx={{
                borderRadius: 1.5,
                '&:hover': {
                  bgcolor: 'action.hover',
                },
              }}
            >
              <ListItemIcon sx={{ minWidth: 36, color: 'secondary.main' }}>
                {adminItem.icon}
              </ListItemIcon>
              <ListItemText
                primary={adminItem.label}
                primaryTypographyProps={{ color: 'secondary.main', fontWeight: 500 }}
              />
            </ListItemButton>
          </List>
        </>
      )}
    </Drawer>
  );
}
