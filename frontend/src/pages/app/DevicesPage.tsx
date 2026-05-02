import { useState } from 'react';
import {
  Stack,
  Typography,
  Card,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  IconButton,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  Alert,
  Box,
  Tooltip,
  CircularProgress,
  LinearProgress,
} from '@mui/material';
import DeleteIcon from '@mui/icons-material/DeleteOutline';
import { useTranslation } from 'react-i18next';
import dayjs from 'dayjs';
import {
  useDevices,
  useDeviceQuota,
  useDeleteDevice,
} from '../../api/queries';
import { useApiErrorMessage } from '../../hooks/useApiError';
import type { Device } from '../../types';

export default function DevicesPage() {
  const { t } = useTranslation();
  const { data: devices = [], isLoading, error } = useDevices();
  const { data: quota } = useDeviceQuota();
  const deleteDevice = useDeleteDevice();
  const errorToMessage = useApiErrorMessage();

  const [deleteTarget, setDeleteTarget] = useState<Device | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const submitDelete = async () => {
    if (!deleteTarget) return;
    setDeleteError(null);
    try {
      await deleteDevice.mutateAsync(deleteTarget.id);
      setDeleteTarget(null);
    } catch (err) {
      setDeleteError(errorToMessage(err));
    }
  };

  const quotaPercent = quota ? (quota.used / quota.max) * 100 : 0;

  return (
    <Stack spacing={3}>
      <Stack spacing={0.5}>
        <Typography variant="h4" fontWeight={700}>
          {t('app_pages.devices.title')}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {t('app_pages.devices.subtitle')}
        </Typography>
      </Stack>

      {/* Quota display */}
      {quota && (
        <Card variant="outlined" sx={{ p: 2 }}>
          <Stack spacing={1}>
            <Typography variant="body2" color="text.secondary">
              {t('app_pages.devices.quota', { used: quota.used, max: quota.max })}
            </Typography>
            <LinearProgress
              variant="determinate"
              value={quotaPercent}
              sx={{
                height: 8,
                borderRadius: 1,
                bgcolor: 'action.hover',
                '& .MuiLinearProgress-bar': {
                  borderRadius: 1,
                  bgcolor: quotaPercent >= 100 ? 'error.main' : 'primary.main',
                },
              }}
            />
          </Stack>
        </Card>
      )}

      {error ? <Alert severity="error">{errorToMessage(error)}</Alert> : null}

      <Card variant="outlined">
        {isLoading ? (
          <Box sx={{ p: 4, display: 'flex', justifyContent: 'center' }}>
            <CircularProgress size={28} />
          </Box>
        ) : devices.length === 0 ? (
          <Box sx={{ p: 4, textAlign: 'center' }}>
            <Typography color="text.secondary">
              {t('app_pages.devices.empty')}
            </Typography>
          </Box>
        ) : (
          <TableContainer>
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>{t('app_pages.devices.table.name')}</TableCell>
                  <TableCell>{t('app_pages.devices.table.lastIp')}</TableCell>
                  <TableCell>{t('app_pages.devices.table.lastUsed')}</TableCell>
                  <TableCell>{t('app_pages.devices.table.createdAt')}</TableCell>
                  <TableCell align="right">{t('common.actions')}</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {devices.map((device) => (
                  <TableRow key={device.id} hover>
                    <TableCell>
                      <Typography variant="body2" fontWeight={500}>
                        {device.device_name}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Typography
                        variant="body2"
                        sx={{ fontFamily: 'monospace' }}
                        color="text.secondary"
                      >
                        {device.last_ip || '-'}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      {device.last_used_at
                        ? dayjs(device.last_used_at).format('YYYY-MM-DD HH:mm')
                        : t('common.never')}
                    </TableCell>
                    <TableCell>
                      {dayjs(device.created_at).format('YYYY-MM-DD HH:mm')}
                    </TableCell>
                    <TableCell align="right">
                      <Tooltip title={t('common.delete')}>
                        <IconButton
                          size="small"
                          onClick={() => {
                            setDeleteError(null);
                            setDeleteTarget(device);
                          }}
                        >
                          <DeleteIcon />
                        </IconButton>
                      </Tooltip>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Card>

      {/* Delete confirmation dialog */}
      <Dialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle>{t('app_pages.devices.deleteConfirm.title')}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {deleteError ? <Alert severity="error">{deleteError}</Alert> : null}
            <Typography variant="body2" color="text.secondary">
              {t('app_pages.devices.deleteConfirm.body')}
            </Typography>
            {deleteTarget ? (
              <Typography variant="body2" fontWeight={500}>
                {deleteTarget.device_name}
              </Typography>
            ) : null}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button
            onClick={() => setDeleteTarget(null)}
            disabled={deleteDevice.isPending}
          >
            {t('common.cancel')}
          </Button>
          <Button
            color="error"
            variant="contained"
            onClick={submitDelete}
            disabled={deleteDevice.isPending}
          >
            {deleteDevice.isPending ? t('common.loading') : t('common.delete')}
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
