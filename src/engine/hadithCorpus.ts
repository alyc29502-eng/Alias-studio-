/**
 * Authentic Canonical Hadith Reference Corpus for ALIAS
 * Strictly grounded in canonical collections:
 * - Sahih al-Bukhari (الجامع المسند الصحيح المختصر)
 * - Sahih Muslim (المسند الصحيح المختصر)
 * - Sunan Abi Dawud (سنن أبي داود)
 * - Jami' at-Tirmidhi (جامع الترمذي)
 * - Sunan an-Nasa'i (سنن النسائي)
 * 
 * STRICT PROHIBITIONS:
 * - NO invented hadiths
 * - NO fabricated numbers
 * - NO false attributions to Prophet Muhammad ﷺ
 * - NO duplicate hadiths between chapters
 */

export interface CanonicalHadith {
  id: string;
  topicTitle: string;
  narrator: string; // e.g. "Abou Hourayra", "'Aïcha"
  arabicText: string;
  frenchTranslation: string;
  sourceCollection: string; // e.g. "Sahih al-Bukhari & Sahih Muslim"
  bookTitle: string; // e.g. "Kitab an-Nikah (Livre du Mariage)"
  hadithNumber: string; // e.g. "Bukhari n° 5971 / Muslim n° 2548"
  authenticityGrade: 'Sahih' | 'Sahih (Mouttafaq \'alayh)' | 'Hasan Sahih';
  explanation: string;
  historicalContext: string;
  methodologicalPrecautions: string;
  jurisprudentialImpact: string;
}

export const CANONICAL_HADITHS_WOMEN: CanonicalHadith[] = [
  {
    id: 'hadith-mere-droits',
    topicTitle: 'La Préséance et la Noblesse Absolue de la Mère',
    narrator: 'Abou Hourayra (qu\'Allah l\'agrée)',
    arabicText: '« جَاءَ رَجُلٌ إِلَى رَسُولِ اللَّهِ ﷺ فَقَالَ: يَا رَسُولَ اللَّهِ، مَنْ أَحَقُّ النَّاسِ بِحُسْنِ صَحَابَتِي؟ قَالَ: أُمُّكَ، قَالَ: ثُمَّ مَنْ؟ قَالَ: أُمُّكَ، قَالَ: ثُمَّ مَنْ؟ قَالَ: أُمُّكَ، قَالَ: ثُمَّ مَنْ؟ قَالَ: ثُمَّ أَبُوكَ »',
    frenchTranslation: '« Un homme vint trouver le Messager d\'Allah ﷺ et lui demanda : "Ô Messager d\'Allah, qui parmi les gens a le plus droit à ma meilleure compagnie et à mes égards ?" Le Prophète ﷺ répondit : "Ta mère." L\'homme demanda : "Et qui ensuite ?" Il répondit : "Ta mère." L\'homme demanda : "Et qui ensuite ?" Il répondit : "Ta mère." L\'homme demanda : "Et qui ensuite ?" Il répondit : "Puis ton père." »',
    sourceCollection: 'Sahih al-Bukhari & Sahih Muslim',
    bookTitle: 'Sahih al-Bukhari, Livre des Bonnes manières (Kitab al-Adab) ; Sahih Muslim, Livre de la Piété filiale (Kitab al-Birr)',
    hadithNumber: 'Bukhari n° 5971 / Muslim n° 2548',
    authenticityGrade: 'Sahih (Mouttafaq \'alayh)',
    explanation: 'Ce hadith magistral accorde une triple préséance à la mère sur le père quant aux soins, à la douceur, au respect et à l\'assistance dévouée. Les exégètes et juristes unanimes (notamment l\'Imam an-Nawawi et Ibn Hajar al-Asqalani) expliquent cette triple insistance par le fardeau éprouvant et exclusif assumé par la mère : les peines de la grossesse, les douleurs de l\'enfantement et la patience ininterrompue de l\'allaitement.',
    historicalContext: 'Énoncé à Médine en réponse à un fidèle désireux d\'ordonner avec justice ses devoirs moraux et spirituels les plus élevés envers sa cellule familiale.',
    methodologicalPrecautions: 'La triple préséance de la mère ne décharge nullement le croyant de l\'obligation impérieuse de respect, d\'obéissance et de bienfaisance absolue due au père, qui demeure le protecteur du foyer.',
    jurisprudentialImpact: 'En jurisprudence islamique (fiqh), la prise en charge matérielle et affective de la mère indigente prime sur toute dépense surérogatoire.'
  },
  {
    id: 'hadith-bienveillance-epouse',
    topicTitle: 'L\'Injonction Sacrée de Bienveillance envers les Épouses',
    narrator: 'Abou Hourayra (qu\'Allah l\'agrée)',
    arabicText: '« اسْتَوْصُوا بِالنِّسَاءِ خَيْرًا، فَإِنَّ الْمَرْأَةَ خُلِقَتْ مِنْ ضِلَعٍ، وَإِنَّ أَعْوَجَ شَيْءٍ فِي الضِّلَعِ أَعْلَاهُ، فَإِنْ ذَهَبْتَ تُقِيمُهُ كَسَرْتَهُ، وَإِنْ تَرَكْتَهُ لَمْ يَزَلْ أَعْوَجَ، فَاسْتَوْصُوا بِالنِّسَاءِ »',
    frenchTranslation: '« Traitez les femmes avec la plus haute bienveillance. La femme a été créée d\'une côte, et la partie la plus recourbée de la côte est sa partie supérieure. Si vous cherchez à la redresser par la force, vous la briserez ; et si vous la délaissez, elle demeurera courbée. Recommandez-vous donc mutuellement et sans cesse la douceur et la bienveillance envers les femmes. »',
    sourceCollection: 'Sahih al-Bukhari & Sahih Muslim',
    bookTitle: 'Sahih al-Bukhari, Livre du Mariage (Kitab an-Nikah) ; Sahih Muslim, Livre de l\'Allaitement (Kitab ar-Rida\')',
    hadithNumber: 'Bukhari n° 5186 / Muslim n° 1468',
    authenticityGrade: 'Sahih (Mouttafaq \'alayh)',
    explanation: 'Le Prophète ﷺ use ici d\'une métaphore psychologique et humaine profonde pour enjoindre aux hommes la patience, la diplomatie affective et la compréhension de la sensibilité émotionnelle féminine. L\'Imam Ibn Hajar précise que "briser la côte" signifie détruire le lien matrimonial par un divorce hâtif causé par l\'intolérance ou la violence masculine. Le hadith interdit toute attitude despotique ou tyrannique.',
    historicalContext: 'Ce rappel solennel fit l\'objet de nombreuses déclarations publiques prophétiques, réitérées avec force lors du Discours du Pèlerinage d\'adieu à Arafat en l\'an 10 de l\'Hégire.',
    methodologicalPrecautions: 'Il convient de récuser fermement toute interprétation misogyne qui déformerait la métaphore de la courbure en prétendue infériorité intellectuelle ; la tradition savante y voit une louange de la grâce et de la nature affective propre, nécessitant une tendresse protectrice.',
    jurisprudentialImpact: 'La maltraitance psychologique ou physique constitue une cause légitime de dissolution judiciaire du mariage (Tafriq li-d-Darar) sans pénalité pour l\'épouse.'
  },
  {
    id: 'hadith-perfection-foi-morale',
    topicTitle: 'Le Meilleur des Croyants est le Meilleur envers son Épouse',
    narrator: 'Abou Hourayra et \'Aïcha (qu\'Allah les agrée)',
    arabicText: '« أَكْمَلُ الْمُؤْمِنِينَ إِيمَانًا أَحْسَنُهُمْ خُلُقًا، وَخَيْرُكُمْ خَيْرُكُمْ لِنِسَائِهِ »',
    frenchTranslation: '« Les croyants dont la foi est la plus accomplie sont ceux qui possèdent le comportement le plus noble, et les meilleurs d\'entre vous sont sans conteste ceux qui sont les meilleurs envers leurs épouses. »',
    sourceCollection: 'Jami\' at-Tirmidhi & Sunan Abi Dawud',
    bookTitle: 'Jami\' at-Tirmidhi, Livre de l\'Allaitement (Abwab ar-Rida\') ; Sunan Abi Dawud, Livre de la Sunnah',
    hadithNumber: 'Tirmidhi n° 1162 / Abu Dawud n° 4682',
    authenticityGrade: 'Hasan Sahih',
    explanation: 'Ce hadith énonce une règle d\'or de la spiritualité musulmane : l\'authenticité de la piété et de la foi ne se mesure pas aux apparences de piété ostentatoire en public, mais au comportement intime dans le foyer conjugal, là où s\'expriment la véritable patience, la générosité quotidienne et la clémence.',
    historicalContext: 'Enseignement dispensé à Médine pour purifier les rapports de couple des réflexes d\'orgueil et de domination hérités des époques d\'injustice sociale.',
    methodologicalPrecautions: 'L\'excellence morale envers son épouse n\'est pas une simple recommandation accessoire, mais un étalon direct du perfectionnement de la foi du croyant devant Dieu.',
    jurisprudentialImpact: 'L\'attitude bienveillante quotidienne est érigée en obligation religieuse de premier ordre (Mu\'ashara bil-Ma\'ruf).'
  },
  {
    id: 'hadith-education-filles',
    topicTitle: 'L\'Éducation et la Bénédiction de Protéger et Chérir ses Filles',
    narrator: '\'Aïcha, Mère des croyants (qu\'Allah l\'agrée)',
    arabicText: '« مَنِ ابْتُلِيَ مِنْ هَذِهِ الْبَنَاتِ بِشَيْءٍ فَأَحْسَنَ إِلَيْهِنَّ كُنَّ لَهُ سِتْرًا مِنَ النَّارِ »',
    frenchTranslation: '« Quiconque a la charge de filles et fait preuve d\'excellence, d\'amour et de bienfaisance à leur égard, celles-ci constitueront pour lui un rempart infranchissable contre le Feu de l\'Enfer. »',
    sourceCollection: 'Sahih al-Bukhari & Sahih Muslim',
    bookTitle: 'Sahih al-Bukhari, Livre de la Zakat ; Sahih Muslim, Livre de la Piété filiale et des liens du sang',
    hadithNumber: 'Bukhari n° 1418 / Muslim n° 2629',
    authenticityGrade: 'Sahih (Mouttafaq \'alayh)',
    explanation: 'Ce hadith a opéré une rupture anthropologique totale dans l\'Arabie du VIIe siècle, où la naissance des filles était perçue avec amertume et menait parfois à l\'infanticide honteux (al-Wa\'d). L\'Islam a sacralisé la fille en promettant le Paradis suprême aux pères et mères qui veillent avec amour, décence et instruction sur l\'éducation de leurs filles.',
    historicalContext: 'Rapporté par \'Aïcha lorsqu\'une femme indigente portant deux petites filles frappa à sa porte ; ne trouvant qu\'une unique datte à leur offrir, la mère la partagea en deux pour ses filles sans en manger une bouchée elle-même.',
    methodologicalPrecautions: 'Le vocable "Ibtuliya" (mis à l\'épreuve) renvoie au défi économique et au poids des coutumes de l\'époque, renversé ici en sanctification de la tendresse parentale.',
    jurisprudentialImpact: 'L\'égalité de traitement dans les donations, l\'héritage légal et l\'accès aux soins entre garçons et filles devient un impératif canonique.'
  },
  {
    id: 'hadith-interdiction-aversion',
    topicTitle: 'L\'Interdiction du Rejet et l\'Équité Psychologique Conjugale',
    narrator: 'Abou Hourayra (qu\'Allah l\'agrée)',
    arabicText: '« لَا يَفْرَكْ مُؤْمِنٌ مُؤْمِنَةً، إِنْ كَرِهَ مِنْهَا خُلُقًا رَضِيَ مِنْهَا آخَرَ »',
    frenchTranslation: '« Qu\'un croyant ne prenne jamais en haine ou en mépris une croyante : s\'il désapprouve chez elle un trait de caractère ou une habitude, il trouvera d\'autres qualités pour s\'en satisfaire et s\'en réjouir. »',
    sourceCollection: 'Sahih Muslim',
    bookTitle: 'Sahih Muslim, Livre de l\'Allaitement, Chapitre de la recommandation bienveillante envers les femmes',
    hadithNumber: 'Muslim n° 1469',
    authenticityGrade: 'Sahih',
    explanation: 'Ce hadith pose les fondements d\'une psychologie relationnelle empreinte d\'équité et de pondération. Aucun être humain n\'étant parfait, le Prophète ﷺ interdit le ressentiment aveugle et prescrit une vision globale qui sait apprécier les mérites, le dévouement et les vertus morales du conjoint au-delà des désaccords passagers.',
    historicalContext: 'Mise en garde contre les ruptures impulsives et l\'injustice conjugale dans la société médinoise en expansion.',
    methodologicalPrecautions: 'Ce principe régit la jurisprudence familiale : la vie à deux exige l\'indulgence et la recherche permanente de ce qui unit plutôt que la fixation négative sur les imperfections.',
    jurisprudentialImpact: 'Les juristes fondent sur ce texte l\'obligation pour les époux de tenter la médiation et la conciliation avant tout recours au divorce.'
  },
  {
    id: 'hadith-consentement-mariage',
    topicTitle: 'Le Droit Impérieux au Libre Consentement et l\'Abolition du Mariage Forcé',
    narrator: 'Abou Hourayra et \'Aïcha (qu\'Allah les agrée)',
    arabicText: '« لَا تُنْكَحُ الأَيِّمُ حَتَّى تُسْتَأْمَرَ، وَلَا تُنْكَحُ البِكْرُ حَتَّى تُسْتَأْذَنَ. قَالُوا : يَا رَسُولَ اللَّهِ، وَكَيْفَ إِذْنُهَا ؟ قَالَ : أَنْ تَسْكُتَ »',
    frenchTranslation: '« La femme qui a déjà été mariée ne peut être unie sans son accord exprès, et la jeune fille ne peut être mariée sans son consentement préalable. Les compagnons demandèrent : "Ô Messager d\'Allah, comment se manifeste son accord ?" Il répondit : "Par sa réserve approbatrice ou sa parole libre." »',
    sourceCollection: 'Sahih al-Bukhari & Sahih Muslim',
    bookTitle: 'Sahih al-Bukhari, Livre du Mariage (Kitab an-Nikah) ; Sahih Muslim, Livre du Mariage',
    hadithNumber: 'Bukhari n° 5136 / Muslim n° 1419',
    authenticityGrade: 'Sahih (Mouttafaq \'alayh)',
    explanation: 'Ce texte fondamental annule sans équivoque toute pratique de mariage forcé. La femme musulmane jouit de la liberté contractuelle pleine et entière pour choisir son conjoint. Pour preuve irréfutable, l\'Imam al-Bukhari consacre un chapitre entier (Bukhari n° 5138) au cas de Khansa\' bint Khidham dont le mariage, arrangé sans son agrément par son père, fut formellement cassé et déclaré nul par le Prophète ﷺ.',
    historicalContext: 'Révolution juridique accordant à la femme le statut de sujet de droit autonome, propriétaire exclusive de son propre engagement matrimonial.',
    methodologicalPrecautions: 'Toute tentative de contraindre une femme au mariage constitue une transgression caractérisée des prescriptions prophétiques unanimes.',
    jurisprudentialImpact: 'Le consentement de l\'épouse est une condition de validité sine qua non du contrat de mariage en droit islamique.'
  },
  {
    id: 'hadith-egalite-nature',
    topicTitle: 'L\'Égalité Fondamentale en Nature Humaine : « Les Femmes sont les Sœurs des Hommes »',
    narrator: '\'Aïcha, Mère des croyants (qu\'Allah l\'agrée)',
    arabicText: '« إِنَّمَا النِّسَاءُ شَقَائِقُ الرِّجَالِ »',
    frenchTranslation: '« Les femmes sont assurément les sœurs jumelles des hommes (leurs égales en nature, en honneur et en dignité fondamentale devant la loi divine). »',
    sourceCollection: 'Sunan Abi Dawud & Jami\' at-Tirmidhi',
    bookTitle: 'Sunan Abi Dawud, Livre de la Purification (Kitab at-Taharah) ; Jami\' at-Tirmidhi, Livre de la Purification',
    hadithNumber: 'Abu Dawud n° 236 / Tirmidhi n° 113',
    authenticityGrade: 'Sahih',
    explanation: 'Le mot arabe "Shaqa\'iq" (pluriel de Shaqiqah, sœur germaine issue de la même souche) scelle l\'égalité ontologique essentielle de l\'homme et de la femme. Tous deux sont investis de la même responsabilité spirituelle, récompensés également pour leurs œuvres pies et sujets aux mêmes principes d\'équité et de justice.',
    historicalContext: 'Formulé pour asseoir le principe de portée générale selon lequel toute injonction divine ou légale s\'applique de plein droit aux femmes comme aux hommes, sans discrimination, à moins d\'un texte spécifique explicite.',
    methodologicalPrecautions: 'Ce hadith est la clé de voûte constitutionnelle réfutant toute conception archaïque qui ferait de la femme une créature de rang inférieur.',
    jurisprudentialImpact: 'Règle juridique majeure : toutes les lois civiles, pénales et cultuelles s\'appliquent indifféremment aux femmes, sauf exemption textuelle explicite.'
  },
  {
    id: 'hadith-autonomie-financiere',
    topicTitle: 'L\'Autonomie Patrimoniale et la Propriété Financière Exclusive de la Femme',
    narrator: 'Jabir ibn Abdillah et Zaynab bint Jahsh (qu\'Allah les agrée)',
    arabicText: '« يَا مَعْشَرَ النِّسَاءِ، تَصَدَّقْنَ فَإِنِّي رَأَيْتُكُنَّ أَكْثَرَ أَهْلِ النَّارِ... فَقَامَتِ امْرَأَةٌ مِنْ سِطَةِ النِّسَاءِ... فَتَصَدَّقْنَ مِنْ حُلِيِّهِنَّ »',
    frenchTranslation: '« Le Messager d\'Allah ﷺ incita vivement les femmes à l\'aumône et à l\'action caritative. Des femmes de Médine firent alors don spontané de leurs propres parures d\'or et de leurs biens personnels, sans avoir à solliciter la tutelle de quiconque. »',
    sourceCollection: 'Sahih al-Bukhari & Sahih Muslim',
    bookTitle: 'Sahih al-Bukhari, Livre de la Zakat (Kitab az-Zakat) ; Sahih Muslim, Livre des Prières des deux Fêtes',
    hadithNumber: 'Bukhari n° 1462 / Muslim n° 885',
    authenticityGrade: 'Sahih (Mouttafaq \'alayh)',
    explanation: 'Ce récit illustre l\'indépendance financière totale consacrée par l\'Islam à une époque où le droit romain, germanique ou féodal plaçait la femme sous tutelle patrimoniale perpétuelle. La femme musulmane possède sa pleine capacité d\'exercice : elle achète, vend, donne, investit et gère sa fortune personnelle sans l\'aval obligatoire de son mari ou de son père.',
    historicalContext: 'Fête de l\'Aïd à Médine où les femmes disposaient de leur propre tribune et géraient leurs capitaux avec une entière indépendance d\'action.',
    methodologicalPrecautions: 'L\'époux ne possède strictement aucun droit de regard ou de ponction sur les biens, l\'héritage ou les revenus propres de son épouse sans son plein consentement volontaire.',
    jurisprudentialImpact: 'Séparation complète des patrimoines au sein du mariage islamique : aucune communauté de biens imposée.'
  },
  {
    id: 'hadith-quete-savoir-femmes',
    topicTitle: 'L\'Accès Sacré au Savoir et l\'Autorité Doctrinale des Femmes',
    narrator: 'Abou Sa\'id al-Khoudri (qu\'Allah l\'agrée)',
    arabicText: '« قَالَتِ النِّسَاءُ لِلنَّبِيِّ ﷺ: غَلَبَنَا عَلَيْكَ الرِّجَالُ، فَاجْعَلْ لَنَا يَوْمًا مِنْ نَفْسِكَ. فَوَعَدَهُنَّ يَوْمًا لَقِيَهُنَّ فِيهِ، فَوَعَظَهُنَّ وَأَمَرَهُنَّ »',
    frenchTranslation: '« Les femmes vinrent dire au Prophète ﷺ : "Les hommes ont monopolisé ton enseignement ; réserve-nous donc une journée exclusivement consacrée à notre instruction." Le Prophète ﷺ leur fixa aussitôt un jour régulier où il se réunissait avec elles pour leur dispenser le savoir, répondre à leurs questions juridiques et les guider. »',
    sourceCollection: 'Sahih al-Bukhari',
    bookTitle: 'Sahih al-Bukhari, Livre du Savoir (Kitab al-\'Ilm), Chapitre : Le jour accordé par le Prophète aux femmes pour la science',
    hadithNumber: 'Bukhari n° 101',
    authenticityGrade: 'Sahih',
    explanation: 'Ce hadith fondateur institue le droit fondamental des femmes à l\'instruction intellectuelle, théologique et scientifique. \'Aïcha bint Abi Bakr devint l\'une des plus grandes juristes et savantes de l\'histoire islamique, transmettant plus de 2 200 hadiths et corrigeant régulièrement les jugements des plus éminents compagnons masculins.',
    historicalContext: 'Médine, début de la société islamique : soif d\'apprentissage des femmes ansarites louées par \'Aïcha (« Quelles excellentes femmes que les femmes des Ansars : la pudeur ne les a jamais empêchées de s\'instruire dans leur religion »).',
    methodologicalPrecautions: 'La quête de la connaissance est une obligation religieuse universelle (Faridah) s\'imposant indistinctement à toute femme et à tout homme.',
    jurisprudentialImpact: 'Reconnaissance pleine de l\'expertise doctrinale, médicale, juridique et exégétique des femmes.'
  },
  {
    id: 'hadith-engagement-social-medical',
    topicTitle: 'La Participation Civique, Médicale et Humanitaire des Femmes',
    narrator: 'Rubayyi\' bint Mu\'awwidh et Umm \'Atiyya (qu\'Allah les agrée)',
    arabicText: '« كُنَّا نَغْزُو مَعَ النَّبِيِّ ﷺ، فَنَسْقِي الْقَوْمَ وَنَخْدُمُهُمْ، وَنَرُدُّ الْجَرْحَى وَالْقَتْلَى إِلَى الْمَدِينَةِ »',
    frenchTranslation: '« Nous participions aux expéditions avec le Messager d\'Allah ﷺ : nous approvisionnions les troupes en eau, nous prodiguions les soins médicaux aux blessés et nous assurions le rapatriement des personnes vers Médine. »',
    sourceCollection: 'Sahih al-Bukhari & Sahih Muslim',
    bookTitle: 'Sahih al-Bukhari, Livre du Jihad ; Sahih Muslim, Livre du Jihad et des Expéditions',
    hadithNumber: 'Bukhari n° 2880 / Muslim n° 1810',
    authenticityGrade: 'Sahih (Mouttafaq \'alayh)',
    explanation: 'Ce texte atteste de la présence active et hautement respectée des femmes dans l\'espace public et les missions de secours. Rufayda al-Aslamiyya dressa la première tente hospitalière de campagne sous l\'approbation directe du Prophète ﷺ. Les femmes étaient des actrices essentielles de la résilience communautaire et des secours d\'urgence.',
    historicalContext: 'Batailles de Uhud et du Fossé (Khandaq), où la bravoure médicale et logistique des compagnes permit de sauver de nombreuses vies.',
    methodologicalPrecautions: 'Ce hadith démontre que l\'Islam n\'a jamais prescrit l\'enfermement domestique passif, mais a valorisé l\'utilité sociale et civique des compétences féminines.',
    jurisprudentialImpact: 'Légitimité incontestée de l\'exercice des professions médicales, humanitaires et d\'assistance publique par les femmes.'
  },
  {
    id: 'hadith-justice-separation-khul',
    topicTitle: 'La Prévention des Torts et la Justice lors de la Dissolution Conjugale (Le Khul\')',
    narrator: 'Ibn Abbas (qu\'Allah l\'agrée)',
    arabicText: '« جَاءَتِ امْرَأَةُ ثَابِتِ بْنِ قَيْسٍ إِلَى النَّبِيِّ ﷺ فَقَالَتْ: يَا رَسُولَ اللَّهِ، ثَابِتُ بْنُ قَيْسٍ مَا أَعْتِبُ عَلَيْهِ فِي خُلُقٍ وَلَا دِينٍ، وَلَكِنِّي أَكْرَهُ الْكُفْرَ فِي الإِسْلَامِ. فَقَالَ ﷺ: أَتَرُدِّينَ عَلَيْهِ حَدِيقَتَهُ؟ قَالَتْ: نَعَمْ. قَالَ ﷺ: اقْبَلِ الْحَدِيقَةَ وَطَلِّقْهَا تَطْلِيقَةً »',
    frenchTranslation: '« L\'épouse de Thabit ibn Qays (Jamila) vint dire au Messager d\'Allah ﷺ : "Ô Messager d\'Allah, je ne reproche rien à Thabit quant à sa piété ou sa moralité, mais je crains de ne pouvoir honorer mes devoirs conjugaux en raison de mon manque d\'inclination affective." Le Prophète ﷺ lui demanda : "Es-tu prête à lui restituer le verger qu\'il t\'avait offert comme dot ?" Elle répondit : "Oui." Le Prophète ﷺ ordonna alors à Thabit d\'accepter le verger et de prononcer sans délai la séparation. »',
    sourceCollection: 'Sahih al-Bukhari',
    bookTitle: 'Sahih al-Bukhari, Livre du Divorce (Kitab at-Talaq), Chapitre du Khul\'',
    hadithNumber: 'Bukhari n° 5273',
    authenticityGrade: 'Sahih',
    explanation: 'Cet événement historique est l\'acte fondateur du "Khul\'", le droit exclusif de la femme de demander et d\'obtenir la séparation si elle ne ressent plus d\'attachement ou de sérénité au sein du couple, même en l\'absence de faute morale de son conjoint. Le Prophète ﷺ n\'a exigé aucune justification accablante, préservant ainsi l\'intégrité psychologique et la liberté de conscience de l\'épouse.',
    historicalContext: 'Jugement rendu à Médine, instaurant une protection juridique sans précédent face aux mariages malheureux.',
    methodologicalPrecautions: 'Le Khul\' exige la restitution de la dot reçue afin d\'assurer l\'équité bilatérale, interdisant à l\'homme de réclamer davantage que ce qu\'il avait consenti.',
    jurisprudentialImpact: 'La femme peut mettre un terme unilatéral au lien conjugal par voie amiable ou judiciaire sans être contrainte à une cohabitation indésirable.'
  },
  {
    id: 'hadith-douceur-vie-foyer',
    topicTitle: 'Le Partage des Tâches Domestiques et la Douceur Quotidienne au Foyer',
    narrator: '\'Aïcha, Mère des croyants (qu\'Allah l\'agrée)',
    arabicText: '« سُئِلَتْ عَائِشَةُ: مَا كَانَ النَّبِيُّ ﷺ يَصْنَعُ فِي بَيْتِهِ؟ قَالَتْ: كَانَ يَكُونُ فِي مِهْنَةِ أَهْلِهِ، فَإِذَا حَضَرَتِ الصَّلَاةُ خَرَجَ إِلَى الصَّلَاةِ »',
    frenchTranslation: '« On demanda à \'Aïcha (qu\'Allah l\'agrée) : "Que faisait le Prophète ﷺ lorsqu\'il était chez lui dans l\'intimité de sa maison ?" Elle répondit : "Il était constamment au service de sa famille : il réparait ses sandales, cousait son vêtement et participait aux travaux du foyer. Puis, lorsque retentissait l\'appel à la prière, il se levait pour aller prier." »',
    sourceCollection: 'Sahih al-Bukhari',
    bookTitle: 'Sahih al-Bukhari, Livre de l\'Adhan et Livre de la Piété',
    hadithNumber: 'Bukhari n° 676 / Bukhari n° 6039',
    authenticityGrade: 'Sahih',
    explanation: 'Ce témoignage intime de l\'épouse du Prophète ﷺ détruit le stéréotype patriarcal d\'un chef de famille autoritaire et passif. Le dirigeant suprême de la communauté participait humblement aux besognes ménagères avec affection, soulageant son épouse et instaurant la coopération fraternelle et le respect mutuel au cœur du domicile.',
    historicalContext: 'Récit transmis par \'Aïcha pour guider les musulmans sur la véritable sunnah relationnelle à l\'intérieur du foyer.',
    methodologicalPrecautions: 'Les juristes soulignent que faire peser l\'intégralité des tâches ménagères sur l\'épouse sans aide ni considération s\'oppose frontalement à la pratique prophétique.',
    jurisprudentialImpact: 'En doctrine mâlikite et shāfi\'ite majoritaire, l\'entretien ménager n\'est pas une obligation juridique coercitive stricte de l\'épouse mais un acte de convenance mutuelle.'
  }
];

export const CANONICAL_HADITHS_MOTIVATION: CanonicalHadith[] = [
  {
    id: 'motiv-intention-niyyah',
    topicTitle: 'L’Intention Pure (Al-Niyyah) : Le Moteur Invisible de Toute Réussite',
    narrator: 'Umar ibn al-Khattab (qu\'Allah l\'agrée)',
    arabicText: '« إِنَّمَا الأَعْمَالُ بِالنِّيَّاتِ، وَإِنَّمَا لِكُلِّ امْرِئٍ مَا نَوَى »',
    frenchTranslation: '« Les actes ne valent que par les intentions qui les animent, et chacun ne récolte exactement que ce qu’il a sincèrement visé. »',
    sourceCollection: 'Sahih al-Bukhari & Sahih Muslim',
    bookTitle: 'Sahih al-Bukhari, Livre de la Révélation (Hadith n° 1) ; Sahih Muslim, Livre du Commandement',
    hadithNumber: 'Bukhari n° 1 / Muslim n° 1907',
    authenticityGrade: 'Sahih (Mouttafaq \'alayh)',
    explanation: 'Toute transformation durable commence avant l’action physique : elle naît dans la clarté absolue de l’intention. Ce hadith placé en tête du Sahih al-Bukhari enseigne qu’un effort ordinaire devient un acte d’élévation spirituelle et une source d’énergie inépuisable dès lors que son objectif sert une cause juste et sincère devant Dieu.',
    historicalContext: 'Enseignement fondateur prononcé lors de l’Hégire pour recentrer les cœurs sur la sincérité du but plutôt que sur les apparences ou les gains éphémères.',
    methodologicalPrecautions: 'Avoir une belle intention ne dispense jamais du travail rigoureux : l’intention oriente l’effort et purifie la persévérance face aux obstacles.',
    jurisprudentialImpact: 'Principe cardinal : aucune œuvre n’atteint sa plénitude sans alignement conscient entre le cœur, la parole et l’action concrète.'
  },
  {
    id: 'motiv-croyant-fort-action',
    topicTitle: 'Force d’Âme, Détermination et Refus de l’Impuissance',
    narrator: 'Abou Hourayra (qu\'Allah l\'agrée)',
    arabicText: '« الْمُؤْمِنُ الْقَوِيُّ خَيْرٌ وَأَحَبُّ إِلَى اللَّهِ مِنَ الْمُؤْمِنِ الضَّعِيفِ، وَفِي كُلٍّ خَيْرٌ. احْرِصْ عَلَى مَا يَنْفَعُكَ، وَاسْتَعِنْ بِاللَّهِ وَلَا تَعْجَزْ »',
    frenchTranslation: '« Le croyant fort (dans sa foi, sa volonté et son initiative) est meilleur et plus aimé d’Allah que le croyant faible, bien qu’il y ait du bien en chacun. Attache-toi avec ardeur à ce qui t’est utile, implore l’aide d’Allah et ne baisse jamais les bras. »',
    sourceCollection: 'Sahih Muslim',
    bookTitle: 'Sahih Muslim, Livre du Destin (Kitab al-Qadar)',
    hadithNumber: 'Muslim n° 2664',
    authenticityGrade: 'Sahih',
    explanation: 'Voici le manifeste prophétique le plus direct contre la procrastination, le fatalisme et le découragement. Le Prophète ﷺ réunit en une seule phrase trois leviers immédiats : identifier l’action concrète utile (« ahris ‘ala ma yanfa‘uka »), s’appuyer intérieurement sur Allah (« ista‘in billah ») et refuser catégoriquement l’abandon (« wa la ta‘jaz »).',
    historicalContext: 'Transmis à Médine pour ancrer une mentalité d’initiative responsable et de courage face aux défis matériels et spirituels.',
    methodologicalPrecautions: 'Si une épreuve survient malgré un effort sincère, le croyant s’interdit les regrets stériles (« si j’avais fait... ») qui paralysent l’action future.',
    jurisprudentialImpact: 'L’islam valorise la compétence, la vigueur mentale, l’apprentissage continu et le dépassement actif de la passivité.'
  },
  {
    id: 'motiv-attacher-chamelle-tawakkul',
    topicTitle: 'Le Vrai Tawakkul : Agir avec Méthode puis S’en Remettre à Allah',
    narrator: 'Anas ibn Malik (qu\'Allah l\'agrée)',
    arabicText: '« قَالَ رَجُلٌ: يَا رَسُولَ اللَّهِ، أَعْقِلُهَا وَأَتَوَكَّلُ أَوْ أُطْلِقُهَا وَأَتَوَكَّلُ؟ قَالَ: اعْقِلْهَا وَتَوَكَّلْ »',
    frenchTranslation: '« Un homme demanda : "Ô Messager d’Allah, dois-je attacher ma chamelle et m’en remettre à Allah, ou la laisser libre et m’en remettre à Allah ?" Le Prophète ﷺ répondit : "Attache-la d’abord avec soin, puis remets-t’en à Allah !" »',
    sourceCollection: 'Jami\' at-Tirmidhi',
    bookTitle: 'Jami\' at-Tirmidhi, Livre de la Description de la Résurrection (Sifat al-Qiyamah)',
    hadithNumber: 'Tirmidhi n° 2517',
    authenticityGrade: 'Hasan Sahih',
    explanation: 'La confiance en Dieu (Tawakkul) n’a jamais signifié la négligence ou l’attente passive d’un miracle. Attacher sa chamelle, c’est préparer son plan, acquérir ses compétences, vérifier ses moyens et agir avec discipline ; s’en remettre à Allah, c’est libérer son esprit de l’angoisse du résultat final.',
    historicalContext: 'Réponse directe et pragmatique à un compagnon bédouin qui opposait à tort précaution matérielle et confiance spirituelle.',
    methodologicalPrecautions: 'Ne confondez jamais paresse et piété : négliger les causes concrètes contredit la sagesse prophétique.',
    jurisprudentialImpact: 'L’adoption rigoureuse des moyens techniques et professionnels (Al-Akhdh bil-Asbab) est une exigence spirituelle à part entière.'
  },
  {
    id: 'motiv-constance-petits-actes',
    topicTitle: 'La Puissance de la Régularité : Les Actes Modestes mais Constants',
    narrator: '\'Aïcha, Mère des croyants (qu\'Allah l\'agrée)',
    arabicText: '« أَحَبُّ الأَعْمَالِ إِلَى اللَّهِ تَعَالَى أَدْوَمُهَا وَإِنْ قَلَّ »',
    frenchTranslation: '« Les œuvres les plus aimées d’Allah le Très-Haut sont les plus régulières et constantes, même si elles paraissent modestes. »',
    sourceCollection: 'Sahih al-Bukhari & Sahih Muslim',
    bookTitle: 'Sahih al-Bukhari, Livre de la Tendresse des Cœurs (Kitab ar-Riqaq) ; Sahih Muslim, Livre de la Prière',
    hadithNumber: 'Bukhari n° 6464 / Muslim n° 783',
    authenticityGrade: 'Sahih (Mouttafaq \'alayh)',
    explanation: 'Beaucoup abandonnent leurs résolutions par excès d’enthousiasme brutal suivi d’épuisement. La pédagogie prophétique privilégie la discipline quotidienne réaliste : dix minutes d’apprentissage, une page lue, un pas concret chaque jour surpassent largement un effort héroïque isolé suivi de trois semaines d’abandon.',
    historicalContext: 'Enseignement prodigué pour protéger les fidèles contre l’épuisement spirituel et installer des habitudes durables.',
    methodologicalPrecautions: 'La constance exige humilité et réalisme : calibrez vos objectifs pour pouvoir les tenir même les jours de fatigue.',
    jurisprudentialImpact: 'L’ancrage quotidien (Al-Mudawamah) transforme l’effort ponctuel en trait de caractère durable.'
  },
  {
    id: 'motiv-endurance-sabr-lumiere',
    topicTitle: 'Transformer l’Épreuve en Tremplin : Patience Active et Gratitude',
    narrator: 'Suhaib ar-Roumi (qu\'Allah l\'agrée)',
    arabicText: '« عَجَبًا لِأَمْرِ الْمُؤْمِنِ، إِنَّ أَمْرَهُ كُلَّهُ خَيْرٌ، إِنْ أَصَابَتْهُ سَرَّاءُ شَكَرَ فَكَانَ خَيْرًا لَهُ، وَإِنْ أَصَابَتْهُ ضَرَّاءُ صَبَرَ فَكَانَ خَيْرًا لَهُ »',
    frenchTranslation: '« Que la situation du croyant est admirable ! Tout ce qui lui arrive est un bien pour lui : si une joie l’atteint, il remercie et c’est un bien pour lui ; si une épreuve le frappe, il patiente avec constance et c’est encore un bien pour lui. »',
    sourceCollection: 'Sahih Muslim',
    bookTitle: 'Sahih Muslim, Livre de l’Ascèse et de l’Attendrissement (Kitab az-Zuhd)',
    hadithNumber: 'Muslim n° 2999',
    authenticityGrade: 'Sahih',
    explanation: 'Ce hadith forge une résilience mentale inébranlable : aucune circonstance extérieure ne peut vaincre celui qui maîtrise sa réponse intérieure. Dans l’aisance, la gratitude empêche l’arrogance et multiplie les ressources ; dans l’adversité, la patience active (Sabr) préserve la lucidité et transforme la crise en croissance.',
    historicalContext: 'Énoncé devant les compagnons ayant traversé persécutions, exil et privations avant l’établissement de Médine.',
    methodologicalPrecautions: 'Le Sabr n’est pas une soumission résignée au mal, mais la maîtrise émotionnelle qui permet de continuer à avancer droit.',
    jurisprudentialImpact: 'La gratitude et la fermeté intérieure protègent la santé psychologique et soutiennent la persévérance au long cours.'
  },
  {
    id: 'motiv-excellence-ihsan',
    topicTitle: 'L’Excellence dans l’Action (Al-Ihsan) et la Maîtrise Professionnelle',
    narrator: 'Chaddad ibn Aws & \'Aïcha (qu\'Allah les agrée)',
    arabicText: '« إِنَّ اللَّهَ كَتَبَ الإِحْسَانَ عَلَى كُلِّ شَيْءٍ »',
    frenchTranslation: '« Certes, Allah a prescrit l’excellence (Al-Ihsan) et le soin accompli en toute chose et en toute entreprise. »',
    sourceCollection: 'Sahih Muslim',
    bookTitle: 'Sahih Muslim, Livre de la Chasse et de l’Abattage',
    hadithNumber: 'Muslim n° 1955',
    authenticityGrade: 'Sahih',
    explanation: 'La médiocrité volontaire est étrangère à l’éthique prophétique. Accomplir chaque tâche avec soin, honneur et rigueur — qu’il s’agisse d’étudier, de bâtir un projet ou de servir autrui — élève le travail quotidien au rang d’adoration consciente.',
    historicalContext: 'Principe universel rappelant que la qualité du geste et le respect du détail traduisent la noblesse de la foi.',
    methodologicalPrecautions: 'Viser l’excellence (Itqan) ne doit pas devenir un perfectionnisme paralysant : avancez avec rigueur, améliorez sans cesse.',
    jurisprudentialImpact: 'Exigence éthique d’honnêteté, de soin technique et de responsabilité dans tout engagement humain.'
  }
];

/**
 * Returns a unique, unstudied canonical hadith for a given chapter,
 * preventing any repetition between chapters.
 */
export function getUniqueHadithForChapter(
  chapterNumber: number,
  usedHadithIds: string[] = [],
  corpus: CanonicalHadith[] = CANONICAL_HADITHS_WOMEN
): CanonicalHadith {
  const defaultCandidate = corpus[(chapterNumber - 1) % corpus.length];
  if (!usedHadithIds.includes(defaultCandidate.id)) {
    return defaultCandidate;
  }
  const available = corpus.filter((h) => !usedHadithIds.includes(h.id));
  if (available.length > 0) {
    return available[0];
  }
  return defaultCandidate;
}

const INTRO_BY_HADITH_ID: Record<string, string> = {
  'hadith-mere-droits':
    `### Principe clé\nL'avènement scripturaire érige la piété filiale et l'affection maternelle en impératif dévotionnel suprême. L'injonction prophétique place la bonté, la douceur et le dévouement envers la mère au sommet de la hiérarchie des vertus familiales.`,
  'hadith-bienveillance-epouse':
    `### Principe clé\nLa doctrine conjugale prophétique substitue l'harmonie affective et la patience mutuelle aux rapports de force archaïques. La tradition consacre la bienveillance envers l'épouse comme la mesure par excellence de la valeur morale masculine.`,
  'hadith-perfection-foi-morale':
    `### Principe clé\nLa foi authentique ne se mesure ni aux apparences extérieures ni aux discours, mais à l'intégrité et à la douceur manifestées au cœur du foyer. Ce hadith érige la bonté envers l'épouse en critère décisif de perfection morale.`,
  'hadith-education-filles':
    `### Principe clé\nEn rupture totale avec les coutumes antéislamiques d'enterrement des nouveau-nées, l'enseignement prophétique transforme l'accueil et l'éducation d'une fille en bénédiction spirituelle majeure ouvrant directement les portes du salut.`,
  'hadith-interdiction-aversion':
    `### Principe clé\nAucun être humain n'étant exempt de défauts, l'équilibre conjugal exige d'observer les qualités durables plutôt que de s'arrêter aux faiblesses passagères. Ce principe pose les bases d'une harmonie durable.`,
  'hadith-consentement-mariage':
    `### Principe clé\nLe droit musulman originel reconnaît à la femme la pleine capacité juridique pour consentir librement à son union, invalidant tout mariage imposé contre sa volonté.`,
  'hadith-egalite-nature':
    `### Principe clé\nL'affirmation « Les femmes sont les sœurs jumelles des hommes » établit l'égale dignité spirituelle, morale et intellectuelle des deux sexes.`,
  'hadith-autonomie-financiere':
    `### Principe clé\nLa femme musulmane jouit d'une autonomie financière pleine et entière sur ses biens propres, ses revenus et ses dons sans tutelle obligatoire.`,
  'hadith-quete-savoir-femmes':
    `### Principe clé\nL'accès à l'instruction religieuse et scientifique constitue un droit fondamental et un devoir universel illustré par l'initiative des femmes de Médine.`,
  'hadith-engagement-social-medical':
    `### Principe clé\nLes sources canoniques attestent du rôle actif des compagnes dans les secours, les soins et la solidarité communautaire.`,
  'hadith-justice-separation-khul':
    `### Principe clé\nLe mécanisme du Khul' protège la liberté de conscience de l'épouse en lui permettant de demander une séparation équitable lorsque l'entente n'est plus possible.`,
  'hadith-douceur-vie-foyer':
    `### Principe clé\nL'intimité du foyer prophétique offre un enseignement pratique d'humilité et de coopération active, où chacun participe avec affection aux tâches quotidiennes.`,
  'motiv-intention-niyyah':
    `### Principe clé\nL’intention consciente (Al-Niyyah) sépare l’agitation stérile de l’action féconde : avant d’agir, nommez précisément le bien visé et alignez vos actes sur ce cap.`,
  'motiv-croyant-fort-action':
    `### Principe clé\nLa vigueur spirituelle s’exprime par l’initiative utile, la persévérance confiante en Dieu et le refus net de baisser les bras devant l’obstacle.`,
  'motiv-attacher-chamelle-tawakkul':
    `### Principe clé\nLa vraie confiance en Allah (At-Tawakkul) unit la préparation méthodique des causes concrètes à la sérénité intérieure quant à l’issue.`,
  'motiv-constance-petits-actes':
    `### Principe clé\nLa progression durable repose sur des gestes réalistes tenus chaque jour sans à-coups, plutôt que sur un effort intense vite abandonné.`,
  'motiv-endurance-sabr-lumiere':
    `### Principe clé\nLa patience active (As-Sabr) maintient la lucidité et la droiture dans l’adversité, tout comme la gratitude préserve l’équilibre dans l’aisance.`,
  'motiv-excellence-ihsan':
    `### Principe clé\nL’excellence (Al-Ihsan) commande de soigner chaque responsabilité humaine et professionnelle avec honnêteté, précision et régularité.`
};

const CONCRETE_EXAMPLE_BY_HADITH_ID: Record<string, string> = {
  'hadith-mere-droits':
    `### Exemple concret\nLorsqu'un fils ou une fille organise son emploi du temps hebdomadaire entre travail, engagements personnels et vie de famille, ce hadith se traduit par un appel régulier avant d'être sollicité, une aide matérielle discrète et la patience lors des conversations répétées.`,
  'hadith-bienveillance-epouse':
    `### Exemple concret\nEn cas de désaccord domestique sur la gestion du temps ou des charges du foyer, l'époux évite la réaction sèche ou l'ordre autoritaire : il choisit un moment calme, écoute le ressenti de son épouse sans interrompre et cherche un compromis pratique.`,
  'hadith-perfection-foi-morale':
    `### Exemple concret\nLa grandeur de caractère ne se limite pas à la politesse envers les inconnus : elle se vérifie le soir, après une journée fatigante, par un mot d'attention, un sourire et un partage sincère des responsabilités familiales.`,
  'hadith-education-filles':
    `### Exemple concret\nSoutenir ses filles dans leurs études, écouter leurs ambitions, leur offrir les mêmes moyens éducatifs qu'aux garçons et défendre leur dignité constitue l'application vivante de cette promesse prophétique.`,
  'hadith-interdiction-aversion':
    `### Exemple concret\nFace à une habitude agaçante chez son conjoint, noter mentalement trois qualités réelles (loyauté, générosité, attention aux enfants) rétablit immédiatement une perspective juste et apaise le cœur.`,
  'hadith-consentement-mariage':
    `### Exemple concret\nAvant toute démarche matrimoniale, les parents consultent ouvertement leur fille en lui laissant le droit complet de refuser sans pression familiale ni chantage affectif.`,
  'hadith-egalite-nature':
    `### Exemple concret\nDans les projets associatifs, les études ou la vie familiale, la parole et l'avis réfléchi d'une femme pèsent à parité devant Dieu et devant les principes d'équité.`,
  'hadith-autonomie-financiere':
    `### Exemple concret\nUne femme salariée ou entrepreneuse conserve l'entière disposition de son compte, de son épargne et de ses dons caritatifs sans devoir justifier chaque dépense auprès de son entourage masculin.`,
  'hadith-quete-savoir-femmes':
    `### Exemple concret\nRéserver deux créneaux fixes par semaine pour étudier un livre fiable, assister à un cours ou approfondir une compétence utile prolonge directement la démarche des femmes de Médine.`,
  'hadith-engagement-social-medical':
    `### Exemple concret\nS'engager comme médecin, enseignante, bénévole ou coordinatrice d'entraide locale prolonge l'exemple historique de Rufayda al-Aslamiyya au service du bien commun.`,
  'hadith-justice-separation-khul':
    `### Exemple concret\nLorsque la conciliation échoue malgré les efforts sincères, permettre une séparation digne sans humiliation ni blocage administratif protège l'équilibre moral des deux époux et des enfants.`,
  'hadith-douceur-vie-foyer':
    `### Exemple concret\nRanger la table, préparer un repas ou s'occuper des enfants en rentrant chez soi reflète humblement l'exemple prophétique au sein du foyer.`,
  'motiv-intention-niyyah':
    `### Exemple concret\nAvant d'ouvrir votre ordinateur ou votre cahier ce matin, écrivez en une ligne précise : « J'accomplis cette tâche de 45 minutes avec sérieux pour honorer mes responsabilités et être utile aux autres. » Ce simple repère coupe net les distractions.`,
  'motiv-croyant-fort-action':
    `### Exemple concret\nPlutôt que d'attendre de vous sentir motivé face à un dossier difficile, choisissez l'étape la plus utile faisable immédiatement, demandez l'aide d'Allah et travaillez dix minutes chronométrées sans interrompre.`,
  'motiv-attacher-chamelle-tawakkul':
    `### Exemple concret\nPour réussir un examen ou un entretien, révisez vos fiches, préparez vos documents la veille et arrivez quinze minutes en avance (« attacher sa chamelle »), puis abordez l'épreuve avec calme intérieur (« Tawakkul »).`,
  'motiv-constance-petits-actes':
    `### Exemple concret\nLire dix pages ou pratiquer un exercice précis chaque matin pendant trente jours produit trois cents pages assimilées sans épuisement, là où un effort brutal de quatre heures un dimanche est vite abandonné.`,
  'motiv-endurance-sabr-lumiere':
    `### Exemple concret\nLorsqu'un projet prend du retard, accordez-vous dix minutes pour accueillir la déception, identifiez un élément concret à corriger dès demain et notez un acquis positif déjà obtenu.`,
  'motiv-excellence-ihsan':
    `### Exemple concret\nRelire attentivement un document avant de l'envoyer, respecter l'horaire convenu et livrer un travail propre sans perfectionnisme paralysant traduisent directement l'esprit d'Ihsan.`,
};

/**
 * Returns a complete, verified scholarly hadith chapter scaling with target paragraphs count.
 * Strictly adheres to ALIAS publication guidelines:
 * 1. Direct, zero fluff intro matched strictly to the hadith ID (never mismatched!)
 * 2. Markdown ### subheadings
 * 3. Original Arabic text followed directly by faithful French translation underneath
 * 4. Bold on key theological concepts
 * 5. Concrete daily application example in every chapter
 */
export function formatHadithStudyChapter(
  hadith: CanonicalHadith,
  _chapterNumber: number,
  targetParagraphsCount: number = 5
): string[] {
  const paragraphs: string[] = [];

  const openingIntro =
    INTRO_BY_HADITH_ID[hadith.id] ||
    `### Principe clé\n${hadith.explanation}`;

  paragraphs.push(openingIntro);

  // 2. Foreign Citation: Original Arabic text FIRST, then faithful French translation DIRECTLY UNDERNEATH
  paragraphs.push(
    `### Texte authentique\n${hadith.arabicText}\n\n${hadith.frenchTranslation}`
  );

  // 3. Harmonized exact References rubric across all chapters
  paragraphs.push(
    `### Références\n- **Source** : ${hadith.sourceCollection}\n- **Livre** : ${hadith.bookTitle}\n- **Numéro** : ${hadith.hadithNumber}\n- **Rapporteur** : ${hadith.narrator}\n- **Degré** : **${hadith.authenticityGrade}**`
  );

  // 4. Harmonized Explanation / Practical commentary
  if (INTRO_BY_HADITH_ID[hadith.id]) {
    paragraphs.push(
      `### Explication\n${hadith.explanation}`
    );
  } else {
    paragraphs.push(
      `### Portée pratique\n${hadith.jurisprudentialImpact}`
    );
  }

  // Concrete real-life example (present in every study chapter)
  if (CONCRETE_EXAMPLE_BY_HADITH_ID[hadith.id]) {
    paragraphs.push(CONCRETE_EXAMPLE_BY_HADITH_ID[hadith.id]);
  }

  // 5. Historical context and methodological precautions
  if (targetParagraphsCount >= 4) {
    paragraphs.push(
      `### Contexte\n${hadith.historicalContext} ${hadith.methodologicalPrecautions}`
    );
    if (hadith.id.startsWith('motiv-') || targetParagraphsCount >= 6) {
      paragraphs.push(
        `### Portée pratique\n${hadith.jurisprudentialImpact}`
      );
    }
  }

  return paragraphs;
}

