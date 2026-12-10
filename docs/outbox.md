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
| `syncing` | en cours d'envoi (remise à `pending` au démarrage si l'application a été fermée pendant l'envoi) |
| `synced` | acceptée par le serveur, gardée 7 jours puis supprimée |
| `error` | refusée par le serveur (4xx) : jamais renvoyée seule, l'application l'affiche et propose de réessayer ou d'abandonner |

## Règles d'envoi

- Une saisie à la fois, de la plus ancienne à la plus récente.
- Erreur réseau, délai dépassé, 408, 425, 429 ou 5xx : la saisie reste en
  attente et l'envoi s'arrête (la connexion est sans doute perdue). Le prochain
  cycle réessaie.
- 401 : arrêt, la session doit d'abord être renouvelée.
- 403 : arrêt, pour ne pas accumuler des refus qu'un pare-feu pourrait
  sanctionner.
- Autre 4xx : la saisie passe en `error` et l'envoi continue avec la suivante.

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
sa photo part tout de suite. Au redémarrage, `useUploadQueue` rejoue les envois
acquittés juste avant la fermeture de l'application, ce qui débloque les
saisies concernées.

## Valeurs retournées par le hook

| Clé | Sens |
|---|---|
| `records` | toutes les saisies, de la plus ancienne à la plus récente |
| `counts` | nombre par état (`blocked`, `pending`, `syncing`, `synced`, `error`) |
| `pendingCount` | en attente, en cours d'envoi compris |
| `blockedCount`, `errorCount` | raccourcis |
| `isDraining`, `lastDrain` | envoi en cours, bilan du dernier (`sent`, `failed`, `skipped`, `stopped`, `at`) |
| `enqueue(entry)` | met une saisie en file |
| `drainNow()` | envoie tout de suite |
| `retry(key)`, `discard(key)` | réessaie une saisie en erreur, abandonne une saisie |

Options : `autoDrain` (vrai par défaut), `pollMs` (15000), `jitterMs` (5000).

## Déconnexion

La base `smartcommon-outbox` fait partie des bases de smartcommon que la
déconnexion compte et efface. Les saisies non envoyées sont annoncées à
l'utilisateur dans la catégorie "Modifications en attente de
synchronisation". L'option "synchroniser d'abord" lance un envoi avant
l'effacement.

## Hors de React

Le moteur s'utilise aussi sans le hook : `enqueueOutbox`, `drainOutbox`,
`retryOutbox`, `discardOutbox`, `pruneOutbox`, `getOutboxRecords`,
`subscribeOutbox`, `setOutboxApi` (client passé aux fonctions d'envoi).
