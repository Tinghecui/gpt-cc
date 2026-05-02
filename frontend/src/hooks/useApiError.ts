import { useTranslation } from 'react-i18next';
import { ApiException } from '../api/client';

export function useApiErrorMessage() {
  const { t } = useTranslation();
  return (error: unknown): string => {
    if (error instanceof ApiException) {
      const key = `errors.${error.code}`;
      const translated = t(key, { defaultValue: '' });
      if (translated) return translated;
      return error.message || t('errors.unknown');
    }
    if (error instanceof Error) {
      return error.message;
    }
    return t('errors.unknown');
  };
}
