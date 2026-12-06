# Channels and direct messages

The collaboration pages use workspace-scoped conversation lists, explicit profile/member enrichment, persisted message records, and loading/error/submission states.

## Sources

| Piece | Location |
| --- | --- |
| Channel page | `src/pages/Channels.tsx` |
| Direct-message page | `src/pages/Messages.tsx` |
| Conversation/message queries and formatting | `src/lib/messaging.ts` |
| Message and channel mutations | `src/lib/db.ts` |
| Upload adapters and paths | `src/lib/storage.ts`, `src/lib/storagePaths.ts` |

## Conversation flow

`listConversations(workspaceId, userId, direct)` explicitly joins channel memberships and profile records. This works across both data adapters without relying on embedded SQL-style joins. Public channels are listed for the workspace; private and direct conversations are filtered to memberships in this client query path.

Starting a direct conversation requires two different members of the active workspace. `getOrCreateDirectConversation` first reuses an existing two-person conversation; new conversations use a deterministic workspace-and-user-pair identifier and deterministic membership identifiers so retries converge. The recipient's profile supplies the conversation title and initials.

`listConversationMessages` checks that the conversation belongs to the requested workspace, checks private/direct membership, loads messages in timestamp order, and enriches authors, reactions, and reply parents. Missing profiles use an honest Workspace member label rather than attributing content to the current user.

## Sending and recovery

Conversation changes clear draft/reply/edit state and message lists. Request guards keep a late response from replacing a newer conversation's messages. Mobile layouts expose a conversation-list control. Message loads show loading, empty, and retryable error states.

Send and conversation-creation locks prevent repeated submissions while the current operation is pending. New messages carry the active workspace and current actor. Archived conversations reject sends. Edit controls and handlers restrict edits to the current user's messages. Sends clear drafts after success; failures show errors and retain recoverable input.

Files, images, voice notes, and video messages use workspace/channel storage paths. A failed recording upload leaves the preview available for retry; a temporary browser object URL is not silently treated as a persisted upload. Media capture depends on browser permissions and device support.

## Security and remaining work

Local mode is a single-browser demo, not a secure multiuser backend. Client membership checks improve routing and prevent accidental display, but do not establish server-enforced private conversation isolation. The current Firestore channels/message reads remain organization/workspace scoped. Before production use, add channel-membership rules, enforce immutable author/channel/workspace fields, test private/DM access with emulator identities, and verify the real authenticated subscription flow.

Deterministic identifiers reduce duplicate conversations but the full create-and-membership operation is not transactional. Multi-attachment sends can partially succeed; transaction/retry recovery remains a future backend improvement. Recording is not a hosted voice/video call service.
