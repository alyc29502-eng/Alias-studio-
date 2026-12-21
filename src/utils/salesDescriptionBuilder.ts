import { Book, BookType } from '../types/book';
import { getBookStoreLabel, sanitizeStoreUrl } from './storeCta';

interface SalesCopyProfileFr {
  categoryLabel: string;
  hookAngle: string;
  readerPain: string;
  transformation: string;
  targetProfiles: string[];
  trustPillars: string[];
  loyaltyCta: string;
}

const TYPE_PROMISES_FR: Record<BookType, SalesCopyProfileFr> = {
  roman: {
    categoryLabel: 'roman immersif et mémorable',
    hookAngle:
      'Dès les premières lignes, laissez le quotidien s’effacer et entrez dans une histoire dont chaque scène vous retient jusqu’à la dernière page.',
    readerPain:
      'Trop de récits promettent du suspense ou de l’émotion, puis s’essoufflent au bout de deux chapitres avec des personnages plats et des rebondissements prévisibles.',
    transformation:
      'Ici, chaque chapitre resserre la tension, approfondit les dilemmes humains et vous fait vivre les choix des personnages comme si vous étiez à leurs côtés.',
    targetProfiles: [
      'Les passionnés de récits vivants qui cherchent une vraie immersion émotionnelle dès l’ouverture.',
      'Les lecteurs exigeants qui veulent des personnages nuancés et une intrigue tenue de bout en bout.',
      'Celles et ceux qui aiment retrouver le plaisir pur d’un livre qu’on ne veut plus lâcher le soir.',
    ],
    trustPillars: [
      'Une progression dramatique maîtrisée, sans longueurs artificielles ni remplissage.',
      'Des scènes visuelles et sensorielles qui restent en mémoire longtemps après la fin du livre.',
      'Un format fluide, idéal pour lire d’une traite ou savourer chapitre après chapitre.',
    ],
    loyaltyCta:
      'Offrez-vous dès maintenant votre exemplaire et découvrez une plume pensée pour vous accompagner sur la durée.',
  },
  guide: {
    categoryLabel: 'guide pratique orienté résultats concrets',
    hookAngle:
      'Arrêtez d’accumuler des conseils dispersés et contradictoires : suivez enfin une feuille de route claire, ordonnée et immédiatement applicable.',
    readerPain:
      'Lorsqu’on cherche une méthode fiable, on perd souvent des semaines à tester des astuces incomplètes, trop théoriques ou impossibles à mettre en œuvre seul.',
    transformation:
      'Cet ouvrage rassemble l’essentiel au même endroit : vous savez exactement quoi faire, dans quel ordre, pourquoi cela fonctionne et comment éviter les pièges courants.',
    targetProfiles: [
      'Les personnes décidées à passer de la simple intention à des actions concrètes et régulières.',
      'Les débutants motivés qui veulent des bases saines sans jargon intimidant.',
      'Les profils avancés en quête d’une référence claire pour gagner du temps et fiabiliser leurs résultats.',
    ],
    trustPillars: [
      'Une approche pragmatique étape par étape, directement utilisable dans la vraie vie.',
      'Des explications limpides qui vont droit au but sans discours creux.',
      'Un manuel de référence vers lequel vous reviendrez à chaque nouvelle étape de votre parcours.',
    ],
    loyaltyCta:
      'Passez à l’action aujourd’hui : téléchargez ce guide et gardez-le à portée de main comme allié durable de vos projets.',
  },
  professionnel: {
    categoryLabel: 'ouvrage professionnel et stratégique de référence',
    hookAngle:
      'Prenez des décisions plus rapides, plus sûres et plus rentables grâce à des cadres d’analyse structurés pour le terrain.',
    readerPain:
      'Dans un environnement professionnel exigeant, l’improvisation coûte cher : il manque souvent un document structuré qui relie vision stratégique et exécution quotidienne.',
    transformation:
      'Vous repartez avec des grilles de lecture claires, des leviers actionnables immédiatement et une méthode solide pour piloter vos projets avec autorité.',
    targetProfiles: [
      'Entrepreneurs, dirigeants et indépendants qui veulent structurer leur croissance sans improviser.',
      'Managers, chefs de projet et cadres soucieux d’élever le niveau d’exécution de leurs équipes.',
      'Professionnels ambitieux qui investissent dans des ressources sérieuses et durables.',
    ],
    trustPillars: [
      'Zéro théorie déconnectée : chaque concept est relié à une mise en pratique professionnelle.',
      'Une structure claire conçue pour être consultée rapidement avant une décision ou une réunion clé.',
      'Un investissement durable qui continue d’apporter de la valeur bien après la première lecture.',
    ],
    loyaltyCta:
      'Équipez-vous dès maintenant de cette référence professionnelle et transformez chaque lecture en avantage concret.',
  },
  motivation: {
    categoryLabel: 'programme de transformation personnelle et de discipline',
    hookAngle:
      'Ce livre n’est pas une dose d’enthousiasme éphémère : c’est un déclencheur concret pour reprendre la maîtrise de votre énergie, de vos choix et de votre constance.',
    readerPain:
      'Beaucoup de lecteurs lisent des phrases inspirantes le matin, puis retombent dans les mêmes blocages dès le lendemain faute de système réaliste.',
    transformation:
      'Pas à pas, vous apprenez à transformer vos objectifs en routines simples, à traverser les moments de doute et à bâtir une progression visible semaine après semaine.',
    targetProfiles: [
      'Celles et ceux qui sentent qu’ils valent mieux que leur rythme actuel et veulent passer un cap.',
      'Les esprits déterminés qui cherchent de la clarté mentale et une discipline apaisée, sans culpabilité.',
      'Les fidèles lecteurs d’ouvrages de développement personnel qui veulent enfin de la substance réelle.',
    ],
    trustPillars: [
      'Un ton sincère, direct et exigeant qui vous respecte et vous pousse à agir.',
      'Des principes applicables dès la première heure suivant la lecture.',
      'Un compagnon de route que vous relirez chaque fois que vous aurez besoin de recentrer vos priorités.',
    ],
    loyaltyCta:
      'Faites le premier pas aujourd’hui : procurez-vous cet ouvrage et ancrez des habitudes qui durent toute l’année.',
  },
  religieux: {
    categoryLabel: 'ouvrage spirituel fidèle et apaisant',
    hookAngle:
      'Nourrissez votre cœur, éclairez votre compréhension et retrouvez des repères spirituels solides pour traverser chaque journée avec sérénité.',
    readerPain:
      'Dans le tumulte quotidien, il est difficile de trouver des textes à la fois rigoureux, respectueux de la tradition et profondément accessibles au cœur.',
    transformation:
      'Chaque page vous invite à la méditation lucide, renforce votre ancrage spirituel et traduit les enseignements en attitudes justes au quotidien.',
    targetProfiles: [
      'Les croyants et chercheurs de sens désireux d’approfondir leur cheminement intérieur avec sérieux.',
      'Les familles souhaitant disposer d’une lecture édifiante, claire et respectueuse des valeurs essentielles.',
      'Les lecteurs en quête de paix intérieure, de repères moraux et de constance spirituelle.',
    ],
    trustPillars: [
      'Un traitement respectueux, structuré et dénué de sensationnalisme.',
      'Une langue claire qui invite autant à la réflexion qu’à la mise en pratique dans le comportement.',
      'Un livre précieux à conserver, méditer et transmettre autour de soi.',
    ],
    loyaltyCta:
      'Téléchargez votre exemplaire dès aujourd’hui et laissez ces pages accompagner durablement votre cheminement.',
  },
  scolaire: {
    categoryLabel: 'manuel pédagogique clair et structuré',
    hookAngle:
      'Comprenez enfin les mécanismes fondamentaux sans vous perdre dans des formules obscures ou des cours mal organisés.',
    readerPain:
      'Lorsque les notions s’enchaînent trop vite, le découragement s’installe vite et les révisions deviennent une corvée stressante.',
    transformation:
      'Chaque notion est expliquée avec méthode, illustrée par des exemples concrets et organisée pour ancrer durablement les réflexes attendus aux examens.',
    targetProfiles: [
      'Élèves, lycéens et étudiants souhaitant consolider leurs bases et gagner en confiance.',
      'Parents et répétiteurs cherchant un support fiable, progressif et facile à suivre.',
      'Autodidactes curieux qui veulent réapprendre sérieusement avec un fil conducteur limpide.',
    ],
    trustPillars: [
      'Progression logique du plus simple au plus avancé, sans sauter d’étape.',
      'Vocabulaire précis accompagné d’explications accessibles.',
      'Support idéal pour réviser efficacement tout au long de l’année.',
    ],
    loyaltyCta:
      'Ajoutez ce manuel à votre bibliothèque numérique dès maintenant et abordez vos révisions avec sérénité.',
  },
  expose: {
    categoryLabel: 'dossier complet et exposé prêt à présenter',
    hookAngle:
      'Maîtrisez votre sujet sous tous ses angles avec une argumentation structurée, claire et convaincante devant n’importe quel auditoire.',
    readerPain:
      'Préparer un dossier solide prend un temps considérable lorsqu’il faut trier les idées clés, structurer un plan cohérent et anticiper les questions du jury ou du professeur.',
    transformation:
      'Vous disposez immédiatement d’un exposé clair, articulé autour d’une problématique nette, d’arguments étayés et de réponses solides aux questions fréquentes.',
    targetProfiles: [
      'Étudiants, lycéens et candidats préparant une présentation orale ou un dossier noté.',
      'Formateurs et intervenants recherchant une synthèse structurée et fiable.',
      'Lecteurs curieux voulant comprendre un thème complet en un minimum de temps.',
    ],
    trustPillars: [
      'Plan rigoureux avec transitions fluides, facile à mémoriser et à exposer.',
      'Arguments précis et vocabulaire juste, prêts pour l’oral comme pour l’écrit.',
      'Gain de temps considérable sans sacrifier la profondeur intellectuelle.',
    ],
    loyaltyCta:
      'Téléchargez ce dossier dès maintenant et préparez votre présentation avec une longueur d’avance.',
  },
  jeunesse: {
    categoryLabel: 'livre jeunesse chaleureux et éducatif',
    hookAngle:
      'Offrez un vrai moment de lecture complice qui éveille la curiosité, nourrit l’imagination et transmet de belles valeurs sans jamais ennuyer.',
    readerPain:
      'Beaucoup de contenus destinés aux plus jeunes misent sur la facilité visuelle au détriment du sens, du vocabulaire et de la qualité du récit.',
    transformation:
      'Chaque page stimule l’émerveillement, encourage le goût de lire et crée des souvenirs précieux partagés en famille.',
    targetProfiles: [
      'Jeunes lecteurs curieux avides de découvertes, d’aventures et d’images parlantes.',
      'Parents, grands-parents et enseignants en quête de lectures saines, positives et intelligentes.',
      'Familles désireuses d’instaurer un rituel de lecture chaleureux et fidèle.',
    ],
    trustPillars: [
      'Langage accessible, expressif et respectueux de l’intelligence des jeunes lecteurs.',
      'Valeurs positives portées naturellement par l’histoire, sans ton moralisateur.',
      'Format agréable pour lire seul ou à voix haute ensemble.',
    ],
    loyaltyCta:
      'Téléchargez cet ouvrage dès aujourd’hui et partagez un beau moment d’évasion et de lecture.',
  },
  conte: {
    categoryLabel: 'conte intemporel riche en images et en sagesse',
    hookAngle:
      'Laissez-vous porter par la magie d’un récit qui charme l’imagination tout en déposant une sagesse durable au creux de l’esprit.',
    readerPain:
      'On oublie vite les histoires sans âme ; seuls demeurent les contes qui parlent à la fois au cœur de l’enfant et à la lucidité de l’adulte.',
    transformation:
      'Vous savourez une narration musicale, pleine de symboles vivants, qui apaise, divertit et inspire longtemps après avoir refermé le livre.',
    targetProfiles: [
      'Amoureux de contes authentiques, de symbolisme et de belles histoires à transmettre.',
      'Parents et conteurs qui aiment lire à voix haute des récits captivants.',
      'Lecteurs cherchant une respiration poétique et profonde loin du bruit quotidien.',
    ],
    trustPillars: [
      'Style fluide et évocateur, taillé pour le plaisir de la lecture silencieuse ou partagée.',
      'Morale et portée humaine subtiles qui résonnent à tout âge.',
      'Un trésor littéraire à relire et offrir sans modération.',
    ],
    loyaltyCta:
      'Ouvrez ce conte dès maintenant et laissez la magie du récit opérer dès la première page.',
  },
  philosophie: {
    categoryLabel: 'essai de réflexion lucide et profonde',
    hookAngle:
      'Prenez de la hauteur sur le bruit ambiant et interrogez les grandes questions humaines avec rigueur, nuances et liberté d’esprit.',
    readerPain:
      'Entre opinions hâtives et ouvrages universitaires hermétiques, il manque souvent des essais clairs capables d’éclairer vraiment la pensée.',
    transformation:
      'Cet essai vous invite à affiner votre discernement, à relier les idées essentielles à la vie concrète et à penser par vous-même avec sérénité.',
    targetProfiles: [
      'Esprits curieux et lecteurs exigeants qui aiment comprendre en profondeur plutôt que survoler.',
      'Étudiants et passionnés d’humanités en quête de repères conceptuels limpides.',
      'Lecteurs fidèles d’essais qui veulent des pages qui font grandir intérieurement.',
    ],
    trustPillars: [
      'Argumentation progressive, honnête et nuancée, sans raccourcis faciles.',
      'Prose claire qui rend les concepts exigeants accessibles et stimulants.',
      'Un texte à annoter, méditer et relire au fil des saisons de votre réflexion.',
    ],
    loyaltyCta:
      'Procurez-vous cet essai dès aujourd’hui et nourrissez durablement votre esprit critique.',
  },
  entretien_physique: {
    categoryLabel: 'programme complet d’entretien physique, mobilité et vitalité durable',
    hookAngle:
      'Retrouvez une forme physique solide, une mobilité fluide et une progression mesurable semaine après semaine grâce à des séances structurées et réalistes.',
    readerPain:
      'Entre routines extrêmes intenable au bout de dix jours et conseils contradictoires sans repères techniques, on finit souvent par se blesser ou abandonner faute de progression claire.',
    transformation:
      'Vous disposez enfin d’une méthode complète et progressive : technique juste de chaque mouvement, volume adapté à votre niveau, progression chiffrée et récupération maîtrisée pour durer toute l’année.',
    targetProfiles: [
      'Débutants et pratiquants en reprise voulant bâtir des bases solides sans blessure articulaire.',
      'Sportifs autonomes à la maison ou en salle cherchant un programme structuré (force, cardio, mobilité).',
      'Personnes soucieuses de préserver leur posture, leur énergie quotidienne et leur longévité physique.',
    ],
    trustPillars: [
      'Exécution biomécanique claire : posture, respiration, tempo, séries et temps de repos expliqués.',
      'Variantes progressives du niveau débutant au niveau avancé pour progresser à son rythme.',
      'Approche saine et réaliste axée sur la régularité et la prévention, sans promesses irréalistes.',
    ],
    loyaltyCta:
      'Téléchargez votre programme dès maintenant et transformez votre condition physique avec constance et sécurité.',
  },
  formation: {
    categoryLabel: 'formation numérique complète en modules et ateliers pratiques',
    hookAngle:
      'Passez enfin de la théorie dispersée à une maîtrise concrète et opérationnelle grâce à un parcours de formation structuré module par module.',
    readerPain:
      'Trop de tutoriels gratuits ou de guides survolés laissent des zones d’ombre entre les étapes : on comprend le principe, mais on bloque au moment de passer réellement à l’exécution.',
    transformation:
      'Chaque module vous donne d’abord l’objectif exact, puis la démonstration pas à pas sur un cas réel, un atelier pratique pour vous entraîner et des critères clairs pour vérifier votre maîtrise.',
    targetProfiles: [
      'Apprenants autonomes qui veulent acquérir une compétence monnayable ou métier de A à Z sans perdre des mois.',
      'Praticiens et indépendants souhaitant structurer leurs méthodes avec des exercices guidés et vérifiables.',
      'Acheteurs de formations numériques (Chariow, KDP, boutiques digitales) exigeant du contenu concret et directement applicable.',
    ],
    trustPillars: [
      'Progression pédagogique par modules : prérequis, démonstrations pas à pas et ateliers pratiques.',
      'Repères d’auto-évaluation et erreurs fréquentes expliquées pour progresser en totale autonomie.',
      'Format numérique clair, prêt à consulter à votre rythme sur téléphone, tablette ou ordinateur.',
    ],
    loyaltyCta:
      'Accédez dès maintenant à cette formation complète et mettez en pratique votre premier module dès aujourd’hui.',
  },
  remede: {
    categoryLabel: 'guide pratique de remèdes naturels, plantes et bien-être',
    hookAngle:
      'Retrouvez dans un seul ouvrage sérieux l’usage concret des remèdes naturels, leurs modes de préparation clairs et les précautions indispensables pour protéger votre santé.',
    readerPain:
      'Entre recettes hasardeuses trouvées au hasard sur internet et promesses exagérées, il est souvent risqué de savoir quelles plantes préparer, à quel moment et avec quelles précautions.',
    transformation:
      'Vous disposez enfin de repères ordonnés, responsables et faciles à consulter : ingrédients précis, gestes de préparation expliqués simplement, limites d’usage et signaux qui exigent un avis médical.',
    targetProfiles: [
      'Familles et particuliers qui souhaitent entretenir leur bien-être naturel avec sérieux et prudence.',
      'Passionnés de phytothérapie traditionnelle cherchant un guide clair plutôt que des rumeurs éparses.',
      'Lecteurs soucieux de conjuguer connaissances naturelles authentiques et responsabilité sanitaire.',
    ],
    trustPillars: [
      'Préparations expliquées étape par étape, avec clarté sur les usages courants et les contre-indications.',
      'Approche honnête et rigoureuse : zéro promesse miracle, priorité absolue à la justesse et à la sécurité.',
      'Un répertoire pratique que toute la famille peut consulter rapidement tout au long de l’année.',
    ],
    loyaltyCta:
      'Ajoutez dès maintenant ce guide naturel à votre bibliothèque et gardez des repères sûrs et fiables toujours sous la main.',
  },
  autre: {
    categoryLabel: 'ouvrage complet conçu pour une lecture à forte valeur',
    hookAngle:
      'Découvrez un livre pensé du début à la fin pour répondre clairement à vos attentes et vous offrir une lecture aussi utile que plaisante.',
    readerPain:
      'Trop d’ouvrages étirent une idée simple sur des dizaines de pages creuses sans jamais livrer l’essentiel.',
    transformation:
      'Ici, chaque chapitre apporte une brique concrète, claire et bien ordonnée pour que vous refermiez ce livre pleinement satisfait.',
    targetProfiles: [
      'Lecteurs curieux qui privilégient la qualité du fond et la clarté de l’expression.',
      'Personnes à la recherche d’un document complet, lisible partout et directement exploitable.',
      'Acheteurs exigeants qui aiment soutenir des ouvrages sérieux et bien construits.',
    ],
    trustPillars: [
      'Contenu structuré, cohérent et vérifié avec soin pour une lecture fluide.',
      'Format numérique pratique à consulter sur téléphone, tablette, ordinateur ou liseuse.',
      'Une lecture de qualité qui donne envie de découvrir les prochains titres de l’auteur.',
    ],
    loyaltyCta:
      'Téléchargez votre exemplaire dès maintenant et profitez d’une lecture enrichissante dès les premières minutes.',
  },
};

function cleanSentence(text: string): string {
  return (text || '').replace(/\s+/g, ' ').trim();
}

function stripMarkdown(text: string): string {
  return cleanSentence(
    (text || '')
      .replace(/^#{1,4}\s+/gm, '')
      .replace(/[*_`>#]/g, ' ')
  );
}

function stripTrailingPunctuation(text: string): string {
  return cleanSentence(text).replace(/[.!?:;]+$/, '');
}

function buildChapterDigest(book: Book, maxChapters = 10): string[] {
  const chapters = (book.chapters || []).slice(0, maxChapters);
  return chapters.map((ch) => {
    const chTitle = cleanSentence(ch.title) || `Chapitre ${ch.number}`;
    const rawDetail =
      cleanSentence(ch.objective || '') ||
      stripMarkdown((ch.paragraphs || []).find((p) => p && !/^#{1,4}\s+/.test(p.trim())) || '');
    const shortDetail =
      rawDetail.length > 145
        ? `${rawDetail.slice(0, 142).replace(/\s+\S*$/, '')}…`
        : rawDetail;
    return shortDetail && shortDetail.toLowerCase() !== chTitle.toLowerCase()
      ? `• ${chTitle} — ${shortDetail}`
      : `• ${chTitle}`;
  });
}

/**
 * Construit instantanément une description commerciale longue, structurée et hautement ciblée,
 * conçue pour transformer un visiteur curieux en lecteur conquis puis en client fidèle,
 * sans jamais inventer de faux chiffres, faux prix ni faux témoignages.
 */
export function buildPersuasiveSalesDescription(book: Book): string {
  const isEnglish = (book.language || '').toLowerCase().startsWith('en');
  const title = cleanSentence(book.title) || (isEnglish ? 'Untitled Book' : 'Livre numérique');
  const subtitle = cleanSentence(book.subtitle || '');
  const rawDesc = cleanSentence(book.description || '');
  const exactSubject = cleanSentence(book.specification?.exactSubject || '');
  const audience = cleanSentence(book.targetAudience || '');
  const chapterDigests = buildChapterDigest(book, 10);
  const totalChapters = (book.chapters || []).length;
  const totalPagesHint = book.totalPagesActual || book.targetPages || 0;

  if (isEnglish) {
    const firstExcerpt = stripMarkdown(book.chapters?.[0]?.paragraphs?.[0] || '').slice(0, 280);
    const introBody =
      rawDesc && rawDesc.length > 30
        ? rawDesc
        : exactSubject || firstExcerpt || `Discover a thorough, structured guide dedicated to ${title}.`;

    const lines: string[] = [];
    lines.push(
      subtitle
        ? `★ ${title} — ${stripTrailingPunctuation(subtitle)}`
        : `★ ${title}: The Clear, Deeply Practical Resource You Have Been Looking For`
    );
    lines.push('');
    lines.push(
      `If you want real answers, clarity from page one, and ideas you can actually trust and reuse, "${title}" was crafted specifically for you.`
    );
    lines.push('');
    lines.push('WHY THIS BOOK MATTERS RIGHT NOW');
    lines.push(
      `Most resources leave readers overwhelmed with scattered advice or superficial filler. Here, every single page builds deliberately on the previous one so you walk away with genuine mastery rather than fleeting inspiration.`
    );
    lines.push('');
    lines.push('WHAT THIS WORK DELIVERS');
    lines.push(introBody);
    lines.push('');

    if (chapterDigests.length > 0) {
      lines.push('INSIDE THE BOOK — WHAT YOU WILL EXPLORE:');
      chapterDigests.forEach((digest) => lines.push(digest));
      if (totalChapters > chapterDigests.length) {
        lines.push(`• Plus ${totalChapters - chapterDigests.length} additional complete section(s) taking you even further.`);
      }
      lines.push('');
    }

    lines.push('WHO THIS BOOK IS WRITTEN FOR');
    lines.push(
      audience && audience.toLowerCase() !== 'tous publics'
        ? `• Specifically tailored for ${audience} who demand substance, precision, and practical readability.`
        : '• Thoughtful readers who refuse generic fluff and value clear, well-organized writing.'
    );
    lines.push('• Anyone looking for an enduring reference book worth keeping, highlighting, and revisiting.');
    lines.push('• Readers who want instant access across smartphone, tablet, e-reader, and desktop.');
    lines.push('');

    lines.push('BUILT FOR LONG-TERM VALUE');
    lines.push(
      `${totalChapters > 0 ? `Structured across ${totalChapters} cohesive chapter${totalChapters > 1 ? 's' : ''}` : 'Crafted carefully from start to finish'}${totalPagesHint > 0 ? ` (${totalPagesHint} pages)` : ''}, this edition focuses strictly on clarity, honesty, and lasting utility.`
    );
    lines.push('');
    lines.push(`TAKE ACTION TODAY: Get your copy of "${title}" now, start reading in seconds, and add a truly dependable title to your personal library.`);
    return lines.join('\n').trim();
  }

  const profile = TYPE_PROMISES_FR[book.type] || TYPE_PROMISES_FR.autre;
  const firstParagraphPreview = stripMarkdown(book.chapters?.[0]?.paragraphs?.[0] || '').slice(0, 280);
  const coreSummary =
    rawDesc && rawDesc.length > 28 && !/^texte fourni intégralement/i.test(rawDesc)
      ? rawDesc
      : exactSubject && exactSubject.length > 20
      ? `Un ${profile.categoryLabel} centré sur ${exactSubject}, pensé pour vous accompagner pas à pas avec clarté et exigence.`
      : firstParagraphPreview
      ? `${firstParagraphPreview}${firstParagraphPreview.length >= 280 ? '…' : ''}`
      : `Un ${profile.categoryLabel} consacré à « ${title} », conçu pour vous offrir une lecture profonde, ordonnée et immédiatement utile.`;

  const hasSpecificAudience =
    audience && !['tous publics', 'grand public', 'general'].includes(audience.toLowerCase());

  const lines: string[] = [];

  // 1. Titre d'accroche commercial fort
  lines.push(
    subtitle
      ? `★ « ${title} » — ${stripTrailingPunctuation(subtitle)}`
      : `★ « ${title} » : l’ouvrage complet pour aller plus loin avec clarté, méthode et confiance`
  );
  lines.push('');
  lines.push(profile.hookAngle);
  lines.push('');

  // 2. Identification précise du besoin / frustration du lecteur
  lines.push('POURQUOI CE LIVRE FAIT TOUTE LA DIFFÉRENCE');
  lines.push(profile.readerPain);
  lines.push(coreSummary);
  lines.push(profile.transformation);
  lines.push('');

  // 3. Programme détaillé issu des chapitres réels du livre
  if (chapterDigests.length > 0) {
    lines.push('CE QUE VOUS ALLEZ DÉCOUVRIR À L’INTÉRIEUR :');
    chapterDigests.forEach((digest) => lines.push(digest));
    if (totalChapters > chapterDigests.length) {
      lines.push(
        `• Et ${totalChapters - chapterDigests.length} autre(s) chapitre(s) complet(s) pour approfondir chaque dimension du sujet.`
      );
    }
    lines.push('');
  }

  // 4. Ciblage lecteur ultra précis
  lines.push('À QUI S’ADRESSE PARTICULIÈREMENT CET OUVRAGE ?');
  if (hasSpecificAudience) {
    lines.push(`• Conçu en priorité pour : ${audience}.`);
  }
  profile.targetProfiles.forEach((p) => lines.push(`• ${p}`));
  lines.push('');

  // 5. Réassurance éditoriale & fidélisation client
  lines.push('POURQUOI VOUS ALLEZ GARDER ET RECOMMANDER CE LIVRE :');
  profile.trustPillars.forEach((pillar) => lines.push(`✓ ${pillar}`));
  lines.push(
    `✓ Un contenu complet${totalChapters > 0 ? ` en ${totalChapters} chapitre${totalChapters > 1 ? 's' : ''}` : ''}${totalPagesHint > 0 ? ` (~${totalPagesHint} pages)` : ''}, pensé pour être lu et consulté durablement sur téléphone, tablette, ordinateur ou liseuse.`
  );
  lines.push('');

  // 6. Conclusion & Appel à l'action orienté client fidèle + boutique
  const cleanStoreUrl = sanitizeStoreUrl(book.storeUrl);
  const storeLabel = getBookStoreLabel(book);
  const hasStoreInfo = Boolean(cleanStoreUrl || (book.storeName || '').trim());

  lines.push('PASSEZ À L’ACTION DÈS MAINTENANT');
  lines.push(
    `${profile.loyaltyCta} Téléchargez « ${title} » aujourd’hui, commencez votre lecture immédiatement et découvrez le sérieux d’une œuvre conçue pour mériter pleinement votre confiance.${
      hasStoreInfo
        ? ` Retrouvez également nos autres livres, formations et ressources exclusives sur ${storeLabel}${cleanStoreUrl ? ` : ${cleanStoreUrl}` : ''}.`
        : ''
    }`
  );

  return lines.join('\n').trim();
}

export async function generateAiSalesDescription(book: Book): Promise<string> {
  const chapterSummaries = (book.chapters || [])
    .slice(0, 12)
    .map((c) => {
      const opening = cleanSentence(c.paragraphs?.[0] || '').slice(0, 180);
      return `${c.number}. ${c.title}${c.objective ? ` (${c.objective})` : opening ? ` — ${opening}` : ''}`;
    });

  const resp = await fetch('/api/generate-sales-description', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: book.title,
      subtitle: book.subtitle || '',
      description: book.description || '',
      exactSubject: book.specification?.exactSubject || '',
      bookGoal: book.specification?.bookGoal || '',
      bookType: book.type,
      language: book.language || 'Français',
      targetAudience: book.targetAudience || 'Tous publics',
      targetPages: book.totalPagesActual || book.targetPages || 0,
      chaptersCount: (book.chapters || []).length,
      chapterTitles: (book.chapters || []).map((c) => c.title).filter(Boolean).slice(0, 12),
      chapterSummaries,
      firstExcerpt: (book.chapters?.[0]?.paragraphs?.[0] || '').slice(0, 450),
      storeName: book.storeName || '',
      storeUrl: sanitizeStoreUrl(book.storeUrl) || '',
    }),
  });

  const data = await resp.json().catch(() => null);
  if (!resp.ok || !data?.success || !data?.salesDescription) {
    throw new Error(
      data?.error || data?.message || 'Impossible de générer la description de vente IA pour le moment.'
    );
  }

  return String(data.salesDescription).trim();
}
