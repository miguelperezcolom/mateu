import Component from "@mateu/shared/apiClients/dtos/Component";

export default interface MessageListItem {
    text: string
    userName: string
    time?: string
    userImg?: string
    userAbbr?: string
    userColorIndex?: number
    id?: string
    /** On the side of whoever is reading. */
    mine?: boolean
    /** Under the text. */
    content?: Component[]
    actions?: Component[]
    writing?: boolean
}
