# EventCalendar

`<EventCalendar>` affiche des événements : sur une
grille horaire en vues **jour**, **3 jours** et **semaine** (avec une
rangée "journée entière"), sur la grille d'un **mois**, ou en **liste**
de deux semaines (comme l'agenda de DoliCal). **Une couleur
par agenda** (par exemple un par technicien) et une **liste d'agendas à
cocher** pour les afficher ou les masquer. Les événements **"occupé"**
sont gris et en lecture seule. Avec `editable`, un événement se
**déplace** ou **s'allonge** à la souris, au doigt (appui long) ou au
clavier : à la minute près sur la grille horaire, par jours entiers dans
la rangée "journée entière" et la vue mois.

C'est un composant d'affichage : les données arrivent par props, les
gestes repartent par des rappels. Il ne lit ni API ni Dexie, et ne
change jamais lui-même les événements.

À ne pas confondre avec `Calendar` (champ de choix d'une date) ni avec
`PlainCalendar` (grille d'un mois pour choisir un jour ou un intervalle).
La vue mois partage avec `PlainCalendar` le calcul des semaines du mois
(`monthGridDays`, dans `lib/utils`) ; elle garde son propre rendu, fait
pour des événements horaires et des agendas (voir "Vue mois").

## Import

```jsx
import { EventCalendar } from "@cap-rel/smartcommon";
```

## Exemple

```jsx
const { isMobile } = useViewport();

<EventCalendar
    defaultView={isMobile ? "threeDays" : "week"}
    views={isMobile ? ["day", "threeDays", "month"] : ["day", "threeDays", "week", "month"]}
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
dans cette hauteur, l'en-tête des jours et la rangée "journée entière"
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
    editable: true,             // facultatif : voir "Déplacer et allonger"
    subtitle: "Alpha - Lyon",   // facultatif : seconde ligne du bloc
    done: false,                // facultatif : voir "Réalisé, en retard"
    late: false,
    highlighted: false,         // facultatif : voir "Mis en valeur"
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
  d'autres champs (identifiant d'intervention, techniciens...).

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

### "Occupé"

`busy: true` : bloc gris, en lecture seule. Il n'appelle jamais
`onEventClick`, et un toucher sur lui n'appelle pas non plus
`onSlotClick`. Son titre est celui que donne l'application (par exemple le
titre pour soi, "Occupé" pour un collègue) ; sans titre, `labels.busy`.

### Seconde ligne

`subtitle` s'écrit sous le titre d'un bloc de la grille horaire (le
client, le lieu...), avant ses heures, que la grille donne déjà. Chaque
ligne garde sa hauteur : un bloc court coupe celles qui n'y tiennent pas,
sans les tasser l'une sur l'autre. La vue mois ne la montre pas : une ligne
par événement. Un "occupé" ne l'a jamais.

### Réalisé, en retard

Comme dans l'agenda de DoliCal, dans toutes les vues :

- `done: true` : bloc ou ligne estompés, titre barré ;
- `late: true` : point rouge (`bg-error`) dans le coin. C'est
  l'application qui dit ce qui est en retard (fini, pas réalisé...) :
  le calendrier ne lit pas l'heure.

`done` l'emporte sur `late` ; un "occupé" n'a ni l'un ni l'autre.
L'état est dit aux lecteurs d'écran après le titre (`labels.done`,
`labels.late`) et porté par `data-state` (`done` ou `late`).

### Mis en valeur

`highlighted: true` marque l'événement vers lequel l'application mène,
par exemple depuis le lien d'une autre page ("voir ce rendez-vous dans
l'agenda") :

- dans toutes les vues, il garde ses couleurs et se **détache** par une
  ombre douce, pendant que les **autres événements passent en retrait**,
  estompés sous un voile de la couleur de fond, leur barre de couleur
  aussi. Ils restent opaques : les lignes de la grille ne passent pas sur
  leur texte, qu'on croirait barré comme celui d'un événement fait. Sans
  cadre, cela va avec tout thème et toute couleur d'agenda, en clair comme
  en sombre. Il porte `data-highlighted="true"` et `aria-current="true"`.
  Les autres ne reculent que s'il est dans les jours montrés ;
- quand il apparaît, le calendrier fait défiler sa zone pour l'amener **au
  milieu**, s'il n'est pas déjà vu en entier sous l'en-tête des jours. Une
  seule fois : de nouveau quand les jours montrés, la vue ou les
  événements mis en valeur changent, **jamais** quand l'application redonne
  ses événements (une relecture de ses données ramènerait l'utilisateur en
  arrière). Un événement de la rangée "journée entière", toujours
  visible, ne fait rien défiler ;
- dans la vue mois, il n'est **jamais caché derrière le "+N"** : il prend
  la dernière ligne que son jour montrerait, l'ordre du jour gardé. Un jour
  qui n'a pas de ligne pour lui (`monthEventRows: 1`) détache son "+N".

L'application décide combien de temps il le reste : le calendrier ne
l'éteint jamais lui-même.

## Vue mois

`view="month"` montre les **semaines entières** du mois de `date` : du
premier jour de la semaine du 1er (`weekStartsOn`) au dernier jour de la
semaine du dernier jour, soit 4 à 6 semaines. Les jours des mois voisins
sont estompés (`data-outside-month="true"`) mais montrent leurs
événements : `onRangeChange` les couvre. Aujourd'hui est marqué comme dans
l'en-tête de la grille horaire.

- Chaque jour liste ses événements, une ligne chacun : d'abord ceux de la
  **journée entière**, en barre de la couleur de l'agenda (une barre par
  jour couvert), puis les autres dans l'ordre de leur début, en
  **pastille** : un point de la couleur de l'agenda, l'heure de début et
  le titre. Un jour étroit (moins de 8rem, un téléphone, une tablette en
  portrait) n'écrit pas l'heure, pour garder la place du titre.
- Un événement qui passe minuit est listé sur ses deux jours, l'heure
  seulement le premier.
- `monthEventRows` (3 par défaut) fixe le nombre de lignes d'un jour.
  Un jour qui a plus d'événements en montre une de moins et écrit
  **"+N"** sur la dernière ligne : toutes les semaines gardent la même
  hauteur. N ne compte que les agendas cochés.
- `monthEventLines` (1 par défaut, 6 au plus) : au-delà d'une ligne, le titre d'un
  événement **va à la ligne**, jusqu'à ce nombre de lignes, coupé entre
  les mots (un mot trop long est coupé lui aussi), et l'heure quitte la
  ligne (elle reste dite aux lecteurs d'écran). L'événement devient une
  étiquette teintée bordée de sa couleur, en texte plus petit, sans la
  pastille : le titre a toute la largeur du jour. Pour un téléphone, dont
  les jours sont trop étroits pour un titre sur une ligne :
  `monthEventLines={3}` avec `monthEventRows={2}`.
- "Occupé" : ligne grise, en lecture seule, comme ailleurs. Un toucher
  sur elle va à son jour (voir ci-dessous), où elle s'affiche dans la
  grille horaire.
- Toucher un **événement** appelle `onEventClick`, la vue reste le mois.
- Toucher un **jour** ou son **"+N"** ouvre ce jour en vue `day`
  (`onDateChange(jour)` puis `onViewChange("day")`) si `views` l'offre.
  Sinon, `onDayClick(jour, domEvent)` le rend à l'application (par
  exemple pour ouvrir la liste du jour) ; sans `onDayClick`, les jours ne
  sont pas des boutons.
- La vue mois n'appelle pas `onSlotClick` : on crée depuis la vue jour,
  où l'on choisit aussi l'heure.
- Précédent / suivant changent de **mois**, en gardant le jour de `date`,
  ramené à la longueur du mois (31 janvier -> 28 février).

Pourquoi pas `PlainCalendar` ? C'est un champ de formulaire (choix d'un
jour ou d'un intervalle, `value` / `onChange`, une pastille qui compte
des dates) : il ne sait ni placer des événements horaires, ni les
colorer par agenda, ni les masquer, ni gérer "occupé" et "+N". Les
deux composants partagent le calcul des semaines (`monthGridDays`), pas
le rendu.

## Vue liste

`view="list"` liste **deux semaines**, à partir du premier jour de la
semaine de `date` (`weekStartsOn`), comme la vue liste de l'agenda de
DoliCal. Elle n'est offerte que si `views` la contient : une application
qui ne la demande pas garde son sélecteur tel quel.

- Seuls les jours qui ont des événements (des agendas cochés) sont
  écrits : la date (numéro, jour, mois et année) à côté de leurs lignes,
  au-dessus quand le calendrier est étroit (moins de 36rem). Deux
  semaines sans événement : `labels.noEvents`.
- Une ligne par événement : quand ("10:00 - 11:00", "Journée"
  pour un événement de la journée entière, "18:00 ->" le jour où il
  commence, "-> 08:00" le jour où il finit, "Journée" entre les deux),
  une barre de la couleur de l'agenda, le titre et la seconde ligne
  (`subtitle`). Les événements de la journée entière d'abord, puis les
  autres dans l'ordre de leur début.
- Réalisé et en retard : comme les autres vues. "Occupé" : ligne grise,
  en lecture seule, sans seconde ligne.
- Toucher une ligne appelle `onEventClick` ; toucher une **date** ouvre ce
  jour en vue `day` si `views` l'offre, sinon `onDayClick`, comme un jour
  de la vue mois.
- Précédent / suivant avancent de **deux semaines** ; `onRangeChange`
  couvre les quatorze jours.
- La vue liste n'appelle pas `onSlotClick` et ne déplace rien.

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
  masque ses événements, "occupé" compris.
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
défaut), la vue mois son mois. Précédent / suivant la décalent du nombre
de jours de la vue, ou d'un mois dans la vue mois.

## Sans barre ni liste

Une application qui a sa propre barre (son titre, ses flèches, son choix
de vue, ses cases dans un menu) retire celles du calendrier :

- `hideToolbar` : ni précédent / suivant, ni "Aujourd'hui", ni titre, ni
  sélecteur de vue. L'application change les jours et la vue par `date` et
  `view` (contrôlés), et lit les jours affichés par `onRangeChange`.
- `hideCalendarList` : pas de liste à cocher. Les agendas donnent toujours
  leur couleur ; l'application les masque par `hiddenCalendarIds`.

## Glisser d'un doigt

Avec `swipeable`, un doigt qui glisse sur les jours change de période,
comme les flèches : vers la gauche, les jours (ou le mois) suivants ; vers
la droite, les précédents. Les jours suivent le doigt ; lâchés assez loin
(un cinquième de la largeur, 40 pixels au moins) ou lancés d'un coup, les
nouveaux arrivent du côté que le doigt a quitté, sinon les jours reviennent
à leur place. `onDateChange` est appelé comme pour une flèche.

- Le doigt seul : une souris garde ses clics, ses glisser d'événements et
  les flèches.
- De haut en bas, le navigateur fait défiler la grille comme d'habitude
  (`touch-action: pan-y` sur le corps du calendrier, le pincement gardé).
- Un événement tenu pour un glisser (appui long, `editable`) n'est jamais
  pris pour un glisser de la page ; un doigt qui part tout de suite sur le
  côté glisse la page, même posé sur un événement.
- Le clic que le navigateur peut envoyer au lâcher n'ouvre ni l'événement,
  ni le créneau sous le doigt.
- Qui a demandé moins d'animations au système (`prefers-reduced-motion`)
  voit les nouveaux jours sans glissement.

## Numéro de semaine

Avec `weekNumbers`, le coin des vues jour, 3 jours et semaine (à gauche de
la rangée "journée entière") porte le numéro de semaine des jours montrés
à la place de `labels.allDay` : `W51` (`labels.weekNumber`), dit "Week 51"
aux lecteurs d'écran (`labels.weekNumberName`).

- Semaines ISO 8601, celles de l'Europe : du lundi au dimanche, la
  première de l'année contient le 4 janvier (le 1er janvier 2027 est dans
  la semaine 53 de 2026), quel que soit `weekStartsOn`.
- Des jours à cheval sur deux semaines (3 jours à partir d'un dimanche, une
  semaine qui commence le dimanche) donnent les deux : `W51-52`.
- Les cases "journée entière" gardent leur nom accessible
  ("All day, Tuesday, December 15").
- Ni la vue mois ni la vue liste n'ont ce coin.

## Déplacer et allonger

Avec `onEventChange` et `editable`, un événement de la grille horaire se
**déplace** en le faisant glisser, y compris vers un autre jour affiché,
et **s'allonge ou se raccourcit** en tirant son bord bas (vues jour,
3 jours et semaine). Dans la rangée "journée entière" et dans la vue
mois, il se déplace **par jours entiers** (voir "Par jours entiers").

```jsx
<EventCalendar
    events={slots.map(s => ({ ...s, editable: s.technicianId === me.id }))}
    editable={canPlan}
    onEventChange={({ event, start, end }) => {
        // Affiché tout de suite, remis en place si le serveur refuse
        setSlots(list => list.map(s => (s.id === event.id ? { ...s, start, end } : s)));
        saveSlot(event.id, start, end).catch(() => reloadSlots());
    }}
/>
```

- **Contrôlé** : le composant ne change pas les événements. À la fin du
  geste, il appelle `onEventChange({ event, start, end }, domEvent)` :
  `event` est l'objet d'origine, `start` et `end` des `Date` (heure
  locale, `end` exclu). L'application met à jour `events`, et
  l'événement s'affiche à sa nouvelle place ; si elle ne le fait pas
  (refus, erreur), il reste à la sienne.
- **Qui peut bouger quoi** : `event.editable` (booléen) décide pour son
  événement ; sans lui, c'est `editable` (désactivé par défaut). "Ses
  créneaux seulement" : `editable: true` sur les siens ; "tous, avec le
  droit de planifier" : `editable={canPlan}`. Ne bougent jamais : les
  "occupé". Sur la grille horaire, un événement qui passe minuit
  (affiché en deux morceaux) ne bouge pas, et une journée entière n'y
  entre pas. Sans `onEventChange`, rien ne bouge.
- **À l'écran**, seul le bord bas distingue un événement déplaçable de la
  grille horaire : curseur de redimensionnement à la souris, petit trait
  au doigt ; dans la rangée "journée entière" et la vue mois, rien. Sur
  un écran tactile, l'appui long sur un événement qui ne bouge pas ouvre
  le menu du navigateur, sauf avec `onEventMoveRefused` (plus bas), qui
  permet à l'application de dire pourquoi il ne bouge pas.
- **Aimantation** : le début (déplacement) ou la fin (allongement) se pose
  sur une ligne d'aimantation (`startHour` + n × `dragStep`, `step` par
  défaut), dans les heures affichées ; un événement dure au moins un pas.
  `dragStep={15}` sur une grille de `step={30}` : des plages d'une
  demi-heure, des rendez-vous posés au quart d'heure (comme DoliCal). Un
  geste de moins d'un demi-pas sur le même jour ne change rien : un
  rendez-vous à 9 h 10 n'est pas ramené à 9 h par une main qui tremble.
- **Souris** : le glisser commence dès que le pointeur a bougé de quelques
  pixels, bouton enfoncé ; un clic sans mouvement reste un clic
  (`onEventClick`). Le bord bas montre le curseur de redimensionnement.
- **Doigt** : **appui long** (450 ms) sur l'événement, jusqu'à ce que son
  aperçu apparaisse, puis glisser ; sur son bord bas (zone plus haute qu'à
  la souris, marquée d'un trait), pour l'allonger. Dans les outils de
  développement d'un navigateur, la simulation tactile fait de la souris
  un doigt : appui long là aussi. Avant l'appui long, la grille défile comme d'habitude
  et un toucher simple appelle `onEventClick`.
- **Pendant le geste** : un aperçu montre la nouvelle place et les
  nouvelles heures ; l'événement reste à la sienne, estompé
  (`data-dragging="true"`). Près du bord bas de la zone visible, ou juste
  sous l'en-tête des jours, la grille défile d'elle-même tant que le
  pointeur y reste, d'autant plus vite qu'il est près du bord : au doigt,
  qui ne peut plus faire défiler pendant le glisser, c'est le seul moyen
  d'atteindre une heure hors de l'écran. **Échap**, ou relâcher hors de la
  grille (sur la barre, l'en-tête des jours, hors du calendrier), annule.
  Le clic que
  le navigateur envoie au relâchement n'appelle pas `onEventClick` ; un
  nouvel appui, si.
- **Clavier** : un événement déplaçable est un bouton, focalisable même
  sans `onEventClick`. Flèches haut / bas : un pas plus tôt ou plus tard ;
  gauche / droite : un jour, parmi les jours affichés ; Maj + haut / bas :
  la fin. Chaque touche appelle `onEventChange`, et le focus suit
  l'événement quand l'application le déplace. `labels.moveHint` décrit ces
  touches au lecteur d'écran (`aria-describedby`).
- Avec `dragPageDelay`, un événement déplacé change aussi de page (voir
  "Changer de page en glissant").

### Changer de page en glissant

Avec `dragPageDelay` (en millisecondes), comme l'agenda de DoliCal
(`DOLICAL_DRAG_PAGE_DELAY`, 1 500 par défaut) : pendant le déplacement
d'un événement, une **barre** se tient de chaque côté du calendrier. Le
pointeur qui reste `dragPageDelay` sur l'une d'elles fait passer au jour,
aux 3 jours, à la semaine ou au mois précédents ou suivants (comme les
flèches : `onDateChange`, puis `onRangeChange`), et encore tant qu'il y
reste ; le glisser continue sur les nouveaux jours, et l'événement se pose
où on le lâche.

```jsx
<EventCalendar
    events={events}
    editable
    dragPageDelay={1500}
    date={day}
    onDateChange={setDay}
    onEventChange={({ event, start, end }) => moveEvent(event.id, start, end)}
/>
```

- La barre sous le pointeur est mise en avant et **se remplit** de bas en
  haut pendant le délai (rempli : la page change) ; elle dit où elle mène
  (`labels.nextWeek` et les jours : "Next week · Dec 14 - 20").
- **Largeur** : 40 px à la souris, comme DoliCal ; **24 px au doigt**, pour
  que le premier et le dernier jour d'une semaine sur un téléphone (50 px
  chacun) prennent encore un rendez-vous sans changer de page. La barre de
  gauche couvre au moins la colonne des heures, qui ne prend aucun
  rendez-vous : au téléphone, le doigt poussé contre le bord gauche de
  l'écran l'atteint.
- Seulement pour un événement **déplacé** (grille horaire, rangée "journée
  entière", vue mois) : ni pour celui qu'on allonge par son bord bas, ni
  pour celui qui ne se déplace pas (`onEventMoveRefused`). Échap fait
  disparaître les barres ; les quitter avant le délai le remet à zéro.
- **Au doigt**, le navigateur envoie le geste à l'élément touché, et
  l'annule si cet élément quitte la page, ce que fait un changement de
  page (son jour n'est plus affiché) : le calendrier le remet aussitôt dans
  la page, caché, jusqu'à ce que le doigt se lève.
- Pendant que la grille défile près de son bord haut ou bas, une bande
  le montre.
- Sans `dragPageDelay` (0, par défaut) : ni barre, ni changement de page.

### Par jours entiers

Un événement de la rangée "journée entière" (vues jour, 3 jours,
semaine) ou de la vue mois se **déplace d'un jour à l'autre**, ses heures
gardées : un rendez-vous de 10 h à 11 h posé trois jours plus loin y est
de 10 h à 11 h, une journée entière reste une journée entière, un
événement de plusieurs jours garde sa longueur. Il bouge des jours que
le pointeur a parcourus, quel que soit le jour par lequel on l'a pris.
Mêmes règles que sur la grille (qui peut bouger quoi, souris, appui long
du doigt, Échap, clic du relâchement), avec ces différences :

- pas d'allongement (pas de bord bas) ;
- l'aperçu est une ligne dans chaque jour que l'événement couvrirait,
  avec son heure de début s'il en a une ; relâcher sur son propre jour,
  ou hors des jours, ne change rien ;
- **clavier** : gauche / droite, un jour ; haut / bas, une semaine (une
  rangée de la vue mois), jamais hors des jours affichés.
  `labels.moveDayHint` décrit ces touches au lecteur d'écran.

### Événement qui ne se déplace pas

Avec `onEventMoveRefused`, essayer de déplacer un événement qui ne bouge
pas (pas le sien, "occupé", sur deux jours...)
appelle `onEventMoveRefused(event, domEvent)` : l'application dit
pourquoi, le composant ne connaît pas ses règles.

```jsx
<EventCalendar
    events={slots.map(s => ({ ...s, editable: s.technicianId === me.id }))}
    onEventChange={moveSlot}
    onEventMoveRefused={(event) => showMessage(event.busy ? t("planning.busy") : t("planning.notYourSlot"))}
/>
```

- **Quand** : souris enfoncée qui bouge de quelques pixels ; doigt qui
  bouge après l'appui long ; flèche du clavier sur l'événement focalisé.
  Une fois par geste, sans aperçu ; le clic du relâchement n'appelle pas
  `onEventClick`.
- **Rien ne change** pour un clic, un toucher simple, un balayage (la
  grille défile) ; un appui long relâché sans bouger ouvre le menu de
  l'événement avec `onEventMenu` (voir "Menu d'un événement"), sinon ne
  fait rien.
- Pendant le geste, le menu du navigateur de l'appui long reste fermé,
  comme pour un événement qui se déplace.
- Partout où un événement peut glisser : grille horaire, rangée
  "journée entière", vue mois (un "occupé" de la vue mois laisse
  passer le toucher vers son jour). Sans `onEventMoveRefused`, ces
  événements restent tels quels (menu du navigateur à l'appui long).

## Menu d'un événement

Avec `onEventMenu`, un **clic droit** sur un événement appelle
`onEventMenu(event, domEvent)` à la place du menu du navigateur, dans
toutes les vues : l'application ouvre son menu (ouvrir, modifier,
supprimer...) à `domEvent.clientX` / `clientY`. Au clavier, la touche
"menu" (ou Maj+F10) ouvre le menu de l'événement **sous la souris**, comme
un clic droit à cet endroit ; la souris sur aucun événement, celui **qui a
le focus** (Tab). Le focus ne suit pas la souris : en passant sur le
calendrier, elle le prendrait à un champ en cours de saisie (la recherche
d'un agenda). Un champ de texte qui a le focus garde la touche, pour son
propre menu (coller...).

Au doigt, comme l'agenda de DoliCal : un **appui long** sur un événement
qui se déplace le soulève ; **relâché sans bouger**, il ouvre le menu (le
navigateur n'en fait pas un toucher : ni `onEventClick`, ni le clic qui
refermerait aussitôt un menu fermé par un clic en dehors) ; bougé, c'est
un glisser. Sur
un événement qui ne se déplace pas, l'appui long d'Android envoie de
lui-même le clic droit ; avec `onEventMoveRefused`, il se comporte comme un
événement qui se déplace : relâché sans bouger, le menu ; bougé, le refus.
Jamais pour un "occupé" ; sans `onEventMenu`, le menu du navigateur.

```jsx
<EventCalendar
    events={events}
    onEventMenu={(event, e) => openMenu(event, { x: e.clientX, y: e.clientY })}
/>
```

## Rappels

| Rappel | Reçoit | Quand |
|--------|--------|-------|
| `onEventClick` | `(event, domEvent)` | toucher d'un événement (jamais un "occupé") |
| `onEventChange` | `({ event, start, end }, domEvent)` | fin d'un glisser ou touche fléchée sur un événement déplaçable (voir "Déplacer et allonger") |
| `onEventMenu` | `(event, domEvent)` | clic droit sur un événement, ou appui long du doigt relâché sans bouger (voir "Menu d'un événement") ; jamais un "occupé" |
| `onEventMoveRefused` | `(event, domEvent)` | glisser ou touche fléchée sur un événement qui ne se déplace pas, une fois par geste (voir "Événement qui ne se déplace pas") |
| `onSlotClick` | `({ start, end, allDay }, domEvent)` | toucher d'une plage libre ou de la rangée "journée entière" (pas dans la vue mois) |
| `onDayClick` | `(date, domEvent)` | vue mois, toucher d'un jour ou de "+N" quand `views` n'offre pas `day` |
| `onRangeChange` | `({ start, end, view })` | au montage, puis à chaque changement des jours affichés (vue mois : ses semaines entières) ; `end` exclu |
| `onViewChange` | `(view)` | choix d'une vue |
| `onDateChange` | `(date)` | précédent, suivant, aujourd'hui |
| `onHiddenCalendarIdsChange` | `(ids)` | case d'un agenda cochée ou décochée |

`onRangeChange` sert à charger les données des jours affichés. Il n'est
appelé qu'au changement des jours, pas à chaque rendu.

Sans `onEventClick`, les événements ne sont pas des boutons (sauf ceux
qu'on peut déplacer) ; sans `onSlotClick`, les plages non plus : la
grille est alors en lecture seule.

## Grille

| Prop | Défaut | Rôle |
|------|--------|------|
| `startHour` | `7` | première heure affichée (0-23) |
| `endHour` | `20` | heure de fin de la grille (1-24) |
| `step` | `30` | minutes d'une plage (et durée d'un événement sans fin), réduites à ce qui reste de la journée : la grille finit au plus tard à minuit |
| `dragStep` | `step` | minutes sur lesquelles un glisser de la grille horaire se pose (15 sur une grille de 30) |
| `hourHeight` | `48` | hauteur d'une heure, en pixels |
| `monthEventRows` | `3` | lignes d'événements d'un jour de la vue mois (au-delà : "+N") |
| `monthEventLines` | `1` | lignes du titre d'un événement de la vue mois (au-delà d'une : il va à la ligne, sans l'heure) |
| `hideToolbar` | `false` | sans la barre (précédent, aujourd'hui, suivant, titre, vues) |
| `hideCalendarList` | `false` | sans la liste des agendas à cocher |
| `swipeable` | `false` | un doigt qui glisse sur les jours change de période |
| `weekNumbers` | `false` | numéro de semaine (ISO 8601) dans le coin des vues jour, 3 jours et semaine, à la place de "journée entière" |
| `dragPageDelay` | `0` | millisecondes sur une barre de côté avant qu'un événement déplacé passe aux jours précédents ou suivants (DoliCal : 1500) ; 0 : pas de barre |
| `weekStartsOn` | `1` | premier jour de la semaine (0 dimanche, 1 lundi ; un entier hors de 0-6 compte modulo 7, une autre valeur vaut lundi) |
| `editable` | `false` | événements déplaçables (grille horaire, rangée "journée entière", vue mois), sauf `event.editable: false` |
| `views` | `["day", "threeDays", "week", "month"]` | vues du sélecteur (masqué s'il y en a moins de deux) ; `"list"` seulement si on la demande |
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
| `month` | `Month` |
| `list` | `List` |
| `allDay` | `All day` |
| `calendars` | `Calendars` (nom du groupe de cases) |
| `busy` | `Busy` (titre d'un "occupé" sans titre) |
| `more` | `{count} more` (nom accessible de "+N", `{count}` remplacé par N) |
| `done` | `Done` (dit après le titre d'un événement réalisé) |
| `late` | `Late` (dit après le titre d'un événement en retard) |
| `noEvents` | `No events` (vue liste, deux semaines sans événement) |
| `moveHint` | `Arrow keys: move by one step or one day. Shift + up or down arrow: change the end.` (description d'un événement déplaçable) |
| `moveDayHint` | `Left or right arrow: move by one day. Up or down arrow: by one week.` (même chose, par jours entiers) |
| `weekNumber` | `W{number}` (coin avec `weekNumbers`, `{number}` remplacé par "51" ou "51-52") |
| `weekNumberName` | `Week {number}` (nom accessible du coin) |
| `previousDay`, `nextDay` | `Previous day`, `Next day` (barres de `dragPageDelay`, vue jour) |
| `previousDays`, `nextDays` | `Previous {count} days`, `Next {count} days` (vue 3 jours, `{count}` remplacé par 3) |
| `previousWeek`, `nextWeek` | `Previous week`, `Next week` |
| `previousMonth`, `nextMonth` | `Previous month`, `Next month` |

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
| `allDayCellProps` | case "journée entière" d'un jour |
| `gutterProps` | colonne des heures |
| `dayColumnProps` | colonne d'un jour |
| `slotProps` | plage de la grille |
| `eventProps` | événement, dans toutes les vues (`data-busy`, `data-all-day`, `data-calendar-id`, `data-state`, `data-dragging` pendant un glisser) |
| `resizeHandleProps` | bord bas d'un événement déplaçable (`data-resize-handle`) |
| `dragPreviewProps` | aperçu pendant un glisser (`data-drag-preview` : `move` ou `resize`) |
| `pageBarProps` | barre qui change de page pendant un glisser (`data-page-bar` : `previous` ou `next`, `data-armed` sous le pointeur) |
| `scrollBandProps` | bande pendant que la grille défile (`data-scroll-band` : `up` ou `down`) |
| `nowLineProps` | ligne de l'heure actuelle |
| `monthHeaderProps` | vue mois : rangée collante des jours de la semaine |
| `weekdayProps` | vue mois : nom d'un jour de la semaine |
| `weekProps` | vue mois : une semaine |
| `monthDayProps` | vue mois : un jour (`data-date`, `data-outside-month`) |
| `moreProps` | vue mois : "+N" (`data-more`) |
| `listDayProps` | vue liste, un jour (`data-date`) |
| `listDateProps` | vue liste, la date d'un jour (bouton quand elle ouvre le jour) |
| `emptyProps` | vue liste, le message des deux semaines sans événement (`data-empty`) |
