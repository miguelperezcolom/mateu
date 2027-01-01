import UICommand from "@mateu/shared/apiClients/dtos/UICommand"

/**
 * A page that answers its own load with "go there" (a record's route whose `view` returns a `URI`) is a
 * redirect, as HTTP's: it leaves no step of its own in the history. Kept there, Back came to it, it sent
 * forward again, and the list behind it could not be reached.
 *
 * Only for the page in the address bar: a view embedded in another one that sends somewhere else leaves
 * the page that holds it, which is a step to come back to.
 */
export const asRedirect = (commands: UICommand[] | undefined, actionId: string | undefined, baseUrl: string | undefined,
                           route: string | undefined, path: string = window.location.pathname): UICommand[] | undefined => {
    if (actionId || !commands?.some(c => c?.type === 'NavigateTo')) return commands
    const trimmed = (text: string) => text.replace(/^\/+|\/+$/g, '')
    const asked = trimmed((route ?? '').split('?')[0])
    const here = trimmed(path)
    const mount = trimmed((baseUrl ?? '').replace(/^[a-z]+:\/\/[^/]*/i, ''))
    if (asked ? here !== asked && !here.endsWith('/' + asked) : here !== mount) return commands
    return commands.map(c => c?.type === 'NavigateTo' ? { ...c, redirect: true } : c)
}
