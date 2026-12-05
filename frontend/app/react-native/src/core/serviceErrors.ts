/**
 * What a failed REST call's error body says — the text a toast shows and the fields it names —
 * the shared lib's rule (libs/mateu infra/http/serviceMessage.ts), imported in place so the phone,
 * the React renderers and the web read a service's validation answer the same way. Pinned by
 * conformance/client/service-errors.json (serviceErrors.conformance.test.ts).
 */
export {
  fieldErrorsOf as serviceFieldErrorsOf,
  fieldErrorTarget,
  serviceMessageOf,
} from '../../../../web/monorepo/libs/mateu/src/mateu/ui/infra/http/serviceMessage.ts';
