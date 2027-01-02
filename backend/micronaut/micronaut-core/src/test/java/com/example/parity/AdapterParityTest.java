package com.example.parity;

import io.mateu.integrationtests.AdapterParityITFoundation;
import io.micronaut.runtime.server.EmbeddedServer;
import io.micronaut.test.extensions.junit5.annotation.MicronautTest;
import io.restassured.RestAssured;
import jakarta.inject.Inject;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** The cross-adapter HTTP contract ({@link AdapterParityITFoundation}) on Micronaut, defaults. */
@MicronautTest
class AdapterParityTest {

  @Inject EmbeddedServer server;

  final AdapterParityITFoundation contract = new AdapterParityITFoundation();

  @BeforeEach
  void setUp() {
    RestAssured.port = server.getPort();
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
        java.util.Map.of(AdapterParityITFoundation.PARITY_ROLES_HEADER, "admin"));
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
  void servesAYamlMount() {
    contract.servesAYamlMount();
  }

  @Test
  void servesAYamlMountsInstallableApp() {
    contract.servesAYamlMountsInstallableApp();
  }

  @Test
  void offersTheSignInProvidersOnAYamlMount() {
    contract.offersTheSignInProvidersOnAYamlMount();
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
  void servesAYamlMountUnderAForwardedPrefix() {
    contract.servesAYamlMountUnderAForwardedPrefix();
  }

  @Test
  void cancelsTheWorkWhenTheStreamsClientLeaves() throws Exception {
    contract.cancelsTheWorkWhenTheStreamsClientLeaves();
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
