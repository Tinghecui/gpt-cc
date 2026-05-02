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
  MenuItem,
  Select,
  FormControl,
  InputLabel,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/DeleteOutline';
import EditIcon from '@mui/icons-material/Edit';
import NetworkCheckIcon from '@mui/icons-material/NetworkCheck';
import PauseIcon from '@mui/icons-material/Pause';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import { useTranslation } from 'react-i18next';
import dayjs from 'dayjs';
import {
  useProxies,
  useCreateProxy,
  useUpdateProxy,
  useDeleteProxy,
  useCheckProxy,
} from '../../api/adminQueries';
import { useApiErrorMessage } from '../../hooks/useApiError';
import type {
  Proxy,
  ProxyStatus,
  ProxyType,
  ProxyProtocol,
} from '../../types/admin';

const statusColors: Record<ProxyStatus, 'success' | 'warning' | 'error'> = {
  active: 'success',
  suspended: 'warning',
  dead: 'error',
};

const typeColors: Record<ProxyType, 'primary' | 'secondary'> = {
  egress: 'primary',
  hop: 'secondary',
};

export default function ProxiesPage() {
  const { t } = useTranslation();
  const { data: proxies = [], isLoading, error } = useProxies();
  const createProxy = useCreateProxy();
  const updateProxy = useUpdateProxy();
  const deleteProxy = useDeleteProxy();
  const checkProxy = useCheckProxy();
  const errorToMessage = useApiErrorMessage();

  // Create dialog state
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({
    name: '',
    type: 'egress' as ProxyType,
    protocol: 'http' as ProxyProtocol,
    host: '',
    port: 8080,
    username: '',
    password: '',
    priority: 100,
    region: '',
  });
  const [createError, setCreateError] = useState<string | null>(null);

  // Edit dialog state
  const [editTarget, setEditTarget] = useState<Proxy | null>(null);
  const [editForm, setEditForm] = useState({
    name: '',
    priority: 100,
    region: '',
    username: '',
    password: '',
  });
  const [editError, setEditError] = useState<string | null>(null);

  // Delete dialog state
  const [deleteTarget, setDeleteTarget] = useState<Proxy | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Check state
  const [checkingId, setCheckingId] = useState<number | null>(null);
  const [checkResult, setCheckResult] = useState<{
    id: number;
    reachable: boolean;
    latency_ms: number;
  } | null>(null);

  const openCreate = () => {
    setCreateForm({
      name: '',
      type: 'egress',
      protocol: 'http',
      host: '',
      port: 8080,
      username: '',
      password: '',
      priority: 100,
      region: '',
    });
    setCreateError(null);
    setCreateOpen(true);
  };

  const submitCreate = async () => {
    if (!createForm.name.trim() || !createForm.host.trim()) {
      setCreateError(t('errors.fields.nameRequired'));
      return;
    }
    setCreateError(null);
    try {
      await createProxy.mutateAsync({
        name: createForm.name.trim(),
        type: createForm.type,
        protocol: createForm.protocol,
        host: createForm.host.trim(),
        port: createForm.port,
        username: createForm.username.trim() || undefined,
        password: createForm.password || undefined,
        priority: createForm.priority,
        region: createForm.region.trim() || undefined,
      });
      setCreateOpen(false);
    } catch (err) {
      setCreateError(errorToMessage(err));
    }
  };

  const openEdit = (proxy: Proxy) => {
    setEditTarget(proxy);
    setEditForm({
      name: proxy.name,
      priority: proxy.priority,
      region: proxy.region || '',
      username: proxy.username || '',
      password: '',
    });
    setEditError(null);
  };

  const submitEdit = async () => {
    if (!editTarget) return;
    setEditError(null);
    try {
      await updateProxy.mutateAsync({
        id: editTarget.id,
        name: editForm.name.trim() || undefined,
        priority: editForm.priority,
        region: editForm.region.trim() || undefined,
        username: editForm.username.trim() || undefined,
        password: editForm.password || undefined,
      });
      setEditTarget(null);
    } catch (err) {
      setEditError(errorToMessage(err));
    }
  };

  const toggleStatus = async (proxy: Proxy) => {
    const newStatus: ProxyStatus =
      proxy.status === 'active' ? 'suspended' : 'active';
    try {
      await updateProxy.mutateAsync({ id: proxy.id, status: newStatus });
    } catch {
      // error handled by query
    }
  };

  const handleCheck = async (proxy: Proxy) => {
    setCheckingId(proxy.id);
    setCheckResult(null);
    try {
      const result = await checkProxy.mutateAsync(proxy.id);
      setCheckResult({ id: proxy.id, ...result });
    } catch {
      setCheckResult({ id: proxy.id, reachable: false, latency_ms: -1 });
    } finally {
      setCheckingId(null);
    }
  };

  const submitDelete = async () => {
    if (!deleteTarget) return;
    setDeleteError(null);
    try {
      await deleteProxy.mutateAsync(deleteTarget.id);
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
            {t('admin.proxies.title')}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {t('admin.proxies.subtitle')}
          </Typography>
        </Stack>
        <Button startIcon={<AddIcon />} variant="contained" onClick={openCreate}>
          {t('admin.proxies.add')}
        </Button>
      </Stack>

      {error ? <Alert severity="error">{errorToMessage(error)}</Alert> : null}

      <Card variant="outlined">
        {isLoading ? (
          <Box sx={{ p: 4, display: 'flex', justifyContent: 'center' }}>
            <CircularProgress size={28} />
          </Box>
        ) : proxies.length === 0 ? (
          <Box sx={{ p: 4, textAlign: 'center' }}>
            <Typography color="text.secondary">
              {t('admin.proxies.empty')}
            </Typography>
          </Box>
        ) : (
          <TableContainer>
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>{t('admin.proxies.table.name')}</TableCell>
                  <TableCell>{t('admin.proxies.table.type')}</TableCell>
                  <TableCell>{t('admin.proxies.table.address')}</TableCell>
                  <TableCell>{t('admin.proxies.table.status')}</TableCell>
                  <TableCell>{t('admin.proxies.table.priority')}</TableCell>
                  <TableCell>{t('admin.proxies.table.region')}</TableCell>
                  <TableCell>{t('admin.proxies.table.latency')}</TableCell>
                  <TableCell align="right">{t('common.actions')}</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {proxies.map((proxy) => (
                  <TableRow key={proxy.id} hover>
                    <TableCell>
                      <Typography variant="body2" fontWeight={500}>
                        {proxy.name}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Chip
                        label={proxy.type}
                        color={typeColors[proxy.type]}
                        size="small"
                        variant="outlined"
                      />
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2" sx={{ fontFamily: 'monospace' }}>
                        {proxy.protocol}://{proxy.host}:{proxy.port}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Chip
                        label={t(`admin.proxies.status.${proxy.status}`)}
                        color={statusColors[proxy.status]}
                        size="small"
                      />
                    </TableCell>
                    <TableCell>{proxy.priority}</TableCell>
                    <TableCell>{proxy.region || '-'}</TableCell>
                    <TableCell>
                      {checkResult?.id === proxy.id ? (
                        checkResult.reachable ? (
                          <Chip
                            label={`${checkResult.latency_ms}ms`}
                            color="success"
                            size="small"
                          />
                        ) : (
                          <Chip
                            label={t('admin.proxies.unreachable')}
                            color="error"
                            size="small"
                          />
                        )
                      ) : proxy.last_check_at ? (
                        <Typography variant="caption" color="text.secondary">
                          {dayjs(proxy.last_check_at).format('MM-DD HH:mm')}
                        </Typography>
                      ) : (
                        '-'
                      )}
                    </TableCell>
                    <TableCell align="right">
                      <Stack direction="row" spacing={0.5} justifyContent="flex-end">
                        <Tooltip title={t('admin.proxies.test')}>
                          <IconButton
                            size="small"
                            onClick={() => handleCheck(proxy)}
                            disabled={checkingId === proxy.id}
                          >
                            {checkingId === proxy.id ? (
                              <CircularProgress size={18} />
                            ) : (
                              <NetworkCheckIcon fontSize="small" />
                            )}
                          </IconButton>
                        </Tooltip>
                        <Tooltip
                          title={
                            proxy.status === 'active'
                              ? t('admin.proxies.suspend')
                              : t('admin.proxies.resume')
                          }
                        >
                          <IconButton size="small" onClick={() => toggleStatus(proxy)}>
                            {proxy.status === 'active' ? (
                              <PauseIcon fontSize="small" />
                            ) : (
                              <PlayArrowIcon fontSize="small" />
                            )}
                          </IconButton>
                        </Tooltip>
                        <Tooltip title={t('common.edit')}>
                          <IconButton size="small" onClick={() => openEdit(proxy)}>
                            <EditIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                        <Tooltip title={t('common.delete')}>
                          <IconButton
                            size="small"
                            onClick={() => {
                              setDeleteError(null);
                              setDeleteTarget(proxy);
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
        <DialogTitle>{t('admin.proxies.createDialog.title')}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {createError ? <Alert severity="error">{createError}</Alert> : null}
            <TextField
              autoFocus
              fullWidth
              label={t('admin.proxies.createDialog.nameLabel')}
              value={createForm.name}
              onChange={(e) =>
                setCreateForm((f) => ({ ...f, name: e.target.value }))
              }
            />
            <Stack direction="row" spacing={2}>
              <FormControl fullWidth>
                <InputLabel>{t('admin.proxies.createDialog.typeLabel')}</InputLabel>
                <Select
                  value={createForm.type}
                  label={t('admin.proxies.createDialog.typeLabel')}
                  onChange={(e) =>
                    setCreateForm((f) => ({
                      ...f,
                      type: e.target.value as ProxyType,
                    }))
                  }
                >
                  <MenuItem value="egress">{t('admin.proxies.type.egress')}</MenuItem>
                  <MenuItem value="hop">{t('admin.proxies.type.hop')}</MenuItem>
                </Select>
              </FormControl>
              <FormControl fullWidth>
                <InputLabel>{t('admin.proxies.createDialog.protocolLabel')}</InputLabel>
                <Select
                  value={createForm.protocol}
                  label={t('admin.proxies.createDialog.protocolLabel')}
                  onChange={(e) =>
                    setCreateForm((f) => ({
                      ...f,
                      protocol: e.target.value as ProxyProtocol,
                    }))
                  }
                >
                  <MenuItem value="http">HTTP</MenuItem>
                  <MenuItem value="https">HTTPS</MenuItem>
                  <MenuItem value="socks5">SOCKS5</MenuItem>
                </Select>
              </FormControl>
            </Stack>
            <Stack direction="row" spacing={2}>
              <TextField
                fullWidth
                label={t('admin.proxies.createDialog.hostLabel')}
                placeholder="proxy.example.com"
                value={createForm.host}
                onChange={(e) =>
                  setCreateForm((f) => ({ ...f, host: e.target.value }))
                }
              />
              <TextField
                sx={{ width: 120 }}
                type="number"
                label={t('admin.proxies.createDialog.portLabel')}
                value={createForm.port}
                onChange={(e) =>
                  setCreateForm((f) => ({
                    ...f,
                    port: parseInt(e.target.value) || 0,
                  }))
                }
              />
            </Stack>
            <Stack direction="row" spacing={2}>
              <TextField
                fullWidth
                label={t('admin.proxies.createDialog.usernameLabel')}
                value={createForm.username}
                onChange={(e) =>
                  setCreateForm((f) => ({ ...f, username: e.target.value }))
                }
              />
              <TextField
                fullWidth
                type="password"
                label={t('admin.proxies.createDialog.passwordLabel')}
                value={createForm.password}
                onChange={(e) =>
                  setCreateForm((f) => ({ ...f, password: e.target.value }))
                }
              />
            </Stack>
            <Stack direction="row" spacing={2}>
              <TextField
                fullWidth
                type="number"
                label={t('admin.proxies.createDialog.priorityLabel')}
                helperText={t('admin.proxies.createDialog.priorityHelp')}
                value={createForm.priority}
                onChange={(e) =>
                  setCreateForm((f) => ({
                    ...f,
                    priority: parseInt(e.target.value) || 0,
                  }))
                }
              />
              <TextField
                fullWidth
                label={t('admin.proxies.createDialog.regionLabel')}
                placeholder="us / eu / asia"
                value={createForm.region}
                onChange={(e) =>
                  setCreateForm((f) => ({ ...f, region: e.target.value }))
                }
              />
            </Stack>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCreateOpen(false)} disabled={createProxy.isPending}>
            {t('common.cancel')}
          </Button>
          <Button
            onClick={submitCreate}
            variant="contained"
            disabled={createProxy.isPending}
          >
            {createProxy.isPending ? t('common.loading') : t('common.create')}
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
        <DialogTitle>{t('admin.proxies.editDialog.title')}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {editError ? <Alert severity="error">{editError}</Alert> : null}
            <TextField
              fullWidth
              label={t('admin.proxies.createDialog.nameLabel')}
              value={editForm.name}
              onChange={(e) =>
                setEditForm((f) => ({ ...f, name: e.target.value }))
              }
            />
            <Stack direction="row" spacing={2}>
              <TextField
                fullWidth
                label={t('admin.proxies.createDialog.usernameLabel')}
                value={editForm.username}
                onChange={(e) =>
                  setEditForm((f) => ({ ...f, username: e.target.value }))
                }
              />
              <TextField
                fullWidth
                type="password"
                label={t('admin.proxies.editDialog.newPasswordLabel')}
                placeholder={t('admin.proxies.editDialog.passwordPlaceholder')}
                value={editForm.password}
                onChange={(e) =>
                  setEditForm((f) => ({ ...f, password: e.target.value }))
                }
              />
            </Stack>
            <Stack direction="row" spacing={2}>
              <TextField
                fullWidth
                type="number"
                label={t('admin.proxies.createDialog.priorityLabel')}
                value={editForm.priority}
                onChange={(e) =>
                  setEditForm((f) => ({
                    ...f,
                    priority: parseInt(e.target.value) || 0,
                  }))
                }
              />
              <TextField
                fullWidth
                label={t('admin.proxies.createDialog.regionLabel')}
                value={editForm.region}
                onChange={(e) =>
                  setEditForm((f) => ({ ...f, region: e.target.value }))
                }
              />
            </Stack>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setEditTarget(null)} disabled={updateProxy.isPending}>
            {t('common.cancel')}
          </Button>
          <Button
            onClick={submitEdit}
            variant="contained"
            disabled={updateProxy.isPending}
          >
            {updateProxy.isPending ? t('common.loading') : t('common.save')}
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
        <DialogTitle>{t('admin.proxies.deleteConfirm.title')}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {deleteError ? <Alert severity="error">{deleteError}</Alert> : null}
            <Typography variant="body2" color="text.secondary">
              {t('admin.proxies.deleteConfirm.body')}
            </Typography>
            {deleteTarget ? (
              <Typography variant="body2" sx={{ fontFamily: 'monospace' }}>
                {deleteTarget.name} ({deleteTarget.protocol}://{deleteTarget.host}:
                {deleteTarget.port})
              </Typography>
            ) : null}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button
            onClick={() => setDeleteTarget(null)}
            disabled={deleteProxy.isPending}
          >
            {t('common.cancel')}
          </Button>
          <Button
            color="error"
            variant="contained"
            onClick={submitDelete}
            disabled={deleteProxy.isPending}
          >
            {deleteProxy.isPending ? t('common.loading') : t('common.delete')}
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
