/**
 * The words of offline operation (offline-sync.md §7) in the six chrome languages
 * (the web's chromeTexts.ts, React Native's core/chromeLanguage.ts). Every key exists in every language — offlineTexts.test.ts fails otherwise.
 */
/** The six chrome languages (web chromeTexts.ts, React Native core/chromeLanguage.ts): the same rule. */
export type ChromeLanguage = 'en' | 'es' | 'fr' | 'de' | 'pt' | 'it';
export const CHROME_LANGUAGES: readonly ChromeLanguage[] = ['en', 'es', 'fr', 'de', 'pt', 'it'];

/** The locale's primary subtag when the chrome speaks it (`pt-BR` → `pt`), English for any other. */
export function chromeLanguageOf(locale: string | null | undefined): ChromeLanguage {
  const primary = (locale ?? '').trim().toLowerCase().split(/[-_]/)[0];
  return (CHROME_LANGUAGES as readonly string[]).includes(primary) ? (primary as ChromeLanguage) : 'en';
}

export interface OfflineTexts {
  synced: string;
  fileTooLarge: string;
  fileNotAccepted: string;
  filesNotSupported: string;
  fileNotUploaded: string;
  workingOffline: string;
  syncing: string;
  pending: (n: number) => string;
  attention: (n: number) => string;
  indicatorLabel: (status: string) => string;
  syncTitle: string;
  syncNow: string;
  close: string;
  pendingHeading: string;
  attentionHeading: string;
  datasetsHeading: string;
  nothingPending: string;
  waitingSince: (when: string) => string;
  rejected: (message: string) => string;
  conflict: string;
  blocked: string;
  /** changes kept with nobody's name while somebody is signed in: their number only */
  unsentOfNobody: (n: number) => string;
  tryAgain: string;
  edit: string;
  discard: string;
  discardConfirm: string;
  resolve: string;
  opCreate: string;
  opUpdate: string;
  opDelete: string;
  action: string;
  readyForOffline: (n: number) => string;
  downloadWifi: string;
  downloadOnDemand: string;
  notDownloaded: string;
  lastSynced: (ago: string) => string;
  stale: (ago: string) => string;
  /** online, the copy on screen older than the dataset's keepFor */
  outdated: (ago: string) => string;
  firstUse: string;
  notSynced: string;
  needsConnection: string;
  needsConnectionText: string;
  savedOffline: string;
  deletedOffline: (n: number) => string;
  notOnDevice: string;
  validation: string;
  discardedNotice: (record: string) => string;
  signInToSync: string;
  sent: (n: number) => string;
  signOutTitle: string;
  signOutPending: (n: number) => string;
  signOutAnyway: string;
  justNow: string;
  minutesAgo: (n: number) => string;
  hoursAgo: (n: number) => string;
  daysAgo: (n: number) => string;
}

const pl = (n: number, one: string, many: string) => (n === 1 ? one : many).replace('{n}', String(n));

const TEXTS: Record<ChromeLanguage, OfflineTexts> = {
  en: {
    synced: 'Synced',
    fileTooLarge: 'This file is too large.',
    fileNotAccepted: 'This type of file is not accepted.',
    filesNotSupported: 'Files cannot be uploaded from this device.',
    fileNotUploaded: 'The file could not be uploaded.',
    workingOffline: 'Offline — your changes are kept on this device',
    syncing: 'Syncing…',
    pending: (n) => pl(n, '{n} pending', '{n} pending'),
    attention: (n) => pl(n, '{n} needs attention', '{n} need attention'),
    indicatorLabel: (s) => `Sync: ${s}. Opens the sync screen`,
    syncTitle: 'Sync',
    syncNow: 'Sync now',
    close: 'Close',
    pendingHeading: 'Waiting to be sent',
    attentionHeading: 'Needs your attention',
    datasetsHeading: 'Data on this device',
    nothingPending: 'Everything has been sent.',
    waitingSince: (w) => `Waiting since ${w}`,
    rejected: (m) => `Not accepted: ${m}`,
    conflict: 'Changed by someone else in the meantime',
    blocked: 'You can no longer send this change',
    unsentOfNobody: (n) => pl(n, "There is 1 change made offline on this device that can't be sent, because it isn't known who made it. It's kept on this device. If it's yours, make it again.", "There are {n} changes made offline on this device that can't be sent, because it isn't known who made them. They're kept on this device. If any are yours, make them again."),
    tryAgain: 'Try again',
    edit: 'Edit',
    discard: 'Discard',
    discardConfirm: 'Discard this change? It will not be sent.',
    resolve: 'Resolve',
    opCreate: 'New',
    opUpdate: 'Changed',
    opDelete: 'Deleted',
    action: 'Action',
    readyForOffline: (n) => pl(n, 'Ready for offline · {n} record', 'Ready for offline · {n} records'),
    downloadWifi: 'Download (Wi-Fi)',
    downloadOnDemand: 'Download for offline',
    notDownloaded: 'Not downloaded yet',
    lastSynced: (a) => `Last synced ${a}`,
    stale: (a) => `Offline — data from ${a}`,
    outdated: (a) => `Data from ${a}`,
    firstUse: 'Connect once to download the data',
    notSynced: 'Not synced',
    needsConnection: 'Needs a connection',
    needsConnectionText: 'This can only be done online. Try again when you are back online.',
    savedOffline: 'Saved on this device. It will be sent when you are back online.',
    deletedOffline: (n) => pl(n, '{n} record deleted on this device. It will be sent when you are back online.', '{n} records deleted on this device. They will be sent when you are back online.'),
    notOnDevice: 'This record is not on this device.',
    validation: 'There are validation errors',
    discardedNotice: (r) => `${r} was changed by someone else; your change was not applied.`,
    signInToSync: 'Sign in again to send your changes.',
    sent: (n) => pl(n, '{n} change sent', '{n} changes sent'),
    signOutTitle: 'Changes not sent yet',
    signOutPending: (n) => pl(n, '{n} change has not been sent. If you sign out, the offline data marked to be deleted on sign-out is removed; the change waits until you sign in again.', '{n} changes have not been sent. If you sign out, the offline data marked to be deleted on sign-out is removed; the changes wait until you sign in again.'),
    signOutAnyway: 'Sign out anyway',
    justNow: 'just now',
    minutesAgo: (n) => pl(n, '{n} min ago', '{n} min ago'),
    hoursAgo: (n) => pl(n, '{n} h ago', '{n} h ago'),
    daysAgo: (n) => pl(n, '{n} day ago', '{n} days ago'),
  },
  es: {
    synced: 'Sincronizado',
    fileTooLarge: 'Este archivo es demasiado grande.',
    fileNotAccepted: 'Este tipo de archivo no se acepta.',
    filesNotSupported: 'Desde este dispositivo no se pueden subir archivos.',
    fileNotUploaded: 'No se ha podido subir el archivo.',
    workingOffline: 'Sin conexión: tus cambios se guardan en este dispositivo',
    syncing: 'Sincronizando…',
    pending: (n) => pl(n, '{n} pendiente', '{n} pendientes'),
    attention: (n) => pl(n, '{n} requiere atención', '{n} requieren atención'),
    indicatorLabel: (s) => `Sincronización: ${s}. Abre la pantalla de sincronización`,
    syncTitle: 'Sincronización',
    syncNow: 'Sincronizar ahora',
    close: 'Cerrar',
    pendingHeading: 'Esperando a enviarse',
    attentionHeading: 'Requiere tu atención',
    datasetsHeading: 'Datos en este dispositivo',
    nothingPending: 'Todo se ha enviado.',
    waitingSince: (w) => `En espera desde ${w}`,
    rejected: (m) => `No aceptado: ${m}`,
    conflict: 'Otra persona lo cambió mientras tanto',
    blocked: 'Ya no puedes enviar este cambio',
    unsentOfNobody: (n) => pl(n, "Hay 1 cambio hecho sin conexión en este dispositivo que no se puede enviar, porque no se sabe quién lo hizo. Se guarda en este dispositivo. Si es tuyo, vuelve a hacerlo.", "Hay {n} cambios hechos sin conexión en este dispositivo que no se pueden enviar, porque no se sabe quién los hizo. Se guardan en este dispositivo. Si alguno es tuyo, vuelve a hacerlo."),
    tryAgain: 'Reintentar',
    edit: 'Editar',
    discard: 'Descartar',
    discardConfirm: '¿Descartar este cambio? No se enviará.',
    resolve: 'Resolver',
    opCreate: 'Nuevo',
    opUpdate: 'Modificado',
    opDelete: 'Eliminado',
    action: 'Acción',
    readyForOffline: (n) => pl(n, 'Listo sin conexión · {n} registro', 'Listo sin conexión · {n} registros'),
    downloadWifi: 'Descargar (wifi)',
    downloadOnDemand: 'Descargar para usar sin conexión',
    notDownloaded: 'Aún no descargado',
    lastSynced: (a) => `Última sincronización ${a}`,
    stale: (a) => `Sin conexión — datos de ${a}`,
    outdated: (a) => `Datos de ${a}`,
    firstUse: 'Conéctate una vez para descargar los datos',
    notSynced: 'Sin sincronizar',
    needsConnection: 'Necesita conexión',
    needsConnectionText: 'Esto solo se puede hacer con conexión. Vuelve a intentarlo cuando tengas conexión.',
    savedOffline: 'Guardado en este dispositivo. Se enviará cuando vuelvas a tener conexión.',
    deletedOffline: (n) => pl(n, '{n} registro eliminado en este dispositivo. Se enviará cuando vuelvas a tener conexión.', '{n} registros eliminados en este dispositivo. Se enviarán cuando vuelvas a tener conexión.'),
    notOnDevice: 'Este registro no está en este dispositivo.',
    validation: 'Hay errores de validación',
    discardedNotice: (r) => `Otra persona cambió ${r}; tu cambio no se aplicó.`,
    signInToSync: 'Vuelve a iniciar sesión para enviar tus cambios.',
    sent: (n) => pl(n, '{n} cambio enviado', '{n} cambios enviados'),
    signOutTitle: 'Cambios sin enviar',
    signOutPending: (n) => pl(n, '{n} cambio no se ha enviado. Si cierras la sesión, se borran los datos sin conexión marcados para borrarse al salir; el cambio espera hasta que vuelvas a entrar.', '{n} cambios no se han enviado. Si cierras la sesión, se borran los datos sin conexión marcados para borrarse al salir; los cambios esperan hasta que vuelvas a entrar.'),
    signOutAnyway: 'Cerrar sesión igualmente',
    justNow: 'ahora mismo',
    minutesAgo: (n) => `hace ${n} min`,
    hoursAgo: (n) => `hace ${n} h`,
    daysAgo: (n) => pl(n, 'hace {n} día', 'hace {n} días'),
  },
  fr: {
    synced: 'Synchronisé',
    fileTooLarge: 'Ce fichier est trop volumineux.',
    fileNotAccepted: 'Ce type de fichier n’est pas accepté.',
    filesNotSupported: 'Impossible d’envoyer des fichiers depuis cet appareil.',
    fileNotUploaded: 'Le fichier n’a pas pu être envoyé.',
    workingOffline: 'Hors ligne — vos modifications sont gardées sur cet appareil',
    syncing: 'Synchronisation…',
    pending: (n) => pl(n, '{n} en attente', '{n} en attente'),
    attention: (n) => pl(n, '{n} demande votre attention', '{n} demandent votre attention'),
    indicatorLabel: (s) => `Synchronisation : ${s}. Ouvre l'écran de synchronisation`,
    syncTitle: 'Synchronisation',
    syncNow: 'Synchroniser',
    close: 'Fermer',
    pendingHeading: 'En attente d\'envoi',
    attentionHeading: 'Demande votre attention',
    datasetsHeading: 'Données sur cet appareil',
    nothingPending: 'Tout a été envoyé.',
    waitingSince: (w) => `En attente depuis ${w}`,
    rejected: (m) => `Non accepté : ${m}`,
    conflict: 'Modifié par quelqu\'un d\'autre entre-temps',
    blocked: 'Vous ne pouvez plus envoyer cette modification',
    unsentOfNobody: (n) => pl(n, "Il y a 1 modification faite hors ligne sur cet appareil qui ne peut pas être envoyée, car on ne sait pas qui l'a faite. Elle est conservée sur cet appareil. Si elle est de vous, refaites-la.", "Il y a {n} modifications faites hors ligne sur cet appareil qui ne peuvent pas être envoyées, car on ne sait pas qui les a faites. Elles sont conservées sur cet appareil. Si certaines sont de vous, refaites-les."),
    tryAgain: 'Réessayer',
    edit: 'Modifier',
    discard: 'Abandonner',
    discardConfirm: 'Abandonner cette modification ? Elle ne sera pas envoyée.',
    resolve: 'Résoudre',
    opCreate: 'Nouveau',
    opUpdate: 'Modifié',
    opDelete: 'Supprimé',
    action: 'Action',
    readyForOffline: (n) => pl(n, 'Prêt hors ligne · {n} enregistrement', 'Prêt hors ligne · {n} enregistrements'),
    downloadWifi: 'Télécharger (Wi-Fi)',
    downloadOnDemand: 'Télécharger pour le mode hors ligne',
    notDownloaded: 'Pas encore téléchargé',
    lastSynced: (a) => `Dernière synchronisation ${a}`,
    stale: (a) => `Hors ligne — données d'${a}`,
    outdated: (a) => `Données d'${a}`,
    firstUse: 'Connectez-vous une fois pour télécharger les données',
    notSynced: 'Non synchronisé',
    needsConnection: 'Connexion requise',
    needsConnectionText: 'Cette action n\'est possible qu\'en ligne. Réessayez quand la connexion sera revenue.',
    savedOffline: 'Enregistré sur cet appareil. Ce sera envoyé quand la connexion sera revenue.',
    deletedOffline: (n) => pl(n, '{n} enregistrement supprimé sur cet appareil. Ce sera envoyé quand la connexion sera revenue.', '{n} enregistrements supprimés sur cet appareil. Ce sera envoyé quand la connexion sera revenue.'),
    notOnDevice: 'Cet enregistrement n\'est pas sur cet appareil.',
    validation: 'Il y a des erreurs de validation',
    discardedNotice: (r) => `${r} a été modifié par quelqu'un d'autre ; votre modification n'a pas été appliquée.`,
    signInToSync: 'Reconnectez-vous pour envoyer vos modifications.',
    sent: (n) => pl(n, '{n} modification envoyée', '{n} modifications envoyées'),
    signOutTitle: 'Modifications non envoyées',
    signOutPending: (n) => pl(n, '{n} modification n\'a pas été envoyée. Si vous vous déconnectez, les données hors ligne à effacer à la déconnexion sont supprimées ; la modification attend votre prochaine connexion.', '{n} modifications n\'ont pas été envoyées. Si vous vous déconnectez, les données hors ligne à effacer à la déconnexion sont supprimées ; les modifications attendent votre prochaine connexion.'),
    signOutAnyway: 'Se déconnecter quand même',
    justNow: 'à l\'instant',
    minutesAgo: (n) => `il y a ${n} min`,
    hoursAgo: (n) => `il y a ${n} h`,
    daysAgo: (n) => pl(n, 'il y a {n} jour', 'il y a {n} jours'),
  },
  de: {
    synced: 'Synchronisiert',
    fileTooLarge: 'Diese Datei ist zu groß.',
    fileNotAccepted: 'Dieser Dateityp wird nicht akzeptiert.',
    filesNotSupported: 'Von diesem Gerät können keine Dateien hochgeladen werden.',
    fileNotUploaded: 'Die Datei konnte nicht hochgeladen werden.',
    workingOffline: 'Offline — Ihre Änderungen bleiben auf diesem Gerät',
    syncing: 'Wird synchronisiert…',
    pending: (n) => pl(n, '{n} ausstehend', '{n} ausstehend'),
    attention: (n) => pl(n, '{n} braucht Ihre Aufmerksamkeit', '{n} brauchen Ihre Aufmerksamkeit'),
    indicatorLabel: (s) => `Synchronisierung: ${s}. Öffnet die Synchronisierung`,
    syncTitle: 'Synchronisierung',
    syncNow: 'Jetzt synchronisieren',
    close: 'Schließen',
    pendingHeading: 'Wartet auf das Senden',
    attentionHeading: 'Braucht Ihre Aufmerksamkeit',
    datasetsHeading: 'Daten auf diesem Gerät',
    nothingPending: 'Alles wurde gesendet.',
    waitingSince: (w) => `Wartet seit ${w}`,
    rejected: (m) => `Nicht angenommen: ${m}`,
    conflict: 'Inzwischen von jemand anderem geändert',
    blocked: 'Sie können diese Änderung nicht mehr senden',
    unsentOfNobody: (n) => pl(n, "Auf diesem Gerät gibt es 1 offline gemachte Änderung, die nicht gesendet werden kann, weil nicht bekannt ist, wer sie gemacht hat. Sie bleibt auf diesem Gerät gespeichert. Wenn sie von Ihnen ist, machen Sie sie bitte noch einmal.", "Auf diesem Gerät gibt es {n} offline gemachte Änderungen, die nicht gesendet werden können, weil nicht bekannt ist, wer sie gemacht hat. Sie bleiben auf diesem Gerät gespeichert. Wenn welche von Ihnen sind, machen Sie sie bitte noch einmal."),
    tryAgain: 'Erneut versuchen',
    edit: 'Bearbeiten',
    discard: 'Verwerfen',
    discardConfirm: 'Diese Änderung verwerfen? Sie wird nicht gesendet.',
    resolve: 'Klären',
    opCreate: 'Neu',
    opUpdate: 'Geändert',
    opDelete: 'Gelöscht',
    action: 'Aktion',
    readyForOffline: (n) => pl(n, 'Offline bereit · {n} Datensatz', 'Offline bereit · {n} Datensätze'),
    downloadWifi: 'Herunterladen (WLAN)',
    downloadOnDemand: 'Für offline herunterladen',
    notDownloaded: 'Noch nicht heruntergeladen',
    lastSynced: (a) => `Zuletzt synchronisiert ${a}`,
    stale: (a) => `Offline — Daten von ${a}`,
    outdated: (a) => `Daten von ${a}`,
    firstUse: 'Einmal verbinden, um die Daten herunterzuladen',
    notSynced: 'Nicht synchronisiert',
    needsConnection: 'Braucht eine Verbindung',
    needsConnectionText: 'Das geht nur online. Versuchen Sie es erneut, wenn Sie wieder online sind.',
    savedOffline: 'Auf diesem Gerät gespeichert. Wird gesendet, sobald Sie wieder online sind.',
    deletedOffline: (n) => pl(n, '{n} Datensatz auf diesem Gerät gelöscht. Wird gesendet, sobald Sie wieder online sind.', '{n} Datensätze auf diesem Gerät gelöscht. Wird gesendet, sobald Sie wieder online sind.'),
    notOnDevice: 'Dieser Datensatz ist nicht auf diesem Gerät.',
    validation: 'Es gibt Validierungsfehler',
    discardedNotice: (r) => `${r} wurde von jemand anderem geändert; Ihre Änderung wurde nicht übernommen.`,
    signInToSync: 'Melden Sie sich erneut an, um Ihre Änderungen zu senden.',
    sent: (n) => pl(n, '{n} Änderung gesendet', '{n} Änderungen gesendet'),
    signOutTitle: 'Änderungen noch nicht gesendet',
    signOutPending: (n) => pl(n, '{n} Änderung wurde noch nicht gesendet. Wenn Sie sich abmelden, werden die Offline-Daten gelöscht, die beim Abmelden gelöscht werden sollen; die Änderung wartet, bis Sie sich wieder anmelden.', '{n} Änderungen wurden noch nicht gesendet. Wenn Sie sich abmelden, werden die Offline-Daten gelöscht, die beim Abmelden gelöscht werden sollen; die Änderungen warten, bis Sie sich wieder anmelden.'),
    signOutAnyway: 'Trotzdem abmelden',
    justNow: 'gerade eben',
    minutesAgo: (n) => `vor ${n} Min.`,
    hoursAgo: (n) => `vor ${n} Std.`,
    daysAgo: (n) => pl(n, 'vor {n} Tag', 'vor {n} Tagen'),
  },
  pt: {
    synced: 'Sincronizado',
    fileTooLarge: 'Este ficheiro é demasiado grande.',
    fileNotAccepted: 'Este tipo de ficheiro não é aceite.',
    filesNotSupported: 'Não é possível enviar ficheiros a partir deste dispositivo.',
    fileNotUploaded: 'Não foi possível enviar o ficheiro.',
    workingOffline: 'Offline — as suas alterações ficam neste dispositivo',
    syncing: 'A sincronizar…',
    pending: (n) => pl(n, '{n} pendente', '{n} pendentes'),
    attention: (n) => pl(n, '{n} precisa de atenção', '{n} precisam de atenção'),
    indicatorLabel: (s) => `Sincronização: ${s}. Abre o ecrã de sincronização`,
    syncTitle: 'Sincronização',
    syncNow: 'Sincronizar agora',
    close: 'Fechar',
    pendingHeading: 'À espera de envio',
    attentionHeading: 'Precisa da sua atenção',
    datasetsHeading: 'Dados neste dispositivo',
    nothingPending: 'Tudo foi enviado.',
    waitingSince: (w) => `À espera desde ${w}`,
    rejected: (m) => `Não aceite: ${m}`,
    conflict: 'Alterado por outra pessoa entretanto',
    blocked: 'Já não pode enviar esta alteração',
    unsentOfNobody: (n) => pl(n, "Há 1 alteração feita sem ligação neste dispositivo que não pode ser enviada, porque não se sabe quem a fez. Fica guardada neste dispositivo. Se for sua, faça-a de novo.", "Há {n} alterações feitas sem ligação neste dispositivo que não podem ser enviadas, porque não se sabe quem as fez. Ficam guardadas neste dispositivo. Se alguma for sua, faça-a de novo."),
    tryAgain: 'Tentar de novo',
    edit: 'Editar',
    discard: 'Descartar',
    discardConfirm: 'Descartar esta alteração? Não será enviada.',
    resolve: 'Resolver',
    opCreate: 'Novo',
    opUpdate: 'Alterado',
    opDelete: 'Eliminado',
    action: 'Ação',
    readyForOffline: (n) => pl(n, 'Pronto offline · {n} registo', 'Pronto offline · {n} registos'),
    downloadWifi: 'Transferir (Wi-Fi)',
    downloadOnDemand: 'Transferir para usar offline',
    notDownloaded: 'Ainda não transferido',
    lastSynced: (a) => `Última sincronização ${a}`,
    stale: (a) => `Offline — dados de ${a}`,
    outdated: (a) => `Dados de ${a}`,
    firstUse: 'Ligue-se uma vez para transferir os dados',
    notSynced: 'Não sincronizado',
    needsConnection: 'Precisa de ligação',
    needsConnectionText: 'Isto só pode ser feito com ligação. Tente de novo quando voltar a ter ligação.',
    savedOffline: 'Guardado neste dispositivo. Será enviado quando voltar a ter ligação.',
    deletedOffline: (n) => pl(n, '{n} registo eliminado neste dispositivo. Será enviado quando voltar a ter ligação.', '{n} registos eliminados neste dispositivo. Serão enviados quando voltar a ter ligação.'),
    notOnDevice: 'Este registo não está neste dispositivo.',
    validation: 'Há erros de validação',
    discardedNotice: (r) => `${r} foi alterado por outra pessoa; a sua alteração não foi aplicada.`,
    signInToSync: 'Inicie sessão de novo para enviar as suas alterações.',
    sent: (n) => pl(n, '{n} alteração enviada', '{n} alterações enviadas'),
    signOutTitle: 'Alterações por enviar',
    signOutPending: (n) => pl(n, '{n} alteração ainda não foi enviada. Se terminar a sessão, os dados offline marcados para apagar ao sair são eliminados; a alteração espera até voltar a entrar.', '{n} alterações ainda não foram enviadas. Se terminar a sessão, os dados offline marcados para apagar ao sair são eliminados; as alterações esperam até voltar a entrar.'),
    signOutAnyway: 'Terminar sessão mesmo assim',
    justNow: 'agora mesmo',
    minutesAgo: (n) => `há ${n} min`,
    hoursAgo: (n) => `há ${n} h`,
    daysAgo: (n) => pl(n, 'há {n} dia', 'há {n} dias'),
  },
  it: {
    synced: 'Sincronizzato',
    fileTooLarge: 'Questo file è troppo grande.',
    fileNotAccepted: 'Questo tipo di file non è accettato.',
    filesNotSupported: 'Da questo dispositivo non si possono caricare file.',
    fileNotUploaded: 'Non è stato possibile caricare il file.',
    workingOffline: 'Offline — le tue modifiche restano su questo dispositivo',
    syncing: 'Sincronizzazione…',
    pending: (n) => pl(n, '{n} in attesa', '{n} in attesa'),
    attention: (n) => pl(n, '{n} richiede attenzione', '{n} richiedono attenzione'),
    indicatorLabel: (s) => `Sincronizzazione: ${s}. Apre la schermata di sincronizzazione`,
    syncTitle: 'Sincronizzazione',
    syncNow: 'Sincronizza ora',
    close: 'Chiudi',
    pendingHeading: 'In attesa di invio',
    attentionHeading: 'Richiede la tua attenzione',
    datasetsHeading: 'Dati su questo dispositivo',
    nothingPending: 'È stato inviato tutto.',
    waitingSince: (w) => `In attesa dal ${w}`,
    rejected: (m) => `Non accettato: ${m}`,
    conflict: 'Modificato da qualcun altro nel frattempo',
    blocked: 'Non puoi più inviare questa modifica',
    unsentOfNobody: (n) => pl(n, "C'è 1 modifica fatta offline su questo dispositivo che non può essere inviata, perché non si sa chi l'ha fatta. Resta salvata su questo dispositivo. Se è tua, falla di nuovo.", "Ci sono {n} modifiche fatte offline su questo dispositivo che non possono essere inviate, perché non si sa chi le ha fatte. Restano salvate su questo dispositivo. Se qualcuna è tua, falla di nuovo."),
    tryAgain: 'Riprova',
    edit: 'Modifica',
    discard: 'Scarta',
    discardConfirm: 'Scartare questa modifica? Non verrà inviata.',
    resolve: 'Risolvi',
    opCreate: 'Nuovo',
    opUpdate: 'Modificato',
    opDelete: 'Eliminato',
    action: 'Azione',
    readyForOffline: (n) => pl(n, 'Pronto offline · {n} record', 'Pronto offline · {n} record'),
    downloadWifi: 'Scarica (Wi-Fi)',
    downloadOnDemand: 'Scarica per l\'uso offline',
    notDownloaded: 'Non ancora scaricato',
    lastSynced: (a) => `Ultima sincronizzazione ${a}`,
    stale: (a) => `Offline — dati di ${a}`,
    outdated: (a) => `Dati di ${a}`,
    firstUse: 'Connettiti una volta per scaricare i dati',
    notSynced: 'Non sincronizzato',
    needsConnection: 'Serve una connessione',
    needsConnectionText: 'Si può fare solo online. Riprova quando sarai di nuovo online.',
    savedOffline: 'Salvato su questo dispositivo. Verrà inviato quando sarai di nuovo online.',
    deletedOffline: (n) => pl(n, '{n} record eliminato su questo dispositivo. Verrà inviato quando sarai di nuovo online.', '{n} record eliminati su questo dispositivo. Verranno inviati quando sarai di nuovo online.'),
    notOnDevice: 'Questo record non è su questo dispositivo.',
    validation: 'Ci sono errori di convalida',
    discardedNotice: (r) => `${r} è stato modificato da qualcun altro; la tua modifica non è stata applicata.`,
    signInToSync: 'Accedi di nuovo per inviare le tue modifiche.',
    sent: (n) => pl(n, '{n} modifica inviata', '{n} modifiche inviate'),
    signOutTitle: 'Modifiche non inviate',
    signOutPending: (n) => pl(n, '{n} modifica non è stata inviata. Se esci, i dati offline da eliminare all\'uscita vengono rimossi; la modifica aspetta finché non accedi di nuovo.', '{n} modifiche non sono state inviate. Se esci, i dati offline da eliminare all\'uscita vengono rimossi; le modifiche aspettano finché non accedi di nuovo.'),
    signOutAnyway: 'Esci comunque',
    justNow: 'proprio ora',
    minutesAgo: (n) => `${n} min fa`,
    hoursAgo: (n) => `${n} h fa`,
    daysAgo: (n) => pl(n, '{n} giorno fa', '{n} giorni fa'),
  },
};

export function offlineTexts(locale: string | null | undefined): OfflineTexts {
  return TEXTS[chromeLanguageOf(locale)];
}

export const OFFLINE_TEXTS: Readonly<Record<ChromeLanguage, OfflineTexts>> = TEXTS;

/** How long ago `then` was, in words ("3 h ago"). */
export function agoText(texts: OfflineTexts, then: number, now = Date.now()): string {
  const minutes = Math.floor(Math.max(0, now - then) / 60_000);
  if (minutes < 1) return texts.justNow;
  if (minutes < 60) return texts.minutesAgo(minutes);
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return texts.hoursAgo(hours);
  return texts.daysAgo(Math.floor(hours / 24));
}

/** The "Not synced" mark of a listing row the offline session flagged (`_mateuNotSynced`), else null. */
export function notSyncedOf(row: Record<string, unknown> | null | undefined, locale: string | null | undefined): string | null {
  return row && row['_mateuNotSynced'] ? offlineTexts(locale).notSynced : null;
}

/** The engine's own (English) refusals of a file (protocol.md §6), in the UI's language. */
export function localizedRefusal(message: string | undefined, texts: OfflineTexts): string {
  switch (message) {
    case 'This file is too large.': return texts.fileTooLarge;
    case 'This type of file is not accepted.': return texts.fileNotAccepted;
    case 'Files cannot be uploaded from this device.': return texts.filesNotSupported;
    case 'The file could not be uploaded.': return texts.fileNotUploaded;
    default: return message ?? '';
  }
}

/** The sync indicator's words: synced · syncing · N pending · N need attention. */
export function indicatorText(texts: OfflineTexts, status: { syncing: boolean; pending: number; attention: number }): string {
  const parts: string[] = [];
  if (status.syncing) parts.push(texts.syncing);
  if (status.pending > 0) parts.push(texts.pending(status.pending));
  if (status.attention > 0) parts.push(texts.attention(status.attention));
  return parts.length ? parts.join(' · ') : texts.synced;
}
