import { Outlet, Navigate } from 'react-router-dom';
import { Box } from '@mui/material';
import AdminSidebar from '../components/AdminSidebar';
import Topbar from '../components/Topbar';
import { useAuthStore } from '../store/auth';

const SIDEBAR_WIDTH = 240;

export default function AdminLayout() {
  const user = useAuthStore((s) => s.user);

  // Redirect non-admin users
  if (!user || user.plan !== 'admin') {
    return <Navigate to="/dashboard" replace />;
  }

  return (
    <Box sx={{ display: 'flex', minHeight: '100vh', bgcolor: 'background.default' }}>
      <AdminSidebar width={SIDEBAR_WIDTH} />
      <Box
        sx={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          minWidth: 0,
        }}
      >
        <Topbar />
        <Box component="main" sx={{ flex: 1, p: { xs: 2, md: 4 } }}>
          <Outlet />
        </Box>
      </Box>
    </Box>
  );
}
