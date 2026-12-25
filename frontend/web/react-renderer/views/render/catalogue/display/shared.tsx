import React from 'react'
import {
  AccessibilityIcon,
  AlertIcon,
  AppsIcon,
  ArchiveIcon,
  ArrowBothIcon,
  ArrowDownIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  ArrowSwitchIcon,
  ArrowUpIcon,
  BeakerIcon,
  BedIcon,
  BellIcon,
  BlockedIcon,
  BoldIcon,
  BookIcon,
  BookmarkIcon,
  BriefcaseIcon,
  BrowserIcon,
  BugIcon,
  CalendarIcon,
  CarIcon,
  CheckIcon,
  CheckCircleIcon,
  CheckboxIcon,
  ChecklistIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronUpIcon,
  CircleIcon,
  ClockIcon,
  CloudIcon,
  CodeIcon,
  CoffeeIcon,
  ColumnsIcon,
  CommentIcon,
  CommentDiscussionIcon,
  CopyIcon,
  CreditCardIcon,
  CrosshairsIcon,
  CutleryIcon,
  DashIcon,
  DashboardIcon,
  DatabaseIcon,
  DeviceCameraIcon,
  DeviceCameraVideoIcon,
  DeviceDesktopIcon,
  DeviceMobileIcon,
  DiamondIcon,
  DownloadIcon,
  EyeIcon,
  EyeClosedIcon,
  FileIcon,
  FileAddedIcon,
  FileCodeIcon,
  FileDirectoryIcon,
  FileDirectoryOpenFillIcon,
  FileMediaIcon,
  FileZipIcon,
  FilterIcon,
  FlagIcon,
  FlameIcon,
  GearIcon,
  GiftIcon,
  GitBranchIcon,
  GlobeIcon,
  GoalIcon,
  GraphIcon,
  GraphBarHorizontalIcon,
  GraphBarVerticalIcon,
  HashIcon,
  HeartIcon,
  HistoryIcon,
  HomeIcon,
  HourglassIcon,
  IdBadgeIcon,
  ImageIcon,
  InboxIcon,
  InfoIcon,
  ItalicIcon,
  KebabHorizontalIcon,
  KeyIcon,
  LawIcon,
  LightBulbIcon,
  LinkIcon,
  LinkExternalIcon,
  ListOrderedIcon,
  ListUnorderedIcon,
  LocationIcon,
  LockIcon,
  MailIcon,
  MegaphoneIcon,
  MentionIcon,
  MoonIcon,
  MortarBoardIcon,
  MuteIcon,
  NoteIcon,
  OrganizationIcon,
  PackageIcon,
  PaintbrushIcon,
  PaperAirplaneIcon,
  PaperclipIcon,
  PasteIcon,
  PauseIcon,
  PencilIcon,
  PeopleIcon,
  PersonIcon,
  PinIcon,
  PlayIcon,
  PlugIcon,
  PlusIcon,
  PlusCircleIcon,
  ProjectIcon,
  PulseIcon,
  QuestionIcon,
  QuoteIcon,
  ReadIcon,
  RedoIcon,
  ReplyIcon,
  RocketIcon,
  RssIcon,
  ScreenFullIcon,
  ScreenNormalIcon,
  SearchIcon,
  ServerIcon,
  ShareIcon,
  ShieldIcon,
  SignInIcon,
  SignOutIcon,
  SlidersIcon,
  SmileyIcon,
  SparkleIcon,
  StarIcon,
  StarFillIcon,
  StopIcon,
  StopwatchIcon,
  StrikethroughIcon,
  SunIcon,
  SyncIcon,
  TableIcon,
  TagIcon,
  TasklistIcon,
  TerminalIcon,
  ThreeBarsIcon,
  ThumbsdownIcon,
  ThumbsupIcon,
  ToolsIcon,
  TrashIcon,
  TrophyIcon,
  UndoIcon,
  UnfoldIcon,
  UnlinkIcon,
  UnlockIcon,
  UnmuteIcon,
  UploadIcon,
  WorkflowIcon,
  XCircleIcon,
  ZapIcon,
  ZoomInIcon,
  ZoomOutIcon,
} from '@kit/icons'
import type { Icon as OcticonType } from '@kit/icons'
import { GENERIC_ICON, isIconToken, kitIconNameOf } from './iconNames'
import { tx } from '@mr/i18n/texts'
import { interpolate } from '@rn/core/expressions'
import { useController } from '@mr/render/ViewHost'
import { childrenOf, initialsOf, isNode, list, safeColor, safeHref, str, useOpenRoute, useRun, type Dict } from '@mr/render/wire'

export { childrenOf, initialsOf, isNode, list, safeColor, safeHref, str, useOpenRoute, useRun }


/** `${…}` over the view's state/data/app state — the texts a record page templates. */
export function useText(state: Dict, data?: unknown) {
  const controller = useController()
  const ctx = { state, data, appState: controller.session.appState }
  return (t: unknown) => (t == null || t === '' ? '' : interpolate(String(t), ctx))
}





// only the icons the map names: a namespace import put every Octicon in the bundle
const ICONS: Record<string, OcticonType> = {
  AccessibilityIcon, AlertIcon, AppsIcon, ArchiveIcon, ArrowBothIcon, ArrowDownIcon, ArrowLeftIcon, ArrowRightIcon, ArrowSwitchIcon, ArrowUpIcon, BeakerIcon, BedIcon, BellIcon, BlockedIcon, BoldIcon, BookIcon, BookmarkIcon, BriefcaseIcon, BrowserIcon, BugIcon, CalendarIcon, CarIcon, CheckIcon, CheckCircleIcon, CheckboxIcon, ChecklistIcon, ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, ChevronUpIcon, CircleIcon, ClockIcon, CloudIcon, CodeIcon, CoffeeIcon, ColumnsIcon, CommentIcon, CommentDiscussionIcon, CopyIcon, CreditCardIcon, CrosshairsIcon, CutleryIcon, DashIcon, DashboardIcon, DatabaseIcon, DeviceCameraIcon, DeviceCameraVideoIcon, DeviceDesktopIcon, DeviceMobileIcon, DiamondIcon, DownloadIcon, EyeIcon, EyeClosedIcon, FileIcon, FileAddedIcon, FileCodeIcon, FileDirectoryIcon, FileDirectoryOpenFillIcon, FileMediaIcon, FileZipIcon, FilterIcon, FlagIcon, FlameIcon, GearIcon, GiftIcon, GitBranchIcon, GlobeIcon, GoalIcon, GraphIcon, GraphBarHorizontalIcon, GraphBarVerticalIcon, HashIcon, HeartIcon, HistoryIcon, HomeIcon, HourglassIcon, IdBadgeIcon, ImageIcon, InboxIcon, InfoIcon, ItalicIcon, KebabHorizontalIcon, KeyIcon, LawIcon, LightBulbIcon, LinkIcon, LinkExternalIcon, ListOrderedIcon, ListUnorderedIcon, LocationIcon, LockIcon, MailIcon, MegaphoneIcon, MentionIcon, MoonIcon, MortarBoardIcon, MuteIcon, NoteIcon, OrganizationIcon, PackageIcon, PaintbrushIcon, PaperAirplaneIcon, PaperclipIcon, PasteIcon, PauseIcon, PencilIcon, PeopleIcon, PersonIcon, PinIcon, PlayIcon, PlugIcon, PlusIcon, PlusCircleIcon, ProjectIcon, PulseIcon, QuestionIcon, QuoteIcon, ReadIcon, RedoIcon, ReplyIcon, RocketIcon, RssIcon, ScreenFullIcon, ScreenNormalIcon, SearchIcon, ServerIcon, ShareIcon, ShieldIcon, SignInIcon, SignOutIcon, SlidersIcon, SmileyIcon, SparkleIcon, StarIcon, StarFillIcon, StopIcon, StopwatchIcon, StrikethroughIcon, SunIcon, SyncIcon, TableIcon, TagIcon, TasklistIcon, TerminalIcon, ThreeBarsIcon, ThumbsdownIcon, ThumbsupIcon, ToolsIcon, TrashIcon, TrophyIcon, UndoIcon, UnfoldIcon, UnlinkIcon, UnlockIcon, UnmuteIcon, UploadIcon, WorkflowIcon, XCircleIcon, ZapIcon, ZoomInIcon, ZoomOutIcon,
}

/** The kit's icon a wire token names, or null when it has none (the caller has its own default). */
export function octiconOf(token: unknown): OcticonType | null {
  const name = kitIconNameOf(str(token))
  return (name && ICONS[`${name}Icon`]) || null
}

/** Like octiconOf, but a declared icon with none of its own takes the generic one (null: none declared). */
export function octiconOrGenericOf(token: unknown): OcticonType | null {
  const t = str(token)
  return octiconOf(t) ?? (isIconToken(t) ? ICONS[`${GENERIC_ICON}Icon`] ?? null : null)
}

/** A wire icon: the kit's icon for a `set:name` token (the generic one when unknown), the text itself for an emoji. */
export function WireIcon({ token, size = 16, label }: { token: unknown; size?: number; label?: string }) {
  const t = str(token).trim()
  if (!t) return null
  const Oct = octiconOrGenericOf(t)
  if (Oct) return <Oct size={size} aria-label={label} aria-hidden={label ? undefined : true} />
  return <span aria-hidden={label ? undefined : true} aria-label={label} role={label ? 'img' : undefined} style={{ fontSize: size, lineHeight: 1 }}>{t}</span>
}


// The Primer data-visualisation palette: who a chat message is from, an initials avatar's colour.
const DISPLAY_COLORS = ['blue', 'green', 'orange', 'purple', 'red', 'teal', 'pink', 'indigo', 'coral', 'olive']
export const displayColor = (index: number) => DISPLAY_COLORS[Math.abs(index) % DISPLAY_COLORS.length]!
export const colorIndexOf = (name: string) => [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)

/** An avatar: the image when there is one, else initials on a Primer display colour. */
export function MateuAvatar({ name, image, abbreviation, size = 32, colorIndex }: { name: string; image?: unknown; abbreviation?: unknown; size?: number; colorIndex?: number }) {
  const src = safeHref(image)
  const label = name || str(abbreviation)
  if (src && str(image)) return <img className="mateu-avatar" src={src} alt={label} width={size} height={size} style={{ width: size, height: size }} />
  const color = displayColor(colorIndex ?? colorIndexOf(label))
  return (
    <span className="mateu-avatar mateu-avatar--initials" role="img" aria-label={label || tx('person')}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.4), background: `var(--display-${color}-bgColor-emphasis)` }}>
      {str(abbreviation) || initialsOf(name)}
    </span>
  )
}

export const Muted = ({ children, small }: { children: React.ReactNode; small?: boolean }) => (
  <span style={{ color: 'var(--fgColor-muted)', font: small ? 'var(--text-body-shorthand-small)' : undefined }}>{children}</span>
)
