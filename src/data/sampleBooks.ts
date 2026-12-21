import { Book } from '../types/book';

export const SAMPLE_BOOKS: Book[] = [
  {
    id: 'sample-discipline',
    title: 'Le pouvoir de la discipline',
    subtitle: 'Maîtrise-toi aujourd’hui, réussis demain',
    description: 'Un guide pratique et inspirant pour développer la discipline personnelle, surmonter la procrastination, dompter son temps et bâtir une vie d’accomplissement sans regrets.',
    type: 'guide',
    language: 'Français',
    targetAudience: 'Tous publics, étudiants et professionnels',
    writingStyle: 'professionnel',
    visualStyle: '3d_cinematic',
    layoutTemplate: 'guide_pratique',
    enableImages: true,
    enableVoice: true,
    rating: 4.9,
    createdAt: '2025-10-12T14:30:00.000Z',
    updatedAt: '2025-10-12T14:30:00.000Z',
    isUserCreation: false,
    lastReadPage: 1,
    readingProgress: 15,
    bookmarks: [3],
    characters: [
      {
        id: 'char-1',
        name: 'Marc Valérien',
        role: 'Protagoniste et observateur',
        age: '34 ans',
        appearance: 'Regard déterminé, yeux noisette perçants, cheveux courts châtains soignés, carrure athlétique.',
        clothing: 'Chemise en lin bleu marine épurée, montre minimaliste au poignet gauche.',
        distinctiveFeatures: 'Calepin en cuir noir toujours en main avec un stylo plume en laiton.',
        colorPalette: ['#1e293b', '#3b82f6', '#f8fafc']
      },
      {
        id: 'char-2',
        name: 'Sénèque le Jeune',
        role: 'Guide philosophique et mentor',
        age: '60 ans',
        appearance: 'Barbe poivre et sel bien taillée, traits empreints de sérénité et de rigueur stoïcienne.',
        clothing: 'Toge antique revisitée en drapé de laine grège sobre et noble.',
        distinctiveFeatures: 'Un sablier en bronze à la main symbolisant l\'urgence de la vie.',
        colorPalette: ['#d97706', '#78350f', '#fef3c7']
      }
    ],
    coverPrompt: 'A solitary determined man Marc standing at the summit of a misty mountain at golden dawn, looking toward a radiant sunrise symbolizing triumph and personal discipline.',
    coverImage: 'https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&w=800&q=80',
    generalIntroduction:
      'La discipline personnelle n’est ni une punition ni une privation stérile : c’est l’architecture invisible qui transforme des intentions sincères en résultats durables.\n\nCet ouvrage propose une progression concrète pour reprendre la maîtrise de votre attention, neutraliser les distractions immédiates et ancrer des habitudes quotidiennes solides, sans slogans creux ni promesses illusoires.',
    generalConclusion:
      'La constance l’emporte toujours sur l’intensité passagère. En protégeant vos blocs de travail profonds et en respectant vos engagements quotidiens, même modestes, vous construisez une liberté durable fondée sur la maîtrise de soi.',
    chapters: [
      {
        id: 'chap-1',
        number: 1,
        title: 'Comprendre la discipline',
        epigraph: '« La liberté sans discipline n’est qu’une illusion d’autonomie. »',
        paragraphs: [
          'La discipline n’est pas une contrainte qui emprisonne, mais une liberté suprême. Elle te permet de contrôler ton temps, tes impulsions et, finalement, le cours de ta vie entière. Sans discipline, les désirs restent des rêveries sans lendemain ; avec elle, ils deviennent des chantiers concrets.',
          'Marc se tenait devant son bureau encombré de carnets inachevés. Chaque page blanche représentait une promesse manquée à lui-même. C’est à cet instant précis qu’il comprit : la motivation est un souffle passager, mais la discipline est un roc inaltérable.',
          'La discipline commence par une décision intime : celle de se respecter soi-même. C’est l’habitude exigeante de faire ce qui est juste et nécessaire, même quand chaque fibre de ton corps préférerait l’abandon.',
          'Lorsque Marc referma son calepin en cuir noir et rangea son stylo plume en laiton, un silence neuf envahit la pièce. La bataille venait tout juste de commencer.'
        ],
        scenes: [
          {
            id: 'sc-1-1',
            sceneNumber: 1,
            paragraphIndex: 1,
            charactersPresent: ['Marc Valérien'],
            location: 'Bureau de travail silencieux éclairé par une lampe douce',
            timeOfDay: 'Fin de soirée',
            atmosphere: 'Introspective, profonde et résolue',
            actions: 'Marc se tient debout devant son bureau en bois, fixant son calepin en cuir ouvert avec gravité.',
            emotions: 'Prise de conscience lucide et détermination',
            imageUrl: 'https://images.unsplash.com/photo-1499750310107-5fef28a66643?auto=format&fit=crop&w=800&q=80',
            imagePrompt: 'A man in navy linen shirt standing in a dimly lit study looking down at a leather journal, warm atmospheric desk lamp, moody cinematic lighting, 3D render style.',
            caption: 'Marc face à ses carnets inachevés, découvrant le poids des promesses tenues.'
          }
        ]
      },
      {
        id: 'chap-2',
        number: 2,
        title: 'Le piège de la gratification immédiate',
        epigraph: '« Celui qui maîtrise ses envies gouverne son royaume intérieur. »',
        paragraphs: [
          'Le cerveau humain est programmé pour fuir l’effort et poursuivre le plaisir immédiat. Les notifications, les distractions futiles et le confort facile sont les prédateurs modernes de ton potentiel.',
          'Dans la lumière crue de l’aube naissante, Marc observa la ville en contrebas. Des millions d’écrans scintillaient déjà. Une silhouette stoïque, drapée de laine grège, sembla lui faire face : l’ombre bienveillante de Sénèque brandissant son sablier d’airain.',
          '« Le temps ne t’appartient pas », semblait murmurer la voix antique. « Tu le loues à l’éternité. Chaque minute gaspillée est une part de toi que tu cèdes à l’oubli. »',
          'Rompre avec le culte de l’instantané requiert une vigilance absolue. Choisir l’inconfort choisi aujourd’hui, c’est acheter la sérénité inébranlable de demain.'
        ],
        scenes: [
          {
            id: 'sc-2-1',
            sceneNumber: 2,
            paragraphIndex: 1,
            charactersPresent: ['Marc Valérien', 'Sénèque le Jeune'],
            location: 'Balcon surplombant une métropole embrumée',
            timeOfDay: 'Aube bleutée',
            atmosphere: 'Majestueuse, méditative et intemporelle',
            actions: 'Marc debout contemplant la ville pendant que la figure de Sénèque tient un sablier scintillant à côté de lui.',
            emotions: 'Transcendance philosophique',
            imageUrl: 'https://images.unsplash.com/photo-1519681393784-d120267933ba?auto=format&fit=crop&w=800&q=80',
            imagePrompt: 'Cinematic wide shot of Marc on a terrace overlooking a misty cityscape at dawn, with the wise spirit of Seneca holding a glowing bronze hourglass.',
            caption: 'Face à l’immensité de la ville, le rappel du temps qui s’écoule inlassablement.'
          }
        ]
      },
      {
        id: 'chap-3',
        number: 3,
        title: 'L’architecture des rituels quotidiens',
        epigraph: '« Nous sommes ce que nous répétons chaque jour. »',
        paragraphs: [
          'La volonté pure s’épuise dès les premières heures difficiles de la journée. Ce qui survit à la fatigue, aux imprévus et aux variations d’humeur, ce sont les systèmes fiables que vous avez patiemment construits. Les rituels automatisent l’excellence, réduisent le nombre de décisions inutiles et protègent votre énergie mentale pour l’essentiel.',
          'À 05h30 chaque matin, sans négociation intérieure ni hésitation, Marc enfile ses chaussures, prépare son espace de travail et commence sa session de concentration profonde avant l’ouverture des messageries. Ni doute, ni dispersion : le geste précis est devenu aussi naturel que la respiration et ancre toute la journée dans le calme.',
          'La répétition obstinée transforme l’effort exigeant en une seconde nature structurante. Lorsque le rituel est solidement ancré dans votre emploi du temps, la constance cesse d’être un exploit exceptionnel pour devenir un mode d’existence serein et mesurable.',
          'Ceux qui bâtissent des résultats durables n’ont pas nécessairement plus de talent brut que les autres : ils ont simplement défini des repères horaires clairs, supprimé les frictions évitables et refusé de négocier avec leur engagement matinal.'
        ],
        scenes: [
          {
            id: 'sc-3-1',
            sceneNumber: 3,
            paragraphIndex: 1,
            charactersPresent: ['Marc Valérien'],
            location: 'Sentier côtier brumeux face à la mer déchaînée',
            timeOfDay: 'Lever du jour frais',
            atmosphere: 'Énergique, stimulante, victorieuse',
            actions: 'Marc courant sur la falaise, le vent dans les cheveux, avançant avec une posture puissante.',
            emotions: 'Vitalité et accomplissement intérieur',
            imageUrl: 'https://images.unsplash.com/photo-1476480862126-209bfaa8edc8?auto=format&fit=crop&w=800&q=80',
            imagePrompt: 'Marc running along a dramatic coastal cliff at early morning sunrise, mist rising from the sea, cinematic lighting, epic motivation.',
            caption: 'L’aube nouvelle : la discipline forgée dans le silence du matin.'
          }
        ]
      }
    ]
  },
  {
    id: 'sample-reussite',
    title: 'L’art de la réussite',
    subtitle: 'Les lois immuables du succès durable',
    description: 'Une exploration approfondie des mécanismes psychologiques, stratégiques et spirituels qui mènent au sommet sans perdre son âme.',
    type: 'professionnel',
    language: 'Français',
    targetAudience: 'Entrepreneurs et créateurs d’impact',
    writingStyle: 'professionnel',
    visualStyle: 'peinture',
    layoutTemplate: 'livre_pro',
    enableImages: true,
    enableVoice: true,
    rating: 4.8,
    createdAt: '2025-10-05T09:15:00.000Z',
    updatedAt: '2025-10-05T09:15:00.000Z',
    isUserCreation: false,
    lastReadPage: 0,
    readingProgress: 0,
    bookmarks: [],
    characters: [
      {
        id: 'char-r-1',
        name: 'Sarah Benali',
        role: 'Fondatrice et stratège',
        age: '29 ans',
        appearance: 'Yeux vifs sombres, cheveux noirs attachés en chignon haut élégant, port altier.',
        clothing: 'Tailleur pantalon ivoire moderne, bague argentée gravée d’un compas.',
        distinctiveFeatures: 'Tablette tactile toujours active avec croquis architecturaux.',
        colorPalette: ['#0f172a', '#e2e8f0', '#f59e0b']
      }
    ],
    coverImage: 'https://images.unsplash.com/photo-1507679799987-c73779587ccf?auto=format&fit=crop&w=800&q=80',
    generalIntroduction:
      'Réussir durablement exige d’abord de clarifier ce que l’on cherche réellement à bâtir. Trop d’entrepreneurs s’épuisent à poursuivre des objectifs empruntés qui ne correspondent ni à leurs valeurs ni à leurs forces stratégiques.\n\nCe guide met en lumière les décisions structurantes, l’alignement opérationnel et la rigueur financière nécessaires pour créer un impact solide sur le long terme.',
    generalConclusion:
      'La réussite authentique repose sur la cohérence entre la vision stratégique, la qualité d’exécution quotidienne et la sérénité éthique de celui qui entreprend.',
    chapters: [
      {
        id: 'chap-r-1',
        number: 1,
        title: 'Définir sa propre victoire',
        paragraphs: [
          '### 1. Clarifier son cap avant d’accélérer\nLa pire des défaites est de grimper tout en haut de l’échelle pour s’apercevoir qu’elle était adossée au mauvais mur. Avant d’investir des mois d’efforts et de capital dans une activité, un créateur lucide commence par définir les critères exacts de sa réussite : marge financière souhaitée, disponibilité personnelle, utilité concrète apportée aux clients et niveau de risque acceptable.',
          '### 2. Observer au-delà du bruit ambiant\nSarah contemplait la baie vitrée de la tour moderne alors que le soleil déclinait sur le quartier financier. Les écrans affichaient des courbes et des indicateurs en perpétuel mouvement, mais son regard cherchait une vérité plus solide que l’agitation à court terme : un modèle économique sain se reconnaît à la satisfaction réelle de ses clients et à sa capacité à générer du résultat net sans sacrifier la santé de l’équipe.',
          '### 3. Ancrer des critères mesurables\nLa vraie réussite ne se mesure pas au vacarme des applaudissements, mais à la quiétude de votre esprit lorsque la journée s’achève et que vos engagements ont été tenus avec rigueur. Prenez l’habitude de consigner chaque semaine trois indicateurs concrets : qualité livrée, marge préservée et progression réelle vers votre cap initial.'
        ],
        scenes: [
          {
            id: 'sc-r-1',
            sceneNumber: 1,
            paragraphIndex: 1,
            charactersPresent: ['Sarah Benali'],
            location: 'Sommet d’un gratte-ciel moderne',
            timeOfDay: 'Crépuscule doré',
            atmosphere: 'Visionnaire et élégante',
            actions: 'Sarah observant l’horizon urbain à travers une immense baie vitrée.',
            emotions: 'Clarté stratégique',
            imageUrl: 'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?auto=format&fit=crop&w=800&q=80',
            imagePrompt: 'Elegant young businesswoman Sarah Benali in ivory suit standing before panoramic window of high skyscraper at twilight, painting art style.',
            caption: 'Sarah mesurant l’horizon avant d’engager son prochain grand projet.'
          }
        ]
      }
    ]
  },
  {
    id: 'sample-vie-apres-mort',
    title: 'La vie après la mort',
    subtitle: 'Mystères, espérances et certitudes de l’âme',
    description: 'Une méditation lumineuse et documentée sur le passage de l’existence terrestre aux dimensions invisibles, nourrie de foi et de témoignages universels.',
    type: 'religieux',
    language: 'Français',
    targetAudience: 'Chercheurs de sens et esprits contemplatifs',
    writingStyle: 'poetique',
    visualStyle: 'concept_art',
    layoutTemplate: 'roman_illustre',
    enableImages: true,
    enableVoice: true,
    rating: 4.7,
    createdAt: '2025-10-08T18:00:00.000Z',
    updatedAt: '2025-10-08T18:00:00.000Z',
    isUserCreation: false,
    lastReadPage: 0,
    readingProgress: 0,
    bookmarks: [],
    characters: [
      {
        id: 'char-v-1',
        name: 'Le Pèlerin sans âge',
        role: 'Voyageur de la conscience',
        age: 'Indéterminé',
        appearance: 'Silhouette lumineuse marchant vers un horizon d’or pur et d’azur céleste.',
        clothing: 'Manteau de lumière diaphane flottant au vent céleste.',
        distinctiveFeatures: 'Un bâton de marche en bois d’olivier rayonnant d’une lueur douce.',
        colorPalette: ['#38bdf8', '#818cf8', '#ffffff']
      }
    ],
    coverImage: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?auto=format&fit=crop&w=800&q=80',
    generalIntroduction:
      'Depuis l’aube de l’humanité, la question de ce qui demeure au-delà de l’existence terrestre nourrit la contemplation, la philosophie et la foi.\n\nCet essai poétique explore avec retenue et espérance le passage des apparences visibles vers une clarté intérieure qui éclaire dès aujourd’hui le sens de nos actes.',
    generalConclusion:
      'Méditer sur l’au-delà invite avant tout à vivre l’instant présent avec droiture, gratitude et bienveillance envers autrui.',
    chapters: [
      {
        id: 'chap-v-1',
        number: 1,
        title: 'Le voile ténu des apparences',
        paragraphs: [
          'La mort n’est pas l’extinction de la lumière ; elle n’est que la levée du voile ténu des apparences lorsque le jour véritable commence à poindre à l’horizon de l’âme. À travers les âges, les sages ont rappelé que notre existence matérielle ressemble à une traversée brève dont le sens se révèle pleinement dans ce que nous donnons sans compter.',
          'Au seuil du grand passage, le Pèlerin avança sans crainte sur un pont de brume cristalline reliant les collines terrestres à une clarté paisible et sans déclin. Derrière les apparences fugitives du monde sensible, chaque pas réveillait en lui le souvenir apaisé des gestes de bonté, des pardons offerts dans le silence et des paroles justes prononcées malgré la fatigue du chemin.',
          'Tout ce qui a été aimé avec pureté et fidélité survit aux saisons terrestres et rayonne d’un éclat que le temps ne saurait ternir. Regarder l’horizon au-delà du voile des apparences avec espérance ne détourne pas du monde présent : au contraire, cela ennoblit chaque décision quotidienne et libère le cœur de la peur stérile.'
        ],
        scenes: [
          {
            id: 'sc-v-1',
            sceneNumber: 1,
            paragraphIndex: 1,
            charactersPresent: ['Le Pèlerin sans âge'],
            location: 'Pont céleste suspendu entre deux réalités',
            timeOfDay: 'Aurore éternelle',
            atmosphere: 'Sacrée, éthérée et apaisante',
            actions: 'Le pèlerin avançant vers une immense porte de lumière solaire.',
            emotions: 'Paix absolue',
            imageUrl: 'https://images.unsplash.com/photo-1509198397868-475647b2a1e5?auto=format&fit=crop&w=800&q=80',
            imagePrompt: 'Ethereal luminous pilgrim walking along a misty bridge of starlight toward radiant heavenly dawn, concept art.',
            caption: 'L’envol de l’esprit : le passage serein vers la clarté infinie.'
          }
        ]
      }
    ]
  },
  {
    id: 'sample-physique',
    title: 'Physique facile',
    subtitle: 'Comprendre l’univers sans formules rébarbatives',
    description: 'De la relativité d’Einstein aux mystères des quantas, découvrez les lois secrètes qui régissent la matière avec des illustrations lumineuses et concrètes.',
    type: 'scolaire',
    language: 'Français',
    targetAudience: 'Lycéens, étudiants et curieux de science',
    writingStyle: 'simple',
    visualStyle: 'digital_art',
    layoutTemplate: 'manuel_scolaire',
    enableImages: true,
    enableVoice: true,
    rating: 4.6,
    createdAt: '2025-10-10T11:20:00.000Z',
    updatedAt: '2025-10-10T11:20:00.000Z',
    isUserCreation: false,
    lastReadPage: 0,
    readingProgress: 0,
    bookmarks: [],
    characters: [
      {
        id: 'char-p-1',
        name: 'Professeure Léa Dirac',
        role: 'Vulgarisatrice scientifique',
        age: '38 ans',
        appearance: 'Lunettes rondes cerclées de titane, cheveux bouclés roux attachés, sourire espiègle.',
        clothing: 'Blouse blanche customisée avec broderies de constellations.',
        distinctiveFeatures: 'Pointeur laser holographique en forme d’atome.',
        colorPalette: ['#06b6d4', '#3b82f6', '#1e1b4b']
      }
    ],
    coverImage: 'https://images.unsplash.com/photo-1507413245164-6160d8298b31?auto=format&fit=crop&w=800&q=80',
    generalIntroduction:
      'La physique n’est pas une suite d’équations abstraites coupées du réel : c’est le langage précis qui décrit le mouvement des planètes, la lumière et l’énergie au quotidien.\n\nChaque notion abordée dans ce manuel associe une image intuitive, les lois fondamentales avec leurs unités exactes du Système international et un exercice résolu étape par étape.',
    generalConclusion:
      'Maîtriser la physique repose sur une méthode constante : identifier les grandeurs connues en unités SI, choisir la loi adaptée, vérifier l’ordre de grandeur et interpréter physiquement le résultat.',
    glossary: [
      { term: 'Gravitation universelle', definition: 'Interaction attractive à distance entre deux corps possédant une masse, proportionnelle au produit de leurs masses et inversement proportionnelle au carré de la distance.' },
      { term: 'Newton (N)', definition: 'Unité SI de force : 1 N correspond à la force nécessaire pour communiquer à une masse de 1 kg une accélération de 1 m·s⁻².' },
    ],
    chapters: [
      {
        id: 'chap-p-1',
        number: 1,
        title: 'L’espace-temps comme une toile élastique',
        paragraphs: [
          '### 1. Définition et intuition de la gravitation\nImaginez l’univers non pas comme une boîte vide figée, mais comme un immense tissu élastique tendu à travers l’espace. En physique moderne, la gravitation s’explique à la fois par la loi d’attraction universelle de Newton à notre échelle et par la déformation géométrique de l’espace-temps décrite par Einstein autour des masses importantes.',
          '### 2. Mise en évidence expérimentale\nLa Professeure Dirac posa une lourde boule métallique au centre du modèle de laboratoire : instantanément, la surface souple s’incurva en un creux régulier. Une petite bille lancée avec une vitesse tangentielle ne tombe pas droit sur le centre ; elle suit la pente courbe creusée par la masse centrale, illustrant comment la Terre décrit une orbite stable autour du Soleil.',
          '### 3. Loi quantitative et unités\nDans le modèle newtonien, deux masses m₁ et m₂ séparées par une distance d exercent l’une sur l’autre une force attractive F = G × (m₁ × m₂) / d², où G ≈ 6,67 × 10⁻¹¹ N·m²·kg⁻² est la constante de gravitation universelle. La force s’exprime en newtons (N), les masses en kilogrammes (kg) et la distance en mètres (m).',
          '### 4. Exercice résolu & Correction détaillée\nÉnoncé : Calculer le poids P d’un satellite de masse m = 250 kg placé à proximité de la surface terrestre où l’intensité de la pesanteur vaut g = 9,81 m·s⁻².\n- Données : m = 250 kg ; g = 9,81 m·s⁻².\n- Formule utilisée : P = m × g.\n- Méthode & Calculs intermédiaires : P = 250 × 9,81 = 2452,5.\n- Résultat final : P ≈ 2,45 × 10³ N (soit 2452,5 N).\n- Vérification de cohérence : Le résultat est positif, exprimé en newtons (kg·m·s⁻² = N), et l’ordre de grandeur (≈ 250 × 10 = 2500 N) est parfaitement cohérent.'
        ],
        scenes: [
          {
            id: 'sc-p-1',
            sceneNumber: 1,
            paragraphIndex: 1,
            charactersPresent: ['Professeure Léa Dirac'],
            location: 'Laboratoire spatial avec sol holographique',
            timeOfDay: 'Nuit étoilée',
            atmosphere: 'Curieuse, pédagogique et high-tech',
            actions: 'Léa démontrant la courbure de l’espace avec une grille cosmique lumineuse.',
            emotions: 'Émerveillement de la découverte',
            imageUrl: 'https://images.unsplash.com/photo-1451187580459-43490279c0fa?auto=format&fit=crop&w=800&q=80',
            imagePrompt: 'Scientist woman demonstrating glowing spacetime grid curvature with planets and light trails, futuristic digital art.',
            caption: 'La courbure de l’espace-temps rendue visible et intuitive.'
          }
        ]
      }
    ]
  }
];
