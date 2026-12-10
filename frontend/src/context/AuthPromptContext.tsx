import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { AuthPromptModal } from '@/components/auth/AuthPromptModal';
import { useAuth } from '@/contexts/AuthContext';

export interface RequireAuthOptions {
  redirectTo?: string;
  actionTitle?: string;
  onAuthenticated?: () => void;
}

interface AuthPromptContextValue {
  isOpen: boolean;
  requireAuth: (options?: RequireAuthOptions) => boolean;
  closePrompt: () => void;
}

const AuthPromptContext = createContext<AuthPromptContextValue | undefined>(undefined);

export function AuthPromptProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [pendingOptions, setPendingOptions] = useState<RequireAuthOptions | null>(null);

  const requireAuth = useCallback(
    (options: RequireAuthOptions = {}) => {
      if (user) {
        if (options.redirectTo) {
          navigate(options.redirectTo);
        } else {
          options.onAuthenticated?.();
        }
        return true;
      }

      setPendingOptions(options);
      setOpen(true);
      return false;
    },
    [user, navigate]
  );

  const closePrompt = useCallback(() => {
    setOpen(false);
    setPendingOptions(null);
  }, []);

  const handleSuccess = useCallback(() => {
    const opts = pendingOptions;
    setPendingOptions(null);
    if (opts?.redirectTo) {
      navigate(opts.redirectTo);
    } else {
      opts?.onAuthenticated?.();
    }
  }, [pendingOptions, navigate]);

  return (
    <AuthPromptContext.Provider value={{ isOpen: open, requireAuth, closePrompt }}>
      {children}
      <AuthPromptModal
        open={open}
        onClose={closePrompt}
        onSuccess={handleSuccess}
        actionTitle={pendingOptions?.actionTitle}
      />
    </AuthPromptContext.Provider>
  );
}

export function useAuthPrompt(): AuthPromptContextValue {
  const ctx = useContext(AuthPromptContext);
  const { user } = useAuth();
  if (!ctx) {
    return {
      isOpen: false,
      requireAuth: () => Boolean(user),
      closePrompt: () => {},
    };
  }
  return ctx;
}
