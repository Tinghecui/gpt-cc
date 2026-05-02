import { useState } from 'react';
import {
  Stack,
  Typography,
  Button,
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
  TextField,
  Alert,
  Box,
  Tooltip,
  CircularProgress,
  InputAdornment,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/DeleteOutline';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import { useTranslation } from 'react-i18next';
import dayjs from 'dayjs';
import {
  useApiKeys,
  useCreateApiKey,
  useDeleteApiKey,
} from '../../api/queries';
import { useApiErrorMessage } from '../../hooks/useApiError';
import type { CreatedApiKey, ApiKey } from '../../types';

export default function ApiKeysPage() {
  const { t } = useTranslation();
  const { data: keys = [], isLoading, error } = useApiKeys();
  const createKey = useCreateApiKey();
  const deleteKey = useDeleteApiKey();
  const errorToMessage = useApiErrorMessage();

  const [createOpen, setCreateOpen] = useState(false);
  const [createName, setCreateName] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [createdKey, setCreatedKey] = useState<CreatedApiKey | null>(null);
  const [copied, setCopied] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ApiKey | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const openCreate = () => {
    setCreateName('');
    setCreateError(null);
    setCreateOpen(true);
  };

  const submitCreate = async () => {
    if (!createName.trim()) {
      setCreateError(t('errors.fields.nameRequired'));
      return;
    }
    setCreateError(null);
    try {
      const created = await createKey.mutateAsync(createName.trim());
      setCreateOpen(false);
      setCreatedKey(created);
    } catch (err) {
      setCreateError(errorToMessage(err));
    }
  };

  const handleCopy = async (key: string) => {
    try {
      await navigator.clipboard.writeText(key);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const submitDelete = async () => {
    if (!deleteTarget) return;
    setDeleteError(null);
    try {
      await deleteKey.mutateAsync(deleteTarget.id);
      setDeleteTarget(null);
    } catch (err) {
      setDeleteError(errorToMessage(err));
    }
  };

  return (
    <Stack spacing={3}>
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={2}
        justifyContent="space-between"
        alignItems={{ xs: 'flex-start', sm: 'center' }}
      >
        <Stack spacing={0.5}>
          <Typography variant="h4" fontWeight={700}>
            {t('app_pages.keys.title')}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {t('app_pages.keys.subtitle')}
          </Typography>
        </Stack>
        <Button startIcon={<AddIcon />} variant="contained" onClick={openCreate}>
          {t('app_pages.keys.createButton')}
        </Button>
      </Stack>

      {error ? <Alert severity="error">{errorToMessage(error)}</Alert> : null}

      <Card variant="outlined">
        {isLoading ? (
          <Box sx={{ p: 4, display: 'flex', justifyContent: 'center' }}>
            <CircularProgress size={28} />
          </Box>
        ) : keys.length === 0 ? (
          <Box sx={{ p: 4, textAlign: 'center' }}>
            <Typography color="text.secondary">{t('app_pages.keys.empty')}</Typography>
          </Box>
        ) : (
          <TableContainer>
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>{t('app_pages.keys.table.name')}</TableCell>
                  <TableCell>{t('app_pages.keys.table.masked')}</TableCell>
                  <TableCell>{t('app_pages.keys.table.createdAt')}</TableCell>
                  <TableCell>{t('app_pages.keys.table.lastUsed')}</TableCell>
                  <TableCell align="right">{t('common.actions')}</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {keys.map((k) => (
                  <TableRow key={k.id} hover>
                    <TableCell>{k.name}</TableCell>
                    <TableCell>
                      <Typography variant="body2" sx={{ fontFamily: 'monospace' }}>
                        {k.masked}
                      </Typography>
                    </TableCell>
                    <TableCell>{dayjs(k.created_at).format('YYYY-MM-DD HH:mm')}</TableCell>
                    <TableCell>
                      {k.last_used_at
                        ? dayjs(k.last_used_at).format('YYYY-MM-DD HH:mm')
                        : t('common.never')}
                    </TableCell>
                    <TableCell align="right">
                      <Tooltip title={t('common.delete')}>
                        <IconButton
                          size="small"
                          onClick={() => {
                            setDeleteError(null);
                            setDeleteTarget(k);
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

      {/* Create dialog */}
      <Dialog open={createOpen} onClose={() => setCreateOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>{t('app_pages.keys.createDialog.title')}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {createError ? <Alert severity="error">{createError}</Alert> : null}
            <TextField
              autoFocus
              fullWidth
              label={t('app_pages.keys.createDialog.nameLabel')}
              placeholder={t('app_pages.keys.createDialog.namePlaceholder')}
              value={createName}
              onChange={(e) => setCreateName(e.target.value)}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCreateOpen(false)} disabled={createKey.isPending}>
            {t('common.cancel')}
          </Button>
          <Button onClick={submitCreate} variant="contained" disabled={createKey.isPending}>
            {createKey.isPending ? t('common.loading') : t('app_pages.keys.createDialog.submit')}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Created key reveal dialog */}
      <Dialog
        open={!!createdKey}
        onClose={() => setCreatedKey(null)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <WarningAmberIcon color="warning" />
          {t('app_pages.keys.createdDialog.title')}
        </DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <Alert severity="warning" icon={<WarningAmberIcon />}>
              {t('app_pages.keys.createdDialog.warning')}
            </Alert>
            <TextField
              label={t('app_pages.keys.createdDialog.keyLabel')}
              value={createdKey?.key ?? ''}
              fullWidth
              InputProps={{
                readOnly: true,
                sx: { fontFamily: 'monospace' },
                endAdornment: (
                  <InputAdornment position="end">
                    <Tooltip title={copied ? t('common.copied') : t('common.copy')}>
                      <IconButton
                        edge="end"
                        onClick={() => createdKey && handleCopy(createdKey.key)}
                      >
                        <ContentCopyIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  </InputAdornment>
                ),
              }}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button variant="contained" onClick={() => setCreatedKey(null)}>
            {t('app_pages.keys.createdDialog.done')}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Delete confirmation */}
      <Dialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle>{t('app_pages.keys.deleteConfirm.title')}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {deleteError ? <Alert severity="error">{deleteError}</Alert> : null}
            <Typography variant="body2" color="text.secondary">
              {t('app_pages.keys.deleteConfirm.body')}
            </Typography>
            {deleteTarget ? (
              <Typography variant="body2" sx={{ fontFamily: 'monospace' }}>
                {deleteTarget.name} — {deleteTarget.masked}
              </Typography>
            ) : null}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteTarget(null)} disabled={deleteKey.isPending}>
            {t('common.cancel')}
          </Button>
          <Button color="error" variant="contained" onClick={submitDelete} disabled={deleteKey.isPending}>
            {deleteKey.isPending ? t('common.loading') : t('common.delete')}
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
