package com.example.parity;

import io.helidon.microprofile.server.ServerCdiExtension;
import io.helidon.microprofile.testing.junit5.HelidonTest;
import io.mateu.integrationtests.AdapterParityITFoundation;
import io.restassured.RestAssured;
import jakarta.enterprise.inject.spi.CDI;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** The cross-adapter HTTP contract ({@link AdapterParityITFoundation}) on Helidon MP, defaults. */
@HelidonTest
class AdapterParityTest {

  final AdapterParityITFoundation contract = new AdapterParityITFoundation();

  @BeforeEach
  void setUp() {
    RestAssured.port = CDI.current().getBeanManager().getExtension(ServerCdiExtension.class).port();
  }

  @Test
  void streamsServerSentEvents() {
    contract.streamsServerSentEvents();
  }

  @Test
  void answersSyncWithJson() {
    contract.answersSyncWithJson();
  }

  @Test
  void answersThePushTokenActions() {
    contract.answersThePushTokenActions();
  }

  @Test
  void refusesANonJsonBodyOnTheSyncAndSseEndpoints() throws Exception {
    contract.refusesANonJsonBodyOnTheSyncAndSseEndpoints();
  }

  @Test
  void refusesAnUploadWithoutAValidTicket() {
    contract.refusesAnUploadWithoutAValidTicket();
  }

  @Test
  void runsTheBffSignInFlow() throws Exception {
    contract.runsTheBffSignInFlow();
  }

  @Test
  void bindsAnEmbeddedListToThePageThatDrewIt() {
    contract.bindsAnEmbeddedListToThePageThatDrewIt();
  }

  @Test
  void refusesARestrictedActionToAnAnonymousCaller() {
    contract.refusesARestrictedActionToAnAnonymousCaller();
  }

  @Test
  void stampsTheBuildOnEveryMateuResponse() {
    contract.stampsTheBuildOnEveryMateuResponse();
  }

  @Test
  void refusesAnActionIdThatNamesNothing() {
    contract.refusesAnActionIdThatNamesNothing();
  }

  @Test
  void refusesARestrictedStreamedActionToAnAnonymousCaller() {
    contract.refusesARestrictedStreamedActionToAnAnonymousCaller();
  }

  @Test
  void anAuthenticatedPrincipalSeesAndRunsWhatItsRolesAllow() {
    contract.anAuthenticatedPrincipalSeesAndRunsWhatItsRolesAllow(
        // a credential (Authorization), as a real JAX-RS filter reads it: the streamed leg, served
        // on the Helidon routing, hands such a call to Jersey, where the filter runs
        java.util.Map.of("Authorization", "Parity admin"));
  }

  @Test
  void answersAnUnexpectedErrorWithAReferenceNeverItsMessage() {
    contract.answersAnUnexpectedErrorWithAReferenceNeverItsMessage();
  }

  @Test
  void aForgedBearerTokenRevealsNothing() {
    contract.aForgedBearerTokenRevealsNothing();
  }

  @Test
  void resolvesAPlainUiThroughItsGeneratedRouteResolver() {
    contract.resolvesAPlainUiThroughItsGeneratedRouteResolver();
  }

  @Test
  void grantsNoCrossOriginAccessByDefault() {
    contract.grantsNoCrossOriginAccessByDefault();
  }

  @Test
  void servesNoMcpByDefault() {
    contract.servesNoMcpByDefault();
  }

  @Test
  void servesNoDevEndpointsByDefault() {
    contract.servesNoDevEndpointsByDefault();
  }

  @Test
  void ignoresAnUntrustedForwardedPrefix() {
    contract.ignoresAnUntrustedForwardedPrefix();
  }

  @Test
  void sendsTheSecurityHeaders() {
    contract.sendsTheSecurityHeaders();
  }

  @Test
  void servesAUiWithAPathParameter() {
    contract.servesAUiWithAPathParameter("com.example.parity.RoomPage");
  }

  @Test
  void answersDeepLinksWithTheIndex() {
    contract.answersDeepLinksWithTheIndex();
  }

  @Test
  void answersDeepLinksWithEncodedSegments() {
    contract.answersDeepLinksWithEncodedSegments();
  }

  @Test
  void answersADottedIdDeepLinkWithTheIndex() {
    contract.answersADottedIdDeepLinkWithTheIndex();
  }

  @Test
  void warnsAboutARendererOfAnotherWireMajor() {
    contract.warnsAboutARendererOfAnotherWireMajor();
  }

  @Test
  void rateLimitsClientLogs() {
    contract.rateLimitsClientLogs();
  }

  @Test
  void doesNotAnswerADataFetchWithTheIndex() {
    contract.doesNotAnswerADataFetchWithTheIndex();
  }

  @Test
  void servesTheMobileManifest() {
    contract.servesTheMobileManifest();
  }

  @Test
  void servesTheInstallableApp() {
    contract.servesTheInstallableApp();
  }

  @Test
  void offersTheSignInProviders() {
    contract.offersTheSignInProviders();
  }

  @Test
  void servesThePageUnderAForwardedPrefix() {
    contract.servesThePageUnderAForwardedPrefix();
  }

  @Test
  void cancelsTheWorkWhenTheStreamsClientLeaves() throws Exception {
    contract.cancelsTheWorkWhenTheStreamsClientLeaves();
  }

  @Test
  void streamsLiveThroughJerseyForACallerOnlyJaxRsAuthenticates() throws Exception {
    // credentials only the JAX-RS filter reads: answered by the generated controller through an
    // SseEventSink — the first tick of a never-ending feed arrives only if nothing buffers it
    contract.cancelsTheWorkWhenTheStreamsClientLeaves(
        java.util.Map.of("Authorization", "Parity admin"));
  }

  @Test
  void servesTheRuntimeBundle() {
    contract.servesTheRuntimeBundle();
  }

  @Test
  void passesTheHttpRequestToTheUi() {
    contract.passesTheHttpRequestToTheUi();
  }

  @Test
  void neverCachesAMissingVersionedAsset() {
    contract.neverCachesAMissingVersionedAsset();
  }

  @Test
  void servesARendererAssetFromTheClasspathStaticFolder() {
    contract.servesARendererAssetFromTheClasspathStaticFolder("/assets/fixed.js");
  }

  @Test
  void servesTextAssetsGzipped() throws Exception {
    contract.servesTextAssetsGzipped("/assets/large.js");
  }

  @Test
  void answersARevalidationOfAnUnchangedAssetWith304() {
    contract.answersARevalidationOfAnUnchangedAssetWith304("/assets/fixed.js");
  }

  @Test
  void acceptsClientLogs() {
    contract.acceptsClientLogs();
  }

  @Test
  void servesAParkedDocumentOnce() {

    contract.servesAParkedDocumentOnce(
        io.mateu.core.infra.documents.DocumentStore.shared()
            .park(
                io.mateu.uidl.data.Document.attachment(
                    "Factura ñ.pdf",
                    "application/pdf",
                    "%PDF-1.4 parity".getBytes(java.nio.charset.StandardCharsets.US_ASCII))));
  }

  @Test
  void neverServesTheRenderersDeployablePage() throws Exception {
    contract.neverServesTheRenderersDeployablePage();
  }

  @Test
  void revalidatesFixedNameAssets() {
    contract.revalidatesFixedNameAssets("/assets/fixed.js");
  }
}
