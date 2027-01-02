package io.mateu.dtos;

public enum UICommandTypeDto {
  CloseModal,
  SetWindowTitle,
  SetFavicon,
  NavigateTo,
  RunAction,
  AddContentToHead,
  AddContentToBody,
  PushStateToHistory,
  DispatchEvent,
  MarkAsDirty,
  MarkAsClean,
  DownloadFile,
  Announce,
  Print,
  UpdateHeaderValue,
  /**
   * A message an MCP caller sent to this UI session (live UI push): data is an {@link
   * AgentPushDto}. Only on the {@code _agent-channel} stream.
   */
  AgentPush,
  /**
   * The whole current state of a long-running task (data: {@link ProgressDto}) — renderers upsert
   * it in their task center by {@code taskId}.
   */
  Progress,
  /**
   * The notification inbox changed (data: {@link NotificationsChangedDto}) — on the live-updates
   * stream, only to the sessions of the principal the change is for.
   */
  NotificationsChanged,
  /**
   * Who has a record open (data: {@link PresenceDto}) — the answer of the {@code _presence} action
   * and, on the live-updates stream, a change of a record the caller has open.
   */
  PresenceChanged,
  StepUpRequired,
  /**
   * The cells of a matrix grid's batch edits a save stored: data is {@code {edits: {stateKey:
   * {rowId: {columnId: value}}}}}, under the state keys they came in. The client stops holding as
   * pending each cell that still has that value.
   */
  MatrixEditsAccepted,
  Focus,
  /**
   * A declared flow that waits (data: {@code {v: 1, steps: [...]}}): its steps run one after
   * another, a {@code RunAction} waits for its action and goes on with {@code onSuccess} or {@code
   * onError}, and any step may carry a {@code when} condition. A flow without those keys still
   * travels as plain commands. A renderer that does not know this command ignores it, so it never
   * runs a success step after a failure nor a conditional step unconditionally.
   */
  Flow
}
