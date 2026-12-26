package io.mateu.core.infra.declarative;

import io.mateu.core.application.i18n.TranslationRegistry;
import io.mateu.core.domain.out.componentmapper.TranslatorContext;
import io.mateu.uidl.di.MateuBeanProvider;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Translator;
import java.util.Locale;
import java.util.Map;

/**
 * A text Mateu itself writes (a button label, a dialog title), in English, through the app's {@link
 * Translator} bean for this request — the same i18n hook as every other Mateu text — or the
 * mapping's translator context when no bean is reachable.
 *
 * <p>When the app's translator leaves the text as it is, Mateu's OWN words (the built-in buttons: a
 * crud's New / Save / Cancel / Edit / Delete / Back to list…) come out in the UI's language from a
 * small catalogue of their own, like the renderers' chrome texts: the language the translator says
 * ({@link Translator#locale}), else the browser's ({@code Accept-Language}) — the one the client
 * puts on {@code <html lang>} and draws its chrome in. They were English next to the renderer's own
 * Spanish («Save» beside «Cancelar»). A language the catalogue lacks keeps English.
 */
public final class BuiltInTexts {

  private BuiltInTexts() {}

  /**
   * Mateu's own words, by language (es, fr, de, pt, it — the renderers' chrome languages), keyed by
   * their English text. Kept in step with the renderers' chrome catalogues (libs/mateu
   * chromeTexts.ts, Redwood i18n.mjs); every language has every key (BuiltInTextsTest).
   */
  static final Map<String, Map<String, String>> CATALOGUE =
      Map.of(
          "es",
          Map.ofEntries(
              // a crud's built-in buttons (Crud.newLabel(), saveLabel()…)
              Map.entry("New", "Nuevo"),
              Map.entry("Save", "Guardar"),
              Map.entry("Save and next", "Guardar y siguiente"),
              Map.entry("Cancel", "Cancelar"),
              Map.entry("Delete", "Eliminar"),
              Map.entry("Edit", "Editar"),
              Map.entry("Add another", "Añadir otro"),
              Map.entry("Back to list", "Volver al listado"),
              Map.entry("Import", "Importar"),
              Map.entry("History", "Historial"),
              // the other built-in buttons that already pass through here
              Map.entry("Back", "Atrás"),
              Map.entry("Next", "Siguiente"),
              Map.entry("Save and close", "Guardar y cerrar"),
              Map.entry("Skip", "Omitir"),
              Map.entry("Today", "Hoy"),
              Map.entry("Reload", "Recargar"),
              Map.entry("Apply", "Aplicar"),
              Map.entry("Overwrite", "Sobrescribir"),
              // the default text of @NotEmpty / @NotNull (ConstraintValidationMapper)
              Map.entry("Cannot be empty", "No puede estar vacío"),
              // the CSV import wizard
              Map.entry(
                  "The quotes opened on line {0} are never closed. Check the file.",
                  "Las comillas que se abren en la línea {0} no se cierran. Revisa el archivo."),
              Map.entry(
                  "Several columns go to the field {0}: {1}. Choose one.",
                  "Varias columnas van al campo {0}: {1}. Elige una."),
              // a number that a whole-number field can't hold (WholeNumbers)
              Map.entry("Must be a whole number", "Debe ser un número entero"),
              Map.entry(
                  "Must be a whole number between {0} and {1}",
                  "Debe ser un número entero entre {0} y {1}"),
              // the toast of an undoable delete (Restorable)
              Map.entry("1 record deleted", "1 registro eliminado"),
              Map.entry("{0} records deleted", "{0} registros eliminados"),
              Map.entry("1 record restored", "1 registro restaurado"),
              Map.entry("{0} records restored", "{0} registros restaurados"),
              // where a wizard is (its progress bar's text)
              Map.entry("Step {0} of {1}", "Paso {0} de {1}"),
              // hierarchical actions: the default reasons and the server refusal
              Map.entry("Select one row", "Selecciona una fila"),
              Map.entry("Select at least one row", "Selecciona al menos una fila"),
              Map.entry("Clear the selection first", "Primero quita la selección"),
              Map.entry(
                  "This is no longer possible. Reload the page and try again.",
                  "Esto ya no es posible. Recarga la página e inténtalo de nuevo."),
              Map.entry("This action is not available.", "Esta acción no está disponible.")),
          "fr",
          Map.ofEntries(
              Map.entry("New", "Nouveau"),
              Map.entry("Save", "Enregistrer"),
              Map.entry("Save and next", "Enregistrer et suivant"),
              Map.entry("Cancel", "Annuler"),
              Map.entry("Delete", "Supprimer"),
              Map.entry("Edit", "Modifier"),
              Map.entry("Add another", "En ajouter un autre"),
              Map.entry("Back to list", "Retour à la liste"),
              Map.entry("Import", "Importer"),
              Map.entry("History", "Historique"),
              Map.entry("Back", "Précédent"),
              Map.entry("Next", "Suivant"),
              Map.entry("Save and close", "Enregistrer et fermer"),
              Map.entry("Skip", "Passer"),
              Map.entry("Today", "Aujourd'hui"),
              Map.entry("Reload", "Recharger"),
              Map.entry("Apply", "Appliquer"),
              Map.entry("Overwrite", "Écraser"),
              Map.entry("Cannot be empty", "Ne peut pas être vide"),
              Map.entry(
                  "The quotes opened on line {0} are never closed. Check the file.",
                  "Les guillemets ouverts à la ligne {0} ne sont jamais fermés. Vérifiez le fichier."),
              Map.entry(
                  "Several columns go to the field {0}: {1}. Choose one.",
                  "Plusieurs colonnes vont au champ {0} : {1}. Choisissez-en une."),
              Map.entry("Must be a whole number", "Doit être un nombre entier"),
              Map.entry(
                  "Must be a whole number between {0} and {1}",
                  "Doit être un nombre entier entre {0} et {1}"),
              Map.entry("1 record deleted", "1 enregistrement supprimé"),
              Map.entry("{0} records deleted", "{0} enregistrements supprimés"),
              Map.entry("1 record restored", "1 enregistrement restauré"),
              Map.entry("{0} records restored", "{0} enregistrements restaurés"),
              Map.entry("Step {0} of {1}", "Étape {0} sur {1}"),
              // hierarchical actions: the default reasons and the server refusal
              Map.entry("Select one row", "Sélectionnez une ligne"),
              Map.entry("Select at least one row", "Sélectionnez au moins une ligne"),
              Map.entry("Clear the selection first", "Effacez d'abord la sélection"),
              Map.entry(
                  "This is no longer possible. Reload the page and try again.",
                  "Ce n'est plus possible. Rechargez la page et réessayez."),
              Map.entry("This action is not available.", "Cette action n'est pas disponible.")),
          "de",
          Map.ofEntries(
              Map.entry("New", "Neu"),
              Map.entry("Save", "Speichern"),
              Map.entry("Save and next", "Speichern und weiter"),
              Map.entry("Cancel", "Abbrechen"),
              Map.entry("Delete", "Löschen"),
              Map.entry("Edit", "Bearbeiten"),
              Map.entry("Add another", "Weiteren hinzufügen"),
              Map.entry("Back to list", "Zurück zur Liste"),
              Map.entry("Import", "Importieren"),
              Map.entry("History", "Verlauf"),
              Map.entry("Back", "Zurück"),
              Map.entry("Next", "Weiter"),
              Map.entry("Save and close", "Speichern und schließen"),
              Map.entry("Skip", "Überspringen"),
              Map.entry("Today", "Heute"),
              Map.entry("Reload", "Neu laden"),
              Map.entry("Apply", "Übernehmen"),
              Map.entry("Overwrite", "Überschreiben"),
              Map.entry("Cannot be empty", "Darf nicht leer sein"),
              Map.entry(
                  "The quotes opened on line {0} are never closed. Check the file.",
                  "Die in Zeile {0} geöffneten Anführungszeichen werden nicht geschlossen. Prüfen Sie die Datei."),
              Map.entry(
                  "Several columns go to the field {0}: {1}. Choose one.",
                  "Mehrere Spalten gehen in das Feld {0}: {1}. Wählen Sie eine aus."),
              Map.entry("Must be a whole number", "Muss eine ganze Zahl sein"),
              Map.entry(
                  "Must be a whole number between {0} and {1}",
                  "Muss eine ganze Zahl zwischen {0} und {1} sein"),
              Map.entry("1 record deleted", "1 Datensatz gelöscht"),
              Map.entry("{0} records deleted", "{0} Datensätze gelöscht"),
              Map.entry("1 record restored", "1 Datensatz wiederhergestellt"),
              Map.entry("{0} records restored", "{0} Datensätze wiederhergestellt"),
              Map.entry("Step {0} of {1}", "Schritt {0} von {1}"),
              // hierarchical actions: the default reasons and the server refusal
              Map.entry("Select one row", "Wählen Sie eine Zeile aus"),
              Map.entry("Select at least one row", "Wählen Sie mindestens eine Zeile aus"),
              Map.entry("Clear the selection first", "Heben Sie zuerst die Auswahl auf"),
              Map.entry(
                  "This is no longer possible. Reload the page and try again.",
                  "Das ist nicht mehr möglich. Laden Sie die Seite neu und versuchen Sie es erneut."),
              Map.entry("This action is not available.", "Diese Aktion ist nicht verfügbar.")),
          "pt",
          Map.ofEntries(
              Map.entry("New", "Novo"),
              Map.entry("Save", "Salvar"),
              Map.entry("Save and next", "Salvar e próximo"),
              Map.entry("Cancel", "Cancelar"),
              Map.entry("Delete", "Excluir"),
              Map.entry("Edit", "Editar"),
              Map.entry("Add another", "Adicionar outro"),
              Map.entry("Back to list", "Voltar à lista"),
              Map.entry("Import", "Importar"),
              Map.entry("History", "Histórico"),
              Map.entry("Back", "Voltar"),
              Map.entry("Next", "Avançar"),
              Map.entry("Save and close", "Salvar e fechar"),
              Map.entry("Skip", "Pular"),
              Map.entry("Today", "Hoje"),
              Map.entry("Reload", "Recarregar"),
              Map.entry("Apply", "Aplicar"),
              Map.entry("Overwrite", "Sobrescrever"),
              Map.entry("Cannot be empty", "Não pode ficar vazio"),
              Map.entry(
                  "The quotes opened on line {0} are never closed. Check the file.",
                  "As aspas abertas na linha {0} nunca são fechadas. Verifique o arquivo."),
              Map.entry(
                  "Several columns go to the field {0}: {1}. Choose one.",
                  "Várias colunas vão para o campo {0}: {1}. Escolha uma."),
              Map.entry("Must be a whole number", "Deve ser um número inteiro"),
              Map.entry(
                  "Must be a whole number between {0} and {1}",
                  "Deve ser um número inteiro entre {0} e {1}"),
              Map.entry("1 record deleted", "1 registro excluído"),
              Map.entry("{0} records deleted", "{0} registros excluídos"),
              Map.entry("1 record restored", "1 registro restaurado"),
              Map.entry("{0} records restored", "{0} registros restaurados"),
              Map.entry("Step {0} of {1}", "Etapa {0} de {1}"),
              // hierarchical actions: the default reasons and the server refusal
              Map.entry("Select one row", "Selecione uma linha"),
              Map.entry("Select at least one row", "Selecione pelo menos uma linha"),
              Map.entry("Clear the selection first", "Limpe a seleção primeiro"),
              Map.entry(
                  "This is no longer possible. Reload the page and try again.",
                  "Isto já não é possível. Recarregue a página e tente novamente."),
              Map.entry("This action is not available.", "Esta ação não está disponível.")),
          "it",
          Map.ofEntries(
              Map.entry("New", "Nuovo"),
              Map.entry("Save", "Salva"),
              Map.entry("Save and next", "Salva e avanti"),
              Map.entry("Cancel", "Annulla"),
              Map.entry("Delete", "Elimina"),
              Map.entry("Edit", "Modifica"),
              Map.entry("Add another", "Aggiungi un altro"),
              Map.entry("Back to list", "Torna all'elenco"),
              Map.entry("Import", "Importa"),
              Map.entry("History", "Cronologia"),
              Map.entry("Back", "Indietro"),
              Map.entry("Next", "Avanti"),
              Map.entry("Save and close", "Salva e chiudi"),
              Map.entry("Skip", "Salta"),
              Map.entry("Today", "Oggi"),
              Map.entry("Reload", "Ricarica"),
              Map.entry("Apply", "Applica"),
              Map.entry("Overwrite", "Sovrascrivi"),
              Map.entry("Cannot be empty", "Non può essere vuoto"),
              Map.entry(
                  "The quotes opened on line {0} are never closed. Check the file.",
                  "Le virgolette aperte alla riga {0} non vengono mai chiuse. Controlla il file."),
              Map.entry(
                  "Several columns go to the field {0}: {1}. Choose one.",
                  "Più colonne vanno nel campo {0}: {1}. Scegline una."),
              Map.entry("Must be a whole number", "Deve essere un numero intero"),
              Map.entry(
                  "Must be a whole number between {0} and {1}",
                  "Deve essere un numero intero compreso tra {0} e {1}"),
              Map.entry("1 record deleted", "1 record eliminato"),
              Map.entry("{0} records deleted", "{0} record eliminati"),
              Map.entry("1 record restored", "1 record ripristinato"),
              Map.entry("{0} records restored", "{0} record ripristinati"),
              Map.entry("Step {0} of {1}", "Passaggio {0} di {1}"),
              // hierarchical actions: the default reasons and the server refusal
              Map.entry("Select one row", "Seleziona una riga"),
              Map.entry("Select at least one row", "Seleziona almeno una riga"),
              Map.entry("Clear the selection first", "Prima annulla la selezione"),
              Map.entry(
                  "This is no longer possible. Reload the page and try again.",
                  "Non è più possibile. Ricarica la pagina e riprova."),
              Map.entry("This action is not available.", "Questa azione non è disponibile.")));

  public static String translate(String text, HttpRequest httpRequest) {
    if (text == null || text.isBlank()) {
      return text;
    }
    if (httpRequest == null) {
      // a text built lazily (a Callable<Component> field the mapping invokes) may not have the
      // request at hand: the request being mapped is the one
      httpRequest = TranslatorContext.request();
    }
    if (httpRequest == null && TranslatorContext.isSet()) {
      return TranslatorContext.translate(text);
    }
    Translator translator = null;
    try {
      translator = MateuBeanProvider.getSingletonBean(Translator.class);
    } catch (RuntimeException ignored) {
      // no bean provider (e.g. a plain unit test): fall back to the translator context
    }
    String translated;
    if (translator == null) {
      translated = TranslatorContext.translate(text);
    } else {
      try {
        // with no request at all the app's translator still gets the text (its default language)
        translated = translator.translate(text, httpRequest);
      } catch (RuntimeException translatorNeedsTheRequest) {
        translated = text;
      }
    }
    if (!text.equals(translated)) {
      return translated;
    }
    return ownWord(text, language(translator, httpRequest));
  }

  /**
   * {@code text} in {@code language} when it is one of Mateu's own words, else {@code text} as it
   * is (an app's label, a language the catalogue lacks, no language at all).
   */
  static String ownWord(String text, String language) {
    if (language == null) {
      return text;
    }
    var words = CATALOGUE.get(language);
    return words == null ? text : words.getOrDefault(text, text);
  }

  /**
   * The UI's language (a lower-case primary subtag) for this request: the translator's, else the
   * app's pinned {@code mateu.locale}, else the browser's first {@code Accept-Language}; null with
   * no request, or for a static bundle's raw render (the visitor's browser picks the language
   * there).
   */
  static String language(Translator translator, HttpRequest httpRequest) {
    if (httpRequest == null || TranslationRegistry.isRaw(httpRequest)) {
      return null;
    }
    String tag = null;
    if (translator != null) {
      try {
        tag = translator.locale(httpRequest);
      } catch (RuntimeException ignored) {
        // a translator that cannot tell: the app's pinned language, then the browser's
      }
    }
    if (tag == null || tag.isBlank()) {
      tag = io.mateu.core.infra.ConfiguredLocale.tag();
    }
    if (tag == null || tag.isBlank()) {
      try {
        var acceptLanguage = httpRequest.getHeaderValue("Accept-Language");
        if (acceptLanguage != null) {
          tag = acceptLanguage.split(",")[0].split(";")[0].trim();
        }
      } catch (RuntimeException ignored) {
        // no headers (a synthetic request)
      }
    }
    if (tag == null || tag.isBlank() || "*".equals(tag)) {
      return null;
    }
    return Locale.forLanguageTag(tag.replace('_', '-')).getLanguage().toLowerCase(Locale.ROOT);
  }
}
