package io.mateu.apptemplates.adminpanel;

import io.mateu.apptemplates.adminpanel.apikeys.ApiKey;
import io.mateu.apptemplates.adminpanel.flags.FeatureFlag;
import io.mateu.apptemplates.adminpanel.organization.Organization;
import io.mateu.apptemplates.common.CommonTypes;
import java.util.LinkedHashMap;
import java.util.Map;

/** The Java record of every resource of the admin panel's contract. */
public final class AdminPanelTypes {

  private AdminPanelTypes() {}

  public static Map<String, Class<?>> all() {
    var own = new LinkedHashMap<String, Class<?>>();
    own.put("api-keys", ApiKey.class);
    own.put("feature-flags", FeatureFlag.class);
    own.put("organizations", Organization.class);
    return CommonTypes.with(own);
  }
}
