# V5-6.42 — Le lien de la réunion

**Livré le 30 novembre 2026.** Aucune migration (les colonnes existaient déjà).

---

## 1. La demande, mot pour mot

> « dans l'édition de halaqa ou la classe tu peux ajouter à côté de salle et lieu
> lien pour meeting si on a un groupe en ligne ; aussi les étudiants peuvent les
> voir, les enseignants peuvent l'éditer, ajouter ou supprimer »

---

## 2. Ce qui est livré

### Otrojah — la fiche d'une classe

Dans **École → Classes**, le formulaire d'une classe porte désormais, **juste
après « Salle / lieu »** :

| Champ | Rôle |
| --- | --- |
| **Mode de la séance** | Présentiel / En ligne / Hybride |
| **Lien de la réunion** | `https://meet.google.com/...` — vide pour une séance sur place |

La carte de la classe affiche le mode, puis le lien (ou « Aucun lien (séance sur
place) »). L'emploi du temps hebdomadaire affiche un bouton **« Rejoindre sur
Google Meet / Zoom / Teams / Jitsi »**.

### Ahl Al-Quran — la fiche d'une halaqa

Le champ existait mais n'apparaissait **que** si le mode était « en ligne ». Il
est maintenant **toujours visible**, avec :

- un bouton **Supprimer** qui vide le lien d'un geste ;
- un rappel quand le mode est encore « présentiel » : le lien ne sera conservé
  qu'après passage en ligne ou hybride ;
- la phrase qui dit à qui il s'adresse : « Les élèves et leurs parents voient ce
  lien ».

La carte de chaque halaqa affiche la ligne **« Réunion · <mode> »** avec le
bouton de connexion — **y compris pour un élève**.

### Les élèves le voient

- Otrojah : sur la page d'apprentissage de l'élève, à côté de sa classe
  (« Rejoindre sur … »).
- Ahl Al-Quran : sur la carte de la halaqa, pour l'élève et pour son parent.
- L'API `GET /api/resources/classes` renvoie désormais **sa** classe à un élève
  et à un parent — et seulement celle-là.

---

## 3. Qui peut quoi

| Rôle | Peut |
| --- | --- |
| Direction | tout : créer, renommer, changer le lien, supprimer la classe |
| Enseignant **de la classe** | **le lien et le mode**, rien d'autre |
| Enseignant d'une autre classe | rien (403) |
| Élève / parent | **lire** le lien de sa classe (403 à l'écriture) |

Un enseignant qui tente de renommer sa classe, de changer son niveau ou de la
supprimer reçoit un refus explicite — et la fiche reste intacte. Côté halaqa, la
même règle s'applique : le lien seulement, et seulement pour la halaqa qu'il tient
(remplacement actif compris).

---

## 4. Le lien est vérifié là où il est écrit

`src/lib/class-link.ts` décide ce qu'est un lien acceptable :

- `http(s)` uniquement, un vrai nom d'hôte, 2048 caractères au plus ;
- **vide = effacer**, **invalide = refusé** — deux gestes différents, jamais
  confondus ;
- le service est reconnu (Meet, Zoom, Teams, Jitsi) pour que le bouton dise où
  l'on va.

Un lien `javascript:` est refusé à l'écriture (400), pas seulement à l'affichage.

---

## 5. Vérifications

- **10 tests unitaires** (`tests/unit/class-link.test.ts`) : normalisation, refus
  des schémas dangereux, nommage des services dans les trois langues, champs
  autorisés à un enseignant.
- **12 tests d'intégration** (`tests/integration/class-meeting-link.test.ts`) :
  ajout, correction, effacement, refus d'un lien invalide, refus de renommer,
  refus sur la classe d'un collègue, refus de supprimer, lecture par l'élève de
  **sa seule** classe, et les quatre règles côté halaqa.
- Dépôt : **783 passés / 1 ignoré**, `tsc` 0, `eslint` 0, `next build` OK.
- Recette simulateur : voir le rapport de vague.

---

## 6. Fichiers

| Fichier | Rôle |
| --- | --- |
| `src/lib/class-link.ts` | validation, service, libellés |
| `src/lib/resources.ts` | champs `deliveryMode` / `meetingUrl` sur la classe |
| `src/app/api/resources/[resource]/route.ts` | lecture élève/parent, écriture enseignant limitée, validation |
| `src/app/api/ahl-alquran/halaqas/route.ts` | l'enseignant de la halaqa écrit le lien |
| `src/components/views/school-admin.tsx` | champs dans la fiche + bouton « Rejoindre » |
| `src/components/views/learning.tsx` | le lien sur la page de l'élève |
| `src/components/ahl-alquran/modals.tsx` | champ toujours visible + bouton Supprimer |
| `src/components/ahl-alquran/aq-dashboard.tsx` | la ligne « Réunion » sur la carte |
| `src/lib/types.ts` | `ClassGroup` porte le mode et le lien |
| `src/i18n/dict/domain-b.ts` | « Lien de la réunion » (fr/ar) |
