import { useEffect, useRef, type ReactNode } from 'react';
export default function SystemDialog({ title, close, children, forced = false }: {
  title: string; close?: () => void; children: ReactNode; forced?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const previous = document.activeElement;
    const dialog = ref.current!;
    dialog.showModal();
    return () => { dialog.close(); if (previous instanceof HTMLElement && previous.isConnected) previous.focus(); };
  }, []);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog?.open && !dialog.contains(document.activeElement)) {
      dialog.focus();
    }
  }, [title]);
  return <dialog ref={ref} tabIndex={-1} className="tqs-system-dialog" aria-label={title} aria-modal="true"
    onCancel={(event) => { event.preventDefault(); if (!forced) close?.(); }}>
    <h2>{title}</h2>{children}
    {!forced && <button className="button ghost" onClick={close}>Đóng</button>}
  </dialog>;
}
