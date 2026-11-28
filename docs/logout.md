# Déconnexion : purge des données locales

Sur un appareil partagé (tablette d'équipe, poste d'agence), la personne
suivante ne doit rien trouver du compte précédent : ni ses jetons, ni ses
données métier, ni ses brouillons. `api.logout()` efface donc ce que le compte
a laissé sur l'appareil. Et comme une application hors ligne garde aussi du
travail pas encore envoyé, rien de ce travail n'est effacé sans que
l'utilisateur l'ait accepté.

Le mécanisme vit dans `src/lib/logout/` (module de service) et dans
`<LogoutConfirmDialog>`, monté automatiquement par `<Provider>`.

## Ce qui part, ce qui reste

| Donnée | Déconnexion volontaire | Session terminée par le serveur |
|---|---|---|
| Jetons et profil (`global.user`, localStorage ou sessionStorage) | effacés | effacés |
| sessionStorage (chemins d'état global compris) | vidé | vidé |
| Caches d'exécution de CacheStorage (réponses d'API mises en cache) | effacés | effacés |
| Abonnement aux notifications push de l'appareil | résilié côté serveur puis dans le navigateur | résilié dans le navigateur |
| Files de smartcommon : téléversements (`smartcommon-uploads-queue`), moteur de synchronisation (`smartauth_sync` et tout `dbName` de `useSyncClient`), signalements (`smartcommon-feedback-queue`) | effacées après confirmation s'il reste du non envoyé | effacées seulement si rien n'est en attente |
| Bases, clés de stockage et chemins d'état déclarés par l'application | effacés après confirmation s'il reste du non envoyé | effacés seulement si rien n'est en attente |
| Identifiant d'appareil (`global.deviceId`) | gardé | gardé |
| Préférences non personnelles (langue, `smartcommon.viewport.preference`, thème, barre latérale, invite d'installation, niveau de journal) | gardées | gardées |
| Precache workbox (`workbox-precache-*`) | gardé | gardé |

Pourquoi l'identifiant d'appareil reste : ce n'est pas un secret (il ne donne
accès à rien sans jeton) et c'est lui que le serveur rattache, à la connexion,
à l'appareil logique choisi dans le sélecteur d'appareil. Le régénérer à chaque
déconnexion créerait un nouvel appareil technique côté smartAuth à chaque
connexion et ferait reposer la question de l'appareil à chaque fois.

Pourquoi l'abonnement push part : sans ça, le compte suivant recevrait les
notifications du précédent. `api.logout()` demande au serveur de l'oublier
(`DELETE push/unsubscribe`) avant de fermer la session, tant que le jeton prouve
encore à qui il appartient, puis la purge le résilie dans le navigateur. Hors
ligne, ou quand la session est déjà terminée par le serveur, seule la
résiliation du navigateur a lieu : le service push répond alors 404/410 au
serveur, qui supprime l'abonnement à son envoi suivant. L'utilisateur qui se
reconnecte réactive ses notifications.

Pourquoi le precache reste : sans lui l'application ne redémarre plus hors
ligne. Il ne contient que les fichiers de l'application, rien du compte.

## Travail non envoyé : toujours demander

Avant d'effacer, `api.logout()` compte le travail en attente
(`getPendingWork()`) : files de smartcommon et compteurs déclarés par
l'application. S'il en reste, `<LogoutConfirmDialog>` affiche "N modifications
pas encore envoyées seront perdues si vous vous déconnectez maintenant" avec
trois choix :

- **Les envoyer d'abord** (si l'application a déclaré un `sync` et que le
  réseau est là) : lance les envois, recompte, et déconnecte si tout est
  parti ; sinon le dialogue reste ouvert avec le nouveau compte ;
- **Se déconnecter quand même** : efface tout ;
- **Annuler** : rien n'est effacé, la session continue. `api.logout()` se
  résout alors en `{ cancelled: true, pending }` et n'appelle pas le serveur.

Un compteur qui échoue (base bloquée, exception, valeur qui n'est pas un
nombre) ne vaut jamais zéro : le résultat est marqué `unknown` et le dialogue
dit que l'application n'a pas pu vérifier.

Sans `<Provider>` monté, la question passe par `window.confirm` (même texte,
traduit). Sans aucun moyen de demander, les données sont gardées.

L'application qui a déjà posé la question dans sa propre interface appelle
`api.logout({ discardPending: true })` : pas de seconde question.

### Session terminée par le serveur

Refus du jeton (401), refresh refusé (401/403), compte révoqué : personne ne
peut être consulté. Les jetons partent toujours. Les données du compte partent
aussi si rien n'est en attente ; sinon elles restent, avec le marqueur de
propriétaire, et le dialogue l'annonce ("N modifications non envoyées sont
conservées sur cet appareil. Reconnectez-vous avec le même compte pour les
envoyer.").

Une page qui n'est pas du JSON (portail captif d'un hôtel, page d'accès du
serveur) déconnecte comme avant mais n'est pas une preuve : les données sont
gardées.

Une simple perte de réseau, un disjoncteur ouvert, un 5xx, un 403 sur une
ressource ou un refresh en 503 ne déconnectent pas et n'effacent rien.

### Compte suivant

À chaque connexion, `useApi` note le propriétaire des données locales
(`smartcommon.session.owner` : identifiant et login, jamais de jeton). À la
connexion suivante :

- même compte : les données restent, le travail en attente repart ;
- autre compte, rien en attente : les données du précédent sont effacées avant
  que le nouveau ne les voie (cas de l'onglet fermé sans déconnexion) ;
- autre compte, travail en attente : le dialogue demande "Cet appareil
  contient N modifications non envoyées du compte X. Elles seront effacées si
  vous continuez." Refuser annule la connexion (`error.loginCancelled`, que
  `<LoginComponent>` n'affiche pas comme une erreur). Les jetons que le serveur
  venait d'émettre sont révoqués aussitôt (`POST logout` avec ce jeton), y
  compris pour une connexion par QR code ; un échec de cette révocation est
  journalisé et la connexion reste annulée.

## Déclarer les données de l'application

smartcommon ne connaît pas les bases Dexie, files et clés que l'application
crée elle-même. Elle les déclare une fois, au niveau du module :

```js
import { registerLogoutPurge } from "@cap-rel/smartcommon";

registerLogoutPurge({
    id: "monapp",
    // Instances Dexie (tables vidées), Db de smartcommon, ou noms (base supprimée)
    databases: [db],
    // Clés localStorage liées au compte (chaînes ou RegExp)
    localStorageKeys: ["monapp.brouillonCourant", /^monapp\.liste\./],
    // Chemins d'état global (useGlobalStates) liés au compte
    globalStatePaths: ["filters"],
    // Travail pas encore envoyé : un nombre, ou une liste de { key, label, count }
    countPending: async () => [
        { key: "queue", label: "Rapports en attente", count: await db.queue.count() },
    ],
});
```

Options complémentaires : `label` (libellé quand `countPending` rend un
nombre), `sync` (fonction asynchrone qui tente d'envoyer, proposée par "Les
envoyer d'abord" ; à enregistrer depuis un composant qui a accès à l'API, avec
un `id` distinct), `purge` (nettoyage supplémentaire avant l'effacement des
bases : caches mémoire, minuteries), `keepSessionStorageKeys` et `keepCaches`
(exceptions au vidage). `registerLogoutPurge()` rend une fonction de
désinscription ; réenregistrer le même `id` remplace la déclaration.

Une application qui ne déclare rien garde exactement son comportement
précédent pour ses propres bases (elles ne sont ni comptées ni effacées) ; elle
bénéficie seulement de l'effacement des jetons, de sessionStorage, des caches
d'exécution et des files de smartcommon, avec la question si l'une d'elles
contient du non envoyé.

Pour rester compatible avec une version de smartcommon qui n'a pas encore cette
API :

```js
import * as smartcommon from "@cap-rel/smartcommon";

if (typeof smartcommon.registerLogoutPurge === "function") {
    smartcommon.registerLogoutPurge({ id: "monapp", databases: [db], countPending });
}
```

## Textes du dialogue

Le dialogue choisit la langue dans `config.logout.language` (chaîne ou
fonction, par exemple `() => i18n.language`), puis `<html lang>`, puis la
langue du navigateur. Les textes sont dans les paquets `locales.<langue>.LogoutConfirm`
(fr, en, de, es, it, nl, pl, pt) ; `config.logout.labels` ou le thème
(`components.themes.<thème>.LogoutConfirm`) les remplacent clé par clé.

```js
<Provider config={{ ..., logout: { language: () => i18n.language } }}>
```

Identifiants de test : `logout-confirm-dialog` (attribut `data-kind` :
`logout`, `otherAccount` ou `kept`), `logout-confirm-message`,
`logout-confirm-items`, `logout-confirm-sync`, `logout-confirm-discard`,
`logout-confirm-cancel`, `logout-confirm-ok`.

## API

| Export | Rôle |
|---|---|
| `registerLogoutPurge(entry)` | déclare les données de l'application, rend la désinscription |
| `getPendingWork()` | `{ total, unknown, items }` du travail non envoyé |
| `hasPendingWork(pending)` | vrai si `total > 0` ou `unknown` |
| `purgeLocalData({ gst, keepPending, reason })` | efface sans rien demander ni déconnecter le serveur ; ne lève jamais, rend `{ ok, keptPending, errors }` |
| `setLogoutConfirmHandler(fn)` | remplace le dialogue par une interface propre à l'application |
| `getSessionOwner()` | propriétaire noté des données locales |
| `LogoutConfirmDialog` | le dialogue (déjà monté par `<Provider>`) |

Tests : `src/lib/logout/logoutPurge.test.js`,
`src/lib/hooks/global/useApi/logoutPurge.test.jsx`,
`src/lib/components/app/LogoutConfirmDialog/index.test.jsx`.

## Limites connues

- Une connexion annulée hors réseau, ou dont la révocation échoue, laisse
  valides côté serveur les jetons qui venaient d'être émis, jusqu'à leur
  expiration : ils ne sont jamais enregistrés sur l'appareil.
- Le marqueur de propriétaire n'existe qu'à partir de la première connexion
  faite avec cette version : des données laissées avant ne sont pas
  attribuées.
