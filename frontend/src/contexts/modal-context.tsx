import React, { createContext, useContext, useState, useCallback, useEffect, useMemo, useRef } from "react";

export type ModalType =
  | "CONNECT_WALLET"
  | "WALLET_DETAILS"
  | "COMMAND_PALETTE"
  | "RISK_WARNING"
  | "QUICK_CREATE"
  | "SEND_TRANSACTION"
  | "RECEIVE_TRANSACTION";

export interface ModalContextType {
  activeModal: ModalType | null;
  modalProps: Record<string, unknown>;
  openModal: (type: ModalType, props?: Record<string, unknown>) => void;
  closeModal: () => void;
  isOpen: (type: ModalType) => boolean;
}

const ModalContext = createContext<ModalContextType | undefined>(undefined);

export function ModalProvider({ children }: { children: React.ReactNode }) {
  const [activeModal, setActiveModal] = useState<ModalType | null>(null);
  const [modalProps, setModalProps] = useState<Record<string, unknown>>({});

  const openModal = useCallback((type: ModalType, props: Record<string, unknown> = {}) => {
    setActiveModal(type);
    setModalProps(props);
  }, []);

  const closeModal = useCallback(() => {
    setActiveModal(null);
    setModalProps({});
  }, []);

  const isOpen = useCallback(
    (type: ModalType) => activeModal === type,
    [activeModal]
  );

  // Lock background scrolling on document.body whenever a modal is open
  useEffect(() => {
    if (typeof document === "undefined") return;
    if (activeModal) {
      const originalOverflow = document.body.style.overflow;
      const originalPaddingRight = document.body.style.paddingRight;
      const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;

      document.body.style.overflow = "hidden";
      if (scrollbarWidth > 0) {
        document.body.style.paddingRight = `${scrollbarWidth}px`;
      }

      return () => {
        document.body.style.overflow = originalOverflow;
        document.body.style.paddingRight = originalPaddingRight;
      };
    }
  }, [activeModal]);

  const activeModalRef = useRef<ModalType | null>(activeModal);
  activeModalRef.current = activeModal;

  // Keyboard shortcut: Cmd+K / Ctrl+K opens command palette
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        setActiveModal((current) => (current === "COMMAND_PALETTE" ? null : "COMMAND_PALETTE"));
      }
      if (e.key === "Escape" && activeModalRef.current) {
        closeModal();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [closeModal]);

  const value = useMemo<ModalContextType>(
    () => ({
      activeModal,
      modalProps,
      openModal,
      closeModal,
      isOpen,
    }),
    [activeModal, modalProps, openModal, closeModal, isOpen]
  );

  return (
    <ModalContext.Provider value={value}>
      {children}
    </ModalContext.Provider>
  );
}

export function useModal() {
  const context = useContext(ModalContext);
  if (!context) {
    throw new Error("useModal must be used within a ModalProvider");
  }
  return context;
}
