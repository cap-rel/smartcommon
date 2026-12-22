# Contribuer

## Comment les merge requests sont fusionnées

Les MR sont fusionnées dans `1.0` par un commit de merge, **sans squash** :
les commits de la branche arrivent tels quels dans l'historique. C'est ce
qui permet d'ouvrir une MR qui part d'une autre MR encore ouverte : sa
branche reste valable quand la première est fusionnée. En contrepartie, la
propreté de l'historique se fait **sur sa propre branche, avant la MR** :

- partir de `1.0` à jour (ou de la branche de la MR dont on dépend, en
  écrivant "Dépend de !N" dans la description) ;
- regrouper ses commits en un ou quelques commits lisibles ;
- mettre sa branche à jour par un **rebase**, jamais en y fusionnant `1.0`,
  `preprod` ni une autre branche de fonctionnalité, même celle dont on
  dépend : on se rebase dessus.

Réécrire sa propre branche est sans risque pour les autres, sauf si une
autre MR part de cette branche : voir "Branche qui part d'une autre MR".

Pousser une branche réécrite se fait avec `--force-with-lease
--force-if-includes` (git 2.30 ou plus). `--force-with-lease` seul refuse
d'écraser des commits poussés par quelqu'un d'autre, mais seulement tant
que la référence distante locale n'a pas été mise à jour : un `git fetch`
en arrière-plan (IDE, outil de synchronisation) suffit à le désarmer.
`--force-if-includes` refuse alors le push tant que ces commits distants
n'ont pas été intégrés à la branche locale.

Dans les exemples, `caprel` est le remote du projet principal et `origin`
celui de son fork (`git remote add caprel <url du projet principal>`).

## Mettre sa branche à jour

```bash
git fetch caprel
git switch feat/ma-branche
git rebase caprel/1.0
git push --force-with-lease --force-if-includes origin feat/ma-branche
```

En cas de conflit, git s'arrête sur le commit concerné : corriger le
fichier, puis `git add <fichier>` et `git rebase --continue`.
`git rebase --abort` remet la branche dans son état d'avant.

Les commits déjà fusionnés dans `1.0` (ceux d'une MR parente, par exemple)
sont reconnus et sautés : il ne reste que ceux de la branche.

## Regrouper ses commits

Pour faire un seul commit de tout le travail de la branche :

```bash
git fetch caprel
git reset --soft $(git merge-base caprel/1.0 HEAD)
git commit -m "add the week number to the event calendar"
git push --force-with-lease --force-if-includes origin feat/ma-branche
```

`git rebase -i caprel/1.0` permet de choisir plus finement (garder
plusieurs commits, en fusionner certains, reprendre un message).

Pour une branche qui part d'une autre MR encore ouverte, la base est la
branche parente et non `1.0`, sinon les commits du parent seraient
regroupés avec les siens : `git merge-base feat/parent HEAD` et
`git rebase -i feat/parent`.

## Branche qui part d'une autre MR

Si la branche parente a été réécrite (rebase, commits regroupés) après la
création de la branche enfant, celle-ci porte encore les anciens commits du
parent. Noter le sommet du parent **avant** de le réécrire :

```bash
ancien=$(git rev-parse feat/parent)
# ... rebase ou regroupement de feat/parent, puis push ...
git rebase --onto feat/parent "$ancien" feat/enfant
git push --force-with-lease --force-if-includes origin feat/enfant
```

Seuls les commits propres à `feat/enfant` sont rejoués sur la nouvelle
version du parent. Une fois le parent fusionné dans `1.0`,
`git rebase caprel/1.0` suffit pour l'enfant.

## Tests

- `npm run lint` et `npm run test:run` : ce que lance la CI à chaque MR.
- `npm run test:browser` : les parcours navigateur (`test/browser/`), hors
  CI car ils demandent un Chromium. Chaque test sert une page avec Vite et
  la pilote avec Playwright ; une fausse API de liste répond dans le même
  serveur. À lancer avant une MR qui touche `DataTable` ou
  `lib/columnFilters`. Une fois par poste :
  `npx playwright install chromium-headless-shell`. Le port des pages est
  réservé dans `capdoc:PORTS.md` (variable `SMARTCOMMON_TEST_PWA_PORT`).
