import AsyncStorage from '@react-native-async-storage/async-storage';

/*
 * Les commandes du studio : les mêmes que la télécommande web du Raspberry
 * (dépôt pi-studio, pi/web/app.py). Rien ne marche hors du Wi-Fi du studio,
 * sauf si l'iPhone est relié par Tailscale.
 */

const CLE_ADRESSE = 'adresse-du-studio';
const PORT = 8080;
// Essayées dans cet ordre : le nom sur le Wi-Fi, son adresse fixe, son nom Tailscale.
const ADRESSES = ['pi-studio.local', '192.168.0.50', 'pi-studio'];
const DELAI_MS = 4000;

export type Ecran = 'vitrine' | 'seance' | 'iris';

export type Etat = {
  /** L'écran affiché par la télé (peut aussi être « album », « compagnon »…). */
  mode: string;
  nomEcran: string;
  seance: { nom: string; photos: number } | null;
  microCoupe: boolean;
};

export const DOCUMENTS = [
  { code: 'identite', libelle: "Carte d'identité" },
  { code: 'passeport', libelle: 'Passeport' },
  { code: 'permis', libelle: 'Permis' },
  { code: 'sejour', libelle: 'Titre de séjour' },
  { code: 'vitale', libelle: 'Carte Vitale' },
  { code: 'visa', libelle: 'Visa' },
  { code: 'officielle', libelle: 'Autre' },
];

// La dernière adresse qui a répondu : les ordres partent directement là.
let base: string | null = null;

export async function lireAdresseStudio(): Promise<string> {
  return (await AsyncStorage.getItem(CLE_ADRESSE)) ?? ADRESSES[0];
}

export async function enregistrerAdresseStudio(adresse: string): Promise<void> {
  await AsyncStorage.setItem(CLE_ADRESSE, adresse.trim());
  base = null;
}

async function appel(racine: string, chemin: string, corps?: object): Promise<any> {
  const controle = new AbortController();
  const delai = setTimeout(() => controle.abort(), DELAI_MS);
  try {
    const reponse = await fetch(racine + chemin, {
      signal: controle.signal,
      ...(corps ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) } : {}),
    });
    const lu = await reponse.json();
    if (!reponse.ok) throw new Error(lu?.erreur ?? `erreur ${reponse.status}`);
    return lu;
  } finally {
    clearTimeout(delai);
  }
}

/** Cherche le Raspberry ; échoue si aucune adresse ne répond. */
async function trouver(): Promise<string> {
  const choisie = await lireAdresseStudio();
  const essais = [...new Set([choisie, ...ADRESSES])].map(async (adresse) => {
    const racine = `http://${adresse}:${PORT}`;
    await appel(racine, '/api/tele');
    return racine;
  });
  // La première qui répond l'emporte.
  return new Promise((resoudre, rejeter) => {
    let echecs = 0;
    for (const essai of essais) {
      essai.then(resoudre, (e) => {
        if (++echecs === essais.length) rejeter(e);
      });
    }
  });
}

async function demander(chemin: string, corps?: object): Promise<any> {
  base ??= await trouver();
  try {
    return await appel(base, chemin, corps);
  } catch (e) {
    base = null; // on recherchera le Raspberry au prochain ordre
    throw e;
  }
}

export async function lireEtat(): Promise<Etat> {
  const [tele, seance, ecoute] = await Promise.all([
    demander('/api/tele'),
    demander('/api/seance'),
    demander('/api/compagnon/ecouter'),
  ]);
  return {
    mode: tele.mode,
    nomEcran: tele.modes?.[tele.mode] ?? tele.mode,
    seance: seance.en_cours ?? null,
    microCoupe: !!ecoute.muet,
  };
}

export const afficher = (mode: Ecran) => demander('/api/tele', { mode });

export const ouvrirIdentite = (nom: string, motif: string, precision: string) =>
  demander('/api/seance', { action: 'ouvrir', type: 'identite', nom, motif, precision: precision || null });

export const fermerSeance = () => demander('/api/seance', { action: 'fermer' });

export const parlerA = (qui: 'lueur' | 'diaph') => demander('/api/compagnon/ecouter', { qui });

/** Manette : passer d'une photo à l'autre sur la télé, pendant la séance. */
export const manette = (geste: 'avant' | 'apres' | 'direct') => demander('/api/manette', { geste });
