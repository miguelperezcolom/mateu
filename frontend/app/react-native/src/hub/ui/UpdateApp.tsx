import React, { useState } from 'react';
import { type StyleProp, type ViewStyle } from 'react-native';
import { ActivityIndicator } from 'react-native-paper';
import { Text } from '../../ui/Text';
import { updateApp } from '../appUpdate';
import { hubLang } from '../compat';
import { type ChromeLanguage } from '../../core/chromeLanguage';
import { PrimaryButton, hubStyles } from './common';

const TEXTS: Record<ChromeLanguage, { update: string; store: string; failed: string }> = {
  en: {
    update: 'Update Mateu',
    store: 'Finish the update in the store, then come back.',
    failed: 'The update could not be started. Install the latest Mateu app from your store.',
  },
  es: {
    update: 'Actualizar Mateu',
    store: 'Termina la actualización en la tienda y vuelve.',
    failed: 'No se ha podido iniciar la actualización. Instala la última app de Mateu desde tu tienda.',
  },
  fr: {
    update: 'Mettre à jour Mateu',
    store: "Terminez la mise à jour dans le store, puis revenez.",
    failed: "La mise à jour n'a pas pu démarrer. Installez la dernière app Mateu depuis votre store.",
  },
  de: {
    update: 'Mateu aktualisieren',
    store: 'Schließen Sie das Update im Store ab und kommen Sie dann zurück.',
    failed: 'Das Update konnte nicht gestartet werden. Installieren Sie die neueste Mateu-App aus Ihrem Store.',
  },
  pt: {
    update: 'Atualizar o Mateu',
    store: 'Conclua a atualização na loja e volte.',
    failed: 'Não foi possível iniciar a atualização. Instale a app Mateu mais recente pela sua loja.',
  },
  it: {
    update: 'Aggiorna Mateu',
    store: "Completa l'aggiornamento nello store, poi torna qui.",
    failed: "Impossibile avviare l'aggiornamento. Installa l'ultima app Mateu dal tuo store.",
  },
};

/** "Update Mateu": opens the store (or release page) this installable came from (appUpdate.ts), and
 *  says plainly when it could not. */
export function UpdateAppButton({ style }: { style?: StyleProp<ViewStyle> }) {
  const t = TEXTS[hubLang()];
  const [state, setState] = useState<'idle' | 'busy' | 'store' | 'failed'>('idle');
  if (state === 'busy') return <ActivityIndicator size="large" />;
  return (
    <>
      <PrimaryButton
        label={t.update}
        icon="update"
        style={style}
        onPress={() => {
          setState('busy');
          void updateApp().then((outcome) => setState(outcome));
        }}
      />
      {state !== 'idle' && (
        <Text style={hubStyles.text} accessibilityLiveRegion="polite">
          {state === 'store' ? t.store : t.failed}
        </Text>
      )}
    </>
  );
}
