import { useId, useLayoutEffect, useRef } from "react";
import { Archive, ClipboardCheck, Trash2, TriangleAlert } from "lucide-react";

export type Confirmation = {
  title: string;
  description: string;
  reminders?: string[];
  confirmLabel: string;
  severity: "normal" | "warning" | "destructive";
};

type Props = Confirmation & {
  subject?: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
};

// Mount only while a decision is pending. showModal keeps the page behind it inert.
export function ConfirmationDialog({
  subject,
  cancelLabel = "Cancel",
  title,
  description,
  reminders,
  confirmLabel,
  severity,
  onConfirm,
  onCancel,
}: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const Icon = {
    normal: ClipboardCheck,
    warning: subject ? Archive : TriangleAlert,
    destructive: Trash2,
  }[severity];

  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  function decide(callback: () => void) {
    // Closing synchronously also prevents a second click before React unmounts.
    if (!ref.current?.open) return;
    ref.current.close();
    callback();
  }

  return (
    <dialog
      ref={ref}
      className="confirmation"
      data-severity={severity}
      aria-labelledby={id + "-title"}
      aria-describedby={(subject ? id + "-subject " : "") + id + "-description"}
      onCancel={(event) => {
        event.preventDefault();
        decide(onCancel);
      }}
    >
      <div className="confirmation-heading">
        <span className="confirmation-icon">
          <Icon size={23} aria-hidden="true" />
        </span>
        <div>
          <h2 id={id + "-title"}>{title}</h2>
          {subject && <strong id={id + "-subject"}>{subject}</strong>}
        </div>
      </div>
      <p id={id + "-description"}>{description}</p>
      {reminders?.length ? (
        <div className="confirmation-review">
          <strong>Before publishing</strong>
          <ul>
            {reminders.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      ) : null}
      <div className="confirmation-actions">
        <button type="button" autoFocus onClick={() => decide(onCancel)}>
          {cancelLabel}
        </button>
        <button
          type="button"
          className="primary"
          onClick={() => decide(onConfirm)}
        >
          {confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
