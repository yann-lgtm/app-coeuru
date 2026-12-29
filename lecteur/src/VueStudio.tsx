import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useState } from 'react';
import { Alert, AppState, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import {
  DOCUMENTS,
  Ecran,
  Etat,
  afficher,
  enregistrerAdresseStudio,
  fermerSeance,
  lireAdresseStudio,
  lireEtat,
  manette,
  ouvrirIdentite,
  parlerA,
} from './studio';

const ACCENT = '#E8B04B';
const RAFRAICHIR_MS = 5000;
const ECOUTE_MS = 12000;

type NomIcone = keyof typeof Ionicons.glyphMap;

const ECRANS: { mode: Ecran; libelle: string; icone: NomIcone }[] = [
  { mode: 'vitrine', libelle: 'Vitrine', icone: 'storefront' },
  { mode: 'seance', libelle: 'Séance photo', icone: 'camera' },
  { mode: 'iris', libelle: 'Iris', icone: 'eye' },
];

/** Onglet Compagnon : la télécommande du studio. */
export default function VueStudio() {
  // undefined : pas encore de réponse ; null : studio injoignable.
  const [etat, setEtat] = useState<Etat | null | undefined>(undefined);
  const [message, setMessage] = useState<string | null>(null);
  const [identite, setIdentite] = useState(false);
  const [nom, setNom] = useState('');
  const [motif, setMotif] = useState(DOCUMENTS[0].code);
  const [precision, setPrecision] = useState('');

  const actualiser = useCallback(async () => {
    try {
      setEtat(await lireEtat());
    } catch {
      setEtat(null);
    }
  }, []);

  useEffect(() => {
    actualiser();
    const tic = setInterval(() => {
      if (AppState.currentState === 'active') actualiser();
    }, RAFRAICHIR_MS);
    return () => clearInterval(tic);
  }, [actualiser]);

  useEffect(() => {
    if (!message) return;
    const attente = setTimeout(() => setMessage(null), ECOUTE_MS);
    return () => clearTimeout(attente);
  }, [message]);

  /** Envoie un ordre au studio et dit ce qui s'est passé. */
  const ordonner = async (ordre: () => Promise<unknown>, reussite?: string): Promise<boolean> => {
    try {
      await ordre();
      setMessage(reussite ?? null);
      await actualiser();
      return true;
    } catch (e) {
      const raison = e instanceof Error && e.name !== 'AbortError' ? e.message : 'Le studio ne répond pas.';
      Alert.alert('Ordre non passé', raison);
      actualiser();
      return false;
    }
  };

  // Sans relecture de l'état : les appuis doivent s'enchaîner vite.
  const piloter = (geste: 'avant' | 'apres' | 'direct') => {
    manette(geste).catch(() => setMessage('Le studio ne répond pas.'));
  };

  const changerAdresse = async () => {
    Alert.prompt(
      'Adresse du studio',
      'Le Raspberry : pi-studio.local ou 192.168.0.50 au studio.',
      async (saisie) => {
        if (!saisie?.trim()) return;
        await enregistrerAdresseStudio(saisie);
        setEtat(undefined);
        actualiser();
      },
      'plain-text',
      await lireAdresseStudio(),
    );
  };

  const ouvrir = async () => {
    const ok = await ordonner(() => ouvrirIdentite(nom.trim(), motif, precision.trim()), 'Séance d’identité ouverte.');
    if (!ok) return;
    setIdentite(false);
    setNom('');
    setPrecision('');
    setMotif(DOCUMENTS[0].code);
  };

  const terminer = () => {
    if (!etat?.seance) return;
    Alert.alert('Fermer la séance ?', etat.seance.nom, [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Fermer la séance', style: 'destructive', onPress: () => ordonner(fermerSeance, 'Séance fermée.') },
    ]);
  };

  const injoignable = etat === null;

  return (
    <ScrollView contentContainerStyle={styles.page}>
      <Pressable onLongPress={changerAdresse} onPress={actualiser}>
        <Text style={[styles.etat, injoignable && styles.etatAlerte]}>
          {etat === undefined
            ? 'Recherche du studio…'
            : etat === null
              ? 'Studio injoignable. Es-tu sur le Wi-Fi COEURU-EVENT ? Touche ici pour réessayer.'
              : `Sur la télé : ${etat.nomEcran}`}
        </Text>
      </Pressable>
      {message && <Text style={styles.message}>{message}</Text>}

      <Text style={styles.rubrique}>La télé</Text>
      {ECRANS.map((e) => (
        <Bouton
          key={e.mode}
          icone={e.icone}
          libelle={e.libelle}
          detail={etat?.mode === e.mode ? 'Sur la télé' : undefined}
          actif={etat?.mode === e.mode}
          inactif={!etat}
          onPress={() => ordonner(() => afficher(e.mode))}
        />
      ))}

      {etat?.mode === 'seance' && (
        <>
          <Text style={styles.rubrique}>Manette</Text>
          <View style={styles.paire}>
            <View style={styles.moitie}>
              <Bouton icone="chevron-back" libelle="Précédente" onPress={() => piloter('avant')} />
            </View>
            <View style={styles.moitie}>
              <Bouton icone="chevron-forward" libelle="Suivante" onPress={() => piloter('apres')} />
            </View>
          </View>
          <Bouton icone="radio" libelle="Revenir au direct" onPress={() => piloter('direct')} />
        </>
      )}

      <Text style={styles.rubrique}>Séance</Text>
      <Bouton icone="id-card" libelle="Photo d’identité" inactif={!etat} onPress={() => setIdentite(true)} />
      <Bouton
        icone="stop-circle"
        libelle="Fin de séance"
        detail={
          etat?.seance
            ? `${etat.seance.nom} · ${etat.seance.photos} photo${etat.seance.photos > 1 ? 's' : ''}`
            : 'Aucune séance en cours'
        }
        inactif={!etat?.seance}
        onPress={terminer}
      />

      <Text style={styles.rubrique}>Parler</Text>
      {etat?.microCoupe && <Text style={styles.etatAlerte}>Le micro du studio est coupé (bouton « Muet »).</Text>}
      <View style={styles.paire}>
        {(
          [
            { qui: 'lueur', libelle: 'Lueur' },
            { qui: 'diaph', libelle: 'Morris' },
          ] as const
        ).map((c) => (
          <View key={c.qui} style={styles.moitie}>
            <Bouton
              icone="mic"
              libelle={c.libelle}
              inactif={!etat || etat.microCoupe}
              onPress={() => ordonner(() => parlerA(c.qui), `${c.libelle} t’écoute : parle au micro du studio.`)}
            />
          </View>
        ))}
      </View>

      <Modal visible={identite} animationType="slide" onRequestClose={() => setIdentite(false)}>
        <SafeAreaProvider>
          <SafeAreaView style={styles.fenetre} edges={['top', 'bottom']}>
            <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
              <Text style={styles.titre}>Photo d’identité</Text>
              <Text style={styles.aide}>
                {etat?.seance
                  ? `La séance en cours « ${etat.seance.nom} » sera fermée d’abord.`
                  : 'Les photos du Z9 iront dans « Photos identité » sur l’iMac.'}
              </Text>

              <Text style={styles.rubrique}>Nom du client</Text>
              <TextInput
                style={styles.saisie}
                value={nom}
                onChangeText={setNom}
                placeholder="Facultatif"
                placeholderTextColor="#6E6E77"
                autoCapitalize="words"
                autoCorrect={false}
              />

              <Text style={styles.rubrique}>Document</Text>
              <View style={styles.choix}>
                {DOCUMENTS.map((d) => (
                  <Pressable
                    key={d.code}
                    onPress={() => setMotif(d.code)}
                    accessibilityState={{ selected: motif === d.code }}
                    style={[styles.puce, motif === d.code && styles.puceActive]}
                  >
                    <Text style={[styles.puceTexte, motif === d.code && styles.puceTexteActif]}>{d.libelle}</Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.rubrique}>Précision (pays d’un visa…)</Text>
              <TextInput
                style={styles.saisie}
                value={precision}
                onChangeText={setPrecision}
                placeholder="Facultatif"
                placeholderTextColor="#6E6E77"
              />

              <Pressable onPress={ouvrir} style={({ pressed }) => [styles.valider, pressed && styles.appuye]}>
                <Text style={styles.validerTexte}>Ouvrir la séance</Text>
              </Pressable>
              <Pressable onPress={() => setIdentite(false)} style={styles.annuler}>
                <Text style={styles.annulerTexte}>Annuler</Text>
              </Pressable>
            </ScrollView>
          </SafeAreaView>
        </SafeAreaProvider>
      </Modal>
    </ScrollView>
  );
}

function Bouton({
  icone,
  libelle,
  detail,
  actif,
  inactif,
  onPress,
}: {
  icone: NomIcone;
  libelle: string;
  detail?: string;
  actif?: boolean;
  inactif?: boolean;
  onPress: () => void;
}) {
  const couleur = actif ? '#0B0B0D' : ACCENT;
  return (
    <Pressable
      onPress={onPress}
      disabled={inactif}
      accessibilityState={{ selected: actif, disabled: inactif }}
      style={({ pressed }) => [styles.bouton, actif && styles.boutonActif, inactif && styles.inactif, pressed && styles.appuye]}
    >
      <Ionicons name={icone} size={28} color={couleur} />
      <View style={styles.boutonTextes}>
        <Text style={[styles.boutonTexte, actif && styles.texteSombre]}>{libelle}</Text>
        {detail && <Text style={[styles.boutonDetail, actif && styles.texteSombre]}>{detail}</Text>}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: 16, paddingBottom: 32 },
  etat: { color: '#C8C8CE', fontSize: 17, lineHeight: 24, paddingHorizontal: 4, paddingVertical: 4 },
  etatAlerte: { color: '#FF9A7A', fontSize: 17, lineHeight: 24, paddingHorizontal: 4 },
  message: { color: ACCENT, fontSize: 17, paddingHorizontal: 4, paddingTop: 6 },
  rubrique: {
    color: ACCENT,
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    paddingHorizontal: 4,
    paddingTop: 20,
    paddingBottom: 10,
  },
  bouton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    minHeight: 72,
    paddingHorizontal: 20,
    paddingVertical: 12,
    marginBottom: 10,
    borderRadius: 18,
    backgroundColor: '#1F1F24',
  },
  boutonActif: { backgroundColor: ACCENT },
  boutonTextes: { flex: 1 },
  boutonTexte: { color: '#F2F2F5', fontSize: 20, fontWeight: '600' },
  boutonDetail: { color: '#8A8A93', fontSize: 14, marginTop: 2 },
  texteSombre: { color: '#0B0B0D' },
  inactif: { opacity: 0.4 },
  appuye: { opacity: 0.55 },
  paire: { flexDirection: 'row', gap: 10 },
  moitie: { flex: 1 },
  fenetre: { flex: 1, backgroundColor: '#0B0B0D' },
  titre: { color: '#FFF', fontSize: 30, fontWeight: '700', paddingTop: 12, paddingHorizontal: 4 },
  aide: { color: '#9A9AA3', fontSize: 16, lineHeight: 23, paddingHorizontal: 4, paddingTop: 8 },
  saisie: { color: '#FFF', backgroundColor: '#1F1F24', borderRadius: 14, fontSize: 18, padding: 16 },
  choix: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  puce: { height: 42, paddingHorizontal: 16, borderRadius: 21, backgroundColor: '#1F1F24', justifyContent: 'center' },
  puceActive: { backgroundColor: ACCENT },
  puceTexte: { color: '#E6E6EA', fontSize: 16, fontWeight: '600' },
  puceTexteActif: { color: '#0B0B0D' },
  valider: { marginTop: 28, backgroundColor: ACCENT, borderRadius: 16, paddingVertical: 18, alignItems: 'center' },
  validerTexte: { color: '#0B0B0D', fontSize: 19, fontWeight: '700' },
  annuler: { paddingVertical: 18, alignItems: 'center' },
  annulerTexte: { color: '#9A9AA3', fontSize: 17 },
});
