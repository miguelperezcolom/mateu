// What every adapter shares: the host's authentication hook and the request it is given.
import type { CallerIdentity } from "../core/request.js";

/** The identity the HOST framework authenticated for a request (null = anonymous). Mateu never decodes tokens. */
export type IdentityResolver<Req> = (req: Req) => CallerIdentity | null | undefined | Promise<CallerIdentity | null | undefined>;

export interface AdapterOptions<Req> {
  identity?: IdentityResolver<Req>;
  /** The most bytes of a request body the adapter reads whole (the sync endpoint's JSON; an
   *  upload is streamed and held to its ticket's limit instead). Above it the answer is 413.
   *  Default {@link DEFAULT_MAX_BODY_BYTES}. */
  maxBodyBytes?: number;
}

/** 30 000 000 bytes — the default of ASP.NET Core's Kestrel, the limit the .NET server runs under. */
export const DEFAULT_MAX_BODY_BYTES = 30_000_000;

