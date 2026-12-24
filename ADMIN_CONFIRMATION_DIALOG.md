# Admin Confirmation Dialog — Implementation Instructions

## 1. Objective

Replace the browser-generated `window.confirm()` prompts for publishing, archiving, and permanently deleting content with custom confirmation dialogs that match the website's existing visual theme.

The dialogs should clearly communicate the consequences of an administrator's action and give the administrator an opportunity to review or cancel before proceeding.

Before editing, inspect `AGENTS.md`, `README.md`, the existing admin controls and styles, and the relevant documentation in `node_modules/next/dist/docs/`. Explain the intended changes and affected files before implementation.

## 2. Visual design

The confirmation dialog should appear as a small, centered window over the current page, with a dimmed background. It should not open a separate browser window or navigate to a different page.

### Example: Publishing a saved project draft

```text
┌─────────────────────────────────────────────┐
│ [Review icon]                               │
│                                             │
│ Publish saved draft?                        │
│                                             │
│ Your saved changes will become visible      │
│ on the public website.                      │
│                                             │
│  Before publishing, make sure:              │
│  • Project information is accurate.         │
│  • Images and links are correct.            │
│  • Documentation and visibility settings    │
│    have been reviewed.                      │
│                                             │
│                  [Cancel] [Publish project] │
└─────────────────────────────────────────────┘
```

### Design requirements

- Reuse the website's existing cream background, golden accents, typography, and border styles.
- Use the existing CSS theme variables where possible.
- Use a compact, rounded dialog with a subtle shadow and a dimmed backdrop.
- Include a relevant icon indicating the type of action.
- Use a subtle entrance animation and respect reduced-motion preferences.
- Maintain a consistent design across desktop and mobile devices.
- Keep text concise, with enough detail to explain the consequences of the action.
- Use an appropriate destructive color treatment for permanent deletion, distinct from ordinary publishing.
- Make the Cancel and confirmation actions clearly distinguishable.

## 3. Create a reusable confirmation component

Instead of creating a separate modal for every action, implement a reusable `ConfirmationDialog` component.

Suggested file:

```text
app/admin/confirmation-dialog.tsx
```

The component should accept configurable properties for:

- Dialog title.
- Description of the action.
- Warnings or review reminders.
- Confirmation button label.
- Visual severity, such as normal, warning, or destructive.
- Confirmation and cancellation callbacks.
- Open/closed state, as appropriate for the implementation.

Use React state to control the dialog and an accessible modal implementation, such as the native HTML `<dialog>` element opened modally and styled to match the website. No additional UI library should be necessary.

## 4. Action-specific confirmation messages

Reuse the component for existing confirmation prompts in `app/admin/controls.tsx`.

| Action | Confirmation message |
| --- | --- |
| Publish | Saved changes will become publicly visible. Review information, images, links, and documentation settings. |
| Archive | The item will be removed from public view (if currently published) and moved to the archive. |
| Permanently delete entry | Both draft and published versions will be permanently deleted. This cannot be undone. |
| Permanently delete image | The image will be permanently removed from Storage. This cannot be undone. |

Where available, include the name of the affected project or experience so the administrator knows exactly what they are confirming.

For publishing:

- Distinguish between publishing a new project or experience and replacing an existing published version.
- Clearly state that the saved draft, not unsaved editor changes, will be published.
- For projects, remind the administrator to review documentation and whether the public detail page is enabled.
- Use action labels such as **Publish project**, **Publish experience**, or **Publish changes**, as appropriate.

For archiving media, explain that the file is moved to the media archive rather than immediately deleted. Preserve the backend's existing restriction on archiving referenced media.

## 5. Interaction behavior

```mermaid
flowchart TD
    A[Administrator clicks Publish] --> B[Open confirmation dialog]
    B --> C{Administrator decision}
    C -->|Cancel| D[Close dialog without changes]
    C -->|Confirm| E[Close dialog and display pending state]
    E --> F[Execute existing backend request]
    F --> G[Display success or error message]
```

### Requirements

- Opening the dialog must not trigger the backend operation.
- Execute the operation only after explicit confirmation.
- Cancellation must not modify any data.
- Prevent duplicate submissions.
- Support closing with the Escape key, treating this as cancellation.
- Prevent interaction with background content while the modal is open.
- Give the dialog an accessible name and description.
- Manage keyboard focus correctly, initially favoring the safe Cancel action for destructive operations and returning focus to the triggering button on cancellation.
- Preserve existing loading indicators, error messages, revision checks, and backend behavior.
- Continue passing the required explicit deletion confirmation to the existing backend only after the administrator confirms.

## 6. Files involved

| File | Change |
| --- | --- |
| `app/admin/confirmation-dialog.tsx` | New reusable confirmation component. |
| `app/admin/controls.tsx` | Replace existing browser confirmation prompts. |
| `app/admin/admin.css` | Add themed dialog styles and animations. |
| `app/admin/[[...path]]/page.tsx` | Pass project or experience names and relevant context to the controls if needed. |

These paths are suggestions based on the current code. Keep changes focused and avoid restructuring unrelated components.

## 7. Testing and acceptance criteria

- [ ] Publishing opens the custom modal instead of the browser confirmation prompt.
- [ ] Publishing requires explicit confirmation.
- [ ] Cancelling or pressing Escape leaves the database unchanged.
- [ ] Archive and permanent deletion prompts use the same reusable dialog with appropriate warnings.
- [ ] Irreversible actions are visually distinguished from ordinary publishing.
- [ ] The correct project or experience is identified when its name is available.
- [ ] Dialogs work with keyboard navigation, focus management, reduced-motion preferences, and mobile layouts.
- [ ] Repeated clicks do not trigger duplicate requests.
- [ ] Existing pending indicators, revision checks, success messages, and error handling continue to work.
- [ ] The application passes linting, type checking, relevant frontend tests, and a production build.

Use mocked operations or temporary test records when testing mutations. Do not publish, archive, or delete existing portfolio content merely to test the interface.

## 8. Scope

This is a frontend UI improvement. No changes to authentication, FastAPI endpoints, Supabase, or the database schema are required.

For visual consistency, replace the existing publish, archive, and permanent deletion prompts. Leave unsaved-change navigation warnings unchanged; those are outside this implementation pass.

After implementation, summarize the changes, affected files, and verification results.
