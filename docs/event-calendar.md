# EventCalendar

`<EventCalendar>` affiche des événements sur une grille horaire, façon
Google Agenda : vues **jour**, **3 jours** et **semaine**, une rangée
« journée entière », **une couleur par agenda** (par exemple un par
technicien) et une **liste d'agendas à cocher** pour les afficher ou les
masquer. Les événements **« occupé »** sont gris et en lecture seule.

C'est un composant d'affichage : les données arrivent par props, les
gestes repartent par des rappels. Il ne lit ni API ni Dexie.

À ne pas confondre avec `Calendar` (champ de choix d'une date) ni avec
`PlainCalendar` (grille d'un mois pour choisir un jour ou un intervalle).

## Import

```jsx
import { EventCalendar } from "@cap-rel/smartcommon";
```

## Exemple

```jsx
const { isMobile } = useViewport();

<EventCalendar
    defaultView={isMobile ? "threeDays" : "week"}
    views={isMobile ? ["day", "threeDays"] : ["day", "threeDays", "week"]}
    calendars={technicians.map(t => ({ id: t.id, label: t.name, color: t.color }))}
    defaultHiddenCalendarIds={otherTechnicianIds}
    events={slots}
    startHour={7}
    endHour={20}
    labels={locales.fr.EventCalendar}
    locale="fr-FR"
    onRangeChange={({ start, end }) => loadSlots(start, end)}
    onEventClick={(event) => openSummary(event.id)}
    onSlotClick={({ start, end, allDay }) => createIntervention({ start, end, allDay })}
/>
```

Le composant prend la hauteur de son parent (`h-full`) : la grille défile
dans cette hauteur, l'en-tête des jours et la rangée « journée entière »
restent visibles.

## Événements

```js
{
    id: 12,                     // obligatoire, clé de rendu
    calendarId: "alice",        // agenda : couleur et case à cocher
    title: "Entretien chaudière",
    start: "2026-12-09T09:00",
    end: "2026-12-09T10:30",
    allDay: false,
    busy: false,
}
```

- `start` / `end` : `Date`, chaîne ISO ou timestamp en **secondes**
  (API Dolibarr) ou en millisecondes (même seuil que le formateur
  `Datetime`). Une chaîne `"YYYY-MM-DD"` est un jour **local** (le
  `new Date()` natif la lirait en UTC, la veille à l'ouest de Greenwich).
- `end` est **exclu**. Absent ou avant `start` : l'événement dure un pas
  (`step`), ou toute la journée s'il est `allDay`. Les deux conventions
  des événements sur la journée marchent : fin à minuit le lendemain
  (iCal) ou à 23:59:59 du dernier jour (Dolibarr).
- Un événement sans `start` valide est ignoré, sans erreur.
- L'objet d'origine est rendu tel quel à `onEventClick` : il peut porter
  d'autres champs (identifiant d'intervention, techniciens…).

### Placement

- Un événement est placé selon ses heures, en pourcentage de la grille.
- Un événement qui passe minuit est coupé à la limite de chaque jour : il
  apparaît sur les deux.
- Un événement hors des heures affichées (`startHour` / `endHour`) est
  posé contre le bord le plus proche, haut d'un pas, au lieu de
  disparaître ; son libellé garde ses vraies heures.
- Les événements qui se **chevauchent à l'écran** se partagent la largeur,
  côte à côte : dans chaque groupe d'événements reliés par des
  chevauchements, chacun prend `1 / colonnes du groupe`, et une colonne
  libérée est réutilisée.
- Une bande à droite de chaque jour reste libre, pour toucher une plage à
  côté d'un événement qui remplit l'heure.

### Journée entière

Les événements `allDay` vont dans la rangée sous l'en-tête des jours, une
pastille par jour couvert. Toucher la rangée hors pastille appelle
`onSlotClick` avec la journée entière.

### « Occupé »

`busy: true` : bloc gris, en lecture seule. Il n'appelle jamais
`onEventClick`, et un toucher sur lui n'appelle pas non plus
`onSlotClick`. Son titre est celui que donne l'application (par exemple le
titre pour soi, « Occupé » pour un collègue) ; sans titre, `labels.busy`.

## Agendas

```js
calendars={[
    { id: "alice", label: "Alice Martin", color: "#3b82f6" },
    { id: "bruno", label: "Bruno Petit", color: "var(--color-secondary)" },
]}
```

- `color` : toute couleur CSS, jeton du thème compris. Absente : la couleur
  primaire. Le fond d'un événement est sa couleur mélangée au fond de page
  (`color-mix`) et le texte reste `text-strong-text` : le contraste suit le
  thème clair ou sombre quelle que soit la couleur choisie.
- La liste à cocher s'affiche dès qu'il y a un agenda. Décocher un agenda
  masque ses événements, « occupé » compris.
- Un événement dont l'agenda n'est pas dans la liste s'affiche, en couleur
  primaire.

## Contrôlé ou non

Trois états suivent la même règle : contrôlés si la prop est donnée,
gardés par le composant sinon.

| Contrôlé | Non contrôlé | Rappel |
|----------|--------------|--------|
| `view` | `defaultView` (`"week"`) | `onViewChange(view)` |
| `date` | `defaultDate` (aujourd'hui) | `onDateChange(date)` |
| `hiddenCalendarIds` | `defaultHiddenCalendarIds` (`[]`) | `onHiddenCalendarIdsChange(ids)` |

`date` est la date d'ancrage : la vue jour la montre, la vue 3 jours part
d'elle, la vue semaine montre sa semaine (`weekStartsOn`, lundi par
défaut). Précédent / suivant la décalent du nombre de jours de la vue.

## Rappels

| Rappel | Reçoit | Quand |
|--------|--------|-------|
| `onEventClick` | `(event, domEvent)` | toucher d'un événement (jamais un « occupé ») |
| `onSlotClick` | `({ start, end, allDay }, domEvent)` | toucher d'une plage libre ou de la rangée « journée entière » |
| `onRangeChange` | `({ start, end, view })` | au montage, puis à chaque changement des jours affichés ; `end` exclu |
| `onViewChange` | `(view)` | choix d'une vue |
| `onDateChange` | `(date)` | précédent, suivant, aujourd'hui |
| `onHiddenCalendarIdsChange` | `(ids)` | case d'un agenda cochée ou décochée |

`onRangeChange` sert à charger les données des jours affichés. Il n'est
appelé qu'au changement des jours, pas à chaque rendu.

Sans `onEventClick`, les événements ne sont pas des boutons ; sans
`onSlotClick`, les plages non plus : la grille est alors en lecture seule.

## Grille

| Prop | Défaut | Rôle |
|------|--------|------|
| `startHour` | `7` | première heure affichée (0-23) |
| `endHour` | `20` | heure de fin de la grille (1-24) |
| `step` | `30` | minutes d'une plage (et durée d'un événement sans fin) |
| `hourHeight` | `48` | hauteur d'une heure, en pixels |
| `weekStartsOn` | `1` | premier jour de la semaine (0 dimanche, 1 lundi) |
| `views` | `["day", "threeDays", "week"]` | vues du sélecteur (masqué s'il y en a moins de deux) |
| `locale` | `"default"` | langue des dates et des heures (Intl) |

La ligne de l'heure actuelle est tracée dans la colonne d'aujourd'hui,
mise à jour chaque minute.

## i18n

| Clé | Défaut |
|-----|--------|
| `today` | `Today` |
| `previous` | `Previous` (nom accessible du bouton) |
| `next` | `Next` (nom accessible du bouton) |
| `day` | `Day` |
| `threeDays` | `3 days` |
| `week` | `Week` |
| `allDay` | `All day` |
| `calendars` | `Calendars` (nom du groupe de cases) |
| `busy` | `Busy` (titre d'un « occupé » sans titre) |

Traductions : `locales.<lang>.EventCalendar` (fr, de, es, it, pl, nl, pt).
Les noms des jours, des mois et les heures viennent d'Intl, selon `locale`.

## Slots de styling

| Slot | Cible |
|------|-------|
| `containerProps` | racine |
| `toolbarProps` | barre (navigation, titre, vues) |
| `PreviousButton`, `TodayButton`, `NextButton` | props des `Button` de navigation |
| `titleProps` | titre de la période |
| `viewSwitchProps` | groupe des vues |
| `ViewButton` | props de chaque `Button` de vue |
| `calendarListProps` | liste des agendas |
| `calendarItemProps` | `<label>` de chaque agenda |
| `bodyProps` | zone qui défile |
| `headerProps` | en-tête collant (jours et journée entière) |
| `dayHeaderProps` | en-tête d'un jour |
| `allDayCellProps` | case « journée entière » d'un jour |
| `gutterProps` | colonne des heures |
| `dayColumnProps` | colonne d'un jour |
| `slotProps` | plage de la grille |
| `eventProps` | événement (`data-busy`, `data-all-day`, `data-calendar-id`) |
| `nowLineProps` | ligne de l'heure actuelle |

## Suite prévue

La vue mois et le glisser-déposer (déplacer, allonger) viendront dans des
évolutions séparées, sans changer les props ci-dessus.
