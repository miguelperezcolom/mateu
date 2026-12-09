package com.example.datacatalog;

import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.TextTranslator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.springframework.stereotype.Component;

/**
 * A DEMO translator: word by word over a small dictionary of the catalogue's vocabulary (a real app
 * calls its translation provider here — Mateu ships none). Unknown words are kept as they are, so
 * the result reads as a rough draft the user is expected to review.
 */
@Component
public class DictionaryTranslator implements TextTranslator {

  /** Each row is the same word in en, es, fr. */
  private static final List<String[]> WORDS =
      List.of(
          new String[] {"customers", "clientes", "clients"},
          new String[] {"customer", "cliente", "client"},
          new String[] {"contacts", "contactos", "contacts"},
          new String[] {"orders", "pedidos", "commandes"},
          new String[] {"order", "pedido", "commande"},
          new String[] {"products", "productos", "produits"},
          new String[] {"product", "producto", "produit"},
          new String[] {"subscribers", "suscriptores", "abonnés"},
          new String[] {"email", "correo", "courriel"},
          new String[] {"emails", "correos", "courriels"},
          new String[] {"list", "lista", "liste"},
          new String[] {"data", "datos", "données"},
          new String[] {"daily", "diario", "quotidien"},
          new String[] {"weekly", "semanal", "hebdomadaire"},
          new String[] {"monthly", "mensual", "mensuel"},
          new String[] {"import", "importación", "importation"},
          new String[] {"sales", "ventas", "ventes"},
          new String[] {"active", "activos", "actifs"},
          new String[] {"new", "nuevos", "nouveaux"},
          new String[] {"all", "todos", "tous"},
          new String[] {"the", "los", "les"},
          new String[] {"of", "de", "de"},
          new String[] {"and", "y", "et"},
          new String[] {"for", "para", "pour"},
          new String[] {"with", "con", "avec"},
          new String[] {"from", "desde", "depuis"});

  private static final List<String> LANGUAGES = List.of("en", "es", "fr");

  @Override
  public Map<String, String> translate(String text, String from, List<String> to, HttpRequest httpRequest) {
    var source = LANGUAGES.indexOf(from);
    var answer = new LinkedHashMap<String, String>();
    for (var target : to) {
      var t = LANGUAGES.indexOf(target);
      if (source < 0 || t < 0) {
        continue;
      }
      answer.put(target, translated(text, source, t));
    }
    return answer;
  }

  private static String translated(String text, int from, int to) {
    var out = new StringBuilder();
    for (var token : text.split("(?<=\\s)|(?=\\s)")) {
      out.append(token.isBlank() ? token : word(token, from, to));
    }
    return out.toString();
  }

  private static String word(String token, int from, int to) {
    var bare = token.replaceAll("[^\\p{L}]", "");
    var lower = bare.toLowerCase(Locale.ROOT);
    for (var row : WORDS) {
      if (row[from].equals(lower)) {
        var w = row[to];
        if (!bare.isEmpty() && Character.isUpperCase(bare.charAt(0))) {
          w = Character.toUpperCase(w.charAt(0)) + w.substring(1);
        }
        return token.replace(bare, w);
      }
    }
    return token;
  }
}
