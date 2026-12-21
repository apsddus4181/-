/**
 * HAN SEUNGYEON PHOTOGRAPHY — Portfolio Data & Configuration
 *
 * 사용 안내 (How to edit):
 * 1. 메인 사진, 프로필 사진, 영상, 연락처, 이력서 경로는 아래 PORTFOLIO_CONFIG에서 수정할 수 있습니다.
 * 2. 작품 추가/수정/삭제는 PORTFOLIO_PROJECTS 배열에서 자유롭게 진행할 수 있습니다.
 * 3. 이미지가 아직 등록되지 않은 경우(""로 비워둔 경우) 클래식한 베이지색 아카이브 자리 표시자가 자동으로 표시됩니다.
 */

window.PORTFOLIO_CONFIG = {
  site: {
    brandTop: 'HAN SEUNGYEON',
    brandBottom: 'PHOTOGRAPHY',
    copyright: '© HAN SEUNGYEON PHOTOGRAPHY. All Rights Reserved.',
  },

  hero: {
    kicker: 'THE ART OF SEEING',
    titleRegular: 'Beyond',
    titleItalic: 'the Frame.',
    description: 'A collection of quiet moments,\ntimeless beauty and untold stories.',
    ctaLabel: 'VIEW MY WORKS',
    // 메인 대표 드레스 사진 경로 (예: 'assets/images/hero-dress.jpg')
    image: '',
    imageAlt: 'Classical dress portrait study by Han Seungyeon',
    placeholderTitle: 'Featured Portrait · Classical Dress Study',
    placeholderSubtitle: 'ARCHIVAL PLATE',
  },

  worksSection: {
    kicker: 'THE PHOTOGRAPHIC COLLECTION',
    titleRegular: 'Selected',
    titleItalic: 'Works.',
    categories: ['ALL', 'PYGMALION', 'REFLECTION', 'IN BLOOM', 'STILL', 'BEYOND'],
  },

  about: {
    kicker: 'BEHIND THE LENS',
    titleRegular: 'The',
    titleItalic: 'Photographer.',
    name: 'Han Seungyeon',
    role: 'Photographer & Visual Creator',
    // 작가 프로필 또는 실제 촬영 현장 사진 경로 (예: 'assets/images/profile.jpg')
    profileImage: '',
    profileImageAlt: 'Han Seungyeon behind the lens',
    profilePlaceholderTitle: 'Photographer Portrait · Studio Archive',
    profilePlaceholderSubtitle: 'BEHIND THE LENS',
    bioParagraphs: [
      '빛과 인물의 조화를 통해 아름다움을 기록하는 포토그래퍼 한승연입니다.',
      '클래식한 감성과 섬세한 인물 표현을 바탕으로 한 장의 사진 속에 이야기를 담고자 합니다.',
      '사진과 영상 미디어를 전공하며 다양한 카메라와 조명 장비를 활용한 촬영 경험을 쌓았으며, 인물 촬영과 스튜디오 조명, 색보정 및 리터칭을 통해 완성도 높은 이미지를 표현하고자 노력하고 있습니다.',
    ],
    education: {
      label: 'EDUCATION',
      school: 'JEI UNIVERSITY',
      major: 'PHOTO · VIDEO · MEDIA',
    },
    skillsLabel: 'PROFESSIONAL SKILLS',
    skills: [
      'Photography',
      'Studio Lighting',
      'Portrait Direction',
      'Adobe Photoshop',
      'Retouching',
      'Color Grading',
      'Video Editing',
      'Editorial Design',
    ],
    experienceLabel: 'EXPERIENCE',
    experiences: [
      {
        title: 'Graduation Exhibition Design',
        subtitle: 'Poster · Photobook · Exhibition Graphics',
        description:
          '졸업전시 준비 과정에서 디자인 담당을 맡아 포스터, 사진 도록, 현수막 등 다양한 전시 디자인 제작을 경험했습니다.',
      },
      // 촬영 경험이나 프로젝트 경력을 아래 형식으로 자유롭게 추가할 수 있습니다.
      // {
      //   title: 'Editorial Portrait Study',
      //   subtitle: 'Studio Lighting & Retouching',
      //   description: '촬영 및 제작 경험 설명을 입력하세요.',
      // },
    ],
    equipmentLabel: 'TOOLS & WORKFLOW',
    // 보유 장비 및 사용 프로그램 (실제 사용하는 카메라/렌즈/조명/프로그램으로 자유롭게 수정하세요)
    equipment: [
      'Adobe Photoshop — Skin Retouching & Fine Art Compositing',
      'Color Grading & Editorial Tone Calibration',
      'Studio Strobe & Softbox Lighting Setup',
      'Print & Exhibition Editorial Layout',
    ],
  },

  film: {
    kicker: 'MOTION & STORY',
    titleRegular: 'Through',
    titleItalic: 'My Lens.',
    // 포트폴리오 영상 경로 (예: 'assets/videos/portfolio-film.mp4')
    videoUrl: '',
    // 영상 썸네일 이미지 경로 (선택 사항, 예: 'assets/images/film-poster.jpg')
    posterUrl: '',
    quote: 'Every frame tells a story.',
    koreanSubtitle: '사진이 완성되기까지, 그 순간의 기록.',
    placeholderLabel: '16 : 9 MOTION ARCHIVE',
    placeholderSublabel: 'Portfolio Film · Ready for Screening',
  },

  contact: {
    kicker: 'GET IN TOUCH',
    titleRegular: "Let's Create",
    titleItalic: 'Something Timeless.',
    englishSubtitle: 'New stories begin with a conversation.',
    koreanSubtitle: '새로운 아름다움을 함께 만들어가고 싶습니다.',
    // 실제 연락처와 이력서 경로를 입력하면 자동으로 클릭 가능한 링크 및 다운로드가 활성화됩니다.
    email: '', // 예: 'yourname@example.com'
    instagramHandle: '', // 예: '@hanseungyeon_photo'
    instagramUrl: '', // 예: 'https://instagram.com/hanseungyeon_photo'
    phone: '', // 예: '010-1234-5678'
    resumeUrl: '', // 예: 'assets/documents/han-seungyeon-resume.pdf'
    resumeFileName: 'HanSeungyeon_Resume.pdf',
    resumeLabel: 'DOWNLOAD RESUME',
  },
};

/**
 * 작품 목록 데이터
 * - 작품을 제한 없이 추가할 수 있습니다.
 * - category 값은 'PYGMALION', 'REFLECTION', 'IN BLOOM', 'STILL', 'BEYOND' 중 하나를 사용하세요.
 * - coverImage 및 gallery[].src에 실제 파일 경로(예: 'assets/images/projects/pygmalion-01.jpg')를 넣으면 사진이 표시됩니다.
 */
window.PORTFOLIO_PROJECTS = [
  {
    id: 'pygmalion',
    number: '01',
    category: 'PYGMALION',
    categoryLabel: 'PYGMALION',
    title: 'Pygmalion.',
    subtitle: 'The beauty of an imagined love.',
    description:
      '인간의 바람이 기적이 되는 순간. 이상과 현실의 경계에서 피어나는 사랑과 신화가 되는 찰나를 표현하다.',
    // 대표 사진 경로 (예: 'assets/images/projects/pygmalion-cover.jpg')
    coverImage: '',
    coverAlt: 'Pygmalion fine art photographic series cover',
    coverOrientation: 'portrait',
    details: {
      intent:
        '조각가가 자신이 만든 이상에 생명을 불어넣길 염원했던 피그말리온 신화에서 출발하여, 정적인 아름다움이 감정을 지닌 존재로 깨어나는 찰나를 고전적인 회화 톤으로 시각화하고자 했습니다.',
      concept:
        '차분한 아이보리와 모노톤 드레스 실루엣을 중심으로 신화적 서사와 클래식 패션 에디토리얼의 절제된 긴장감을 결합했습니다.',
      lighting:
        '단일 키 라이트를 부드럽게 확산시켜 인물의 윤곽과 드레스 주름 위에 렘브란트 스타일의 입체적인 음영을 형성했습니다.',
      direction:
        '과장된 포즈를 배제하고 시선의 방향, 손끝의 미세한 각도, 고개의 기울기만으로 내면의 몰입과 서정적인 호흡을 연출했습니다.',
      colorRetouching:
        '피부 본연의 결과 드레스 원단의 질감을 훼손하지 않는 정밀 리터칭 후, 저채도 베이지·세피아 계열의 필름 그레인 톤으로 색보정했습니다.',
      equipment: '등록 예정 · 촬영 카메라 및 조명 세팅 입력 가능',
      role: '콘셉트 기획 · 스튜디오 조명 설계 · 인물 디렉팅 · 촬영 · 색보정 및 리터칭 전 과정 단독 진행',
    },
    gallery: [
      {
        src: '',
        alt: 'Pygmalion Plate I — Awakening Silhouette',
        orientation: 'portrait',
        plateTitle: 'Plate I · Awakening Silhouette',
        caption: '이상과 현실의 경계에 선 인물의 고요한 시선과 부드러운 측면광의 대비.',
      },
      {
        src: '',
        alt: 'Pygmalion Plate II — Draped Study',
        orientation: 'wide',
        plateTitle: 'Plate II · Draped Study (Spread)',
        caption: '드레스의 실루엣과 공간의 여백이 사진집의 펼침면처럼 이어지는 와이드 컷.',
      },
      {
        src: '',
        alt: 'Pygmalion Plate III — Gesture of Myth',
        orientation: 'portrait',
        plateTitle: 'Plate III · Gesture of Myth',
        caption: '손끝의 미세한 움직임과 빛의 잔상으로 완성한 클로즈업 스터디.',
      },
    ],
  },
  {
    id: 'romantic-reverie',
    number: '02',
    category: 'REFLECTION',
    categoryLabel: 'REFLECTION',
    title: 'Romantic Reverie.',
    subtitle: 'A moment of timeless elegance.',
    description:
      '부드러운 빛과 드레스의 섬세한 질감을 통해 고전적이고 서정적인 아름다움을 담아내다.',
    coverImage: '',
    coverAlt: 'Romantic Reverie classical dress editorial cover',
    coverOrientation: 'portrait',
    details: {
      intent:
        '웨딩 및 클래식 드레스 화보가 지녀야 할 우아한 기품과 시간의 흐름에 흔들리지 않는 고전적 로맨티시즘을 탐구한 에디토리얼 작업입니다.',
      concept:
        '유럽의 오래된 살롱을 연상시키는 차분한 무드 속에서 레이스, 실크, 튤 소재가 빛을 머금는 순간을 중심으로 구성했습니다.',
      lighting:
        '자연광에 가까운 대형 소프트 디퓨저를 활용해 드레스의 백색과 아이보리 계조가 날아가지 않도록 하이라이트를 정교하게 제어했습니다.',
      direction:
        '인물이 드레스의 무게감과 자연스럽게 호흡할 수 있도록 천천히 걷거나 멈추는 순간의 우아한 흐름을 포착했습니다.',
      colorRetouching:
        '드레스 원단의 하이라이트 디테일을 살리고, 따뜻하면서도 맑은 아이보리 밸런스를 유지하는 방향으로 톤을 정돈했습니다.',
      equipment: '등록 예정 · 촬영 카메라 및 조명 세팅 입력 가능',
      role: '콘셉트 기획 · 드레스 실루엣 디렉팅 · 조명 및 촬영 · 후반 리터칭',
    },
    gallery: [
      {
        src: '',
        alt: 'Romantic Reverie Plate I — Full Dress Line',
        orientation: 'portrait',
        plateTitle: 'Plate I · Classical Dress Line',
        caption: '드레스의 전체 실루엣과 자연스러운 스커트 드레이프가 돋보이는 수직 구도.',
      },
      {
        src: '',
        alt: 'Romantic Reverie Plate II — Soft Veil & Light',
        orientation: 'landscape',
        plateTitle: 'Plate II · Soft Veil & Light',
        caption: '베일 너머로 스며드는 부드러운 확산광을 담은 가로형 컷.',
      },
      {
        src: '',
        alt: 'Romantic Reverie Plate III — Editorial Profile',
        orientation: 'portrait',
        plateTitle: 'Plate III · Editorial Profile',
        caption: '차분한 측면 시선과 목선의 우아한 비율을 강조한 포트레이트.',
      },
    ],
  },
  {
    id: 'timeless',
    number: '03',
    category: 'IN BLOOM',
    categoryLabel: 'IN BLOOM',
    title: 'Timeless.',
    subtitle: 'Beauty beyond time.',
    description:
      '인물의 표정과 빛, 실루엣이 만들어내는 본질적인 아름다움을 기록하다.',
    coverImage: '',
    coverAlt: 'Timeless portrait study cover',
    coverOrientation: 'portrait',
    details: {
      intent:
        '화려한 배경이나 소품을 덜어내고 오직 인물의 눈빛, 표정, 빛과 그림자만으로 시간이 지나도 바래지 않는 인물 사진을 남기고자 했습니다.',
      concept:
        '미니멀한 스튜디오 공간에서 인물의 고유한 분위기와 정적인 감정의 결을 깊게 들여다보는 클래식 포트레이트 시리즈입니다.',
      lighting:
        '인물의 골격과 피부 톤에 맞춰 광원의 거리와 각도를 세밀하게 조절하여 부드러운 명암 대비를 구축했습니다.',
      direction:
        '피사체와의 차분한 대화를 통해 긴장을 풀고, 연출되지 않은 듯 자연스럽지만 단단한 존재감이 느껴지는 표정을 이끌어냈습니다.',
      colorRetouching:
        '인물의 자연스러운 피부 톤과 눈동자의 생기를 유지하면서 불필요한 잡티만 정돈하는 내추럴 하이엔드 리터칭을 적용했습니다.',
      equipment: '등록 예정 · 촬영 카메라 및 조명 세팅 입력 가능',
      role: '인물 커뮤니케이션 및 포즈 연출 · 조명 세팅 · 촬영 · 인물 리터칭',
    },
    gallery: [
      {
        src: '',
        alt: 'Timeless Plate I — Quiet Gaze',
        orientation: 'portrait',
        plateTitle: 'Plate I · Quiet Gaze',
        caption: '정면을 응시하는 고요한 시선 속에 담긴 인물의 서사.',
      },
      {
        src: '',
        alt: 'Timeless Plate II — Shadow & Contour',
        orientation: 'wide',
        plateTitle: 'Plate II · Shadow & Contour (Spread)',
        caption: '여백과 그림자가 인물의 감정을 확장시키는 와이드 화보 스프레드.',
      },
    ],
  },
  {
    id: 'still',
    number: '04',
    category: 'STILL',
    categoryLabel: 'STILL',
    title: 'Still.',
    subtitle: 'Quiet elegance between light and shadow.',
    description:
      '빛과 그림자의 경계에서 피어나는 절제된 아름다움과 고요한 우아함을 담아냈습니다.',
    coverImage: '',
    coverAlt: 'Still editorial study cover',
    coverOrientation: 'portrait',
    details: {
      intent: '',
      concept: '',
      lighting:
        '빛과 그림자의 강한 대비를 활용하여 인물의 입체감을 살리고, 드레스 특유의 은은한 광택과 질감을 강조했습니다.',
      direction:
        '절제된 표정과 자연스러운 시선 처리, 유연한 몸의 곡선을 통해 무심하면서도 세련된 분위기를 연출했습니다.',
      colorRetouching:
        '채도를 낮춘 차분한 색감과 빈티지한 질감을 중심으로, 인물의 피부와 드레스의 디테일이 자연스럽게 드러나도록 표현했습니다.',
      equipment: '',
      role: '',
    },
    gallery: [],
  },
  {
    id: 'silent-poetry',
    number: '05',
    category: 'BEYOND',
    categoryLabel: 'BEYOND',
    title: 'Silent Poetry.',
    subtitle: 'The poetry of quiet moments.',
    description:
      '드레스의 주름과 손끝의 움직임, 작은 디테일 속에 숨겨진 감정을 섬세하게 표현하다.',
    coverImage: '',
    coverAlt: 'Silent Poetry detail study cover',
    coverOrientation: 'portrait',
    hideCraftNotes: true,
    details: {
      intent:
        '전체적인 인물 컷에서 놓치기 쉬운 손짓, 패브릭의 주름, 빛이 스치는 찰나의 질감을 시적인 시선으로 수집한 디테일 연구입니다.',
      concept:
        '웨딩 화보집에서 여백과 호흡을 만들어주는 클로즈업 컷처럼, 작은 요소 하나가 전체 이야기의 깊이를 더하도록 구성했습니다.',
      lighting:
        '사이드 라이트와 얕은 심도를 결합해 직물의 섬세한 결을 살리고 빛이 닿는 경계를 부드럽게 풀었습니다.',
      direction:
        '과한 힘 없이 자연스럽게 겹쳐진 손가락, 드레스 자락을 스치는 손끝 등 절제된 제스처를 중심으로 디렉팅했습니다.',
      colorRetouching:
        '따뜻한 중성 톤을 유지하면서 직물과 피부의 미세한 텍스처가 자연스럽게 읽히도록 명부와 암부 밸런스를 다듬었습니다.',
      equipment: '등록 예정 · 촬영 카메라 및 조명 세팅 입력 가능',
      role: '디테일 프레임 구성 · 근접 조명 연출 · 촬영 · 컬러 그레이딩',
    },
    gallery: [
      {
        src: '',
        alt: 'Silent Poetry Plate I — Hands & Silk',
        orientation: 'portrait',
        plateTitle: 'Plate I · Hands & Silk',
        caption: '드레스 자락을 어루만지는 손끝의 고요한 긴장과 원단의 질감.',
      },
      {
        src: '',
        alt: 'Silent Poetry Plate II — Lace Texture',
        orientation: 'landscape',
        plateTitle: 'Plate II · Lace & Shadow',
        caption: '빛이 투과되며 만들어내는 섬세한 직물 디테일의 기록.',
      },
    ],
  },
];
