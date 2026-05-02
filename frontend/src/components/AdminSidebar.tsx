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
import AccountCircleIcon from '@mui/icons-material/AccountCircle';
import RouterIcon from '@mui/icons-material/Router';
import BarChartIcon from '@mui/icons-material/BarChart';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import { NavLink, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

interface Props {
  width: number;
}

export default function AdminSidebar({ width }: Props) {
  const { t } = useTranslation();
  const location = useLocation();

  const adminItems = [
    { to: '/admin/stats', label: t('admin.nav.stats'), icon: <BarChartIcon /> },
    { to: '/admin/accounts', label: t('admin.nav.accounts'), icon: <AccountCircleIcon /> },
    { to: '/admin/proxies', label: t('admin.nav.proxies'), icon: <RouterIcon /> },
  ];

  const backItem = { to: '/dashboard', label: t('admin.nav.backToApp'), icon: <ArrowBackIcon /> };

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
              bgcolor: 'secondary.main',
              color: 'secondary.contrastText',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 700,
              fontSize: 16,
            }}
          >
            A
          </Box>
          <Typography variant="h6" fontWeight={700}>
            {t('admin.nav.title')}
          </Typography>
        </Stack>
      </Box>
      <List sx={{ px: 1 }}>
        {adminItems.map((item) => {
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
      <Divider sx={{ my: 1, mx: 2 }} />
      <List sx={{ px: 1 }}>
        <ListItemButton
          component={NavLink}
          to={backItem.to}
          sx={{
            borderRadius: 1.5,
            '&:hover': {
              bgcolor: 'action.hover',
            },
          }}
        >
          <ListItemIcon sx={{ minWidth: 36 }}>{backItem.icon}</ListItemIcon>
          <ListItemText primary={backItem.label} />
        </ListItemButton>
      </List>
    </Drawer>
  );
}
