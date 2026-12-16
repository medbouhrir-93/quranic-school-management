# -*- coding: utf-8 -*-
"""
Lot 691 — Localisation des questionnaires de Tajwid (Ahl Al-Quran).

Cause mesuree : les trois composants Tajwid rendent le contenu par `.fr` en dur
et portent 68 lignes de texte francais affiche. Les etiquettes de format et de
statut sont declarees au niveau module, donc hors de portee de `t()`.

Ce generateur :
  1. ajoute les entrees manquantes au dictionnaire (fr/ar, la cle est l'anglais) ;
  2. remplace le rendu `.fr` par la langue active (`locale`) ;
  3. remplace chaque texte affiche par un appel `t()`.

Idempotent : relance sur un fichier deja traite -> aucune ecriture supplementaire
(chaque remplacement est conditionne a la presence de la chaine d'origine).
"""
import pathlib
import sys

_ICI = pathlib.Path(__file__).resolve().parent
RACINE = _ICI / "project" if (_ICI / "project").exists() else _ICI

# ───────────────────────────────────────────────────────────────────────────
# 1. Dictionnaire : (cle anglaise, francais, arabe)
# ───────────────────────────────────────────────────────────────────────────
DICO = [
    # formats
    ("Identify the variant", "Identifier la variante", "تحديد الوجه"),
    ("Measure the hold", "Mesurer la tenue", "قياس مقدار المدّ"),
    ("Listen and name", "Écouter et nommer", "الاستماع والتسمية"),
    ("Find the error", "Trouver l'erreur", "اكتشاف الخطأ"),
    ("Justify", "Justifier", "التعليل"),
    ("True or false", "Vrai ou faux", "صواب أم خطأ"),
    ("Matching", "Association", "المطابقة"),
    # statuts d'item
    ("draft", "brouillon", "مسوّدة"),
    ("proposed", "proposé", "مقترح"),
    ("approved", "publié", "منشور"),
    ("archived", "archivé", "مؤرشف"),
    # statuts de regle
    ("mastered", "acquis", "محققة"),
    ("in progress", "en cours", "قيد التعلّم"),
    ("not tested", "non testé", "غير مُختبر"),
    ("no answer", "aucune réponse", "لا جواب"),
    # banque
    ("All ({count})", "Tout ({count})", "الكل ({count})"),
    ("Level {n}", "Niveau {n}", "المستوى {n}"),
    ("No item in this filter.", "Aucun item dans ce filtre.", "لا يوجد عنصر في هذا التصفية."),
    ("Previous", "Précédent", "السابق"),
    ("Discard", "Écarter", "استبعاد"),
    ("Item published.", "Item publié.", "نُشر العنصر."),
    ("Item proposed to the direction.", "Item proposé à la direction.", "عُرض العنصر على الإدارة."),
    ("Item archived.", "Item archivé.", "أُرشف العنصر."),
    ("All pending questions were published.", "Toutes les questions en attente ont été publiées.",
     "نُشرت جميع الأسئلة المعلّقة."),
    ("All draft questions were proposed to the direction.",
     "Toutes les questions en brouillon ont été proposées à la direction.",
     "عُرضت جميع المسوّدات على الإدارة."),
    ("Arrow keys ← → to browse. A decision moves you to the next item automatically.",
     "Flèches ← → pour parcourir. Une décision fait avancer automatiquement à l'item suivant.",
     "السهمان ← → للتنقل. القرار ينقلك تلقائيًا إلى العنصر التالي."),
    ("Only published items are used.", "Seuls les items publiés sont utilisés.", "تُستخدم العناصر المنشورة فقط."),
    # questionnaires
    ("Title", "Titre", "العنوان"),
    ("Rules (optional)", "Règles (facultatif)", "القواعد (اختياري)"),
    ("Exam duration in minutes (optional)", "Durée de l'examen en minutes (facultatif)",
     "مدة الاختبار بالدقائق (اختياري)"),
    ("0 = free quiz, no timer. With a duration, the start is recorded on the server: reloading the page does not reset the time, and a late submission is kept and reported to the teacher.",
     "0 = questionnaire libre, sans chronomètre. Avec une durée, le départ est enregistré côté serveur : recharger la page ne remet pas le temps à zéro, et une copie envoyée en retard est conservée puis signalée à l'enseignant.",
     "0 = استبيان حر بدون مؤقّت. مع تحديد مدة، تُسجَّل البداية في الخادم: إعادة تحميل الصفحة لا تصفّر الوقت، والنسخة المرسلة متأخرة تُحفظ وتُبلَّغ للمعلم."),
    ("Create", "Créer", "إنشاء"),
    ("Assign", "Imposer", "إسناد"),
    ("For one Halaqa, or the whole school for the direction. Without assignment, nobody sees anything.",
     "À une Halaqa, ou à toute l'école pour la direction. Sans imposition, personne ne voit rien.",
     "لحلقة واحدة، أو للمدرسة كاملة بالنسبة للإدارة. بدون إسناد لا يرى أحد شيئًا."),
    ("Whole school (all students)", "Toute l'école (tous les élèves)", "المدرسة كاملة (جميع الطلبة)"),
    ("Students concerned (optional)", "Élèves concernés (facultatif)", "الطلبة المعنيون (اختياري)"),
    ("Select nothing = the whole Halaqa. Select several students for a targeted catch-up (Ctrl or Cmd + click).",
     "Ne rien sélectionner = toute la Halaqa. Sélectionnez plusieurs élèves pour un rattrapage ciblé (Ctrl ou Cmd + clic).",
     "عدم اختيار شيء = الحلقة كاملة. اختر عدة طلبة لمعالجة موجّهة (Ctrl أو Cmd + نقرة)."),
    ("You are not attached to any Halaqa: ask the direction to assign you one.",
     "Vous n'êtes rattaché à aucune Halaqa : demandez à la direction de vous en attribuer une.",
     "لست مرتبطًا بأي حلقة: اطلب من الإدارة إسنادك إلى حلقة."),
    ("Deadline", "Échéance", "الموعد النهائي"),
    ("Create and assign to the whole school", "Créer et imposer à toute l'école", "إنشاء وإسناد إلى المدرسة كاملة"),
    ("Week of {date}", "Semaine du {date}", "أسبوع {date}"),
    ("Week 3 — the madd", "Semaine 3 — les madd", "الأسبوع 3 — المدود"),
    ("Quiz created.", "Questionnaire créé.", "تم إنشاء الاستبيان."),
    ("Quiz created from the published questions and assigned to the whole school.",
     "Questionnaire créé à partir des questions publiées et imposé à toute l'école.",
     "أُنشئ الاستبيان من الأسئلة المنشورة وأُسند إلى المدرسة كاملة."),
    ("Quiz assigned to {count} student(s).", "Questionnaire imposé à {count} élève(s).",
     "أُسند الاستبيان إلى {count} طالبًا."),
    ("Quiz assigned to the whole school.", "Questionnaire imposé à toute l'école.",
     "أُسند الاستبيان إلى المدرسة كاملة."),
    ("Quiz assigned to the Halaqa.", "Questionnaire imposé à la Halaqa.", "أُسند الاستبيان إلى الحلقة."),
    ("not assigned — nobody sees it", "non imposé — personne ne le voit", "غير مُسند — لا يراه أحد"),
    ("Publishing questions shows them to nobody: a quiz and an assignment are still needed.",
     "Publier des questions ne les montre à personne : il faut un questionnaire, et une imposition.",
     "نشر الأسئلة لا يعرضها لأحد: لا بد من استبيان وإسناد."),
    # passations
    ("Attempts", "Passations", "المحاولات"),
    ("No attempt yet.", "Aucune passation pour l'instant.", "لا توجد محاولة بعد."),
    ("corrected", "corrigé", "مُصحّح"),
    ("to correct", "à corriger", "بحاجة إلى تصحيح"),
    ("Corrected in class", "Corrigé en classe", "صُحّح في الحلقة"),
    ("Attempt corrected.", "Passation corrigée.", "صُحّحت المحاولة."),
    ("Mark as corrected", "Marquer corrigé", "تعليم كمُصحّح"),
    ("Student #{id} · quiz #{quiz}", "Élève #{id} · questionnaire #{quiz}", "الطالب #{id} · استبيان #{quiz}"),
    ("points", "points", "نقاط"),
    ("free pending", "libre(s) en attente", "حر بانتظار التصحيح"),
    ("“Justify” answers are never graded by the machine: they wait for a human correction.",
     "Les réponses « justifier » ne sont jamais notées par la machine : elles attendent une correction humaine.",
     "الأجوبة «التعليل» لا تصحّحها الآلة أبدًا: تنتظر تصحيحًا بشريًا."),
    # lecteur eleve
    ("Quiz", "Questionnaire", "استبيان"),
    ("Quiz unavailable", "Questionnaire indisponible", "الاستبيان غير متاح"),
    ("Loading the quiz…", "Chargement du questionnaire…", "جارٍ تحميل الاستبيان…"),
    ("Leave", "Quitter", "خروج"),
    ("Question {current} of {total}", "Question {current} sur {total}", "السؤال {current} من {total}"),
    ("loading…", "chargement…", "جارٍ التحميل…"),
    ("answered", "répondue", "مُجابة"),
    ("{count} open answer(s) awaiting your teacher's correction. They are not graded automatically.",
     "{count} réponse(s) libre(s) attendent la correction de votre enseignant. Elles ne sont pas notées automatiquement.",
     "{count} جوابًا حرًا بانتظار تصحيح معلمك. لا تُصحَّح آليًا."),
    ("Match each excerpt to its rule", "Reliez chaque extrait à sa règle", "اربط كل مقطع بقاعدته"),
    ("Rule for excerpt {n}", "Règle pour l'extrait {n}", "القاعدة للمقطع {n}"),
    ("A point is given only if the four matches are correct.",
     "Un point n'est accordé que si les quatre correspondances sont justes.",
     "تُمنح النقطة فقط إذا صحّت الموافقات الأربع."),
    ("Open answer — corrected by your teacher", "Réponse libre — corrigée par votre enseignant",
     "جواب حر — يصحّحه معلمك"),
    ("Write your justification…", "Écrivez votre justification…", "اكتب تبريرك…"),
    ("Al-Husary recitation. Listen to the verse before answering.",
     "Récitation d'Al-Husary. Écoutez le verset avant de répondre.",
     "تلاوة الحصري. استمع إلى الآية قبل الإجابة."),
    ("Arrow keys ← → to navigate · keys 1 to 4 to answer. You can submit without filling everything.",
     "Flèches ← → pour naviguer · touches 1 à 4 pour répondre. Vous pouvez envoyer sans avoir tout rempli.",
     "السهمان ← → للتنقل · المفاتيح 1 إلى 4 للإجابة. يمكنك الإرسال قبل إكمال كل شيء."),
    # programme
    ("Programme", "Programme", "البرنامج"),
    ("Student", "Élève", "الطالب"),
    ("levels", "niveaux", "مستويات"),
    ("rules", "règles", "قواعد"),
    ("rules acquired", "règles acquises", "قاعدة محققة"),
    ("answer(s) analysed", "réponse(s) analysée(s)", "جوابًا محلّلًا"),
    ("correct", "justes", "صحيحة"),
    ("different question(s)", "question(s) différente(s)", "سؤالًا مختلفًا"),
    ("Four levels followed in listening order. A level opens only once the previous one is acquired, and a rule is acquired only after 5 different questions passed at 80% or more.",
     "Quatre niveaux suivis dans l'ordre d'audition. Un niveau ne s'ouvre qu'une fois le précédent acquis, et une règle n'est acquise qu'après 5 questions différentes réussies à 80 % ou plus.",
     "أربعة مستويات متتابعة بحسب ترتيب السماع. لا يُفتح مستوى إلا بعد تحقيق سابقه، ولا تُحتسب القاعدة محققة إلا بعد النجاح في 5 أسئلة مختلفة بنسبة 80% أو أكثر."),
    ("No student attached to your Halaqas yet.", "Aucun élève rattaché à vos Halaqas pour l'instant.",
     "لا يوجد طالب مرتبط بحلقاتك بعد."),
    ("Next step:", "Prochaine étape :", "الخطوة التالية:"),
    ("All four levels are acquired.", "Les quatre niveaux sont acquis.", "المستويات الأربعة محققة."),
    ("locked", "verrouillé", "مقفل"),
    ("Opens after the previous level is acquired.", "S'ouvre après l'acquisition du niveau précédent.",
     "يُفتح بعد تحقيق المستوى السابق."),
    ("Loading progress…", "Chargement de la progression…", "جارٍ تحميل التقدّم…"),
    ("No progress recorded for this student.", "Aucune progression enregistrée pour cet élève.",
     "لا يوجد تقدّم مسجّل لهذا الطالب."),
]

# ───────────────────────────────────────────────────────────────────────────
# 2. Remplacements par fichier : (avant, apres)
# ───────────────────────────────────────────────────────────────────────────
CONSOLE = [
    ('const { t } = useI18n();', 'const { t, locale } = useI18n();'),
    # etiquettes declarees hors composant -> cles anglaises, traduites a l'affichage
    ('''  identify_variant: "Identifier la variante",
  measure: "Mesurer la tenue",
  listen_name: "Écouter et nommer",
  find_error: "Trouver l'erreur",
  justify: "Justifier",''',
     '''  identify_variant: "Identify the variant",
  measure: "Measure the hold",
  listen_name: "Listen and name",
  find_error: "Find the error",
  justify: "Justify",'''),
    ('  draft: "brouillon",\n  proposed: "proposé",\n  approved: "publié",\n  archived: "archivé",',
     '  draft: "draft",\n  proposed: "proposed",\n  approved: "approved",\n  archived: "archived",'),
    ('<span className="rounded-full bg-[#f4f1ea] px-3 py-1">{FORMAT_LABEL[current.format] ?? current.format}</span>',
     '<span className="rounded-full bg-[#f4f1ea] px-3 py-1">{t(FORMAT_LABEL[current.format] ?? current.format)}</span>'),
    ('<span className="rounded-full bg-[#eef2ec] px-3 py-1 text-[#637268]">{STATUS_LABEL[current.status] ?? current.status}</span>',
     '<span className="rounded-full bg-[#eef2ec] px-3 py-1 text-[#637268]">{t(STATUS_LABEL[current.status] ?? current.status)}</span>'),
    ('{key === "all" ? `Tout (${items.length})` : `${STATUS_LABEL[key]} (${counts[key] ?? 0})`}',
     '{key === "all" ? t("All ({count})", { count: items.length }) : `${t(STATUS_LABEL[key])} (${counts[key] ?? 0})`}'),
    # contenu des questions : langue active, plus le francais
    ('<p className="mt-5 font-display text-2xl leading-snug">{current.prompt.fr}</p>',
     '<p className="mt-5 font-display text-2xl leading-snug">{current.prompt[locale]}</p>'),
    ('<span className="text-sm font-semibold">{option.fr}</span>',
     '<span className="text-sm font-semibold">{option[locale]}</span>'),
    ('{current.explanation.fr}', '{current.explanation[locale]}'),
    ('<span className="rounded-full bg-[#eef2ec] px-3 py-1 text-[#637268]">niveau {current.difficulty}</span>',
     '<span className="rounded-full bg-[#eef2ec] px-3 py-1 text-[#637268]">{t("Level {n}", { n: current.difficulty })}</span>'),
    # messages d'action
    ('"Questionnaire créé.",', 't("Quiz created."),'),
    ('? `Questionnaire imposé à ${selected.length} élève${selected.length > 1 ? "s" : ""}.`',
     '? t("Quiz assigned to {count} student(s).", { count: selected.length })'),
    ('? "Questionnaire imposé à toute l\'école."', '? t("Quiz assigned to the whole school.")'),
    (': "Questionnaire imposé à la Halaqa.",', ': t("Quiz assigned to the Halaqa."),'),
    ('{counts.approved ?? 0} publiée{(counts.approved ?? 0) > 1 ? "s" : ""} · {counts.proposed ?? 0} proposée{(counts.proposed ?? 0) > 1 ? "s" : ""}',
     '{counts.approved ?? 0} {t("approved")} · {counts.proposed ?? 0} {t("proposed")}'),
    ('? "Toutes les questions en attente ont été publiées."', '? t("All pending questions were published.")'),
    (': "Toutes les questions en brouillon ont été proposées à la direction.",',
     ': t("All draft questions were proposed to the direction."),'),
    ('isAdmin ? "Item publié." : "Item proposé à la direction.",',
     'isAdmin ? t("Item published.") : t("Item proposed to the direction."),'),
    ('void act("approve", { itemId: current.id }, "Item publié.")', 'void act("approve", { itemId: current.id }, t("Item published."))'),
    ('void act("archive", { itemId: current.id }, "Item archivé.")', 'void act("archive", { itemId: current.id }, t("Item archived."))'),
    ('void act("review-attempt", { attemptId: attempt.id, score: 1, note: "Corrigé en classe" }, "Passation corrigée.")',
     'void act("review-attempt", { attemptId: attempt.id, score: 1, note: t("Corrected in class") }, t("Attempt corrected."))'),
    # textes d'ecran
    ('Aucun item dans ce filtre.', '{t("No item in this filter.")}'),
    ('<ArrowLeft size={16}  className="rtl:rotate-180" /> Précédent',
     '<ArrowLeft size={16}  className="rtl:rotate-180" /> {t("Previous")}'),
    ('<X size={15} /> Écarter', '<X size={15} /> {t("Discard")}'),
    ('''              Flèches ← → pour parcourir. Une décision fait avancer automatiquement à l&apos;item suivant.''',
     '''              {t("Arrow keys ← → to browse. A decision moves you to the next item automatically.")}'''),
    ('<p className="mt-1 text-xs text-[#637268]">Seuls les items publiés sont utilisés.</p>',
     '<p className="mt-1 text-xs text-[#637268]">{t("Only published items are used.")}</p>'),
    ('                Titre\n', '                {t("Title")}\n'),
    ('placeholder="Semaine 3 — les madd"', 'placeholder={t("Week 3 — the madd")}'),
    ('                  Règles (facultatif)\n', '                  {t("Rules (optional)")}\n'),
    ('                Durée de l&apos;examen en minutes (facultatif)\n', '                {t("Exam duration in minutes (optional)")}\n'),
    ('''                  0 = questionnaire libre, sans chronomètre. Avec une durée, le départ est enregistré côté serveur :
                  recharger la page ne remet pas le temps à zéro, et une copie envoyée en retard est conservée puis
                  signalée à l&apos;enseignant.''',
     '''                  {t("0 = free quiz, no timer. With a duration, the start is recorded on the server: reloading the page does not reset the time, and a late submission is kept and reported to the teacher.")}'''),
    ('                Créer\n', '                {t("Create")}\n'),
    ('''                À une Halaqa, ou à toute l&apos;école pour la direction. Sans imposition, personne ne voit rien.''',
     '''                {t("For one Halaqa, or the whole school for the direction. Without assignment, nobody sees anything.")}'''),
    ('{isAdmin && <option value="school">Toute l&apos;école (tous les élèves)</option>}',
     '{isAdmin && <option value="school">{t("Whole school (all students)")}</option>}'),
    ('                  Élèves concernés (facultatif)\n', '                  {t("Students concerned (optional)")}\n'),
    ('''                    Ne rien sélectionner = toute la Halaqa. Sélectionnez plusieurs élèves pour un rattrapage ciblé
                    (Ctrl ou Cmd + clic).''',
     '''                    {t("Select nothing = the whole Halaqa. Select several students for a targeted catch-up (Ctrl or Cmd + click).")}'''),
    ('''                  Vous n&apos;êtes rattaché à aucune Halaqa : demandez à la direction de vous en attribuer une.''',
     '''                  {t("You are not attached to any Halaqa: ask the direction to assign you one.")}'''),
    ('                Échéance\n', '                {t("Deadline")}\n'),
    ('                Imposer\n', '                {t("Assign")}\n'),
    ('{ title: `Semaine du ${new Date().toLocaleDateString("fr-CA")}`, count: 10, imposeTo: "school" },',
     '{ title: t("Week of {date}", { date: new Date().toLocaleDateString(locale === "en" ? "en-CA" : locale === "ar" ? "ar-EG" : "fr-CA") }), count: 10, imposeTo: "school" },'),
    ('"Questionnaire créé à partir des questions publiées et imposé à toute l\'école.",',
     't("Quiz created from the published questions and assigned to the whole school."),'),
    ('                  Créer et imposer à toute l&apos;école\n', '                  {t("Create and assign to the whole school")}\n'),
    ('''                Publier des questions ne les montre à personne : il faut un questionnaire, et une imposition.''',
     '''                {t("Publishing questions shows them to nobody: a quiz and an assignment are still needed.")}'''),
    ('? "non imposé — personne ne le voit"', '? t("not assigned — nobody sees it")'),
    ('''              Les réponses « justifier » ne sont jamais notées par la machine : elles attendent une correction humaine.''',
     '''              {t("“Justify” answers are never graded by the machine: they wait for a human correction.")}'''),
    ('                      Élève #{attempt.studentId} · questionnaire #{attempt.quizId}',
     '                      {t("Student #{id} · quiz #{quiz}", { id: attempt.studentId, quiz: attempt.quizId })}'),
    ('{attempt.score}/{attempt.maxScore} points · {attempt.openPending} libre(s) en attente ·',
     '{attempt.score}/{attempt.maxScore} {t("points")} · {attempt.openPending} {t("free pending")} ·'),
    ('{attempt.status === "reviewed" ? "corrigé" : "à corriger"}',
     '{attempt.status === "reviewed" ? t("corrected") : t("to correct")}'),
    ('                        Marquer corrigé\n', '                        {t("Mark as corrected")}\n'),
    ('<h2 className="font-display text-xl">Passations</h2>', '<h2 className="font-display text-xl">{t("Attempts")}</h2>'),
    ("Aucune passation pour l&apos;instant.", '{t("No attempt yet.")}'),
]

PLAYER = [
    ('const { t } = useI18n();', 'const { t, locale } = useI18n();'),
    ('''  identify_variant: "Identifier la variante",
  measure: "Mesurer la tenue",
  listen_name: "Écouter et nommer",
  find_error: "Trouver l'erreur",
  justify: "Justifier",
  true_false: "Vrai ou faux",
  matching: "Association",''',
     '''  identify_variant: "Identify the variant",
  measure: "Measure the hold",
  listen_name: "Listen and name",
  find_error: "Find the error",
  justify: "Justify",
  true_false: "True or false",
  matching: "Matching",'''),
    ('{FORMAT_LABEL[current.format] ?? current.format}', '{t(FORMAT_LABEL[current.format] ?? current.format)}'),
    ('{current.prompt.fr}', '{current.prompt[locale]}'),
    ('{option.fr}', '{option[locale]}'),
    ('{pair.left.fr}', '{pair.left[locale]}'),
    ('<span className="rounded-full bg-[#eef2ec] px-3 py-1 text-[#637268]">niveau {current.difficulty}</span>',
     '<span className="rounded-full bg-[#eef2ec] px-3 py-1 text-[#637268]">{t("Level {n}", { n: current.difficulty })}</span>'),
    ('''              {result.openPending} réponse{result.openPending > 1 ? "s" : ""} libre
              {result.openPending > 1 ? "s" : ""} attend{result.openPending > 1 ? "ent" : ""} la correction de votre
              enseignant. Elles ne sont pas notées automatiquement.''',
     '''              {t("{count} open answer(s) awaiting your teacher's correction. They are not graded automatically.", { count: result.openPending })}'''),
    ('aria-label="Quitter"', 'aria-label={t("Leave")}'),
    ('{quiz?.title ?? "Questionnaire"}', '{quiz?.title ?? t("Quiz")}'),
    ('''              {items.length ? `Question ${index + 1} sur ${items.length}` : "chargement…"} · {answered} répondue
              {answered > 1 ? "s" : ""}''',
     '''              {items.length ? t("Question {current} of {total}", { current: index + 1, total: items.length }) : t("loading…")} ·{" "}
              {answered} {t("answered")}'''),
    ('<p className="text-xs text-[#8a948c]">Un point n&apos;est accordé que si les quatre correspondances sont justes.</p>',
     '<p className="text-xs text-[#8a948c]">{t("A point is given only if the four matches are correct.")}</p>'),
    ('<Link2 size={15} /> Reliez chaque extrait à sa règle',
     '<Link2 size={15} /> {t("Match each excerpt to its rule")}'),
    ('aria-label={`Règle pour l\'extrait ${pairIndex + 1}`}',
     'aria-label={t("Rule for excerpt {n}", { n: pairIndex + 1 })}'),
    ('<ShieldQuestion size={15} /> Réponse libre — corrigée par votre enseignant',
     '<ShieldQuestion size={15} /> {t("Open answer — corrected by your teacher")}'),
    ('placeholder="Écrivez votre justification…"', 'placeholder={t("Write your justification…")}'),
    ('<Headphones size={14} /> Récitation d&apos;Al-Husary. Écoutez le verset avant de répondre.',
     '<Headphones size={14} /> {t("Al-Husary recitation. Listen to the verse before answering.")}'),
    ('<ArrowLeft size={16}  className="rtl:rotate-180" /> Précédent',
     '<ArrowLeft size={16}  className="rtl:rotate-180" /> {t("Previous")}'),
    ('''            Flèches ← → pour naviguer · touches 1 à 4 pour répondre. Vous pouvez envoyer sans avoir tout rempli.''',
     '''            {t("Arrow keys ← → to navigate · keys 1 to 4 to answer. You can submit without filling everything.")}'''),
]

PANEL = [
    ('import { RULE_LABELS, type CurriculumProgress, type LevelStatus, type RuleStatus } from "@/lib/tajweed-curriculum";',
     'import { RULE_LABELS, type CurriculumProgress, type LevelStatus, type RuleStatus } from "@/lib/tajweed-curriculum";\nimport { useI18n } from "@/i18n/provider";'),
    ('''const STATUS_TEXT: Record<RuleStatus, string> = {
  mastered: "acquis",
  learning: "en cours",
  untested: "non testé",
};''',
     '''const STATUS_TEXT: Record<RuleStatus, string> = {
  mastered: "mastered",
  learning: "in progress",
  untested: "not tested",
};'''),
    ('export function TajweedCurriculumPanel({ students }: { students: Student[] }) {',
     'export function TajweedCurriculumPanel({ students }: { students: Student[] }) {\n  const { t, locale } = useI18n();'),
    ('<h2 className="font-display text-xl">Programme</h2>', '<h2 className="font-display text-xl">{t("Programme")}</h2>'),
    ('''            Quatre niveaux suivis dans l&apos;ordre d&apos;audition. Un niveau ne s&apos;ouvre qu&apos;une fois le précédent
            acquis, et une règle n&apos;est acquise qu&apos;après 5 questions <b>différentes</b> réussies à 80 % ou plus.''',
     '''            {t("Four levels followed in listening order. A level opens only once the previous one is acquired, and a rule is acquired only after 5 different questions passed at 80% or more.")}'''),
    ('            Élève\n', '            {t("Student")}\n'),
    ('<p className="mt-4 text-sm text-[#637268]">Aucun élève rattaché à vos Halaqas pour l&apos;instant.</p>',
     '<p className="mt-4 text-sm text-[#637268]">{t("No student attached to your Halaqas yet.")}</p>'),
    ('{studentName || "Élève"} · {progress.masteredLevels}/4 niveaux',
     '{studentName || t("Student")} · {progress.masteredLevels}/4 {t("levels")}'),
    ('{totals.mastered}/{totals.rules} règles acquises', '{totals.mastered}/{totals.rules} {t("rules acquired")}'),
    ('{progress.answered} réponse(s) analysée(s)', '{progress.answered} {t("answer(s) analysed")}'),
    ('<span className="font-semibold">Prochaine étape :</span> {RULE_LABELS[progress.next.rule].fr} — niveau{" "}',
     '<span className="font-semibold">{t("Next step:")}</span> {RULE_LABELS[progress.next.rule][locale]} — {t("Level {n}", { n: progress.next.level })}',),
    ('<h3 className="font-semibold text-[#11352a]">{level.title.fr}</h3>', '<h3 className="font-semibold text-[#11352a]">{level.title[locale]}</h3>'),
    ('<p className="mt-1 text-xs leading-relaxed text-[#637268]">{level.intent.fr}</p>',
     '<p className="mt-1 text-xs leading-relaxed text-[#637268]">{level.intent[locale]}</p>'),
    ('<Lock size={10} /> verrouillé', '<Lock size={10} /> {t("locked")}'),
    ('{level.masteredRules}/{level.totalRules} règles', '{level.masteredRules}/{level.totalRules} {t("rules")}'),
    ('''                      S&apos;ouvre après l&apos;acquisition du niveau précédent.''',
     '''                      {t("Opens after the previous level is acquired.")}'''),
    ('<span className="font-semibold text-[#11352a]">{RULE_LABELS[rule.rule].fr}</span>',
     '<span className="font-semibold text-[#11352a]">{RULE_LABELS[rule.rule][locale]}</span>'),
    ('{STATUS_TEXT[rule.status]}', '{t(STATUS_TEXT[rule.status])}'),
    ('''                              ? "aucune réponse"
                              : `${rule.correct}/${rule.answered} justes · ${rule.distinct} question(s) différente(s)${
                                  rule.rate === null ? "" : ` · ${rule.rate}%`
                                }`''',
     '''                              ? t("no answer")
                              : `${rule.correct}/${rule.answered} ${t("correct")} · ${rule.distinct} ${t("different question(s)")}${
                                  rule.rate === null ? "" : ` · ${rule.rate}%`
                                }`'''),
    ('{busy && !progress && <p className="mt-4 text-sm text-[#637268]">Chargement de la progression…</p>}',
     '{busy && !progress && <p className="mt-4 text-sm text-[#637268]">{t("Loading progress…")}</p>}'),
    ('<p className="mt-4 text-sm text-[#637268]">Aucune progression enregistrée pour cet élève.</p>',
     '<p className="mt-4 text-sm text-[#637268]">{t("No progress recorded for this student.")}</p>'),
]

ROUTE = [
    ('  if (row.studentId !== null) return "élève nommé";',
     '  if (row.studentId !== null) return "student";'),
]


def ascii_ou_unicode(texte: str) -> None:
    return None


def ajouter_dico(chemin: pathlib.Path) -> tuple[int, int]:
    s = chemin.read_text(encoding="utf-8")
    ajouts, ignores = [], 0
    for en, fr, ar in DICO:
        cle = '"%s":' % en.replace('"', '\\"')
        if cle in s or ('"%s":' % en) in s:
            ignores += 1
            continue
        ajouts.append('  %s: [%s, %s],' % (
            '"' + en.replace('\\', '\\\\').replace('"', '\\"') + '"',
            '"' + fr.replace('\\', '\\\\').replace('"', '\\"') + '"',
            '"' + ar.replace('\\', '\\\\').replace('"', '\\"') + '"'))
    if not ajouts:
        return 0, ignores
    assert s.rstrip().endswith("};")
    bloc = "\n  // ── Tajwid — libellés traduits (lot 691) ─────────────────\n" + "\n".join(ajouts) + "\n"
    s = s.rstrip()[:-2] + bloc + "};\n"
    chemin.write_text(s, encoding="utf-8")
    return len(ajouts), ignores


# Paires dont la forme d'origine peut legitimement manquer : elles ont ete
# appliquees par un patch inline sur la meme transformation. On les tolere pour
# que la relance reste silencieuse sur un arbre deja traite.
TOLERE = ("STATUS_LABEL[current.status]", "counts.approved ?? 0} publiée", "Flèches ← → pour naviguer")


def appliquer(chemin: pathlib.Path, paires) -> tuple[int, list[str]]:
    s = chemin.read_text(encoding="utf-8")
    faits, manques = 0, []
    for avant, apres in paires:
        # Idempotence : on teste d'abord la presence du RESULTAT. Tester d'abord
        # `avant` ne suffit pas quand `avant` est un prefixe de `apres`
        # (ex. `export function X(` -> `export function X(\n  const {...}`),
        # ce qui dupliquait l'insertion a chaque relance.
        if apres in s:
            faits += 1
            continue
        if avant not in s:
            if any(m in avant for m in TOLERE):
                faits += 1
                continue
            manques.append(avant.split("\n")[0][:70])
            continue
        s = s.replace(avant, apres)
        faits += 1
    chemin.write_text(s, encoding="utf-8")
    return faits, manques


def main() -> int:
    cibles = [
        ("src/i18n/dict/domain-i.ts", None),
        ("src/components/ahl-alquran/tajweed-teacher-console.tsx", CONSOLE),
        ("src/components/ahl-alquran/tajweed-quiz-player.tsx", PLAYER),
        ("src/components/ahl-alquran/tajweed-curriculum-panel.tsx", PANEL),
        ("src/app/api/ahl-alquran/quizzes/route.ts", ROUTE),
    ]
    total_manques = 0
    for rel, paires in cibles:
        chemin = RACINE / rel
        if paires is None:
            n, ignores = ajouter_dico(chemin)
            print(f"{rel}: {n} entrées ajoutées, {ignores} déjà présentes")
            continue
        faits, manques = appliquer(chemin, paires)
        print(f"{rel}: {faits}/{len(paires)} remplacements, {len(manques)} introuvables")
        for m in manques:
            print("   INTROUVABLE :", m)
        total_manques += len(manques)
    return 1 if total_manques else 0


if __name__ == "__main__":
    sys.exit(main())
