// What every adapter shares: the host's authentication hook and the request it is given.
import type { CallerIdentity } from "../core/request.js";

/** The identity the HOST framework authenticated for a request (null = anonymous). Mateu never decodes tokens. */
export type IdentityResolver<Req> = (req: Req) => CallerIdentity | null | undefined | Promise<CallerIdentity | null | undefined>;

export interface AdapterOptions<Req> {
  identity?: IdentityResolver<Req>;
}

