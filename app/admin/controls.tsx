"use client";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  useTransition,
} from "react";
import { useRouter } from "next/navigation";
import { change } from "./actions";
import type { Kind } from "../../lib/types";
import { ConfirmationDialog, type Confirmation } from "./confirmation-dialog";

type Resource = Kind | "media";
type ReviewAction = "publish" | "archive" | "delete";
type Action = ReviewAction | "restore" | "unpublish";

function confirmationFor(
  action: ReviewAction,
  resource: Resource,
  published: boolean,
  detailPage?: boolean,
): Confirmation {
  const image = resource === "media";
  const project = resource === "projects";
  const item = image ? "image" : project ? "project" : "experience";
  if (action === "delete") {
    return {
      title: `Delete ${item} permanently?`,
      description: image
        ? "This will permanently remove the image from Storage. You can’t undo this."
        : "This permanently deletes the draft and any published version. Unused images move to the media archive. You can’t undo this.",
      confirmLabel: `Delete ${item}`,
      severity: "destructive",
    };
  }
  if (action === "archive") {
    return {
      title: `Archive ${item}?`,
      description: image
        ? "This moves the file to the media archive and keeps it in Storage. Only unused images can be archived."
        : published
          ? "This will remove the entry from the public website and move it to the archive. You can restore it as a draft."
          : "This will move the draft to the archive. You can restore it later without publishing it.",
      confirmLabel: `Archive ${item}`,
      severity: "warning",
    };
  }
  return {
    title: published ? "Publish changes?" : "Publish saved draft?",
    description:
      (published
        ? "The saved draft will replace the current public version."
        : `The saved draft of this ${item} will appear on your public website.`) +
      " Unsaved edits won’t be included.",
    reminders: project
      ? [
          "Check the project information.",
          "Verify the thumbnail and links.",
          detailPage
            ? "Review the documentation. The public detail page will be enabled."
            : "Review the documentation. The public detail page is off, so the documentation will stay private.",
        ]
      : [
          "Check the organization, role, dates, and description.",
          "Verify the logo and organization link.",
        ],
    confirmLabel: published ? "Publish changes" : `Publish ${item}`,
    severity: "normal",
  };
}

// Archive and delete remove their row on refresh, so announce those results outside the list.
const Announce = createContext<((text: string) => void) | null>(null);

export function ControlFeedback({ children }: { children: React.ReactNode }) {
  const [notice, setNotice] = useState("");
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 4500);
    return () => window.clearTimeout(timer);
  }, [notice]);
  return (
    <Announce.Provider value={setNotice}>
      {children}
      <div className="confirmation-notice" role="status">
        {notice}
      </div>
    </Announce.Provider>
  );
}

export function Controls({
  resource,
  name,
  detailPage,
  id,
  revision,
  status,
  restore = true,
  disabled = false,
}: {
  resource: Resource;
  name: string;
  detailPage?: boolean;
  id: string;
  revision?: number;
  status: string;
  restore?: boolean;
  disabled?: boolean;
}) {
  const router = useRouter();
  const announce = useContext(Announce);
  const [busy, start] = useTransition();
  const [pendingLabel, setPendingLabel] = useState("");
  const [message, setMessage] = useState("");
  const [review, setReview] = useState<{
    action: ReviewAction;
    trigger: HTMLButtonElement;
    revision?: number;
  } | null>(null);

  function act(action: Action, reviewedRevision?: number) {
    if (busy || disabled) return;
    const deleting = action === "delete";
    setPendingLabel(
      {
        publish: "Publishing…",
        unpublish: "Unpublishing…",
        archive: "Archiving…",
        restore: "Restoring…",
        delete: "Deleting…",
      }[action] || "Working…",
    );
    start(async () => {
      setMessage("");
      const result = await change(resource, action, id, {
        revision: reviewedRevision,
        ...(deleting ? { confirmed: true } : {}),
      }).catch(() => ({
        message: "Request interrupted. Refresh to check the result.",
        fields: {},
      }));
      if ("message" in result) {
        setMessage(
          [
            result.message,
            ...Object.entries(result.fields || {}).map(
              ([k, v]) => k + ": " + v,
            ),
          ].join(" "),
        );
        return;
      }
      const success = {
        publish: "Published",
        unpublish: "Unpublished",
        restore: "Restored",
        archive: "Archived",
        delete: "Deleted",
      }[action];
      if (announce && (action === "archive" || deleting))
        announce(`${success} “${name}”.`);
      else setMessage(success);
      router.refresh();
    });
  }
  const button = (action: Action, label: string) => (
    <button
      disabled={busy || disabled}
      aria-haspopup={
        action === "restore" || action === "unpublish" ? undefined : "dialog"
      }
      onClick={(event) => {
        if (action === "restore" || action === "unpublish") {
          act(action, revision);
        } else {
          setReview({ action, trigger: event.currentTarget, revision });
        }
      }}
      type="button"
    >
      {label}
    </button>
  );
  return (
    <div className="row">
      {status === "Archived" ? (
        <>
          {restore &&
            button(
              "restore",
              resource === "media" ? "Restore" : "Restore as draft",
            )}
          {button("delete", "Delete permanently")}
        </>
      ) : (
        <>
          {resource !== "media" &&
            status !== "Published" &&
            button("publish", "Publish saved draft")}
          {status.startsWith("Published") && button("unpublish", "Unpublish")}
          {button("archive", "Archive")}
        </>
      )}
      {review && (
        <ConfirmationDialog
          {...confirmationFor(
            review.action,
            resource,
            status.startsWith("Published"),
            detailPage,
          )}
          subject={name}
          onCancel={() => {
            setReview(null);
            review.trigger.focus({ preventScroll: true });
          }}
          onConfirm={() => {
            setReview(null);
            act(review.action, review.revision);
          }}
        />
      )}
      <span role="status">{busy ? pendingLabel : message}</span>
    </div>
  );
}
