# TrendChart

`<TrendChart>` trace des valeurs sur des catégories régulièrement
espacées (douze mois glissants, des semaines…) : **jusqu'à 4 séries** en
lignes sur **un seul axe des valeurs**, la **droite de tendance** (moindres
carrés) de l'une d'elles, et une **zone d'alerte** ombrée depuis le bas du
graphique jusqu'à une borne. Le survol, le doigt ou les flèches du clavier
lisent toutes les séries d'une catégorie ; un bouton montre les mêmes
valeurs dans un **tableau**. Chaque série a sa couleur **et sa forme**
(rond, carré, triangle, losange).

C'est un composant d'affichage : les données arrivent par props, rien
n'est chargé ni gardé. Le dessin est un SVG fait à la main, sans
bibliothèque de graphiques.

L'utilitaire `linearTrend(values)` calcule la même droite pour
l'application, par exemple pour sa règle d'alerte (voir « Tendance »).

## Import

```jsx
import { TrendChart, linearTrend, locales } from "@cap-rel/smartcommon";
```

## Exemple

Le CA et la marge d'un client sur douze mois, la tendance de la marge, et
une alerte quand la marge passe sous 18 % du CA :

```jsx
const euros = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const compactEuros = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", notation: "compact" });

<TrendChart
    categories={months}                       // ["déc. 25", "janv. 26", ...]
    series={[
        { key: "turnover", label: "CA", values: turnover },
        { key: "margin", label: "Marge", values: margin },
    ]}
    trend="margin"
    // Un mois inconnu reste un trou dans la zone aussi
    alertZone={{ values: turnover.map((v) => (v == null ? null : v * 0.18)), label: "Marge sous 18 %" }}
    formatValue={(value) => euros.format(value)}
    formatTick={(value) => compactEuros.format(value)}
    locale="fr-FR"
    labels={{ ...locales.fr.TrendChart, chart: "CA et marge des 12 derniers mois" }}
/>

// La règle d'alerte de l'application, sur la même droite
const marginFalling = linearTrend(margin)?.change < -0.1;
```

## Données

- `categories` : un libellé par point, du plus ancien au plus récent. Le
  composant ne formate pas les dates : l'application donne les libellés
  (`Intl.DateTimeFormat(locale, { month: "short", year: "2-digit" })`).
  Sans libellé, un point est nommé par son rang (« 1 », « 2 »…).
- `series` : `{ key, label, values }`, une valeur par catégorie, dans le
  même ordre. Le nombre de points est le plus grand de `categories` et des
  `values`.
- Une valeur **manquante** (`null`, `undefined`, `NaN`, texte non
  numérique) est un **trou** : la ligne s'interrompt, elle ne tombe pas à
  zéro, et le trou **sort du calcul de la tendance**. Une valeur seule entre
  deux trous est marquée de la forme de sa série.
- Un trou est une valeur **inconnue**. Un mois **sans activité** (aucune
  commande) n'en est pas un : c'est un **0 réel**, que l'application envoie
  comme `0`. Le laisser à `null` le sortirait de la tendance, qui ne verrait
  pas la baisse.
- Les **chaînes numériques** sont lues comme des nombres
  (`"1234.50000000"`, la forme des montants de l'API Dolibarr).
- Aucune série n'a de valeur (liste vide, tout manquant) : le texte
  `labels.empty` remplace le graphique.

## Un seul axe

Toutes les séries partagent **un axe des valeurs**, qui part toujours de
**zéro** (ou descend sous zéro pour une valeur négative) : une marge qui
baisse se lit contre le même zéro que le CA. Il n'y a pas de second axe :
deux échelles sur un même dessin inventent des croisements qui n'existent
pas. Deux grandeurs d'unités différentes vont dans deux graphiques.

Les graduations sont rondes (1, 2 ou 5 fois une puissance de dix) et leur
nombre suit la hauteur. Des valeurs extrêmes (vers ±1e308), dont l'écart ne
tient pas dans un nombre, prennent pour graduations leurs deux bornes et
zéro ; il n'y a jamais plus de 50 graduations.

## Couleurs

Les séries prennent, **dans cet ordre**, les variables de thème
`--color-chart-1` à `--color-chart-4` : bleu, orange, vert d'eau, jaune
(`--color-dark-chart-*` en mode sombre, où le jaune est un or foncé). L'ordre
est fixe : c'est lui qui garde deux lignes voisines distinctes pour les
daltoniens (protanopie et deutéranopie vérifiées sur les fonds clair et
sombre de SmartCommon). Il n'y a **pas de cinquième couleur** : au-delà de 4
séries, les suivantes ne sont **ni tracées, ni dans la légende, ni dans
l'infobulle, ni dans le tableau** (avertissement dans la console). Plus de
séries : un autre graphique.

Chaque position a aussi sa **forme** : **rond**, **carré**, **triangle**,
**losange**, dans la couleur de la série, cerclée de la couleur du fond. Elle
est dessinée sur le dernier point de chaque série, sur le point lu (survol,
doigt, clavier), sur une valeur seule entre deux trous, et à côté du nom dans
la légende et l'infobulle.

- La couleur et la forme suivent la **position dans le tableau** `series`.
  Pour masquer une série sans changer celles des autres, la remplacer par
  `null`.
- L'application peut redéfinir les quatre variables dans son thème
  (clair et sombre), en gardant des couleurs distinctes pour les
  daltoniens.
- Sur fond blanc, l'orange, le vert d'eau et le jaune sont sous le
  contraste de 3:1 : les lignes sont aussi **nommées** (légende, nom en bout
  de ligne quand il tient) et **marquées de leur forme**, et le **tableau**
  donne toutes les valeurs. La couleur n'est jamais le seul moyen
  d'identifier une série, même quand le nom manque au bout d'une ligne (pas
  de valeur au dernier point, nom trop large).
- Les textes (graduations, noms, valeurs) gardent les couleurs de texte du
  thème, jamais celle d'une série.

## Tendance

`trend` donne la `key` de la série dont on trace la droite des moindres
carrés : en **tirets**, dans la couleur du texte secondaire (pas celle de
la série), sous les lignes de données. Elle couvre les points de la série,
du premier au dernier qui ont une valeur. La légende la nomme avec sa
variation (« Tendance Marge (-42 %) ») ; le survol et le tableau donnent
sa valeur à chaque point.

Pas de droite pour une série de moins de deux valeurs, ni pour une `key`
inconnue.

### `linearTrend(values)`

Même calcul, pour l'application :

```js
const trend = linearTrend([3540, 3600, null, 3670, 2050]);
// {
//     slope, intercept,      // valeur = intercept + slope × rang
//     values,                // la droite à chaque rang (null hors des valeurs)
//     firstIndex, lastIndex, // rangs de la première et de la dernière valeur
//     start, end,            // la droite à ces deux rangs
//     change,                // (end - start) / |start| : -0.12 = baisse de 12 %
// }
```

- L'abscisse est le **rang** de la valeur : les points sont supposés
  régulièrement espacés.
- Les valeurs manquantes sont **ignorées**, pas comptées comme des zéros.
- Moins de deux valeurs, autre chose qu'un tableau, ou des valeurs si
  grandes que le calcul déborde (vers 1e308) : `null`.
- `change` est `null` quand la droite part de zéro, ou d'une valeur
  **négligeable** devant les valeurs (moins d'un milliardième de la plus
  grande, en valeur absolue) : `0, 123.37, 246.74…` part de -1e-13 par
  arrondi, et une variation mesurée contre ce départ vaudrait 1e16 %.

## Zone d'alerte

`alertZone={{ values, label }}` ombre, dans la couleur d'état
**warning** en voile léger, la bande qui va du bas du graphique jusqu'à une
borne :

- `values` : une borne par point (un `null` laisse un trou dans la zone),
  ou **un seul nombre** pour une borne fixe ;
- `label` : remplace `labels.alertZone`.

La zone n'est jamais signalée par la couleur seule : la légende, le survol
et le tableau la nomment avec une icône d'avertissement. Une valeur dans
la zone se lit en comparant à la borne, que le survol et le tableau
donnent. En mode clair, le jaune de la quatrième série reste proche de la
couleur « warning » : sa forme (losange), son trait (2 px, contre 1 px pour
le bord de la zone), l'icône et le libellé de la zone portent la
différence. En mode sombre, la quatrième série est un or foncé, loin du bord
de la zone.

## Lire les valeurs

- **Souris** : un trait vertical suit le pointeur et s'aimante à la
  catégorie la plus proche ; une infobulle liste **toutes les séries** à ce
  point (la valeur d'abord, en gras, puis le nom), la tendance et la borne
  de la zone. Elle disparaît quand la souris sort.
- **Doigt** : toucher ou glisser horizontalement lit les valeurs ; un
  glissement vertical fait toujours défiler la page. La lecture reste
  affichée quand le doigt se lève.
- **Clavier** : le graphique prend le focus (Tab) et lit la dernière
  catégorie qui a une valeur ; flèches gauche et droite d'un point à
  l'autre, Début et Fin pour les extrémités, Échap pour cacher la lecture.
  Cet Échap ne ferme pas la `Modal` ou le `Panel` qui contient le graphique
  (il est marqué traité, `preventDefault`) ; sans lecture affichée, Échap
  revient à la fenêtre. Après Échap, une flèche reprend la lecture à la
  dernière catégorie qui a une valeur.
- **Lecteur d'écran** : le graphique est un groupe nommé par
  `labels.chart`, et décrit (`aria-describedby`), sans rien toucher, par un
  **résumé** puis l'aide `labels.keyboardHint` (flèches, Début et Fin, Échap,
  et le bouton du tableau). Le résumé donne, pour chaque série, sa dernière
  valeur et sa catégorie (`labels.lastValue`), puis la variation de la
  tendance quand elle existe (`labels.trendChange`) : « CA, dernière valeur :
  12 800 € (nov. 26). Marge, dernière valeur : 2 050 € (nov. 26). Tendance
  Marge : -42 % du début à la fin. » Pendant la lecture au clavier, la même
  lecture que l'infobulle est dite en une phrase (zone `aria-live`) ; une
  valeur manquante y est dite par `labels.missing` (« aucune valeur »), pas
  par un tiret. Le dessin lui-même est masqué aux lecteurs d'écran : le
  tableau en est l'équivalent.

## Tableau

Le bouton sous le graphique (`labels.showTable` / `labels.hideTable`)
montre ou cache le tableau de **toutes les valeurs** : une ligne par
catégorie, une colonne par série dessinée (4 au plus), puis la tendance et
la borne de la zone. Une valeur manquante y est marquée « – », et dite
`labels.missing` aux lecteurs d'écran. Le bouton est écrit dans la couleur
du texte (`text-strong-text`), lisible à sa taille en clair comme en sombre ;
il ne pointe vers le tableau (`aria-controls`) que quand celui-ci est
affiché. Sur un téléphone, le tableau défile horizontalement s'il est plus
large que l'écran.

## Largeur et hauteur

Le graphique prend **toute la largeur de son parent** et se redessine
quand elle change (ResizeObserver) : les textes gardent la taille de
`text-app-xs` sur un téléphone comme sur un ordinateur, au lieu d'être
réduits avec le dessin. La largeur est mesurée avant le premier affichage,
et la zone mesurée peut rétrécir (`min-w-0`) dans une grille ou une
rangée flex.

- `height` (240 par défaut, **120 au moins** : en dessous, une valeur plus
  petite est portée à 120) est la hauteur du **dessin, libellés des
  catégories compris** ; la légende et le bouton du tableau s'ajoutent
  au-dessus et au-dessous.
- Quand les libellés des catégories ne tiennent pas tous, un sur *n* est
  écrit, *n* aussi grand qu'il le faut (un sur deux, trois, huit…), en
  partant du **dernier**, toujours écrit.
- Les lignes qui atteignent la dernière catégorie sont **nommées à leur
  bout**, la tendance comprise, quand il y a au moins deux lignes. Deux noms
  qui se toucheraient sont écartés et reliés à leur ligne par un trait. Un
  nom plus large que 30 % du graphique reste à la légende (sur un
  téléphone, souvent celui de la tendance).
- La marge de gauche prend la largeur de la plus longue graduation.
  `formatTick` les raccourcit (« 15 k€ » au lieu de « 15 000,00 € ») et
  rend cette place aux lignes, ce qui compte sur un téléphone ; sans lui,
  elles sont écrites par `formatValue`. Un formateur qui renvoie `null` ou
  `undefined`, ou qui lève une erreur, laisse le nombre brut.

## Props

| Prop | Défaut | Rôle |
|------|--------|------|
| `categories` | `[]` | libellés des points, du plus ancien au plus récent |
| `series` | `[]` | `{ key, label, values }`, 4 au plus |
| `trend` | `null` | `key` de la série dont on trace la tendance |
| `alertZone` | `null` | `{ values, label }`, borne haute par point ou fixe |
| `formatValue` | `Intl.NumberFormat(locale)` | `(valeur) => texte` : infobulle, tableau, résumé, graduations sans `formatTick` |
| `formatTick` | `formatValue` | `(valeur) => texte` des graduations, court de préférence |
| `locale` | `"default"` | format des nombres par défaut et de la variation de la tendance (Intl) |
| `height` | `240` | hauteur du dessin en pixels (120 au moins), libellés des catégories compris |
| `id` | généré | id de la racine, préfixe des ids du tableau et de l'aide |

Les attributs `data-*` et `aria-*` posés sur `<TrendChart>` vont à sa
racine (`data-testid`…).

## i18n

| Clé | Défaut |
|-----|--------|
| `chart` | `Chart` (nom accessible du graphique ; à remplacer par ce qu'il montre) |
| `keyboardHint` | `Left and right arrows: read the values point by point. Home and End: first and last point. Escape: hide the reading. The button under the chart shows every value in a table.` |
| `lastValue` | `(series, value, category) =>` phrase du résumé pour une série : `Margin, last value: €2,050 (Nov 26).` ; `category` est `null` pour une série sans aucune valeur (`Margin: no value.`) |
| `trendChange` | `(trend, change) => \`${trend}: ${change} from its start to its end.\`` (phrase du résumé sur la tendance) |
| `missing` | `no value` (valeur manquante, dite à la place du tiret) |
| `trendOf` | `(series) => \`${series} trend\`` (nom de la tendance d'une série) |
| `alertZone` | `Alert zone` |
| `category` | `Period` (en-tête de la colonne des catégories du tableau) |
| `showTable` | `Show the values` |
| `hideTable` | `Hide the values` |
| `empty` | `No data to display` |

Traductions : `locales.<lang>.TrendChart` (fr, de, es, it, pl, nl, pt),
ou une fois pour toute l'application par le thème de `<Provider>`
(`docs/provider.md`, « Libellés de toute l'application »).

Une clé de `labels` à `undefined` ne remplace pas le libellé par défaut :
`labels={{ chart: undefined }}` laisse au graphique un nom accessible
(« Chart »). Si les libellés viennent du thème de `<Provider>`, cette clé
retombe sur l'anglais, pas sur la traduction du thème : la fusion des
`labels` du thème et des props (`useVariantMerger`) garde la clé
`undefined`. `lastValue` et `trendChange` sont des fonctions ; une autre
valeur est remplacée par la phrase anglaise par défaut.

## Slots de styling

| Slot | Cible |
|------|-------|
| `containerProps` | racine (`data-component="TrendChart"`) |
| `legendProps` | légende (`<ul>`) |
| `chartProps` | zone du graphique, qui prend le focus |
| `svgProps` | dessin (`<svg>`) |
| `tooltipProps` | infobulle (`data-tooltip`) |
| `TableButton` | props du `Button` qui montre le tableau |
| `tableProps` | `<table>` |
| `emptyProps` | texte affiché sans données (`data-empty`) |
