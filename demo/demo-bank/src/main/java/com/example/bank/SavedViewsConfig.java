package com.example.bank;

import io.mateu.savedviews.jdbc.JdbcSavedViewStore;
import io.mateu.uidl.interfaces.SavedViewStore;
import javax.sql.DataSource;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Where the users' saved listing views are kept: a table of the app's own database (H2 in a file
 * here, so they survive a restart). Without this bean Mateu keeps them in memory and warns that they
 * are lost on restart. The JDBC store is an optional module the app adds; Mateu brings no database.
 */
@Configuration
public class SavedViewsConfig {

  @Bean
  SavedViewStore savedViewStore(DataSource dataSource) {
    var store = new JdbcSavedViewStore(dataSource);
    store.createTableIfMissing();
    return store;
  }
}
