# DataTable

`<DataTable>` est un tableau de données configuré par colonnes, avec
**layout responsive automatique** (table sur tablette et desktop, cards
sur smartphone, d'après le viewport de session), tri, pagination,
recherche, filtres par colonne typés et sélection
multi-rows. Conçu pour les listes "à la WordPress admin" (interventions,
factures, contacts, ...), pas pour les data-grids type Excel.

> **Pourquoi pas React Table / TanStack Table ?** React Table est
> headless (logique uniquement, à câbler à sa propre UI) et orienté
> data-grids riches (virtual scroll, grouping, aggregation, pivot,
> column resize). Smartcommon livre du prêt-à-brancher Tailwind, sans
> les features pivot/grouping. Importer React Table puis re-faire l'UI
> reviendrait à payer ~14 KB gzip de dep pour ne rien gagner. Le code
> maison (~590 lignes, `lodash.orderBy` + `useState`/`useMemo`) tient
> dans les besoins des PWA cap-rel.

## Import

```jsx
import { DataTable } from "@cap-rel/smartcommon";
```

## Exemple minimal

```jsx
const columns = [
    { key: "id",       label: "#",   width: "60px", align: "right" },
    { key: "name",     label: "Nom",      sortable: true },
    { key: "email",    label: "Email" },
    {
        key: "status",
        label: "Statut",
        render: (row) => (
            <Tag color={row.status === "active" ? "success" : "neutral"}>
                {row.status}
            </Tag>
        ),
    },
];

const data = [
    { id: 1, name: "Alice", email: "alice@example.com", status: "active" },
    { id: 2, name: "Bob",   email: "bob@example.com",   status: "inactive" },
];

<DataTable
    columns={columns}
    data={data}
    sortable
    searchable
    selectable
    onRowClick={(row) => navigate(`/users/${row.id}`)}
    onSelectionChange={(keys) => console.log("selected:", keys)}
/>
```

## Définition de colonnes

```js
{
    key: "name",            // accède à row[key]
    label: "Nom",           // header (node, peut être JSX)
    render: (row, ctx) =>   // facultatif : renvoie un node pour la cellule
        <strong>{row.name}</strong>,
    sortable: true,         // active le tri sur la colonne
    width: "200px",         // taille fixe (CSS)
    align: "left",          // "left" (défaut) | "center" | "right"
    headerClassName: "...", // classes additionnelles header
    cellClassName: "...",   // classes additionnelles cellules
}
```

Les clés `type`, `filterValue`, `sortValue`, `filterable`, `options`,
`precision`, `zeroIsEmpty`, `naturalSort` et `filterLabel` servent aux
filtres par colonne et au tri typé : voir "Filtres par colonne".

Important : la recherche full-text se base sur `row[col.key]` brut
stringifié, **pas** sur ce que renvoie `render`. Si un `render` produit
"En cours" depuis un `row.status_id=2`, taper "en cours" dans la
recherche ne match pas. Solution : stocker la version textuelle dans
les données.

## Layout responsive (`mode`)

Trois valeurs :

- `"auto"` (défaut) : suit le viewport de session lu dans
  `<ViewportProvider>` (cf [viewport.md](viewport.md)) : les cards sur
  smartphone (`isMobile`), la table sur tablette et desktop. Le mode est
  figé pour la session : redimensionner la fenêtre ne bascule pas.
- `"table"` : force la table à tous les viewports.
- `"cards"` : force les cards à tous les viewports.

Sans `<ViewportProvider>` monté, `"auto"` garde l'ancien comportement :
il rend **simultanément** le `<table>` et les cards, et bascule à 768 px
par les classes Tailwind `hidden md:table` / `md:hidden`. Ce repli double
le coût de rendu (deux arbres, un caché par CSS) et duplique les
attributs posés par `rowProps` (un même `data-testid` sur la ligne et
sur la card) : monter `<ViewportProvider>` l'évite.

## Tri (controlled / uncontrolled)

**Uncontrolled** (smartcommon gère l'état) :

```jsx
<DataTable columns={columns} data={data} sortable />
```

Pour qu'une colonne soit triable, elle doit avoir `sortable: true` ET
le composant doit avoir `sortable={true}` global. Tri implémenté côté
client via `lodash.orderBy`.

**Controlled** (le parent gère l'état, typique pour tri serveur) :

```jsx
const [sortBy, setSortBy] = useState({ key: "name", direction: "asc" });
<DataTable
    columns={columns}
    data={data}
    sortBy={sortBy}
    onSortChange={setSortBy}
/>
```

En mode controlled, `<DataTable>` ne trie pas le `data` lui-même : le
parent doit re-récupérer trié (ou trier explicitement). Le composant
émet juste les nouvelles intentions.

Un clic sur un en-tête trie en croissant, le suivant en décroissant.
Avec `allowUnsort`, le troisième clic retire le tri (`onSortChange(null)`)
et la liste revient à l'ordre de `data` ; sans, il repasse en croissant.
`defaultSortBy` donne le tri d'ouverture de l'écran quand rien n'est
enregistré (voir "Persistance"), celui auquel "Rétablir l'affichage"
revient.

## Pagination

`pageSize=25` par défaut. Mettre `pageSize=0` désactive la pagination
(tout rendu).

Uncontrolled : la pagination est gérée en interne. À noter : si le
filtre rétrécit le dataset sous la page courante, la page est clamped
automatiquement.

Controlled :

```jsx
const [page, setPage] = useState(0);
<DataTable
    columns={columns}
    data={data}
    page={page}
    onPageChange={setPage}
/>
```

UI : bouton Précédent / "Page X sur Y" / bouton Suivant.

## Recherche

`searchable={true}` ajoute un `<Input>` au-dessus du tableau (debounce
**250ms**, constante interne `SEARCH_DEBOUNCE_MS=250`).

- Filtre case-insensitive, substring sur la concaténation des valeurs
  brutes de chaque colonne.
- Valeurs objets -> `JSON.stringify`. Render functions JSX -> **ignorées**
  (cf section "Définition de colonnes").
- Mode controlled : `search` + `onSearchChange` (l'input devient géré
  par le parent ; le debounce interne reste pour ne pas inonder le
  filter pass).

## Filtres par colonne

`filterable={true}` ajoute sous l'en-tête une ligne de filtres, une case
par colonne, et un bandeau qui résume les filtres actifs (une pastille
par colonne, retirable, un bouton "Effacer les filtres" et le compteur
de lignes). En mode cards, la ligne de filtres est remplacée par un
bouton "Filtres (n)" qui déplie un panneau : un choix "Trier par"
(colonnes triables, dans les deux sens, ou aucun tri) puis les mêmes
cases de filtre, une par colonne filtrable. Dans le panneau, Échap
revient au bouton.

```jsx
const columns = [
    { key: "ref", label: "Réf.", type: "code", sortable: true },
    { key: "date", label: "Date", type: "date", sortable: true,
      render: (row) => <DateFormat value={row.date} /> },
    { key: "total_ht", label: "Montant HT", type: "amount", sortable: true },
    { key: "vat_rate", label: "TVA", type: "percent" },
    { key: "status", label: "Statut", type: "enum",
      options: [
          { value: 0, label: "Brouillon" },
          { value: 1, label: "Validée" },
          { value: 2, label: "Payée" },
      ],
      render: (row) => statusLabel(row.status) },
    { key: "paid", label: "Payée", type: "boolean" },
    { key: "actions", label: "", filterable: false, render: renderActions },
];

<DataTable
    columns={columns}
    data={invoices}
    sortable
    filterable
    storageKey="monmodule.invoices"
    locale="fr-FR"
/>
```

### Type de colonne

Le `type` décide de l'éditeur de filtre, des opérateurs et du tri.

| `type` | Éditeur | Tri |
|--------|---------|-----|
| `text` (défaut) | case de saisie, "contient" | `Intl.Collator`, insensible à la casse et aux accents |
| `code` (référence, compte) | case de saisie, "commence par" | texte ("401000" avant "4011"), naturel avec `naturalSort: true` |
| `amount`, `percent`, `integer` | case de saisie, opérateurs | numérique, même si la valeur arrive en chaîne |
| `date` | case de saisie, opérateurs, mois, année | par jour |
| `datetime` | idem, sur le jour local | par instant |
| `enum` | cases à cocher (`options`, sinon les valeurs présentes) | ordre de déclaration des `options`, jamais le code |
| `boolean` | Tous / Oui / Non / Sans objet | non, puis oui |
| `multi` (valeur tableau) | cases à cocher, "contient l'une des valeurs" | texte |

Une valeur vide (`null`, `undefined`, `""`, tableau vide) va toujours en
fin de liste, dans les deux sens de tri. `0` et `false` sont des
valeurs : taper `0` dans une colonne TVA ne garde que les lignes à 0 %.

### Valeur filtrée et valeur triée

Le filtre et le tri portent sur `row[key]`, **pas** sur le rendu. Quand
la cellule affiche autre chose que sa valeur brute, la colonne déclare :

- `filterValue(row, column)` : la valeur filtrée (un compte proposé
  `{ id, number, label }` se filtre sur `row.account?.number`) ;
- `sortValue(row, column)` : la valeur triée (défaut : `filterValue`).

La colonne est passée en second argument pour qu'un même accesseur serve
à toute une famille de colonnes (voir ci-dessous). Un `render` reçoit
aussi sa colonne : `render(row, { index, column })`.

### Familles de colonnes (`columnFamilies`)

Les colonnes construites à l'exécution (un mois par colonne, une tranche
d'ancienneté, un exercice comparé) déclarent `family` au lieu de répéter
leur type et leurs accesseurs. La famille est posée sous chaque colonne,
les clés de la colonne l'emportent.

```jsx
const columnFamilies = {
    month: {
        type: "amount",
        align: "right",
        filterValue: (row, column) => row.months[column.month],
        render: (row, { column }) => <Amount value={row.months[column.month]} />,
    },
};
const columns = [
    { key: "account", label: "Compte", type: "code" },
    ...months.map((month) => ({ key: `m_${month}`, month, label: monthLabel(month), family: "month" })),
];

<DataTable columns={columns} columnFamilies={columnFamilies} data={rows} filterable />
```

Hors DataTable : `resolveColumnFamilies(columns, columnFamilies)`.

Options numériques : `precision` (décimales comparées, défaut 2 pour
`amount` et `percent`, 0 pour `integer`), qui rend l'égalité tolérante
aux colonnes `double` (16,6 n'est pas représentable) ; `zeroIsEmpty`
pour une colonne qui affiche un zéro vide (débit d'une ligne de crédit :
"< 50" ne la retient pas).

Dates : une colonne `date` reçoit un jour, en `"YYYY-MM-DD"` ou en
timestamp (secondes ou millisecondes) d'un minuit UTC, lu en UTC : pas de
décalage d'un jour selon le fuseau. Une colonne `datetime` reçoit un
instant, filtré sur le jour local affiché.

Attention aux timestamps produits par Dolibarr : `jdate()` donne le
minuit du fuseau du **serveur**, pas celui de UTC (à Paris, le 15 mars
devient 14 mars 23 h UTC). Une colonne `date` les lirait la veille. Pour
ces valeurs, envoyer la date en `"YYYY-MM-DD"` depuis l'API, ou déclarer
la colonne `datetime` : elle est alors filtrée sur le jour local, juste
tant que le navigateur est dans le fuseau du serveur.

### Saisie dans une case de filtre

La saisie est lue à **Entrée**, jamais à chaque frappe (un demi-montant
est un autre filtre, et en mode serveur chaque frappe serait une
requête). Une saisie non comprise passe la case en erreur
(`aria-invalid`) et n'applique rien. Une saisie non validée est
signalée par une bordure pointillée.

| Saisie | Sens |
|--------|------|
| `=` / `!=` | vide / non vide (toutes colonnes) |
| `mot1 mot2` | contient les deux mots (texte) |
| `a\|b` | a ou b |
| `abc*`, `*abc`, `a*b` | commence par, finit par, motif |
| `=abc` | égal à |
| `10`, `=10`, `!=10` | égal, différent (nombres) |
| `<10`, `<=10`, `>10`, `>=10` | comparaisons (nombres, dates) |
| `10..20`, `..20`, `10..` | entre, bornes incluses |
| `>=10 <20` | plusieurs conditions (ET) |
| `15/03/2026`, `03/2026`, `2026` | un jour, un mois, une année |

Les nombres acceptent la virgule ou le point décimal et les espaces de
milliers. Les dates suivent l'ordre de la langue (`locale`) : jour en
premier en français, mois en premier en anglais américain ; le format
`2026-03-15` marche partout.

### État des filtres

Un filtre est un objet sérialisable `{ key, op, value }`, l'opérateur à
part de la valeur :

```js
[
    { key: "total_ht", op: "gte", value: 1000 },
    { key: "date", op: "between", value: ["2026-03-01", "2026-03-31"] },
    { key: "status", op: "in", value: [1, 2] },
    { key: "ref", op: "startsWith", value: "FA26" },
    { key: "note", op: "empty" },
]
```

Opérateurs : `contains`, `startsWith`, `endsWith`, `eq`, `like` (texte) ;
`eq`, `neq`, `lt`, `lte`, `gt`, `gte`, `between` (nombres, dates) ; `in`
(enum) ; `any` (multi) ; `eq` (booléen) ; `empty`, `notEmpty` (tous).
Plusieurs filtres se combinent en ET. Une valeur vide ne passe aucune
comparaison (comme `NULL` en SQL), seul `empty` la retient.

Uncontrolled : état interne, `defaultFilters` pour l'état de départ.
Controlled : `filters` + `onFiltersChange`.

### Mode client ou serveur (`filterMode`)

- `"client"` (défaut) : `DataTable` filtre et trie `data`.
- `"server"` : `DataTable` ne filtre ni ne trie : il émet l'état
  (`onFiltersChange`, `onSortChange`), l'écran recharge `data` et passe
  `totalCount` pour le compteur.

```jsx
import { DataTable, columnFiltersToQueryParams } from "@cap-rel/smartcommon";

const [filters, setFilters] = useState([]);
const [sortBy, setSortBy] = useState(null);

useEffect(() => {
    const searchParams = columnFiltersToQueryParams({ filters, sort: sortBy });
    api.private.get("invoices", { searchParams }).then(setPage);
}, [filters, sortBy]);

<DataTable
    columns={columns}
    data={page.items}
    totalCount={page.total}
    filterable
    filterMode="server"
    filters={filters}
    onFiltersChange={setFilters}
    sortBy={sortBy}
    onSortChange={setSortBy}
/>
```

`columnFiltersToQueryParams` produit des paires
`filter[total_ht][gte]=1000`, `filter[date][between][]=2026-03-01`,
`sort=...&order=...` : l'opérateur est dans le nom du paramètre, jamais
dans la valeur, donc un `strip_tags()` côté serveur (smartauth
`InputSanitizer`) ne peut pas vider un `<50`.
`columnFiltersToRangeParams` produit l'ancien format des listes
dolipocket (`filter[col_from]`, `filter[col_min]`...). Ce format n'a que
des bornes incluses et un "contient" : une borne stricte sur une date ou
un entier est décalée d'une unité, "commence par" et "finit par" partent
en "contient" (le serveur rend plus de lignes, jamais moins), et le reste
(plusieurs valeurs cochées, jokers, vide) est laissé de côté avec un
avertissement dans le journal.

### Persistance (`storageKey`)

Avec `storageKey`, les filtres et le tri non contrôlés sont enregistrés
en `localStorage` et restaurés au retour sur l'écran. Un filtre restauré
sur une colonne disparue, ou devenue non filtrable, est ignoré.
`clearColumnViewState(storageKey)` oublie l'état enregistré.

Rien n'est enregistré tant que l'affichage est celui de départ
(`defaultFilters` et `defaultSortBy`) : un changement de ces valeurs dans
le code atteint alors tous les utilisateurs. Dès qu'il s'en écarte, le
bandeau propose "Rétablir l'affichage", qui revient aux valeurs de
départ et efface l'état enregistré.

### Lignes de regroupement et de total

`getRowKind(row)` renvoie `"data"` (défaut), `"group"` (en-tête de
groupe), `"subtotal"` (fin de groupe) ou `"total"` (fin de liste). Les
lignes de données sont filtrées et triées à l'intérieur de leur groupe ;
un groupe vidé par le filtre disparaît avec son en-tête. Sous un filtre,
`summarize(row, shownRows)` recalcule un sous-total ou un total ;
sans `summarize`, ils sont masqués plutôt qu'affichés faux. Le compteur
ne compte que les lignes de données.

### Clavier

- Sur l'en-tête d'une colonne triable : Entrée ou Espace trie,
  Flèche bas va à sa case de filtre, Suppr ou Retour arrière efface son
  filtre.
- Dans une case de filtre : Entrée applique, Échap annule la saisie, un
  second Échap (ou Flèche haut) revient à l'en-tête.
- Liste de cases à cocher : Flèche bas ou Entrée l'ouvre, Échap la
  ferme ; chaque case cochée s'applique tout de suite.

Accessibilité : `aria-sort` sur les en-têtes triables, chaque case de
filtre a son libellé (`labels.filterFor(colonne)`) sans modifier le nom
de l'en-tête de colonne. Le nom vient de `filterLabel`, sinon de `label`
quand c'est un texte, sinon de `key`.

### Hors DataTable

Le module `columnFilters` est exporté pour une grille qui a sa propre
interface (grille clavier virtualisée, liste en cartes) :
`useColumnFilters({ columns, rows, mode, filters, sort, storageKey, ... })`
renvoie `{ rows, filters, setFilters, setColumnFilters, clearFilters, sort, setSort, isDefaultView, resetView }`.
`<ColumnFilterControl column filters onApply onLeave rows options locale labels />`
rend la case de filtre d'une colonne, choisie par son type, comme sous
un en-tête de DataTable ; `onApply` reçoit les nouveaux filtres de cette
colonne, à passer à `setColumnFilters(column.key, ...)`.
Les fonctions pures sont aussi exportées : `applyColumnFilters`,
`sortColumnRows`, `applyColumnView`, `matchesColumnFilter`,
`parseColumnFilterInput`, `formatColumnFilterInput`,
`columnFiltersToQueryParams`, `columnFiltersToRangeParams`,
`COLUMN_TYPES`, `COLUMN_OPERATORS`.

## Sélection multi-rows

`selectable={true}` ajoute :

- une colonne checkbox en première position du tableau (et un
  checkbox par card),
- une checkbox dans le header qui sélectionne / déselectionne **les
  rows actuellement visibles** (page courante + filtre courant), pas
  toutes les rows du dataset, par design.
- une barre de notification "N ligne(s) sélectionnée(s)" affichée
  quand au moins une row est cochée.

Controlled : `selectedKeys` + `onSelectionChange`. Uncontrolled : état
interne.

Les checkboxes sont marquées `data-row-action`, ce qui les exclut du
`onRowClick` (cf section suivante).

## Click sur la row

`onRowClick(row, index)` est appelé quand l'utilisateur clique la row,
**sauf** si le click vient d'un descendant marqué `data-row-action` :

```jsx
{
    key: "actions",
    label: "",
    render: (row) => (
        <button data-row-action onClick={() => edit(row)}>
            Modifier
        </button>
    ),
}
```

Permet de mettre des boutons d'action sur chaque row sans qu'ils
déclenchent la navigation de détail.

### Clavier

Avec `onRowClick`, chaque row (et chaque card) entre dans l'ordre de
tabulation (`tabIndex=0`, anneau de focus visible). Entrée ou Espace
sur la row focalisée appelle `onRowClick(row, index)`, comme un clic.
Une touche pressée sur un contrôle de la row (checkbox, bouton
`data-row-action`) ne déclenche pas la row. Sans `onRowClick`, les rows
restent hors de la tabulation.

### Attributs par row (`rowProps`)

`rowProps` accepte un objet (mêmes props sur toutes les rows) ou une
fonction `(row, index) => props` pour des attributs propres à chaque
row :

```jsx
<DataTable
    columns={columns}
    data={data}
    onRowClick={(row) => navigate(`/invoices/${row.id}`)}
    rowProps={(row) => ({ "data-testid": `invoice-row-${row.id}` })}
/>
```

Le résultat s'applique au `<tr>` et à la card. Un `onClick` ou un
`onKeyDown` renvoyé est appelé avant celui de `DataTable`.

## États

- **Loading** (`loading={true}`) : remplace le corps par un `<Spinner>`.
  Les headers + la search box restent visibles. La pagination devient
  inactive.
- **Empty** : si `data` est vide après filtrage et que `loading=false`,
  affiche `empty` (node passé en prop) ou `labels.empty` par défaut
  ("Aucune donnée à afficher").

## i18n

`labels` est un objet partiel mergé avec `DEFAULT_LABELS` :

```js
{
    empty: "Aucune donnée à afficher",
    searchPlaceholder: "Rechercher...",
    page: "Page",
    of: "sur",
    previous: "Précédent",
    next: "Suivant",
    sortAscending: "Tri ascendant",
    sortDescending: "Tri descendant",
    rowsSelected: (n) => `${n} ligne(s) sélectionnée(s)`,
    // Filtres par colonne : filterFor, filterHintText, filterHintNumber,
    // filterHintDate, filterInvalid, filterPending, filterAll, filterYes,
    // filterNo, filterNotApplicable, filterEmpty, filterNotEmpty,
    // filterSelected(n), activeFilters, removeFilter(colonne),
    // clearFilters, rowCount(affichées, total), rowsFound(n),
    // filtersButton(n), sortBy, sortNone, sortOption(colonne, sens),
    // resetView.
}
```

`rowsSelected` est une fonction `(n) => string` pour gérer le pluriel
selon la locale. Les textes anglais sont exportés par le paquet sous le nom
`DATATABLE_DEFAULT_LABELS`, pour une extension partielle.

## Slots de styling

| Slot | Cible |
|------|-------|
| `containerProps` | wrapper racine |
| `searchProps` | `<Input>` de recherche |
| `tableProps` | `<table>` |
| `headerProps` | `<thead>` |
| `headerCellProps` | `<th>` de chaque colonne |
| `rowProps` | `<tr>` (table) ET `<div>` (card) ; objet ou `(row, index) => props` |
| `cellProps` | `<td>` |
| `cardProps` | `<div>` de la card (mode cards uniquement) |
| `paginationProps` | barre de pagination |
| `selectionBarProps` | bandeau "N ligne(s) sélectionnée(s)" |
| `filterRowProps` | `<tr>` de la ligne de filtres |
| `filterBarProps` | bandeau des filtres actifs et du compteur |
| `filterPanelProps` | panneau de filtres et de tri du mode cards |

Toutes les `className` sont mergées via `twMerge` pour résoudre les
conflits Tailwind.

## Props

| Prop | Type | Défaut | Notes |
|------|------|--------|-------|
| `columns` | array | requis | voir "Définition de colonnes" |
| `data` | array | requis | les rows |
| `keyField` | string | `"id"` | clé d'identification de row (selection, react key) |
| `sortable` | bool | `false` | active le tri global |
| `sortBy` | `{key, direction}` | - | controlled |
| `defaultSortBy` | `{key, direction}` | - | tri d'ouverture (uncontrolled), cible de "Rétablir" |
| `onSortChange` | func | - | requis si controlled |
| `allowUnsort` | bool | `false` | le troisième clic retire le tri |
| `pageSize` | number | `25` | 0 = pagination off |
| `page` | number | - | controlled |
| `onPageChange` | func | - | requis si controlled |
| `searchable` | bool | `false` | affiche la search box |
| `search` | string | - | controlled |
| `onSearchChange` | func | - | requis si controlled |
| `filterable` | bool | `false` | ligne de filtres par colonne + bandeau des filtres actifs |
| `filters` | array | - | controlled, `[{ key, op, value }]` |
| `defaultFilters` | array | - | état de départ (uncontrolled) |
| `onFiltersChange` | func | - | `(filters) => void` |
| `filterMode` | enum | `"client"` | `client` \| `server` (n'applique ni filtre ni tri) |
| `totalCount` | number | - | total serveur affiché en mode `server` |
| `storageKey` | string | - | clé `localStorage` des filtres et du tri |
| `locale` | string | langue du navigateur | lecture des nombres et des dates, tri du texte |
| `getRowKind` | func | - | `(row) => "data" \| "group" \| "subtotal" \| "total"` |
| `summarize` | func | - | `(row, shownRows) => row`, recalcule un (sous-)total filtré |
| `columnFamilies` | object | - | `{ nom: colonne partielle }`, pour les colonnes qui déclarent `family` |
| `selectable` | bool | `false` | colonne checkbox + selection bar |
| `selectedKeys` | array | - | controlled |
| `onSelectionChange` | func | - | requis si controlled |
| `mode` | enum | `"auto"` | `auto` (viewport de session) \| `table` \| `cards` |
| `loading` | bool | `false` | rend un spinner |
| `empty` | node | - | fallback empty state (sinon `labels.empty`) |
| `onRowClick` | func | - | `(row, index) => void`, ignoré sur `data-row-action` ; rows focalisables, Entrée / Espace |
| `rowProps` | object \| func | - | slot de la row, ou `(row, index) => props` |
| `labels` | object | `DEFAULT_LABELS` | merge partiel, `rowsSelected` est une fn |

## Limites connues

- **Recherche basée sur les valeurs brutes**, pas sur le rendu. Pour
  matcher du texte "calculé" (statut, labels traduits), stocker la
  version textuelle dans la row.
- **Sélection "tout sur page courante"**, pas "tout sur dataset". Pour
  l'inverse, faire une action custom appelant `onSelectionChange(
  data.map(r => r[keyField]) )`.
- **Pas de virtual scroll** : >2000 lignes paginées commencent à ramer,
  >5000 à freezer le rendu. Borner `pageSize` ou utiliser un autre
  composant pour les datasets massifs.
- **Pas de column resize / reorder / pinning** : par design (cf intro).
- **Tri d'une colonne sans `type` ni `sortValue`** : `lodash.orderBy`,
  strings comparées lexicographiquement, comme avant. Déclarer un `type`
  donne le tri par `Intl.Collator`, numérique ou par date.
- **Tri sur une seule colonne** : pas de tri secondaire.

## Voir aussi

- `<Tag>`, `<Button>` pour les cellules `render`.
- [modal.md](modal.md) si vous voulez ouvrir un détail de row dans une
  modale plutôt que de naviguer.
