# MiniCalendar

`<MiniCalendar>` est un **calendrier d'un mois, compact**, pour choisir un
jour à côté d'un agenda (`EventCalendar`) : dans le volet d'un ordinateur,
ou déroulé sous le titre d'un téléphone. Aujourd'hui est marqué, le jour
choisi aussi ; les jours que l'agenda montre sont **teintés** (`range`) ;
un **point** sous le numéro dit qu'un jour a quelque chose (`markedDates`).
Ses flèches, ou un doigt qui glisse sur ses jours (`swipeable`), montrent
les autres mois.

Composant d'affichage : le jour choisi et les jours marqués arrivent par
les props, un jour touché repart par `onDateChange`. Aucun appel réseau.

## MiniCalendar, PlainCalendar ou Calendar ?

La bibliothèque a trois calendriers d'un mois. Ils ne font pas le même
travail :

| Composant | Pour | Ce qui le distingue |
|---|---|---|
| `Calendar` | saisir une date dans un formulaire | un champ (`name`, `useField`), avec la navigation par mois et par année |
| `PlainCalendar` | choisir un jour ou une période, avec des pastilles sur les jours | un champ lui aussi (`value`, `onChange`, mode `interval`), avec les listes du mois et de l'année |
| `MiniCalendar` | suivre un agenda posé à côté | pas un champ : le jour vient de l'agenda (`date`), les jours qu'il montre sont teintés (`range`), la semaine commence au jour voulu (`weekStartsOn`, `locale`), un doigt change de mois (`swipeable`) |

Un formulaire prend `Calendar` ou `PlainCalendar` ; un agenda prend
`MiniCalendar`.

## Import

```js
import { MiniCalendar } from "@cap-rel/smartcommon";
```

## Exemple

```jsx
<MiniCalendar
    date={day}
    range={{ start: firstShownDay, end: dayAfterTheLastShown }}
    markedDates={appointments.map((appointment) => appointment.start)}
    labels={locales.fr.MiniCalendar}
    onDateChange={(date) => setDay(date)}
/>
```

Au téléphone, sans flèches, au doigt :

```jsx
<MiniCalendar date={day} markedDates={days} hideArrows swipeable onDateChange={goToDay} />
```

## Jours

- Les semaines entières du mois montré, comme la vue mois
  d'`EventCalendar` et `PlainCalendar` (`monthGridDays`) : du premier jour
  de la semaine du 1er (`weekStartsOn`, lundi par défaut) au dernier jour de
  la semaine du dernier jour. Les jours des mois voisins sont estompés
  (`data-outside-month="true"`) et se choisissent aussi.
- **Aujourd'hui** : rond plein de la couleur primaire, `aria-current="date"`.
- **Jour choisi** : rond teinté de la couleur primaire, `aria-pressed="true"`.
- **`range`** `{ start, end }` (fin exclue) : les jours de l'agenda d'à côté
  (une semaine, trois jours), le fond teinté, `data-in-range="true"`.
- **`markedDates`** : `Date` ou `"YYYY-MM-DD"`, l'heure ignorée ; un point
  sous le numéro, `data-marked="true"`, et `labels.marked` dit aux lecteurs
  d'écran après la date. Une valeur illisible est ignorée.
- Toucher un jour appelle `onDateChange(jour, domEvent)`.

## Mois

| Contrôlé | Non contrôlé | Rappel |
|----------|--------------|--------|
| `date` | `defaultDate` (aujourd'hui) | `onDateChange(date, domEvent)` |
| `month` | `defaultMonth` (le mois du jour choisi) | `onMonthChange(premier jour du mois)` |

- Non contrôlé, le mois montré **suit le jour choisi** quand celui-ci passe
  à un autre mois (l'agenda d'à côté y est allé) ; les flèches et le doigt
  le changent sans changer le jour choisi.
- Les flèches précédent / suivant changent de mois ; `hideArrows` les
  retire (un téléphone, où le doigt glisse).
- `swipeable` : un doigt qui glisse sur les jours montre le mois suivant
  (vers la gauche) ou précédent (vers la droite), comme `swipeable`
  d'`EventCalendar` (même geste, même seuil). Une souris ne glisse pas ; de
  haut en bas, la page défile.

## Props

| Prop | Défaut | Rôle |
|------|--------|------|
| `date`, `defaultDate` | aujourd'hui | jour choisi |
| `month`, `defaultMonth` | le mois du jour choisi | mois montré (n'importe quel jour du mois) |
| `range` | — | `{ start, end }` jours teintés, fin exclue |
| `markedDates` | `[]` | jours qui ont un point |
| `weekStartsOn` | `1` | premier jour de la semaine (0 dimanche, 1 lundi) |
| `locale` | `"default"` | langue du mois et des jours (Intl) |
| `hideArrows` | `false` | sans les flèches du mois |
| `swipeable` | `false` | un doigt qui glisse change de mois |
| `onDateChange` | — | `(date, domEvent)` un jour touché |
| `onMonthChange` | — | `(premier jour du mois)` flèches ou doigt |

## i18n

```js
labels={locales.fr.MiniCalendar}
// { previousMonth: "Mois précédent", nextMonth: "Mois suivant", marked: "avec des événements" }
```

Une application qui parle de rendez-vous change `marked` :
`labels={{ ...locales.fr.MiniCalendar, marked: "avec des rendez-vous" }}`.

## Slots de styling

`containerProps`, `headerProps`, `titleProps`, `PreviousButton`,
`NextButton`, `weekdayProps`, `daysProps`, `dayProps` (chaque jour).
