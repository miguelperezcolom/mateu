# conversation

Pins `MessageList` as a whole conversation. Each message's optional members travel only when they say something:
`id`, `mine` and `writing` when true, `content` and `actions` (components, drawn like any other) when there are
some. The list's `input` is the metadata of a `MessageInput` — `placeholder`, `attachments` and `busy` when true,
`stopActionId` — and `emptyText` what it says before the first message. A text being written keeps its `${…}`.
