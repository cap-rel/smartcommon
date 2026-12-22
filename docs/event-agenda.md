# EventAgenda

`<EventAgenda>` est un **agenda à la manière des agendas d'un téléphone**,
monté autour d'`EventCalendar` :

- une **barre** avec le titre des jours affichés (« Décembre »,
  « Nov. – déc. ») ; touché, il **déroule le mois** dessous
  (`MiniCalendar`) pour aller à un autre jour ;
- au bout de la barre, un **bouton qui ramène à aujourd'hui**, son numéro
  dessiné dans un petit calendrier ;
- dessous, les **avis de l'application** (`children` : hors ligne, jours
  gardés…) ;
- puis le **calendrier**, sans sa propre barre : un doigt qui glisse montre
  les jours suivants ou précédents, le **numéro de semaine** est dans son
  coin.

Une application qui a un agenda (les interventions de SmartInterventions,
les rendez-vous et les tâches de Go…) n'a plus à redessiner cette page :
elle donne ses événements, ses agendas, et ce qui lui est propre par les
emplacements (`leading`, `actions`, `children`).

Composant d'affichage, comme `EventCalendar` : les événements arrivent par
les props, aucun appel réseau. La vue, le jour et les agendas cochés sont
pilotés par l'application quand elle donne leur prop, gardés par le
composant sinon.

## Import

```js
import { EventAgenda } from "@cap-rel/smartcommon";
```

## Exemple

```jsx
<Page id="agendaPage" contentProps={{ className: "flex h-full flex-col" }}>
    <EventAgenda
        defaultView="threeDays"
        views={["day", "threeDays", "month"]}
        calendars={technicians}
        events={interventions}
        loading={isLoading}
        labels={locales.fr.EventAgenda}
        EventCalendar={{ labels: locales.fr.EventCalendar, startHour: 7, endHour: 20 }}
        MiniCalendar={{ labels: locales.fr.MiniCalendar }}
        leading={backButton}
        onEventClick={(event) => openIntervention(event.id)}
        onRangeChange={({ start, end }) => load(start, end)}
    >
        {!isOnline && <OfflineNotice />}
    </EventAgenda>
</Page>
```

L'agenda prend la hauteur de son parent (`h-full`) : le parent lui en
donne une (une `Page` en colonne, une hauteur fixe…).

## Barre

| Élément | Ce qu'il fait |
|---|---|
| `leading` | nœuds de l'application au début de la barre (un retour) |
| titre | les jours affichés ; touché, déroule ou replie le mois |
| `actions` | nœuds de l'application à la fin de la barre, avant le bouton du jour (une recherche) |
| bouton du jour | revient à aujourd'hui ; son nom dit la date en entier |

Le **titre** suit les jours affichés : le mois du jour en vue mois, sinon
le mois des jours montrés, ou leurs deux mois quand ils sont à cheval
(« Nov. – déc. »). L'année n'est écrite que si elle n'est pas l'année en
cours, ou si les jours sont sur deux années (« Déc. 2026 – janv. 2027 »).
La première lettre est toujours une capitale.

La barre est un `Navbar` : elle prend son thème (couleur, ombre) et ses
props par `Navbar={{ … }}`. Les boutons de la barre sont de la couleur de
son titre, blancs sur la barre primaire ; une application à barre claire
leur donne sa couleur par `barButtonProps` ou son thème :

```js
// Thème d'une application à barre blanche
EventAgenda: {
    barButtonProps: { className: "text-primary" },
},
```

## Mois sous le titre

Le mois déroulé est un `MiniCalendar`, sans flèches, au doigt :

- les **jours affichés** par l'agenda y sont teintés ;
- les jours qui ont un événement ont un **point** : par défaut, les jours
  des événements des **agendas cochés** (un événement sur plusieurs jours
  marque chacun d'eux, sa fin exclue, deux mois au plus) ; `markedDates`
  les remplace ;
- un jour touché y emmène l'agenda et replie le mois.

`MiniCalendar={{ … }}` lui passe d'autres props (libellés, flèches…).

## Calendrier

L'agenda donne à `EventCalendar` :

| Prop | Valeur | Pourquoi |
|---|---|---|
| `hideToolbar` | `true` | la barre de l'agenda remplace la sienne |
| `hideCalendarList` | `true` | les agendas se cochent depuis l'application (`hiddenCalendarIds`) |
| `swipeable` | `true` | un doigt change de jours |
| `weekNumbers` | `true` | le numéro de semaine dans le coin « Journée » |
| `monthEventLines` | `3` | en vue mois, le titre d'un événement tient sur trois lignes, la largeur d'un jour au téléphone |

`EventCalendar={{ … }}` lui passe le reste (heures, pas, libellés, rappels)
et peut changer ces valeurs. Ses rappels sont aussi appelés quand on les
lui passe ainsi.

Les rappels de l'agenda (`onEventClick`, `onEventChange`,
`onEventMoveRefused`, `onEventMenu`, `onSlotClick`, `onDayClick`,
`onRangeChange`) sont ceux d'`EventCalendar`, passés tels quels : voir
`event-calendar.md`.

## Chargement

`loading` met une roue à la place du calendrier : la barre reste, on peut
changer de jour pendant la lecture.

## Contrôlé ou non

| État | Contrôlé | Non contrôlé | Rappel |
|---|---|---|---|
| vue | `view` | `defaultView` (`"day"`) | `onViewChange(view)` |
| jour | `date` | `defaultDate` (aujourd'hui) | `onDateChange(date)` |
| agendas décochés | `hiddenCalendarIds` | `defaultHiddenCalendarIds` | `onHiddenCalendarIdsChange(ids)` |

`onDateChange` est appelé quel que soit le moyen : le mois déroulé, le
bouton du jour, un doigt sur le calendrier.

## Props

| Prop | Défaut | Rôle |
|------|--------|------|
| `events`, `calendars` | `[]` | comme `EventCalendar` |
| `views` | `["day", "threeDays", "week", "month"]` | vues proposées |
| `view`, `defaultView` | `"day"` | vue affichée |
| `date`, `defaultDate` | aujourd'hui | jour affiché |
| `hiddenCalendarIds`, `defaultHiddenCalendarIds` | `[]` | agendas décochés |
| `markedDates` | jours des événements cochés | jours qui ont un point dans le mois |
| `weekStartsOn` | `1` | premier jour de la semaine (0 dimanche, 1 lundi) |
| `locale` | `"default"` | langue des dates (Intl) |
| `loading` | `false` | une roue à la place du calendrier |
| `leading`, `actions` | — | nœuds de l'application au début et à la fin de la barre |
| `children` | — | entre la barre et le calendrier |
| `EventCalendar`, `MiniCalendar`, `Navbar` | — | props des composants de l'agenda |

## i18n

```js
labels={locales.fr.EventAgenda}
// { pickDay: "{title}, choisir un jour", todayOf: "Aujourd'hui, {day}" }
```

Les libellés du calendrier et du mois se passent à chacun :
`EventCalendar={{ labels: locales.fr.EventCalendar }}`,
`MiniCalendar={{ labels: locales.fr.MiniCalendar }}`.

## Slots de styling

`containerProps`, `Navbar`, `barButtonProps` (les boutons de la barre),
`titleButtonProps`, `todayButtonProps`, `miniProps` (le cadre du mois),
`MiniCalendar`, `bodyProps` (le cadre du calendrier), `EventCalendar`.
