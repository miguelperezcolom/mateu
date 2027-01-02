package io.mateu.integrationtests;

import static org.springframework.boot.test.context.SpringBootTest.WebEnvironment.RANDOM_PORT;

import com.example.FakeApplication;
import io.restassured.RestAssured;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;

/** The cross-adapter HTTP contract ({@link AdapterParityITFoundation}) on WebFlux. */
// the nested contexts in a fixed order: see Disabled
@org.junit.jupiter.api.TestClassOrder(org.junit.jupiter.api.ClassOrderer.OrderAnnotation.class)
class AdapterParityIT {

  final AdapterParityITFoundation contract = new AdapterParityITFoundation();

  @Nested
  @org.junit.jupiter.api.Order(1)
  // a context of its own (the property is inert): reusing the one an earlier test class cached
  // would run these tests against a context older than the last started one, which Mateu's static
  // bean provider and settings follow
  @SpringBootTest(
      webEnvironment = RANDOM_PORT,
      classes = FakeApplication.class,
      properties = "mateu.test.context=parity-defaults")
  class Defaults {

    @LocalServerPort Integer port;

    @BeforeEach
    void setUp() {
      RestAssured.port = port;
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
      contract.servesAUiWithAPathParameter("com.example.uis.basic.RoomPage");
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
    void neverServesTheRenderersDeployablePage() throws Exception {
      contract.neverServesTheRenderersDeployablePage();
    }

    @Test
    void revalidatesFixedNameAssets() {
      contract.revalidatesFixedNameAssets("/assets/fixed.js");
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
  }

  @Nested
  @SpringBootTest(
      webEnvironment = RANDOM_PORT,
      classes = FakeApplication.class,
      properties = {
        "mateu.cors.allowed-origins=" + AdapterParityITFoundation.ALLOWED_ORIGIN,
        "mateu.mcp.enabled=true",
        "mateu.mcp.push.enabled=true",
        "mateu.dev=true",
        "mateu.forwarded-prefix.trusted=true",
        "mateu.cors.paths=/elements/**,/assets/large*"
      })
  @org.junit.jupiter.api.Order(2)
  class Enabled {

    @LocalServerPort Integer port;

    @BeforeEach
    void setUp() {
      RestAssured.port = port;
    }

    @Test
    void grantsCrossOriginAccessToTheAllowList() {
      contract.grantsCrossOriginAccessToTheAllowList();
    }

    @Test
    void grantsCrossOriginAccessToTheConfiguredPaths() {
      contract.grantsCrossOriginAccessToTheConfiguredPaths("/assets/large.js");
    }

    @Test
    void servesThePageUnderATrustedForwardedPrefix() {
      contract.servesThePageUnderATrustedForwardedPrefix();
    }

    @Test
    void mcpToolCallsApplyTheSameRbacAndErrorBoundary() {
      contract.mcpToolCallsApplyTheSameRbacAndErrorBoundary();
    }

    @Test
    void grantsNoCrossOriginAccessOutsideTheMateuApi() {
      contract.grantsNoCrossOriginAccessOutsideTheMateuApi("/assets/fixed.js");
    }

    @Test
    void servesMcpWhenEnabled() {
      contract.servesMcpWhenEnabled();
    }

    @Test
    void refusesANonJsonBodyOnTheMcpEndpoint() throws Exception {
      contract.refusesANonJsonBodyOnTheMcpEndpoint();
    }

    @Test
    void servesDevEndpointsWhenEnabled() throws Exception {
      contract.servesDevEndpointsWhenEnabled();
    }

    @Test
    void pushesUiToALiveSessionOverTheSseStream() throws Exception {
      contract.pushesUiToALiveSessionOverTheSseStream();
    }
  }

  @Nested
  @SpringBootTest(
      webEnvironment = RANDOM_PORT,
      classes = FakeApplication.class,
      properties = {
        "mateu.client-log.enabled=false",
        "mateu.static-assets.caching=false",
        // a MateuSettings key, read through Spring's Environment (M-S2)
        "mateu.mobile.min-app-version=2.5.0"
      })
  // LAST: MateuSettings asks the most recently started context, so a context started after this
  // one is what the Defaults/Enabled tests must not run against
  @org.junit.jupiter.api.Order(3)
  class Disabled {

    @LocalServerPort Integer port;

    @BeforeEach
    void setUp() {
      RestAssured.port = port;
    }

    @Test
    void refusesClientLogsWhenDisabled() {
      contract.refusesClientLogsWhenDisabled();
    }

    @Test
    void readsMateuSettingsFromTheFrameworkConfiguration() {
      contract.readsMateuSettingsFromTheFrameworkConfiguration();
    }

    @Test
    void setsNoCachePolicyWhenCachingIsOff() {
      contract.setsNoCachePolicyWhenCachingIsOff("/assets/fixed.js");
    }
  }
}
