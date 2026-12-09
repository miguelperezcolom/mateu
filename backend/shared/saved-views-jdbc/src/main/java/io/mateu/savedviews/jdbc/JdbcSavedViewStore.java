package io.mateu.savedviews.jdbc;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.mateu.uidl.data.SavedListingView;
import io.mateu.uidl.interfaces.SavedViewStore;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;
import javax.sql.DataSource;

/**
 * A {@link SavedViewStore} over plain JDBC: one row per view in a table ({@value #DEFAULT_TABLE}
 * unless told otherwise) that {@link #createTableIfMissing()} creates, or that you create yourself
 * (the DDL is in {@link #ddl(String)}). Works with any {@link DataSource}: PostgreSQL,
 * MySQL/MariaDB, Oracle, SQL Server, H2…
 *
 * <pre>{@code
 * @Bean
 * SavedViewStore savedViewStore(DataSource dataSource) {
 *   var store = new JdbcSavedViewStore(dataSource);
 *   store.createTableIfMissing();
 *   return store;
 * }
 * }</pre>
 *
 * Mateu checks every request (the owner is the signed-in caller, names and values are bounded)
 * before calling the store; the store only keeps rows.
 */
public class JdbcSavedViewStore implements SavedViewStore {

  /** The table used unless another is named. */
  public static final String DEFAULT_TABLE = "mateu_saved_views";

  private static final Pattern TABLE_NAME =
      Pattern.compile("[A-Za-z_][A-Za-z0-9_]{0,62}(\\.[A-Za-z_][A-Za-z0-9_]{0,62})?");
  private static final ObjectMapper JSON = new ObjectMapper();
  private static final TypeReference<Map<String, Object>> VALUES = new TypeReference<>() {};

  private final DataSource dataSource;
  private final String table;

  /** A store over {@value #DEFAULT_TABLE}. */
  public JdbcSavedViewStore(DataSource dataSource) {
    this(dataSource, DEFAULT_TABLE);
  }

  /** A store over the table named (a plain identifier, optionally schema-qualified). */
  public JdbcSavedViewStore(DataSource dataSource, String table) {
    if (dataSource == null) throw new IllegalArgumentException("dataSource is required");
    if (table == null || !TABLE_NAME.matcher(table).matches()) {
      throw new IllegalArgumentException("Not a table name: " + table);
    }
    this.dataSource = dataSource;
    this.table = table;
  }

  /**
   * The table's DDL for a database product (as {@code DatabaseMetaData.getDatabaseProductName()}
   * names it): the values column is the product's long-text type.
   */
  public String ddl(String databaseProductName) {
    var product = databaseProductName == null ? "" : databaseProductName.toLowerCase(Locale.ROOT);
    String text;
    if (product.contains("postgres")) text = "TEXT";
    else if (product.contains("mysql") || product.contains("mariadb")) text = "MEDIUMTEXT";
    else if (product.contains("microsoft") || product.contains("sql server"))
      text = "NVARCHAR(MAX)";
    else text = "CLOB";
    return "CREATE TABLE "
        + table
        + " (owner_name VARCHAR(255) NOT NULL, scope VARCHAR(512) NOT NULL, view_name VARCHAR(100)"
        + " NOT NULL, view_values "
        + text
        + " NOT NULL, preferred SMALLINT NOT NULL, saved_at BIGINT NOT NULL, PRIMARY KEY"
        + " (owner_name, scope, view_name))";
  }

  /** Creates the table when the database does not have it yet. */
  public void createTableIfMissing() {
    try (var c = dataSource.getConnection()) {
      if (exists(c)) return;
      try (var s = c.createStatement()) {
        s.execute(ddl(c.getMetaData().getDatabaseProductName()));
      }
    } catch (SQLException e) {
      throw new IllegalStateException("Could not create the saved views table " + table, e);
    }
  }

  private boolean exists(Connection c) throws SQLException {
    var md = c.getMetaData();
    var name = table.contains(".") ? table.substring(table.indexOf('.') + 1) : table;
    for (var candidate :
        List.of(name, name.toUpperCase(Locale.ROOT), name.toLowerCase(Locale.ROOT))) {
      try (var rs = md.getTables(null, null, candidate, new String[] {"TABLE"})) {
        if (rs.next()) return true;
      }
    }
    return false;
  }

  @Override
  public List<SavedListingView> list(String owner, String scope) {
    var sql =
        "SELECT view_name, view_values, preferred FROM "
            + table
            + " WHERE owner_name = ? AND scope = ? ORDER BY saved_at, view_name";
    try (var c = dataSource.getConnection();
        var ps = c.prepareStatement(sql)) {
      ps.setString(1, owner);
      ps.setString(2, scope);
      var views = new ArrayList<SavedListingView>();
      try (var rs = ps.executeQuery()) {
        while (rs.next()) {
          views.add(
              new SavedListingView(
                  rs.getString(1), JSON.readValue(rs.getString(2), VALUES), rs.getInt(3) != 0));
        }
      }
      return views;
    } catch (SQLException | java.io.IOException e) {
      throw new IllegalStateException("Could not read the saved views", e);
    }
  }

  @Override
  public void save(String owner, String scope, SavedListingView view) {
    inTransaction(
        c -> {
          if (view.preferred()) clearPreferred(c, owner, scope);
          var values = JSON.writeValueAsString(view.values());
          try (var ps =
              c.prepareStatement(
                  "UPDATE "
                      + table
                      + " SET view_values = ?, preferred = ? WHERE owner_name = ? AND scope = ? AND"
                      + " view_name = ?")) {
            ps.setString(1, values);
            ps.setInt(2, view.preferred() ? 1 : 0);
            ps.setString(3, owner);
            ps.setString(4, scope);
            ps.setString(5, view.name());
            if (ps.executeUpdate() > 0) return;
          }
          try (var ps =
              c.prepareStatement(
                  "INSERT INTO "
                      + table
                      + " (owner_name, scope, view_name, view_values, preferred, saved_at) VALUES"
                      + " (?, ?, ?, ?, ?, ?)")) {
            ps.setString(1, owner);
            ps.setString(2, scope);
            ps.setString(3, view.name());
            ps.setString(4, values);
            ps.setInt(5, view.preferred() ? 1 : 0);
            ps.setLong(6, System.currentTimeMillis());
            ps.executeUpdate();
          }
        });
  }

  @Override
  public void delete(String owner, String scope, String name) {
    inTransaction(
        c -> {
          try (var ps =
              c.prepareStatement(
                  "DELETE FROM "
                      + table
                      + " WHERE owner_name = ? AND scope = ? AND view_name = ?")) {
            ps.setString(1, owner);
            ps.setString(2, scope);
            ps.setString(3, name);
            ps.executeUpdate();
          }
        });
  }

  @Override
  public void setPreferred(String owner, String scope, String name) {
    inTransaction(
        c -> {
          clearPreferred(c, owner, scope);
          if (name == null) return;
          try (var ps =
              c.prepareStatement(
                  "UPDATE "
                      + table
                      + " SET preferred = 1 WHERE owner_name = ? AND scope = ? AND view_name = ?")) {
            ps.setString(1, owner);
            ps.setString(2, scope);
            ps.setString(3, name);
            ps.executeUpdate();
          }
        });
  }

  private void clearPreferred(Connection c, String owner, String scope) throws SQLException {
    try (var ps =
        c.prepareStatement(
            "UPDATE "
                + table
                + " SET preferred = 0 WHERE owner_name = ? AND scope = ? AND preferred <> 0")) {
      ps.setString(1, owner);
      ps.setString(2, scope);
      ps.executeUpdate();
    }
  }

  @FunctionalInterface
  private interface Work {
    void run(Connection c) throws SQLException, java.io.IOException;
  }

  private void inTransaction(Work work) {
    try (var c = dataSource.getConnection()) {
      var auto = c.getAutoCommit();
      c.setAutoCommit(false);
      try {
        work.run(c);
        c.commit();
      } catch (SQLException | java.io.IOException | RuntimeException e) {
        c.rollback();
        throw e;
      } finally {
        c.setAutoCommit(auto);
      }
    } catch (SQLException | java.io.IOException e) {
      throw new IllegalStateException("Could not write the saved views", e);
    }
  }
}
