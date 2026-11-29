"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from "react";
import { AlertTriangle } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { useLanguage } from "@/lib/i18n/LanguageProvider";

interface ConfirmOptions {
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
}

interface ConfirmContextValue {
  confirm: (options: ConfirmOptions | string) => Promise<boolean>;
}

const ConfirmContext = createContext<ConfirmContextValue | undefined>(undefined);

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const { t } = useLanguage();
  const [state, setState] = useState<ConfirmOptions | null>(null);
  const resolverRef = useRef<((value: boolean) => void) | null>(null);

  const closeWith = useCallback((result: boolean) => {
    const resolve = resolverRef.current;
    resolverRef.current = null;
    setState(null);
    resolve?.(result);
  }, []);

  const confirm = useCallback((options: ConfirmOptions | string) => {
    const normalized: ConfirmOptions =
      typeof options === "string"
        ? { message: options, destructive: true }
        : options;

    return new Promise<boolean>((resolve) => {
      resolverRef.current = resolve;
      setState(normalized);
    });
  }, []);

  const value = useMemo(() => ({ confirm }), [confirm]);

  return (
    <ConfirmContext.Provider value={value}>
      {children}
      <Modal
        open={Boolean(state)}
        onClose={() => closeWith(false)}
        title={state?.title || t.common.confirm}
        maxWidthClass="sm:max-w-sm"
      >
        <div className="space-y-4">
          <div className="flex items-start gap-3">
            {state?.destructive && (
              <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FDF2EE] text-[#B93822]">
                <AlertTriangle className="h-4.5 w-4.5" />
              </span>
            )}
            <p className="text-sm leading-relaxed text-[#524D47]">
              {state?.message}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-1 sm:flex sm:justify-end">
            <button
              type="button"
              onClick={() => closeWith(false)}
              className="btn-secondary w-full py-2 sm:w-auto"
            >
              {state?.cancelLabel || t.common.cancel}
            </button>
            <button
              type="button"
              onClick={() => closeWith(true)}
              className={`${
                state?.destructive ? "btn-danger" : "btn-primary"
              } w-full py-2 sm:w-auto`}
            >
              {state?.confirmLabel ||
                (state?.destructive ? t.common.delete : t.common.confirm)}
            </button>
          </div>
        </div>
      </Modal>
    </ConfirmContext.Provider>
  );
}

export function useConfirm() {
  const ctx = useContext(ConfirmContext);
  if (!ctx) {
    throw new Error("useConfirm must be used within a ConfirmProvider");
  }
  return ctx;
}
