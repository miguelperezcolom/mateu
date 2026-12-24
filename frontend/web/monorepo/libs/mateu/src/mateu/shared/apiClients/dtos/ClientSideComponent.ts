import ComponentMetadata from "@mateu/shared/apiClients/dtos/ComponentMetadata";
import Component from "@mateu/shared/apiClients/dtos/Component";
import type { LoadDto } from "@mateu/ui/infra/ui/deferredParts.ts";

export default interface ClientSideComponent extends Component {

    metadata: ComponentMetadata | undefined

    /** The part loads after the page (3.4): null or absent = it comes with the page. */
    load?: LoadDto | null

}