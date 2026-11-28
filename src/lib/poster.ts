// Affiche A4 à poser au mur (entrée de la salle, bar, photobooth) : le QR code des invités en
// grand, lisible à 1 m ou 1,5 m, avec le mode d'emploi des cartes de table en plus grand.
// Comme les cartes, chaque nature d'événement aura son modèle : le haut de l'affiche (décor, type
// d'album, nom, accroche) raconte la fête ; le bas (mode d'emploi, pied) est commun. Seul le
// mariage est dessiné pour l'instant.
//
// Papier blanc, aucun aplat : une imprimante de maison s'en sort sans vider sa cartouche. Deux
// encres, sapin et or, comme le dos des cartes : l'affiche reste lisible en noir et blanc. Le
// cadre est à 12 mm des bords, tout le reste à 18 mm au moins : la marge non imprimable d'une
// imprimante de bureau (3 à 5 mm) ne mord sur rien.
import { kindKey, kindOf, type Kind } from "@/lib/kinds";
import {
  OR,
  OR_FONCE,
  SAPIN,
  accroche,
  alliances,
  baton,
  couper,
  enregistrerPdf,
  equilibrer,
  filet,
  italique,
  libelle,
  logo,
  nomDroit,
  nouvelleCarte,
  petitQr,
  plaque,
  texteEspace,
  type Carte,
} from "@/lib/card-kit";
import { ETAPES as ETAPES_CARTE, REASSURANCE, SITE_PHOTOGRAPHE, SLOGAN } from "@/lib/table-card";

// A4 (210 × 297 mm) à 300 points par pouce, comme les cartes : mêmes corps de texte pour la même
// taille imprimée, et des modules de QR code tracés sur des pixels entiers.
const LARGEUR = 2480;
const HAUTEUR = 3508;
const CENTRE = LARGEUR / 2;

// Le cadre : filet extérieur à 12 mm (142 px) des bords, filet intérieur 3 mm plus loin.
const CADRE = 142;
const CADRE_INTERIEUR = 178;

// La plaque du QR code : 137 mm de côté. Le code lui-même vise 112 mm (1 320 px) au moins : à
// cette taille il se lit de 1 à 1,5 m. Avec l'adresse des invités (41 modules), chaque module
// fait 33 px (2,8 mm), le code 114,6 mm, et il reste 4 modules de blanc tout autour.
const COTE = 1620;
const CODE = 1320;
const HAUT_PLAQUE = 910;
const BAS_PLAQUE = HAUT_PLAQUE + COTE;

type Dessin = (c: Carte, titre: string, etiquette: string, url: string) => void;

// Mariage, comme la carte de table : les deux alliances entrelacées en tête, tenues par deux
// filets d'or, le type d'album, les prénoms en grand, puis l'accroche et la plaque cerclée d'or.
const mariage: Dessin = (c, titre, etiquette, url) => {
  const yEmbleme = 300;
  // Les alliances de la carte de table, à l'échelle 0,8 : un emblème, pas une illustration.
  alliances(c, {
    a: [CENTRE - 48, yEmbleme],
    b: [CENTRE + 48, yEmbleme],
    exterieur: 80,
    interieur: 67,
    traitInterieur: 3,
    ruban: 32,
    devantA: [CENTRE, yEmbleme - 56],
    devantB: [CENTRE, yEmbleme + 56],
    cote: 72,
  });
  filet(c, CENTRE - 640, yEmbleme, CENTRE - 170, yEmbleme, 3);
  filet(c, CENTRE + 170, yEmbleme, CENTRE + 640, yEmbleme, 3);
  plaque(c, url, HAUT_PLAQUE, {
    gauche: CENTRE - COTE / 2,
    cote: COTE,
    code: CODE,
    contour: { couleur: OR, epaisseur: 5 },
  });

  libelle(c, etiquette, { x: CENTRE, y: 490, corps: 44, espacement: 14 });
  // Prénoms sur une ligne jusqu'à 128 px (11 mm de haut), puis deux lignes équilibrées.
  nomDroit(c, titre, {
    x: CENTRE,
    alignement: "center",
    largeur: 1760,
    zone: [520, 750],
    corpsMax: 216,
    corpsMaxDeuxLignes: 104,
    corpsMinUneLigne: 128,
  });
  accroche(c, "Scannez, immortalisez", { x: CENTRE, y: 852, corps: 104 });
};

// Les autres natures d'événement viendront ici, sur le modèle des cartes de table.
const DESSINS: Partial<Record<Kind, Dessin>> = { mariage };

// L'administration ne propose l'affiche que pour les natures qui ont leur modèle.
export const posterAvailable = (kind: string) => kindKey(kind) in DESSINS;

// ---------------------------------------------------------------------------------------------
// Parties communes
// ---------------------------------------------------------------------------------------------

// Les étapes du dos des cartes ; la première parle du code « ci-dessus », il n'y a pas de recto.
const ETAPES = ["Ouvrez l’appareil photo de votre téléphone, visez ce code.", ETAPES_CARTE[1], ETAPES_CARTE[2]];

// Double filet d'or ; le filet intérieur a les coins creusés en quart de cercle, comme un carton
// d'invitation, avec un point d'or dans chaque creux.
function cadre(c: Carte) {
  const { ctx } = c;
  ctx.strokeStyle = OR;
  ctx.lineJoin = "miter";
  ctx.lineWidth = 4;
  ctx.strokeRect(CADRE, CADRE, LARGEUR - 2 * CADRE, HAUTEUR - 2 * CADRE);

  const g = CADRE_INTERIEUR;
  const d = LARGEUR - CADRE_INTERIEUR;
  const h = CADRE_INTERIEUR;
  const b = HAUTEUR - CADRE_INTERIEUR;
  const r = 44;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(g + r, b);
  ctx.arc(g, b, r, 0, -Math.PI / 2, true);
  ctx.lineTo(g, h + r);
  ctx.arc(g, h, r, Math.PI / 2, 0, true);
  ctx.lineTo(d - r, h);
  ctx.arc(d, h, r, Math.PI, Math.PI / 2, true);
  ctx.lineTo(d, b - r);
  ctx.arc(d, b, r, -Math.PI / 2, Math.PI, true);
  ctx.closePath();
  ctx.stroke();
  ctx.fillStyle = OR;
  for (const [x, y] of [
    [g, h],
    [d, h],
    [g, b],
    [d, b],
  ]) {
    ctx.beginPath();
    ctx.arc(x, y, 9, 0, 2 * Math.PI);
    ctx.fill();
  }
}

// Le mode d'emploi en trois colonnes, reliées par un filet d'or : 1 → 2 → 3 se lit d'un coup
// d'œil, avant le moindre mot. Texte en 42 px (10 pt), celui des cartes est en 40 px.
const ESPACE_COLONNES = 680;
const LARGEUR_COLONNE = 600;

function modeEmploi(c: Carte, yAnneaux: number) {
  const { ctx } = c;
  const rayon = 36;
  const centres = [CENTRE - ESPACE_COLONNES, CENTRE, CENTRE + ESPACE_COLONNES];
  for (let i = 0; i < 2; i++) {
    filet(c, centres[i] + rayon + 28, yAnneaux, centres[i + 1] - rayon - 28, yAnneaux, 2.5);
  }
  ctx.strokeStyle = OR;
  ctx.lineWidth = 3.5;
  for (const x of centres) {
    ctx.beginPath();
    ctx.arc(x, yAnneaux, rayon, 0, 2 * Math.PI);
    ctx.stroke();
  }

  ETAPES.forEach((texte, rang) => {
    const x = centres[rang];
    ctx.fillStyle = SAPIN;
    ctx.textAlign = "center";
    ctx.font = baton(c, 38, 600);
    ctx.fillText(String(rang + 1), x, yAnneaux + 14);
    // Lignes équilibrées : deux si le texte y tient, sinon trois.
    ctx.font = baton(c, 42);
    const largeurs = (n: number) => Array.from({ length: n }, () => LARGEUR_COLONNE);
    const lignes =
      equilibrer(ctx, texte, largeurs(2)) ??
      equilibrer(ctx, texte, largeurs(3)) ??
      couper(ctx, texte, () => LARGEUR_COLONNE);
    lignes.forEach((ligne, n) => ctx.fillText(ligne, x, yAnneaux + 112 + n * 56));
  });
}

// « Rien à installer… » juste sous les étapes, là où naît le doute.
function reassurance(c: Carte) {
  const { ctx } = c;
  ctx.font = baton(c, 40, 600);
  ctx.fillStyle = OR_FONCE;
  ctx.textAlign = "center";
  ctx.fillText(REASSURANCE, CENTRE, 2966);
}

// Le pied, en deux côtés. À gauche, comme au dos des cartes, le petit QR code du site du
// photographe (RG-134 : ni plaque ni cartouche, 19,6 mm) et sa légende. À droite, le slogan signé
// OuiSnap : le logo est à l'autre bout de la bande, pour que le petit code ne passe pas pour un
// second album. Le bloc du petit code (236 px) est à 56 px du filet intérieur et à 66 px de la
// ligne du dessus : ses 5 modules de blanc (40 px) restent vides.
const HAUT_PIED = 3040;
const GAUCHE_PIED = 300;
const DROITE_PIED = 2180;

function pied(c: Carte) {
  const { ctx } = c;
  petitQr(c, SITE_PHOTOGRAPHE, GAUCHE_PIED, HAUT_PIED, 236);
  ctx.font = baton(c, 30);
  ctx.fillStyle = SAPIN;
  ctx.textAlign = "left";
  ctx.fillText("Le photographe de votre événement", GAUCHE_PIED + 292, HAUT_PIED + 106);
  ctx.font = baton(c, 30, 600);
  ctx.fillStyle = OR_FONCE;
  texteEspace(ctx, "pourunouieternel.fr", GAUCHE_PIED + 292, HAUT_PIED + 160, 1, "left");

  // Slogan et logo centrés l'un sur l'autre, calés sur le bord droit de la bande.
  const slogan = SLOGAN.join(" ");
  const corps = 72;
  ctx.font = italique(c, corps);
  const axe = DROITE_PIED - ctx.measureText(slogan).width / 2;
  accroche(c, slogan, { x: axe, y: HAUT_PIED + 106, corps });
  logo(c, axe, HAUT_PIED + 196, 64);
}

export async function drawPoster(titre: string, kind: string, url: string) {
  const dessin = DESSINS[kindKey(kind)];
  if (!dessin) throw new Error(`Pas encore d’affiche pour ce type d’événement : ${kind}`);
  const c = await nouvelleCarte(LARGEUR, HAUTEUR);
  cadre(c);
  // Apostrophe typographique : la droite jure en capitales espacées.
  dessin(c, titre, kindOf(kind).album.toUpperCase().replace("'", "’"), url);
  modeEmploi(c, BAS_PLAQUE + 110);
  reassurance(c);
  pied(c);
  return c.canvas;
}

export async function downloadPosterPdf({
  title,
  kind,
  url,
  code,
}: {
  title: string;
  kind: string;
  url: string;
  code: string;
}) {
  const affiche = await drawPoster(title, kind, url);
  // Une seule page, pleine feuille, sans trait de coupe.
  await enregistrerPdf(affiche, `ouisnap-affiche-${code}.pdf`, {
    largeur: 210,
    hauteur: 297,
    places: [[0, 0]],
    coupes: [],
  });
}
