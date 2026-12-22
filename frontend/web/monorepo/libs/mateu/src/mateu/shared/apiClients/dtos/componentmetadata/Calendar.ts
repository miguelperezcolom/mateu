import ComponentMetadata from "@mateu/shared/apiClients/dtos/ComponentMetadata";
import CalendarEvent from "@mateu/shared/apiClients/dtos/componentmetadata/CalendarEvent";

export type CalendarViewName = 'month' | 'week' | 'day' | 'list' | 'year' | 'rolling' | 'past'

export interface CalendarDay {
    date: string
    label?: string | null
    tone?: string | null
}

export default interface Calendar extends ComponentMetadata {
    /** the anchor date: a day of the month (month/list), of the week, or the day itself */
    month?: string
    events?: CalendarEvent[]
    view?: CalendarViewName
    views?: CalendarViewName[]
    days?: CalendarDay[]
    dayActionId?: string | null
    /** the rolling view's length: days starting at the anchor (default 30) */
    rollingDays?: number | null
    /** the past view's length: days ending at the anchor (default 30) */
    pastDays?: number | null
    /** when set, a drill-down asks the server (this action, with _view and _date) instead of switching in place */
    viewActionId?: string | null
}
