# File d'envois hors ligne - useOutbox

Les saisies métier faites sans réseau (un relevé, une fiche, un contrôle) sont
enregistrées sur l'appareil, puis envoyées plus tard aux routes métier du
module. `useOutbox` en est la brique commune : capfullpos, offlinepropale, dsd
et smartinterventions avaient chacun leur propre version, incompatibles entre
elles.

Source : `src/lib/sync/outbox.js` (moteur, sans React) et
`src/lib/sync/useOutbox.jsx` (hook).

## Quand l'utiliser

| Besoin | Brique |
|---|---|
| Tirer les données de référence (produits, équipements) | `useReferenceSync` |
| Envoyer une photo ou un fichier | `useUploadQueue` |
| Envoyer une saisie métier à une route du module | `useOutbox` |
| Pousser des objets Dolibarr génériques par `sync/push` | `useSyncClient` |

`useOutbox` ne passe pas par `sync/push` : chaque saisie part vers la route
métier du module, qui garde ses règles (numérotation, contrôles, statuts).

## Principe

1. L'application déclare, une fois, la fonction d'envoi de chaque type de
   saisie (`registerOutboxSender`).
2. Une saisie est mise en file par `enqueue()` : elle est écrite dans IndexedDB
   (base `smartcommon-outbox`) avant que la promesse ne se résolve.
3. `useOutbox`, monté une seule fois dans l'application, envoie la file au
   montage, au retour du réseau, dès qu'une saisie devient envoyable, et à
   intervalle régulier (15 s plus un délai aléatoire de 0 à 5 s).

Chaque saisie porte une clé (`key`, un UUID par défaut). La fonction d'envoi la
transmet au serveur (`client_uuid` dans le corps, ou en-tête
`Idempotency-Key`), qui doit refuser de créer deux fois le même objet : une
saisie dont la réponse s'est perdue en route peut ainsi être renvoyée sans
doublon. **Sans cette garantie côté serveur, la file crée des doublons.**

## États d'une saisie

| État | Sens |
|---|---|
| `blocked` | attend des photos encore dans `useUploadQueue` |
| `pending` | prête à partir |
| `syncing` | en cours d'envoi (remise à `pending` quand aucun onglet n'envoie : l'application a été fermée pendant l'envoi) |
| `synced` | acceptée par le serveur, gardée 7 jours puis supprimée |
| `error` | refusée par le serveur (4xx), en échec d'une façon qu'un nouvel essai ne corrige pas (bug de la fonction d'envoi), ou en attente d'une photo que `useUploadQueue` a abandonnée (`uploadErrors`) : jamais renvoyée seule, l'application l'affiche et propose de réessayer ou d'abandonner |

## Règles d'envoi

- Une saisie à la fois, de la plus ancienne à la plus récente.
- Erreur réseau, délai dépassé, 408, 425, 429 ou 5xx : la saisie reste en
  attente et l'envoi s'arrête (la connexion est sans doute perdue). Le prochain
  cycle réessaie.
- 401 : arrêt, la session doit d'abord être renouvelée.
- 403 : arrêt, pour ne pas accumuler des refus qu'un pare-feu pourrait
  sanctionner.
- Autre 4xx : la saisie passe en `error` et l'envoi continue avec la suivante.
- Erreur levée par la fonction d'envoi elle-même (`TypeError` autre qu'un échec
  de `fetch`, `ReferenceError`, `DataCloneError`...) : la saisie passe en
  `error` et l'envoi continue. La renvoyer échouerait de la même façon et
  bloquerait toutes les saisies suivantes.
- Une valeur de retour qu'IndexedDB ne sait pas stocker (une `Response` brute,
  une fonction) est abandonnée avec un log d'erreur : la saisie reste `synced`,
  puisque le serveur l'a acceptée.
- Chaque saisie est relue juste avant son envoi : une saisie abandonnée
  (`discard`) ou remplacée (`enqueue` avec la même clé) pendant un envoi en
  cours n'est jamais envoyée dans son ancienne version.
- Une saisie ajoutée ou débloquée pendant un envoi en cours part avec lui :
  l'envoi repasse sur la file avant de se terminer.
- Un seul onglet envoie à la fois (verrou Web Locks
  `smartcommon-outbox-drain`) : un onglet qui trouve le verrou pris saute son
  tour (`stopped: "busy"`), sans renvoyer les saisies en cours d'envoi dans
  l'autre onglet.

`lastDrain.stopped` (et le bilan de `drainNow()`) vaut `null` quand toute la
file a été parcourue, sinon une valeur de `OUTBOX_STOP_REASON` : les quatre
classes d'erreur ci-dessous, `"offline"` (pas de réseau, rien n'a été tenté)
ou `"busy"` (un autre onglet envoie).

Une fonction d'envoi peut imposer le classement d'une erreur en posant
`err.outboxClass` (`"transient"`, `"auth"`, `"forbidden"` ou `"permanent"`),
par exemple pour un 409 métier qu'elle sait définitif.

## Usage

### Déclarer les envois (au niveau module)

```js
// src/db/outbox.js
import { registerOutboxSender } from "@cap-rel/smartcommon";

registerOutboxSender("temperature", async (record, { api }) =>
    api.private
        .post("fridgetemperature", {
            json: { ...record.payload, client_uuid: record.key },
        })
        .json());
```

La fonction d'envoi doit lever une exception en cas d'échec (le client de
`useApi` le fait pour toute réponse hors 2xx). Sa valeur de retour est gardée
dans `record.result` : qu'elle reste petite (un id, une référence).

### Monter le hook (une seule fois)

```jsx
// Layout privé de l'application
import { useOutbox } from "@cap-rel/smartcommon";
import "src/db/outbox";

export const PrivateLayout = () => {
    const { pendingCount, errorCount } = useOutbox();
    // ... badge d'envoi en attente, liste des saisies en erreur
};
```

Les autres composants peuvent lire la file ou y ajouter une saisie avec
`useOutbox({ autoDrain: false })` : la file est unique pour toute
l'application.

### Mettre une saisie en file

```js
const { enqueue } = useOutbox({ autoDrain: false });

await enqueue({
    kind: "temperature",
    label: "Chambre froide 1",
    payload: { fk_resource: 12, temperature: 3 },
});
```

### Saisie accompagnée de photos

La photo passe par `useUploadQueue`, la saisie référence son `pending_id`.
Elle reste `blocked` tant que la photo n'est pas envoyée, puis la fonction
d'envoi reçoit les `upload_id` dans `record.uploads` :

```js
const { enqueue: enqueueUpload } = useUploadQueue();
const { enqueue } = useOutbox({ autoDrain: false });

const { pending_id } = await enqueueUpload(photoBlob, { field: "photo" });
await enqueue({ kind: "dlc", payload: { label, date_limit }, uploads: [pending_id] });

registerOutboxSender("dlc", async (record, { api }) => {
    const [photo_upload_id] = Object.values(record.uploads);
    return api.private
        .post("dlc", { json: { ...record.payload, photo_upload_id, client_uuid: record.key } })
        .json();
});
```

Le résultat de chaque envoi de photo est conservé dans la base de la file,
même si aucune saisie ne l'attend encore : une fiche validée après l'envoi de
sa photo part tout de suite. `useUploadQueue` ne supprime une photo envoyée
qu'une fois ce résultat enregistré ; si l'enregistrement échoue, ou si
l'application est fermée entre-temps, il le rejoue au redémarrage, ce qui
débloque les saisies concernées.

Une photo qui ne partira pas sans intervention (refusée par le serveur,
nombre d'essais épuisé, envoi annulé, ou réponse sans `upload_id`) fait passer
les saisies qui l'attendent en `error`, avec la raison dans
`record.uploadErrors[pending_id]`. Une telle saisie revient d'elle-même en
`pending` si la photo finit par partir (nouvel essai au retour du réseau, ou
`retry` de `useUploadQueue`). `retry(key)` la remet en attente de sa photo
(`blocked`) : à utiliser après avoir relancé l'envoi de la photo. Sinon,
`discard(key)`.

## Valeurs retournées par le hook

| Clé | Sens |
|---|---|
| `records` | toutes les saisies, de la plus ancienne à la plus récente |
| `counts` | nombre par état (`blocked`, `pending`, `syncing`, `synced`, `error`) |
| `pendingCount` | en attente, en cours d'envoi compris |
| `blockedCount`, `errorCount` | raccourcis |
| `isDraining`, `lastDrain` | envoi en cours, bilan du dernier (`sent`, `failed`, `skipped`, `stopped`, `at`) |
| `enqueue(entry)` | met une saisie en file |
| `drainNow()` | envoie tout de suite ; hors ligne, renvoie `stopped: "offline"` sans rien tenter |
| `retry(key)`, `discard(key)` | réessaie une saisie en erreur (ou la remet en attente de sa photo), abandonne une saisie |

Options : `autoDrain` (vrai par défaut), `pollMs` (15000), `jitterMs` (5000).

## Déconnexion

La base `smartcommon-outbox` fait partie des bases de smartcommon que la
déconnexion compte et efface. Les saisies non envoyées sont annoncées à
l'utilisateur dans la catégorie "Modifications en attente de
synchronisation". L'option "synchroniser d'abord" envoie d'abord les photos
de `useUploadQueue`, puis les saisies, avant l'effacement. Un envoi encore en
cours au moment de l'effacement est abandonné : il ne touche ni la base vidée,
ni la session du compte suivant.

## Hors de React

Le moteur s'utilise aussi sans le hook : `enqueueOutbox`, `drainOutbox`,
`retryOutbox`, `discardOutbox`, `pruneOutbox`, `getOutboxRecords`,
`subscribeOutbox`, `setOutboxApi` (client passé aux fonctions d'envoi).
Une application qui envoie ses fichiers sans `useUploadQueue` signale leur
issue avec `resolveOutboxUpload(pending_id, upload_id)` et
`failOutboxUpload(pending_id, raison)`.
