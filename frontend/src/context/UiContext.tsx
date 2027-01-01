import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, CheckCircle2, Info, ShieldAlert, X } from 'lucide-react';

type ToastType = 'success' | 'error' | 'info';

interface ToastItem {
  id: string;
  message: string;
  type: ToastType;
}

interface ConfirmState {
  isOpen: boolean;
  title: string;
  message: string;
  onConfirm: () => void;
}

interface UiContextValue {
  addToast: (message: string, type?: ToastType) => void;
  confirmAction: (message: string, onConfirm: () => void, title?: string) => void;
}

const UiContext = createContext<UiContextValue | null>(null);

export function UiProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmState, setConfirmState] = useState<ConfirmState>({
    isOpen: false,
    title: '',
    message: '',
    onConfirm: () => {},
  });

  const addToast = useCallback((message: string, type: ToastType = 'info') => {
    const id = Math.random().toString(36).substring(2, 9);
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const confirmAction = useCallback(
    (message: string, onConfirm: () => void, title: string = 'Confirm action') => {
      setConfirmState({
        isOpen: true,
        title,
        message,
        onConfirm: () => {
          onConfirm();
          setConfirmState((prev) => ({ ...prev, isOpen: false }));
        },
      });
    },
    [],
  );

  useEffect(() => {
    window.alert = (message: string) => {
      const lower = message.toLowerCase();
      const isErr =
        lower.includes('denied') ||
        lower.includes('lacks') ||
        lower.includes('forbidden') ||
        lower.includes('error');
      const isSuccess =
        lower.includes('complete') ||
        lower.includes('success') ||
        lower.includes('downloaded') ||
        lower.includes('updated');
      addToast(message, isErr ? 'error' : isSuccess ? 'success' : 'info');
    };
  }, [addToast]);

  const value = useMemo(() => ({ addToast, confirmAction }), [addToast, confirmAction]);

  return (
    <UiContext.Provider value={value}>
      {children}

      <div className="fixed bottom-6 right-6 z-50 flex flex-col gap-3 max-w-sm pointer-events-none select-none">
        <AnimatePresence>
          {toasts.map((toast) => {
            const isError = toast.type === 'error';
            const isSuccess = toast.type === 'success';
            return (
              <motion.div
                key={toast.id}
                initial={{ opacity: 0, y: 15, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -10, scale: 0.95 }}
                transition={{ duration: 0.2 }}
                className={`pointer-events-auto p-4 rounded-xl border flex items-start gap-3 shadow-xl backdrop-blur-md bg-slate-900/95 ${
                  isError
                    ? 'border-rose-500/30 text-rose-200 shadow-rose-950/20'
                    : isSuccess
                    ? 'border-emerald-500/30 text-emerald-250 shadow-emerald-950/20'
                    : 'border-indigo-500/30 text-indigo-200 shadow-indigo-950/20'
                }`}
              >
                <div className="mt-0.5 shrink-0">
                  {isError ? (
                    <AlertCircle className="h-4 w-4 text-rose-450" />
                  ) : isSuccess ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  ) : (
                    <Info className="h-4 w-4 text-indigo-400" />
                  )}
                </div>
                <div className="flex-1 text-xs leading-relaxed font-sans font-medium">{toast.message}</div>
                <button
                  onClick={() => setToasts((prev) => prev.filter((t) => t.id !== toast.id))}
                  className="mt-0.5 text-slate-505 hover:text-slate-350 transition-colors shrink-0 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>

      <AnimatePresence>
        {confirmState.isOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-6">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setConfirmState((prev) => ({ ...prev, isOpen: false }))}
              className="absolute inset-0 bg-slate-950/80 backdrop-blur-sm"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              transition={{ type: 'spring', duration: 0.38, bounce: 0.12 }}
              className="relative w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl p-6 overflow-hidden md:p-8"
            >
              <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-indigo-500 to-indigo-600" />

              <div className="flex items-start gap-4">
                <div className="h-10 w-10.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center shrink-0">
                  <ShieldAlert className="h-5.5 w-5.5" />
                </div>
                <div className="space-y-2">
                  <h3 className="text-sm font-bold text-slate-150 uppercase font-mono tracking-wider select-none leading-none">
                    {confirmState.title}
                  </h3>
                  <p className="text-[12px] font-sans text-slate-300 leading-relaxed font-semibold">
                    {confirmState.message}
                  </p>
                </div>
              </div>

              <div className="mt-8 flex items-center justify-end gap-3 border-t border-slate-800/60 pt-4">
                <button
                  onClick={() => setConfirmState((prev) => ({ ...prev, isOpen: false }))}
                  className="px-4 py-2 text-sm font-medium text-slate-300 transition hover:text-white"
                >
                  Cancel
                </button>
                <button
                  onClick={confirmState.onConfirm}
                  className="rounded-lg bg-indigo-600 px-5 py-2 text-sm font-semibold text-white transition hover:bg-indigo-500"
                >
                  Confirm
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </UiContext.Provider>
  );
}

export function useUi(): UiContextValue {
  const ctx = useContext(UiContext);
  if (!ctx) {
    throw new Error('useUi must be used within UiProvider');
  }
  return ctx;
}

export function useConfirmAction() {
  return useUi().confirmAction;
}
