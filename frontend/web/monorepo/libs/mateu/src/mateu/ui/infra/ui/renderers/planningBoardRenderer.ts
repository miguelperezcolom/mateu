import ClientSideComponent from "@mateu/shared/apiClients/dtos/ClientSideComponent";
import PlanningBoard from "@mateu/shared/apiClients/dtos/componentmetadata/PlanningBoard";
import { html, nothing } from "lit";
import { requireElement } from "@infra/ui/lazyElements.ts";

export const renderPlanningBoard = (component: ClientSideComponent) => {
    const metadata = component.metadata as PlanningBoard
    requireElement('mateu-planning-board')
    return html`
        <mateu-planning-board
                .resources="${metadata.resources ?? []}"
                .blocks="${metadata.blocks ?? []}"
                .from="${metadata.from}"
                .to="${metadata.to}"
                .slotMinutes="${metadata.slotMinutes}"
                .dayStart="${metadata.dayStart}"
                .dayEnd="${metadata.dayEnd}"
                .moveActionId="${metadata.moveActionId}"
                .selectActionId="${metadata.selectActionId}"
                .attributeColumns="${metadata.attributeColumns ?? []}"
                .resizeActionId="${metadata.resizeActionId ?? undefined}"
                .openActionId="${metadata.openActionId ?? undefined}"
                .rangeSelectActionId="${metadata.rangeSelectActionId ?? undefined}"
                style="${component.style??nothing}"
                class="${component.cssClasses??nothing}"
                slot="${component.slot??nothing}"
        ></mateu-planning-board>
    `
}
