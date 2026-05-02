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
  Chip,
  LinearProgress,
  MenuItem,
  Select,
  FormControl,
  InputLabel,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/DeleteOutline';
import EditIcon from '@mui/icons-material/Edit';
import RefreshIcon from '@mui/icons-material/Refresh';
import PauseIcon from '@mui/icons-material/Pause';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import { useTranslation } from 'react-i18next';
import dayjs from 'dayjs';
import {
  useAccounts,
  useCreateAccount,
  useUpdateAccount,
  useDeleteAccount,
  useRefreshAccount,
} from '../../api/adminQueries';
import { useApiErrorMessage } from '../../hooks/useApiError';
import type { ClaudeAccount, AccountStatus, AccountTier } from '../../types/admin';

const statusColors: Record<AccountStatus, 'success' | 'warning' | 'error' | 'info'> = {
  active: 'success',
  cooldown: 'warning',
  suspended: 'info',
  revoked: 'error',
};

export default function AccountsPage() {
  const { t } = useTranslation();
  const { data: accounts = [], isLoading, error } = useAccounts();
  const createAccount = useCreateAccount();
  const updateAccount = useUpdateAccount();
  const deleteAccount = useDeleteAccount();
  const refreshAccount = useRefreshAccount();
  const errorToMessage = useApiErrorMessage();

  // Create dialog state
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({
    email: '',
    session_token: '',
    display_name: '',
    tier: 'max' as AccountTier,
    daily_limit: 0,
  });
  const [createError, setCreateError] = useState<string | null>(null);

  // Edit dialog state
  const [editTarget, setEditTarget] = useState<ClaudeAccount | null>(null);
  const [editForm, setEditForm] = useState({
    display_name: '',
    tier: 'max' as AccountTier,
    daily_limit: 0,
    session_token: '',
  });
  const [editError, setEditError] = useState<string | null>(null);

  // Delete dialog state
  const [deleteTarget, setDeleteTarget] = useState<ClaudeAccount | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Refresh state
  const [refreshingId, setRefreshingId] = useState<number | null>(null);

  const openCreate = () => {
    setCreateForm({
      email: '',
      session_token: '',
      display_name: '',
      tier: 'max',
      daily_limit: 0,
    });
    setCreateError(null);
    setCreateOpen(true);
  };

  const submitCreate = async () => {
    if (!createForm.email.trim() || !createForm.session_token.trim()) {
      setCreateError(t('errors.fields.nameRequired'));
      return;
    }
    setCreateError(null);
    try {
      await createAccount.mutateAsync({
        email: createForm.email.trim(),
        session_token: createForm.session_token.trim(),
        display_name: createForm.display_name.trim() || undefined,
        tier: createForm.tier,
        daily_limit: createForm.daily_limit,
      });
      setCreateOpen(false);
    } catch (err) {
      setCreateError(errorToMessage(err));
    }
  };

  const openEdit = (account: ClaudeAccount) => {
    setEditTarget(account);
    setEditForm({
      display_name: account.display_name || '',
      tier: account.tier,
      daily_limit: account.daily_limit,
      session_token: '',
    });
    setEditError(null);
  };

  const submitEdit = async () => {
    if (!editTarget) return;
    setEditError(null);
    try {
      await updateAccount.mutateAsync({
        id: editTarget.id,
        display_name: editForm.display_name.trim() || undefined,
        tier: editForm.tier,
        daily_limit: editForm.daily_limit,
        session_token: editForm.session_token.trim() || undefined,
      });
      setEditTarget(null);
    } catch (err) {
      setEditError(errorToMessage(err));
    }
  };

  const toggleStatus = async (account: ClaudeAccount) => {
    const newStatus: AccountStatus =
      account.status === 'active' ? 'suspended' : 'active';
    try {
      await updateAccount.mutateAsync({ id: account.id, status: newStatus });
    } catch {
      // error handled by query
    }
  };

  const handleRefresh = async (account: ClaudeAccount) => {
    setRefreshingId(account.id);
    try {
      await refreshAccount.mutateAsync(account.id);
    } catch {
      // error handled by query
    } finally {
      setRefreshingId(null);
    }
  };

  const submitDelete = async () => {
    if (!deleteTarget) return;
    setDeleteError(null);
    try {
      await deleteAccount.mutateAsync(deleteTarget.id);
      setDeleteTarget(null);
    } catch (err) {
      setDeleteError(errorToMessage(err));
    }
  };

  const getUsagePercent = (used: number, limit: number) => {
    if (limit === 0) return 0;
    return Math.min(100, (used / limit) * 100);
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
            {t('admin.accounts.title')}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {t('admin.accounts.subtitle')}
          </Typography>
        </Stack>
        <Button startIcon={<AddIcon />} variant="contained" onClick={openCreate}>
          {t('admin.accounts.add')}
        </Button>
      </Stack>

      {error ? <Alert severity="error">{errorToMessage(error)}</Alert> : null}

      <Card variant="outlined">
        {isLoading ? (
          <Box sx={{ p: 4, display: 'flex', justifyContent: 'center' }}>
            <CircularProgress size={28} />
          </Box>
        ) : accounts.length === 0 ? (
          <Box sx={{ p: 4, textAlign: 'center' }}>
            <Typography color="text.secondary">
              {t('admin.accounts.empty')}
            </Typography>
          </Box>
        ) : (
          <TableContainer>
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>{t('admin.accounts.table.email')}</TableCell>
                  <TableCell>{t('admin.accounts.table.status')}</TableCell>
                  <TableCell>{t('admin.accounts.table.tier')}</TableCell>
                  <TableCell>{t('admin.accounts.table.usage')}</TableCell>
                  <TableCell>{t('admin.accounts.table.lastUsed')}</TableCell>
                  <TableCell>{t('admin.accounts.table.lastError')}</TableCell>
                  <TableCell align="right">{t('common.actions')}</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {accounts.map((acc) => (
                  <TableRow key={acc.id} hover>
                    <TableCell>
                      <Stack>
                        <Typography variant="body2" fontWeight={500}>
                          {acc.email}
                        </Typography>
                        {acc.display_name && (
                          <Typography variant="caption" color="text.secondary">
                            {acc.display_name}
                          </Typography>
                        )}
                      </Stack>
                    </TableCell>
                    <TableCell>
                      <Chip
                        label={t(`admin.accounts.status.${acc.status}`)}
                        color={statusColors[acc.status]}
                        size="small"
                      />
                    </TableCell>
                    <TableCell>
                      <Chip
                        label={acc.tier.toUpperCase()}
                        variant="outlined"
                        size="small"
                      />
                    </TableCell>
                    <TableCell sx={{ minWidth: 140 }}>
                      <Stack spacing={0.5}>
                        <Typography variant="caption">
                          {acc.daily_used} / {acc.daily_limit === 0 ? '∞' : acc.daily_limit}
                        </Typography>
                        {acc.daily_limit > 0 && (
                          <LinearProgress
                            variant="determinate"
                            value={getUsagePercent(acc.daily_used, acc.daily_limit)}
                            sx={{ height: 4, borderRadius: 2 }}
                          />
                        )}
                      </Stack>
                    </TableCell>
                    <TableCell>
                      {acc.last_used_at
                        ? dayjs(acc.last_used_at).format('MM-DD HH:mm')
                        : t('common.never')}
                    </TableCell>
                    <TableCell>
                      {acc.last_error ? (
                        <Tooltip title={acc.last_error}>
                          <Typography
                            variant="caption"
                            color="error"
                            sx={{
                              maxWidth: 120,
                              display: 'block',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {acc.last_error}
                          </Typography>
                        </Tooltip>
                      ) : (
                        '-'
                      )}
                    </TableCell>
                    <TableCell align="right">
                      <Stack direction="row" spacing={0.5} justifyContent="flex-end">
                        <Tooltip title={t('admin.accounts.refresh')}>
                          <IconButton
                            size="small"
                            onClick={() => handleRefresh(acc)}
                            disabled={refreshingId === acc.id}
                          >
                            {refreshingId === acc.id ? (
                              <CircularProgress size={18} />
                            ) : (
                              <RefreshIcon fontSize="small" />
                            )}
                          </IconButton>
                        </Tooltip>
                        <Tooltip
                          title={
                            acc.status === 'active'
                              ? t('admin.accounts.suspend')
                              : t('admin.accounts.resume')
                          }
                        >
                          <IconButton size="small" onClick={() => toggleStatus(acc)}>
                            {acc.status === 'active' ? (
                              <PauseIcon fontSize="small" />
                            ) : (
                              <PlayArrowIcon fontSize="small" />
                            )}
                          </IconButton>
                        </Tooltip>
                        <Tooltip title={t('common.edit')}>
                          <IconButton size="small" onClick={() => openEdit(acc)}>
                            <EditIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                        <Tooltip title={t('common.delete')}>
                          <IconButton
                            size="small"
                            onClick={() => {
                              setDeleteError(null);
                              setDeleteTarget(acc);
                            }}
                          >
                            <DeleteIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      </Stack>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Card>

      {/* Create dialog */}
      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>{t('admin.accounts.createDialog.title')}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {createError ? <Alert severity="error">{createError}</Alert> : null}
            <TextField
              autoFocus
              fullWidth
              label={t('admin.accounts.createDialog.emailLabel')}
              value={createForm.email}
              onChange={(e) =>
                setCreateForm((f) => ({ ...f, email: e.target.value }))
              }
            />
            <TextField
              fullWidth
              label={t('admin.accounts.createDialog.displayNameLabel')}
              value={createForm.display_name}
              onChange={(e) =>
                setCreateForm((f) => ({ ...f, display_name: e.target.value }))
              }
            />
            <TextField
              fullWidth
              multiline
              rows={4}
              label={t('admin.accounts.createDialog.sessionTokenLabel')}
              placeholder={t('admin.accounts.createDialog.sessionTokenPlaceholder')}
              value={createForm.session_token}
              onChange={(e) =>
                setCreateForm((f) => ({ ...f, session_token: e.target.value }))
              }
            />
            <Stack direction="row" spacing={2}>
              <FormControl fullWidth>
                <InputLabel>{t('admin.accounts.createDialog.tierLabel')}</InputLabel>
                <Select
                  value={createForm.tier}
                  label={t('admin.accounts.createDialog.tierLabel')}
                  onChange={(e) =>
                    setCreateForm((f) => ({
                      ...f,
                      tier: e.target.value as AccountTier,
                    }))
                  }
                >
                  <MenuItem value="max">Max</MenuItem>
                  <MenuItem value="pro">Pro</MenuItem>
                </Select>
              </FormControl>
              <TextField
                fullWidth
                type="number"
                label={t('admin.accounts.createDialog.dailyLimitLabel')}
                helperText={t('admin.accounts.createDialog.dailyLimitHelp')}
                value={createForm.daily_limit}
                onChange={(e) =>
                  setCreateForm((f) => ({
                    ...f,
                    daily_limit: parseInt(e.target.value) || 0,
                  }))
                }
              />
            </Stack>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCreateOpen(false)} disabled={createAccount.isPending}>
            {t('common.cancel')}
          </Button>
          <Button
            onClick={submitCreate}
            variant="contained"
            disabled={createAccount.isPending}
          >
            {createAccount.isPending ? t('common.loading') : t('common.create')}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Edit dialog */}
      <Dialog
        open={!!editTarget}
        onClose={() => setEditTarget(null)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>{t('admin.accounts.editDialog.title')}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {editError ? <Alert severity="error">{editError}</Alert> : null}
            <TextField
              fullWidth
              label={t('admin.accounts.createDialog.displayNameLabel')}
              value={editForm.display_name}
              onChange={(e) =>
                setEditForm((f) => ({ ...f, display_name: e.target.value }))
              }
            />
            <TextField
              fullWidth
              multiline
              rows={4}
              label={t('admin.accounts.editDialog.newTokenLabel')}
              placeholder={t('admin.accounts.editDialog.newTokenPlaceholder')}
              value={editForm.session_token}
              onChange={(e) =>
                setEditForm((f) => ({ ...f, session_token: e.target.value }))
              }
            />
            <Stack direction="row" spacing={2}>
              <FormControl fullWidth>
                <InputLabel>{t('admin.accounts.createDialog.tierLabel')}</InputLabel>
                <Select
                  value={editForm.tier}
                  label={t('admin.accounts.createDialog.tierLabel')}
                  onChange={(e) =>
                    setEditForm((f) => ({
                      ...f,
                      tier: e.target.value as AccountTier,
                    }))
                  }
                >
                  <MenuItem value="max">Max</MenuItem>
                  <MenuItem value="pro">Pro</MenuItem>
                </Select>
              </FormControl>
              <TextField
                fullWidth
                type="number"
                label={t('admin.accounts.createDialog.dailyLimitLabel')}
                value={editForm.daily_limit}
                onChange={(e) =>
                  setEditForm((f) => ({
                    ...f,
                    daily_limit: parseInt(e.target.value) || 0,
                  }))
                }
              />
            </Stack>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setEditTarget(null)} disabled={updateAccount.isPending}>
            {t('common.cancel')}
          </Button>
          <Button
            onClick={submitEdit}
            variant="contained"
            disabled={updateAccount.isPending}
          >
            {updateAccount.isPending ? t('common.loading') : t('common.save')}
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
        <DialogTitle>{t('admin.accounts.deleteConfirm.title')}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {deleteError ? <Alert severity="error">{deleteError}</Alert> : null}
            <Typography variant="body2" color="text.secondary">
              {t('admin.accounts.deleteConfirm.body')}
            </Typography>
            {deleteTarget ? (
              <Typography variant="body2" sx={{ fontFamily: 'monospace' }}>
                {deleteTarget.email}
              </Typography>
            ) : null}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button
            onClick={() => setDeleteTarget(null)}
            disabled={deleteAccount.isPending}
          >
            {t('common.cancel')}
          </Button>
          <Button
            color="error"
            variant="contained"
            onClick={submitDelete}
            disabled={deleteAccount.isPending}
          >
            {deleteAccount.isPending ? t('common.loading') : t('common.delete')}
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
