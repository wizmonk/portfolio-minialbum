/* ============================================================
   PORTFOLIO ZINE STUDIO — 모델 개인 포트폴리오 미니앨범 메인 로직 (UTF-8)
   - 첫장(표지): 대표사진 + 컨셉/모델/촬영자/촬영지 (빈칸 자동 생략)
   - 내지: 페이지당 1~3장, 가로·세로 자동 판별 + 사진 크기 조절 시 레이아웃 자동 변형
   - 미세조정: 확대/위치 드래그/밝기/대비/흑백/원본비율 토글 + 테마/타이포/여백/간격
   - PDF 출력: 순수 JS 다중 페이지 PDF 직접 생성 (150/300 DPI) + 프린터 인쇄
   ============================================================ */

(() => {
  'use strict';

  const STORAGE_KEY = 'portfolio_zine_studio_v1';

  // 상세페이지 텍스트(페이지 캡션)용 한글 폰트 3종 — caption.font 값과 1:1 대응
  const CAPTION_FONTS = {
    pretendard: { family: '"Pretendard Variable", Pretendard, "Malgun Gothic", sans-serif', weight: '500' },
    maruburi: { family: '"MaruBuri", "Nanum Myeongjo", serif', weight: '400' },
    gowun: { family: '"Gowun Batang", "Nanum Myeongjo", serif', weight: '400' },
  };
  const DEFAULT_CAPTION_FONT = 'pretendard';

  // 표지 디자인 스타일 5종 (기존 3종 + 패션화보 2종)
  const COVER_STYLES = ['gallery', 'bleed', 'split', 'magazine', 'editorial-min'];
  const COVER_SERIF_FONT = '"MaruBuri", "Palatino Linotype", "Book Antiqua", Georgia, serif';
  const COVER_SANS_FONT = '"Pretendard Variable", Pretendard, "Malgun Gothic", sans-serif';
  const isFullBleedCover = (page) => page && (page.coverStyle === 'bleed' || page.coverStyle === 'magazine');

  const THEME_BG = { white: '#ffffff', ivory: '#f6f3ee', black: '#131316' };

  function getRelativeLuminance(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
    if (!m) return 1;
    const n = parseInt(m[1], 16);
    const lin = (v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  }

  // 에디토리얼 큰 타이틀: mix-blend는 부모 stacking context 때문에 배경과 섞이지 않을 수 있어
  // 배경 밝기로 잉크색을 직접 고르고, 사진과 겹치는 부분은 반대색 헤일로로 가독성을 확보한다.
  function getEditorialTitleColors(bg) {
    return getRelativeLuminance(bg) > 0.35
      ? { color: '#16130f', halo: 'rgba(246,243,238,0.92)' }
      : { color: '#ffffff', halo: 'rgba(0,0,0,0.62)' };
  }

  // ==================== 무료 예시 사진 10장 (세로 6 + 가로 4 혼합) ====================
  const SAMPLE_POOL = [
    { id: 's01', src: 'samples/p01.jpg', file: 'p01.jpg', tag: '뷰티 메인', w: 800, h: 1200, isSample: true },
    { id: 's02', src: 'samples/p02.jpg', file: 'p02.jpg', tag: '런웨이 코트', w: 800, h: 1200, isSample: true },
    { id: 's03', src: 'samples/p03.jpg', file: 'p03.jpg', tag: '쿠튀르 와이드', w: 1200, h: 800, isSample: true },
    { id: 's04', src: 'samples/p04.jpg', file: 'p04.jpg', tag: '컬러 런웨이', w: 800, h: 1200, isSample: true },
    { id: 's05', src: 'samples/p05.jpg', file: 'p05.jpg', tag: '흑백 클로즈업', w: 800, h: 1200, isSample: true },
    { id: 's06', src: 'samples/p06.jpg', file: 'p06.jpg', tag: '화이트 런웨이', w: 1200, h: 800, isSample: true },
    { id: 's07', src: 'samples/p07.jpg', file: 'p07.jpg', tag: '화이트 스튜디오', w: 800, h: 1200, isSample: true },
    { id: 's08', src: 'samples/p08.jpg', file: 'p08.jpg', tag: '내추럴 가로', w: 1200, h: 800, isSample: true },
    { id: 's09', src: 'samples/p09.jpg', file: 'p09.jpg', tag: '스마일 백뷰', w: 800, h: 1200, isSample: true },
    { id: 's10', src: 'samples/p10.jpg', file: 'p10.jpg', tag: '어텀 런웨이', w: 1200, h: 800, isSample: true },
  ];

  // 가상 좌표계 (A5/A4 정밀 비율)
  const PAPER_SPECS = {
    a5: { w: 1000, h: 1418.92, ptW: 419.53, ptH: 595.28, dpi150: [874, 1240], dpi300: [1748, 2480] },
    a4: { w: 1000, h: 1414.29, ptW: 595.28, ptH: 841.89, dpi150: [1240, 1754], dpi300: [2480, 3508] },
  };

  function getOrientation(w, h) {
    if (!w || !h) return 'P';
    const r = w / h;
    if (r > 1.18) return 'L';
    if (r < 0.85) return 'P';
    return 'S';
  }

  function orientLabel(o) {
    return o === 'L' ? '가로' : o === 'P' ? '세로' : '정방';
  }

  function makeSlotFromPhoto(photo, defaultWeight = 60) {
    return {
      src: photo.src,
      file: photo.file,
      natW: photo.w || 800,
      natH: photo.h || 1200,
      weight: defaultWeight, // 크기 비중 (30 ~ 100) -> 조절 시 레이아웃 자동 변형!
      zoom: 100,
      panX: 50,
      panY: 50,
      brightness: 100,
      contrast: 100,
      grayscale: false,
      fitContain: true,
    };
  }

  function createDefaultPages(pool) {
    const p = (i) => pool[i % pool.length];
    return [
      {
        id: 'cover',
        type: 'cover',
        coverStyle: 'gallery', // COVER_STYLES 중 하나
        slots: [makeSlotFromPhoto(p(0), 86)],
      },
      {
        id: 'p2',
        type: 'inner',
        axis: 'auto',
        align: 'center',
        slots: [makeSlotFromPhoto(p(1), 50), makeSlotFromPhoto(p(2), 50)], // 세로 + 가로 혼합 2장
      },
      {
        id: 'p3',
        type: 'inner',
        axis: 'auto',
        align: 'center',
        slots: [makeSlotFromPhoto(p(5), 76), makeSlotFromPhoto(p(3), 48), makeSlotFromPhoto(p(4), 48)], // 가로 히어로 + 세로 2장 = 3장
      },
      {
        id: 'p4',
        type: 'inner',
        axis: 'auto',
        align: 'center',
        slots: [makeSlotFromPhoto(p(7), 90)], // 가로 1장 단독 화보
      },
      {
        id: 'p5',
        type: 'inner',
        axis: 'auto',
        align: 'center',
        slots: [makeSlotFromPhoto(p(6), 50), makeSlotFromPhoto(p(8), 50)], // 세로 2장
      },
      {
        id: 'p6',
        type: 'inner',
        axis: 'auto',
        align: 'center',
        slots: [makeSlotFromPhoto(p(9), 86)], // 가로 1장 피날레
      },
    ];
  }

  function createDefaultState() {
    return {
      activePageIdx: 0,
      activeSlotIdx: 0,
      viewMode: 'single', // 'single' | 'spread'
      paperFormat: 'a5',  // 'a5' | 'a4'
      theme: 'white',     // 'white' | 'ivory' | 'black'
      bgPattern: 'none',  // 'none' | 'modern' | 'classic' | 'simple'
      patternOpacity: 60, // 20 ~ 100 (%)
      fontStyle: 'editorial',
      titleSize: 100,
      tracking: 100,
      padding: 100,
      gap: 100,
      showPageNum: true,
      includeBackCover: false,
      randomPlace: false, // 자동배치 시 신규 사진만 랜덤 순서로 배치
      coverMeta: {
        title: 'MONOCHROME SILHOUETTE',
        subtitle: '2026 Personal Editorial Lookbook',
        model: 'ALEX KIM',
        photographer: 'STUDIO SEOUL',
        location: 'SEONGSU, SEOUL',
        date: '2026.12',
        coverLines: 'THE NEW SILHOUETTE\nBEAUTY EDIT — FW26\n모델 인터뷰 · 촬영 비하인드',
      },
      backSpec: {
        height: '176cm',
        bwh: '33-24-35',
        shoes: '245mm',
        insta: '@model.official',
        contact: 'booking@studio.com',
      },
      pages: createDefaultPages(SAMPLE_POOL),
    };
  }

  let state = loadState();
  let userUploads = []; // { id, src, file, tag, w, h, isSample: false }
  let pageIdSeq = 100;

  function loadState() {
    const def = createDefaultState();
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return def;
      const parsed = JSON.parse(raw);
      // blob URL이 포함된 페이지는 안전하게 기본 샘플로 복원
      let safePages = def.pages;
      if (Array.isArray(parsed.pages) && parsed.pages.length >= 2) {
        const hasBlob = parsed.pages.some((pg) =>
          (pg.slots || []).some((s) => s.src && (s.src.startsWith('blob:') || s.src.startsWith('data:')))
        );
        if (!hasBlob) safePages = parsed.pages;
      }
      safePages.forEach((pg) => {
        if (pg && pg.type === 'cover' && !COVER_STYLES.includes(pg.coverStyle)) pg.coverStyle = 'gallery';
      });
      return {
        ...def,
        ...parsed,
        coverMeta: { ...def.coverMeta, ...(parsed.coverMeta || {}) },
        backSpec: { ...def.backSpec, ...(parsed.backSpec || {}) },
        pages: safePages,
      };
    } catch {
      return def;
    }
  }

  function saveState() {
    try {
      const copy = JSON.parse(JSON.stringify(state));
      const hasBlob = copy.pages.some((pg) =>
        (pg.slots || []).some((s) => s.src && (s.src.startsWith('blob:') || s.src.startsWith('data:')))
      );
      if (hasBlob) copy.pages = undefined;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(copy));
    } catch {
      // 무시
    }
  }

  function getAllPoolPhotos() {
    return [...userUploads, ...SAMPLE_POOL];
  }

  function getDisplayPages() {
    const list = [...state.pages];
    if (state.includeBackCover) {
      list.push({ id: 'backcover', type: 'backcover', slots: [] });
    }
    return list;
  }

  function ensurePageCaption(page) {
    if (!page.caption || typeof page.caption !== 'object') {
      page.caption = { text: '', font: DEFAULT_CAPTION_FONT, fontSize: 100, pos: 'bottom', align: 'center', x: 50, y: 80, color: 'auto', bgPill: false };
    } else {
      if (typeof page.caption.x !== 'number') page.caption.x = 50;
      if (typeof page.caption.y !== 'number') page.caption.y = 80;
      if (!page.caption.color) page.caption.color = 'auto';
      if (typeof page.caption.bgPill !== 'boolean') page.caption.bgPill = false;
      if (!CAPTION_FONTS[page.caption.font]) page.caption.font = DEFAULT_CAPTION_FONT;
    }
    return page.caption;
  }

  // ==================== 추가 텍스트 필드 (페이지당 여러 개, 기존 캡션과 병행) ====================
  let textFieldSeq = 0;
  const TEXT_FIELD_COLORS = ['#ffffff', '#141416', '#f0d39a', '#e5484d', '#3e8ef7', '#2fbf71'];

  function normalizeTextField(f) {
    if (!f || typeof f !== 'object') return null;
    if (!f.id) f.id = `tf_${Date.now()}_${++textFieldSeq}`;
    if (typeof f.text !== 'string') f.text = '';
    if (!CAPTION_FONTS[f.font]) f.font = DEFAULT_CAPTION_FONT;
    f.fontSize = clamp(Number(f.fontSize || 100), 60, 220);
    if (!/^#[0-9a-fA-F]{6}$/.test(f.color || '')) f.color = '#ffffff';
    if (!['left', 'center', 'right'].includes(f.align)) f.align = 'center';
    f.x = clamp(typeof f.x === 'number' ? f.x : 50, 8, 92);
    f.y = clamp(typeof f.y === 'number' ? f.y : 50, 6, 94);
    if (typeof f.bgPill !== 'boolean') f.bgPill = false;
    return f;
  }

  function ensureTextFields(page) {
    if (!page || page.type !== 'inner') return [];
    if (!Array.isArray(page.textFields)) page.textFields = [];
    page.textFields = page.textFields.map(normalizeTextField).filter(Boolean);
    return page.textFields;
  }

  function createTextField(existingCount) {
    return normalizeTextField({
      id: `tf_${Date.now()}_${++textFieldSeq}`,
      text: '',
      font: DEFAULT_CAPTION_FONT,
      fontSize: 100,
      color: '#ffffff',
      align: 'center',
      x: 50,
      y: clamp(30 + existingCount * 14, 12, 88),
      bgPill: false,
    });
  }

  // 사진 보관함 배지용: 사진 src -> 사용 페이지 라벨 목록 (예: ['표지', '3p'])
  function getPhotoUsageMap() {
    const map = new Map();
    getDisplayPages().forEach((pg, idx) => {
      const label = pg.type === 'cover' ? '표지' : pg.type === 'backcover' ? '뒷표지' : `${idx + 1}p`;
      (pg.slots || []).forEach((slot) => {
        if (!slot || !slot.src) return;
        if (!map.has(slot.src)) map.set(slot.src, []);
        const labels = map.get(slot.src);
        if (!labels.includes(label)) labels.push(label);
      });
    });
    return map;
  }

  // 내지 페이지 순서 이동 (표지 고정). insertPos는 state.pages 기준 삽입 위치(1..length)
  function movePageTo(fromIdx, insertPos) {
    const len = state.pages.length;
    if (fromIdx < 1 || fromIdx >= len) return false;
    insertPos = clamp(insertPos, 1, len);
    if (insertPos === fromIdx || insertPos === fromIdx + 1) return false;
    const activePage = getDisplayPages()[state.activePageIdx];
    const [moved] = state.pages.splice(fromIdx, 1);
    const dest = insertPos > fromIdx ? insertPos - 1 : insertPos;
    state.pages.splice(dest, 0, moved);
    const ai = state.pages.indexOf(activePage);
    state.activePageIdx = ai >= 0 ? ai : getDisplayPages().length - 1;
    return true;
  }

  function computeCaptionZone(page, W, H, pad, gap, footH) {
    const cap = page && page.caption;
    const raw = cap && typeof cap.text === 'string' ? cap.text.trim() : '';
    if (!raw) return { y0: pad, ih: H - pad * 2 - footH, captionRect: null };

    // 사진 위 자유 이동(overlay) 모드: 사진 영역을 줄이지 않고 전체 공간 유지!
    if (cap.pos === 'overlay') {
      return { y0: pad, ih: H - pad * 2 - footH, captionRect: { overlay: true } };
    }

    const fScale = clamp(Number(cap.fontSize || 100), 60, 180) / 100;
    const basePx = 23 * fScale; // 2.3cqw
    const iw = W - pad * 2;
    const approxCols = Math.max(10, Math.floor(iw / (basePx * 0.72)));
    const rawLines = raw.split(/\r?\n/);
    const estLines = rawLines.reduce((acc, ln) => {
      const units = Array.from(ln).reduce((s, ch) => s + (/[\u3131-\uD79D\u4E00-\u9FFF]/.test(ch) ? 1.45 : 0.9), 0);
      return acc + Math.max(1, Math.ceil(units / approxCols));
    }, 0);

    const capH = Math.min(
      Math.round(H * 0.28),
      Math.max(Math.round(basePx * 1.6 + 16), Math.round(estLines * basePx * 1.44 + 22))
    );
    const availH = H - pad * 2 - footH;
    const photoH = Math.max(Math.round(availH * 0.55), availH - capH - gap);

    if (cap.pos === 'top') {
      return {
        y0: pad + capH + gap,
        ih: photoH,
        captionRect: { x: pad, y: pad, w: iw, h: capH },
      };
    }
    return {
      y0: pad,
      ih: photoH,
      captionRect: { x: pad, y: pad + photoH + gap, w: iw, h: capH },
    };
  }

  // ==================== 핵심: 가로·세로 자동 적응 + 크기 연동 변형 레이아웃 엔진 ====================
  /**
   * 가상 페이지(W x H) 안에서 현재 내지 페이지의 각 슬롯 좌표 [{x,y,w,h}],
   * 캡션 영역(captionRect), 실시간 변형 라벨을 계산 (DOM과 PDF Canvas 100% 단일 소스 공유!)
   */
  function computeInnerPageLayout(page, W, H, padPct, gapPct, reserveFooter) {
    const pad = Math.round(W * 0.062 * (padPct / 100));
    const gap = Math.round(W * 0.024 * (gapPct / 100));
    const footH = reserveFooter ? Math.round(H * 0.045) : 0;
    const { y0, ih, captionRect } = computeCaptionZone(page, W, H, pad, gap, footH);
    const inner = computeInnerSlotsGeometry(page, W, H, pad, gap, y0, ih);
    return { ...inner, captionRect };
  }

  function computeInnerSlotsGeometry(page, W, H, pad, gap, y0, ih) {
    const x0 = pad;
    const iw = W - pad * 2;
    const slots = page.slots || [];
    const n = slots.length;

    if (n === 0) return { rects: [], label: '빈 페이지' };

    const orients = slots.map((s) => getOrientation(s.natW, s.natH));
    const ratios = slots.map((s) => (s.natW && s.natH ? s.natW / s.natH : 0.667));
    const weights = slots.map((s) => clamp(Number(s.weight || 60), 30, 100));

    // Helper: 박스 안에 사진의 자연 비율을 최대한 존중하는 sub-rect 맞춤 (상하·좌우 얼라인 지원)
    function fitBoxToRatio(bx, by, bw, bh, targetRatio, scaleFactor = 1.0, align = 'center', valign = 'center') {
      const sw = bw * scaleFactor;
      const sh = bh * scaleFactor;
      let rw, rh;
      if (sw / sh > targetRatio) {
        rh = sh;
        rw = sh * targetRatio;
      } else {
        rw = sw;
        rh = sw / targetRatio;
      }
      const rx = align === 'left' ? bx : align === 'right' ? bx + (bw - rw) : bx + (bw - rw) / 2;
      const ry = valign === 'top' ? by : valign === 'bottom' ? by + (bh - rh) : by + (bh - rh) / 2;
      return { x: rx, y: ry, w: rw, h: rh };
    }

    // ---------- 1장 레이아웃 (크기 슬라이더 50~100% -> 3단계 자동 변형 + 상하·좌우 얼라인) ----------
    if (n === 1) {
      const sz = clamp(weights[0], 50, 100);
      if (sz >= 98) {
        return {
          rects: [{ x: 0, y: 0, w: W, h: H }],
          label: `풀블리드 전면 (1장 · ${orientLabel(orients[0])})`,
        };
      }
      const hAl = page.align || 'center';
      const vAl = page.valign || 'center';
      if (sz >= 76) {
        const sc = 0.72 + ((sz - 76) / 22) * 0.28; // 0.72 ~ 1.0
        const rect = fitBoxToRatio(x0, y0, iw, ih, ratios[0], sc, hAl, vAl);
        return {
          rects: [rect],
          label: `갤러리 여백형 (1장 · ${orientLabel(orients[0])})`,
        };
      }
      const sc = 0.48 + ((sz - 50) / 26) * 0.24; // 0.48 ~ 0.72
      const rect = fitBoxToRatio(x0, y0, iw, ih, ratios[0], sc, hAl, vAl);
      return {
        rects: [rect],
        label: `아틀리에 포커스형 (1장 · ${orientLabel(orients[0])})`,
      };
    }

    // ---------- 2장 레이아웃 (가로·세로 자동 판별 + 크기 비중 변형) ----------
    if (n === 2) {
      const w0 = weights[0];
      const w1 = weights[1];
      const split = clamp(w0 / (w0 + w1), 0.28, 0.72);
      const isAsym = Math.abs(split - 0.5) >= 0.11;

      // 축 자동 판별: L+L -> 상하(col), P+P -> 좌우(row), 혼합(L+P) -> 큰 쪽이 가로이거나 기본 상하(col)
      let axis = page.axis || 'auto';
      if (axis === 'auto') {
        if (orients[0] === 'L' && orients[1] === 'L') axis = 'col';
        else if (orients[0] === 'P' && orients[1] === 'P') axis = 'row';
        else {
          // 가로+세로 혼합: 한쪽이 크게 강조되면서 세로면 좌우, 아니면 상하 매거진 분할
          if ((split >= 0.62 && orients[0] === 'P') || (split <= 0.38 && orients[1] === 'P')) {
            axis = 'row';
          } else {
            axis = 'col';
          }
        }
      }

      if (axis === 'col') {
        // 상·하 분할
        const h0 = (ih - gap) * split;
        const h1 = ih - gap - h0;
        let r0 = { x: x0, y: y0, w: iw, h: h0 };
        let r1 = { x: x0, y: y0 + h0 + gap, w: iw, h: h1 };

        // 비대칭 변형: 작은 쪽 사진이 세로형이면 우아한 인셋 정렬로 변형!
        if (isAsym) {
          if (split > 0.5 && orients[1] !== 'L') {
            r1 = fitBoxToRatio(x0, y0 + h0 + gap, iw, h1, ratios[1], 1.0, 'right');
          } else if (split < 0.5 && orients[0] !== 'L') {
            r0 = fitBoxToRatio(x0, y0, iw, h0, ratios[0], 1.0, 'left');
          }
        }
        return {
          rects: [r0, r1],
          label: isAsym
            ? `상·하 비대칭 히어로 (${Math.round(split * 100)}:${Math.round((1 - split) * 100)})`
            : `상·하 균형 2단 (${orientLabel(orients[0])}+${orientLabel(orients[1])})`,
        };
      } else {
        // 좌·우 분할
        const col0W = (iw - gap) * split;
        const col1W = iw - gap - col0W;
        let r0 = { x: x0, y: y0, w: col0W, h: ih };
        let r1 = { x: x0 + col0W + gap, y: y0, w: col1W, h: ih };

        // 비대칭일 때 작은 쪽 높이를 자연스럽게 줄여 매거진 여백감 형성
        if (isAsym) {
          if (split > 0.5) {
            const subH = ih * 0.68;
            r1 = { x: x0 + col0W + gap, y: y0 + (ih - subH) * 0.5, w: col1W, h: subH };
          } else {
            const subH = ih * 0.68;
            r0 = { x: x0, y: y0 + (ih - subH) * 0.5, w: col0W, h: subH };
          }
        }
        return {
          rects: [r0, r1],
          label: isAsym
            ? `좌·우 비대칭 히어로 (${Math.round(split * 100)}:${Math.round((1 - split) * 100)})`
            : `좌·우 균형 2열 (${orientLabel(orients[0])}+${orientLabel(orients[1])})`,
        };
      }
    }

    // ---------- 3장 레이아웃 (전용 확대본 2종 + 크기 비중에 따라 4가지 구조로 실시간 자동 변형!) ----------
    if (n === 3) {
      const l3 = page.layout3 || 'auto';

      // 전용 프리셋 1: 상단 1장 확대본 + 하단 2장 (세로 사진 3장 최적화)
      if (l3 === 'top1bot2') {
        const heroRatio = clamp(weights[0] / (weights[0] + (weights[1] + weights[2]) * 0.52), 0.44, 0.68);
        const hTop = (ih - gap) * heroRatio;
        const hBot = ih - gap - hTop;
        const subSplit = clamp(weights[1] / (weights[1] + weights[2]), 0.35, 0.65);
        const wB1 = (iw - gap) * subSplit;
        return {
          rects: [
            { x: x0, y: y0, w: iw, h: hTop },
            { x: x0, y: y0 + hTop + gap, w: wB1, h: hBot },
            { x: x0 + wB1 + gap, y: y0 + hTop + gap, w: iw - gap - wB1, h: hBot },
          ],
          label: `상단 1장 확대 + 하단 2장 (${Math.round(heroRatio * 100)}%)`,
        };
      }

      // 전용 프리셋 2: 상단 2장 + 하단 1장 확대본 (세로 사진 3장 최적화)
      if (l3 === 'top2bot1') {
        const heroRatio = clamp(weights[2] / (weights[2] + (weights[0] + weights[1]) * 0.52), 0.44, 0.68);
        const hBot = (ih - gap) * heroRatio;
        const hTop = ih - gap - hBot;
        const subSplit = clamp(weights[0] / (weights[0] + weights[1]), 0.35, 0.65);
        const wT1 = (iw - gap) * subSplit;
        return {
          rects: [
            { x: x0, y: y0, w: wT1, h: hTop },
            { x: x0 + wT1 + gap, y: y0, w: iw - gap - wT1, h: hTop },
            { x: x0, y: y0 + hTop + gap, w: iw, h: hBot },
          ],
          label: `상단 2장 + 하단 1장 확대 (${Math.round(heroRatio * 100)}%)`,
        };
      }

      // 전용 프리셋 3: 좌측 1장 + 우측 상·하 2장
      if (l3 === 'left1right2') {
        const heroRatio = clamp(weights[0] / (weights[0] + (weights[1] + weights[2]) * 0.52), 0.44, 0.68);
        const wLeft = (iw - gap) * heroRatio;
        const wRight = iw - gap - wLeft;
        const subSplit = clamp(weights[1] / (weights[1] + weights[2]), 0.35, 0.65);
        const hR1 = (ih - gap) * subSplit;
        return {
          rects: [
            { x: x0, y: y0, w: wLeft, h: ih },
            { x: x0 + wLeft + gap, y: y0, w: wRight, h: hR1 },
            { x: x0 + wLeft + gap, y: y0 + hR1 + gap, w: wRight, h: ih - gap - hR1 },
          ],
          label: `좌 1장 + 우 상하 2장 (${Math.round(heroRatio * 100)}%)`,
        };
      }

      // 전용 프리셋 4: 좌측 상·하 2장 + 우측 1장
      if (l3 === 'left2right1') {
        const heroRatio = clamp(weights[2] / (weights[2] + (weights[0] + weights[1]) * 0.52), 0.44, 0.68);
        const wRight = (iw - gap) * heroRatio;
        const wLeft = iw - gap - wRight;
        const subSplit = clamp(weights[0] / (weights[0] + weights[1]), 0.35, 0.65);
        const hL1 = (ih - gap) * subSplit;
        return {
          rects: [
            { x: x0, y: y0, w: wLeft, h: hL1 },
            { x: x0, y: y0 + hL1 + gap, w: wLeft, h: ih - gap - hL1 },
            { x: x0 + wLeft + gap, y: y0, w: wRight, h: ih },
          ],
          label: `좌 상하 2장 + 우 1장 (${Math.round(heroRatio * 100)}%)`,
        };
      }

      const maxW = Math.max(...weights);
      const minW = Math.min(...weights);
      const diff = maxW - minW;
      const domIdx = weights.indexOf(maxW);
      const landCount = orients.filter((o) => o === 'L').length;
      const portCount = orients.filter((o) => o === 'P').length;
      const axisPref = page.axis || 'auto';

      // 케이스 1: 균등 크기 (차이 < 15) -> 세로 많으면 3열 트립틱, 가로 많으면 3단 스트립, 혼합이면 상단1+하단2
      if (diff < 15) {
        if (axisPref === 'col' || (axisPref === 'auto' && landCount >= 2)) {
          const bh = (ih - gap * 2) / 3;
          return {
            rects: [
              { x: x0, y: y0, w: iw, h: bh },
              { x: x0, y: y0 + bh + gap, w: iw, h: bh },
              { x: x0, y: y0 + (bh + gap) * 2, w: iw, h: bh },
            ],
            label: '3단 필름 스트립 (가로 최적화)',
          };
        }
        if (axisPref === 'row' || (axisPref === 'auto' && portCount === 3)) {
          const bw = (iw - gap * 2) / 3;
          const th = Math.min(ih, bw * 1.65);
          const ty = y0 + (ih - th) / 2;
          return {
            rects: [
              { x: x0, y: ty, w: bw, h: th },
              { x: x0 + bw + gap, y: ty, w: bw, h: th },
              { x: x0 + (bw + gap) * 2, y: ty, w: bw, h: th },
            ],
            label: '3열 균등 트립틱 (세로 최적화)',
          };
        }
        // 가로·세로 혼합 균등: 상단 1 + 하단 2
        const topH = (ih - gap) * 0.48;
        const botH = ih - gap - topH;
        const halfW = (iw - gap) / 2;
        return {
          rects: [
            { x: x0, y: y0, w: iw, h: topH },
            { x: x0, y: y0 + topH + gap, w: halfW, h: botH },
            { x: x0 + halfW + gap, y: y0 + topH + gap, w: halfW, h: botH },
          ],
          label: '균형 1+2 혼합 그리드',
        };
      }

      // 크기 비중에 따른 히어로 비율 계산 (0.48 ~ 0.68)
      const otherAvg = (weights.reduce((a, b) => a + b, 0) - maxW) / 2;
      const heroRatio = clamp(maxW / (maxW + otherAvg * 1.15), 0.48, 0.68);
      const domOrient = orients[domIdx];
      const useTopBottom = axisPref === 'col' || (axisPref === 'auto' && domOrient === 'L');

      // 케이스 2: 1번 사진 강조 -> 상단 대형 1 + 하단 2 (가로) OR 좌측 대형 1 + 우측 상하 2 (세로)
      if (domIdx === 0) {
        if (useTopBottom) {
          const hTop = (ih - gap) * heroRatio;
          const hBot = ih - gap - hTop;
          const subSplit = clamp(weights[1] / (weights[1] + weights[2]), 0.35, 0.65);
          const wB1 = (iw - gap) * subSplit;
          return {
            rects: [
              { x: x0, y: y0, w: iw, h: hTop },
              { x: x0, y: y0 + hTop + gap, w: wB1, h: hBot },
              { x: x0 + wB1 + gap, y: y0 + hTop + gap, w: iw - gap - wB1, h: hBot },
            ],
            label: `자동 변형 · 상단 히어로 1 + 하단 2 (${Math.round(heroRatio * 100)}%)`,
          };
        } else {
          const wLeft = (iw - gap) * heroRatio;
          const wRight = iw - gap - wLeft;
          const subSplit = clamp(weights[1] / (weights[1] + weights[2]), 0.35, 0.65);
          const hR1 = (ih - gap) * subSplit;
          return {
            rects: [
              { x: x0, y: y0, w: wLeft, h: ih },
              { x: x0 + wLeft + gap, y: y0, w: wRight, h: hR1 },
              { x: x0 + wLeft + gap, y: y0 + hR1 + gap, w: wRight, h: ih - gap - hR1 },
            ],
            label: `자동 변형 · 좌측 히어로 1 + 우측 2 (${Math.round(heroRatio * 100)}%)`,
          };
        }
      }

      // 케이스 3: 3번 사진 강조 -> 상단 2 + 하단 대형 1 (가로) OR 좌측 상하 2 + 우측 대형 1 (세로)
      if (domIdx === 2) {
        if (useTopBottom) {
          const hBot = (ih - gap) * heroRatio;
          const hTop = ih - gap - hBot;
          const subSplit = clamp(weights[0] / (weights[0] + weights[1]), 0.35, 0.65);
          const wT1 = (iw - gap) * subSplit;
          return {
            rects: [
              { x: x0, y: y0, w: wT1, h: hTop },
              { x: x0 + wT1 + gap, y: y0, w: iw - gap - wT1, h: hTop },
              { x: x0, y: y0 + hTop + gap, w: iw, h: hBot },
            ],
            label: `자동 변형 · 상단 2 + 하단 히어로 3 (${Math.round(heroRatio * 100)}%)`,
          };
        } else {
          const wRight = (iw - gap) * heroRatio;
          const wLeft = iw - gap - wRight;
          const subSplit = clamp(weights[0] / (weights[0] + weights[1]), 0.35, 0.65);
          const hL1 = (ih - gap) * subSplit;
          return {
            rects: [
              { x: x0, y: y0, w: wLeft, h: hL1 },
              { x: x0, y: y0 + hL1 + gap, w: wLeft, h: ih - gap - hL1 },
              { x: x0 + wLeft + gap, y: y0, w: wRight, h: ih },
            ],
            label: `자동 변형 · 좌측 2 + 우측 히어로 3 (${Math.round(heroRatio * 100)}%)`,
          };
        }
      }

      // 케이스 4: 2번 사진(중앙) 강조 -> 중앙 스태거드 에디토리얼
      const midH = (ih - gap * 2) * clamp(heroRatio, 0.44, 0.56);
      const sideH = (ih - gap * 2 - midH) / 2;
      const flankW = iw * 0.64;
      return {
        rects: [
          { x: x0, y: y0, w: flankW, h: sideH },
          { x: x0, y: y0 + sideH + gap, w: iw, h: midH },
          { x: x0 + (iw - flankW), y: y0 + sideH + gap + midH + gap, w: flankW, h: sideH },
        ],
        label: `자동 변형 · 중앙 포커스 스태거드 (${Math.round(heroRatio * 100)}%)`,
      };
    }

    // ---------- 4장 레이아웃 (크기 비중에 따라 5가지 구조로 실시간 자동 변형!) ----------
    const maxW = Math.max(...weights);
    const minW = Math.min(...weights);
    const diff = maxW - minW;
    const domIdx = weights.indexOf(maxW);
    const landCount = orients.filter((o) => o === 'L').length;
    const axisPref = page.axis || 'auto';

    // 헬퍼: 3개 서브 슬롯을 가중치 비율로 1축 분배
    function splitThree(total, g, wA, wB, wC) {
      const usable = total - g * 2;
      const sum = wA + wB + wC;
      const s0 = clamp(wA / sum, 0.22, 0.52);
      const s1 = clamp(wB / sum, 0.22, 0.52);
      const s2 = Math.max(0.2, 1 - s0 - s1);
      const norm = s0 + s1 + s2;
      const v0 = usable * (s0 / norm);
      const v1 = usable * (s1 / norm);
      const v2 = usable - v0 - v1;
      return [v0, v1, v2];
    }

    // 케이스 A: 균등 크기 (차이 < 15) -> 가로 3장 이상/상하 축이면 4단 시네마 스트립, 기본 2×2 콘택트 그리드
    if (diff < 15) {
      if (axisPref === 'col' || (axisPref === 'auto' && landCount >= 3)) {
        const bh = (ih - gap * 3) / 4;
        return {
          rects: [0, 1, 2, 3].map((k) => ({ x: x0, y: y0 + (bh + gap) * k, w: iw, h: bh })),
          label: '4단 시네마 필름 스트립 (가로 최적화)',
        };
      }
      if (axisPref === 'row') {
        const colW = (iw - gap) / 2;
        const rowH = (ih - gap) / 2;
        return {
          rects: [
            { x: x0, y: y0, w: colW, h: rowH },
            { x: x0, y: y0 + rowH + gap, w: colW, h: rowH },
            { x: x0 + colW + gap, y: y0, w: colW, h: rowH },
            { x: x0 + colW + gap, y: y0 + rowH + gap, w: colW, h: rowH },
          ],
          label: '좌·우 2열 × 2단 콘택트 그리드 (4장)',
        };
      }
      const halfW = (iw - gap) / 2;
      const halfH = (ih - gap) / 2;
      return {
        rects: [
          { x: x0, y: y0, w: halfW, h: halfH },
          { x: x0 + halfW + gap, y: y0, w: halfW, h: halfH },
          { x: x0, y: y0 + halfH + gap, w: halfW, h: halfH },
          { x: x0 + halfW + gap, y: y0 + halfH + gap, w: halfW, h: halfH },
        ],
        label: '균형 2×2 콘택트 시트 (4장)',
      };
    }

    // 크기 비중에 따른 4장 히어로 비율 계산 (0.46 ~ 0.64)
    const otherAvg4 = (weights.reduce((a, b) => a + b, 0) - maxW) / 3;
    const heroRatio4 = clamp(maxW / (maxW + otherAvg4 * 1.3), 0.46, 0.64);
    const domOrient4 = orients[domIdx];
    const useTopBottom4 = axisPref === 'col' || (axisPref === 'auto' && domOrient4 === 'L');

    // 케이스 B: 1번 사진 강조 -> 상단 대형 1 + 하단 3열 (가로) OR 좌측 대형 1 + 우측 3단 (세로)
    if (domIdx === 0) {
      if (useTopBottom4) {
        const hTop = (ih - gap) * heroRatio4;
        const hBot = ih - gap - hTop;
        const [w1, w2, w3] = splitThree(iw, gap, weights[1], weights[2], weights[3]);
        return {
          rects: [
            { x: x0, y: y0, w: iw, h: hTop },
            { x: x0, y: y0 + hTop + gap, w: w1, h: hBot },
            { x: x0 + w1 + gap, y: y0 + hTop + gap, w: w2, h: hBot },
            { x: x0 + w1 + w2 + gap * 2, y: y0 + hTop + gap, w: w3, h: hBot },
          ],
          label: `자동 변형 · 상단 히어로 1 + 하단 3열 (${Math.round(heroRatio4 * 100)}%)`,
        };
      } else {
        const wLeft = (iw - gap) * clamp(heroRatio4, 0.50, 0.64);
        const wRight = iw - gap - wLeft;
        const [h1, h2, h3] = splitThree(ih, gap, weights[1], weights[2], weights[3]);
        return {
          rects: [
            { x: x0, y: y0, w: wLeft, h: ih },
            { x: x0 + wLeft + gap, y: y0, w: wRight, h: h1 },
            { x: x0 + wLeft + gap, y: y0 + h1 + gap, w: wRight, h: h2 },
            { x: x0 + wLeft + gap, y: y0 + h1 + h2 + gap * 2, w: wRight, h: h3 },
          ],
          label: `자동 변형 · 좌측 히어로 1 + 우측 3단 (${Math.round(heroRatio4 * 100)}%)`,
        };
      }
    }

    // 케이스 C: 4번 사진 강조 -> 상단 3열 + 하단 대형 4 (가로) OR 좌측 3단 + 우측 대형 4 (세로)
    if (domIdx === 3) {
      if (useTopBottom4) {
        const hBot = (ih - gap) * heroRatio4;
        const hTop = ih - gap - hBot;
        const [w0, w1, w2] = splitThree(iw, gap, weights[0], weights[1], weights[2]);
        return {
          rects: [
            { x: x0, y: y0, w: w0, h: hTop },
            { x: x0 + w0 + gap, y: y0, w: w1, h: hTop },
            { x: x0 + w0 + w1 + gap * 2, y: y0, w: w2, h: hTop },
            { x: x0, y: y0 + hTop + gap, w: iw, h: hBot },
          ],
          label: `자동 변형 · 상단 3열 + 하단 히어로 4 (${Math.round(heroRatio4 * 100)}%)`,
        };
      } else {
        const wRight = (iw - gap) * clamp(heroRatio4, 0.50, 0.64);
        const wLeft = iw - gap - wRight;
        const [h0, h1, h2] = splitThree(ih, gap, weights[0], weights[1], weights[2]);
        return {
          rects: [
            { x: x0, y: y0, w: wLeft, h: h0 },
            { x: x0, y: y0 + h0 + gap, w: wLeft, h: h1 },
            { x: x0, y: y0 + h0 + h1 + gap * 2, w: wLeft, h: h2 },
            { x: x0 + wLeft + gap, y: y0, w: wRight, h: ih },
          ],
          label: `자동 변형 · 좌측 3단 + 우측 히어로 4 (${Math.round(heroRatio4 * 100)}%)`,
        };
      }
    }

    // 케이스 D: 2번 또는 3번 사진 강조 -> 비대칭 가변 2×2 매거진 매트릭스 (행·열 비율 실시간 연동)
    const rowTopRatio = clamp((weights[0] + weights[1]) / (weights[0] + weights[1] + weights[2] + weights[3]), 0.34, 0.66);
    const hTop = (ih - gap) * rowTopRatio;
    const hBot = ih - gap - hTop;
    const topSplit = clamp(weights[0] / (weights[0] + weights[1]), 0.30, 0.70);
    const botSplit = clamp(weights[2] / (weights[2] + weights[3]), 0.30, 0.70);
    const wT0 = (iw - gap) * topSplit;
    const wB0 = (iw - gap) * botSplit;
    return {
      rects: [
        { x: x0, y: y0, w: wT0, h: hTop },
        { x: x0 + wT0 + gap, y: y0, w: iw - gap - wT0, h: hTop },
        { x: x0, y: y0 + hTop + gap, w: wB0, h: hBot },
        { x: x0 + wB0 + gap, y: y0 + hTop + gap, w: iw - gap - wB0, h: hBot },
      ],
      label: `자동 변형 · 비대칭 2×2 매트릭스 (사진 ${domIdx + 1} 강조)`,
    };
  }

  /**
   * 표지(1p) 사진 영역 계산 (DOM & PDF 공유)
   */
  function computeCoverLayout(page, W, H, padPct) {
    const pad = Math.round(W * 0.065 * (padPct / 100));
    const slot = page.slots[0];
    const ratio = slot && slot.natW && slot.natH ? slot.natW / slot.natH : 0.667;
    const style = page.coverStyle || 'gallery';
    const hasAnyText = hasCoverMetaText();

    if (style === 'bleed') {
      return {
        photoRect: { x: 0, y: 0, w: W, h: H },
        label: '표지 · 풀블리드 매거진형',
      };
    }
    if (style === 'magazine') {
      // 패션 매거진: 풀블리드 화보 + 상단 마스트헤드 + 하단 커버라인
      return {
        photoRect: { x: 0, y: 0, w: W, h: H },
        label: '표지 · 패션 매거진형',
      };
    }
    if (style === 'editorial-min') {
      // 에디토리얼 미니멀: 여백 속 우측 치우친 프레임 + 겹치는 큰 타이포 (가로 사진은 넓고 낮게)
      const isLand = ratio > 1.05;
      const rect = isLand
        ? { x: W * 0.22, y: H * 0.30, w: W * 0.72, h: H * 0.42 }
        : { x: W * 0.36, y: H * 0.15, w: W * 0.58, h: H * 0.68 };
      return {
        photoRect: { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.w), h: Math.round(rect.h) },
        label: '표지 · 에디토리얼 미니멀형',
      };
    }
    if (style === 'split') {
      const topH = hasAnyText ? Math.round(H * 0.27) : pad;
      const availW = W - pad * 2;
      const availH = H - topH - pad;
      return {
        photoRect: { x: pad, y: topH, w: availW, h: availH },
        label: '표지 · 타이포 스플릿형',
      };
    }
    // 기본: gallery (가로·세로 원본 비율 유지 + 하단 크레딧 여백)
    const botH = hasAnyText ? Math.round(H * 0.23) : pad;
    const availW = W - pad * 2;
    const availH = H - pad - botH;
    const sz = clamp((slot ? slot.weight : 86) / 100, 0.55, 1.0);
    const sw = availW * sz;
    const sh = availH * sz;
    let rw, rh;
    if (sw / sh > ratio) {
      rh = sh;
      rw = sh * ratio;
    } else {
      rw = sw;
      rh = sw / ratio;
    }
    return {
      photoRect: {
        x: pad + (availW - rw) / 2,
        y: pad + (availH - rh) / 2,
        w: rw,
        h: rh,
      },
      label: '표지 · 갤러리 프레임형',
    };
  }

  function hasCoverMetaText() {
    const c = state.coverMeta;
    return Boolean(
      (c.title || '').trim() ||
      (c.subtitle || '').trim() ||
      (c.model || '').trim() ||
      (c.photographer || '').trim() ||
      (c.location || '').trim() ||
      (c.date || '').trim() ||
      (c.coverLines || '').trim()
    );
  }

  function getCoverCreditPairs() {
    const c = state.coverMeta;
    const pairs = [];
    if (c.model && c.model.trim()) pairs.push(['MODEL', c.model.trim()]);
    if (c.photographer && c.photographer.trim()) pairs.push(['PHOTO', c.photographer.trim()]);
    if (c.location && c.location.trim()) pairs.push(['LOCATION', c.location.trim()]);
    if (c.date && c.date.trim()) pairs.push(['CREDIT', c.date.trim()]);
    return pairs;
  }

  function getCoverLines() {
    return String(state.coverMeta.coverLines || '')
      .split(/\r?\n/)
      .map((x) => x.trim())
      .filter(Boolean)
      .slice(0, 5);
  }

  // ==================== 여백 배경 패턴 엔진 (모던 / 클래식 / 심플 — DOM SVG & PDF Canvas 1:1 공유) ====================
  const PATTERN_LABELS = {
    none: '없음',
    modern: '모던 · 기하학 그리드',
    classic: '클래식 · 아틀리에 프레임',
    simple: '심플 · 미니멀 라인',
  };
  let patternUid = 0;

  function getPatternPalette(theme, opacityPct) {
    const op = clamp(Number(opacityPct || 60), 20, 100) / 100;
    if (theme === 'black') {
      return {
        ink: (a) => `rgba(229, 196, 140, ${(a * op).toFixed(3)})`,
        accent: (a) => `rgba(244, 243, 239, ${(a * op).toFixed(3)})`,
      };
    }
    if (theme === 'ivory') {
      return {
        ink: (a) => `rgba(94, 78, 58, ${(a * op).toFixed(3)})`,
        accent: (a) => `rgba(176, 134, 74, ${(a * op).toFixed(3)})`,
      };
    }
    return {
      ink: (a) => `rgba(28, 32, 42, ${(a * op).toFixed(3)})`,
      accent: (a) => `rgba(164, 128, 76, ${(a * op).toFixed(3)})`,
    };
  }

  function buildPatternLayer(pattern, W, H, theme, opacityPct) {
    const wrap = document.createElement('div');
    wrap.className = 'page-pattern-layer';
    if (!pattern || pattern === 'none') return wrap;

    const pal = getPatternPalette(theme, opacityPct);
    const uid = `pzpat_${++patternUid}`;
    let inner = '';

    if (pattern === 'modern') {
      // 1) 모던: 미세 도트 그리드 + 비대칭 기하학 원호·사선 + 좌우 세로 가이드 + 4코너 크로스(+)
      const m = 34;
      inner = `
        <defs>
          <pattern id="${uid}_dot" width="36" height="36" patternUnits="userSpaceOnUse">
            <circle cx="18" cy="18" r="1.45" fill="${pal.ink(0.32)}" />
          </pattern>
        </defs>
        <rect width="${W}" height="${H}" fill="url(#${uid}_dot)" />
        <circle cx="${W * 0.92}" cy="${H * 0.11}" r="${W * 0.24}" fill="none" stroke="${pal.accent(0.28)}" stroke-width="1.4" />
        <circle cx="${W * 0.92}" cy="${H * 0.11}" r="${W * 0.16}" fill="none" stroke="${pal.ink(0.16)}" stroke-width="0.9" stroke-dasharray="6 7" />
        <circle cx="${W * 0.08}" cy="${H * 0.89}" r="${W * 0.21}" fill="none" stroke="${pal.accent(0.26)}" stroke-width="1.3" />
        <line x1="${W * 0.64}" y1="0" x2="${W}" y2="${H * 0.25}" stroke="${pal.ink(0.18)}" stroke-width="1.0" />
        <line x1="0" y1="${H * 0.76}" x2="${W * 0.36}" y2="${H}" stroke="${pal.ink(0.18)}" stroke-width="1.0" />
        <line x1="${m}" y1="${H * 0.18}" x2="${m}" y2="${H * 0.82}" stroke="${pal.ink(0.22)}" stroke-width="1.0" />
        <line x1="${W - m}" y1="${H * 0.18}" x2="${W - m}" y2="${H * 0.82}" stroke="${pal.ink(0.22)}" stroke-width="1.0" />
        <line x1="${m - 6}" y1="${H * 0.5}" x2="${m + 6}" y2="${H * 0.5}" stroke="${pal.accent(0.45)}" stroke-width="1.3" />
        <line x1="${W - m - 6}" y1="${H * 0.5}" x2="${W - m + 6}" y2="${H * 0.5}" stroke="${pal.accent(0.45)}" stroke-width="1.3" />
        ${[
          [m, m], [W - m, m], [m, H - m], [W - m, H - m],
        ].map(([cx, cy]) => `
          <line x1="${cx - 9}" y1="${cy}" x2="${cx + 9}" y2="${cy}" stroke="${pal.ink(0.55)}" stroke-width="1.4" />
          <line x1="${cx}" y1="${cy - 9}" x2="${cx}" y2="${cy + 9}" stroke="${pal.ink(0.55)}" stroke-width="1.4" />
        `).join('')}
      `;
    } else if (pattern === 'classic') {
      // 2) 클래식: 다이아몬드 크로스해치 리넨 + 더블 액자 보더 + 4코너 마름모 오너먼트 + 중앙 장식
      const o1 = 26;
      const o2 = 38;
      const d = 10;
      const mx = W / 2;
      inner = `
        <defs>
          <pattern id="${uid}_linen" width="44" height="44" patternUnits="userSpaceOnUse">
            <path d="M 0 22 L 22 0 L 44 22 L 22 44 Z" fill="none" stroke="${pal.ink(0.15)}" stroke-width="0.9" />
            <circle cx="22" cy="22" r="1.1" fill="${pal.accent(0.24)}" />
          </pattern>
        </defs>
        <rect width="${W}" height="${H}" fill="url(#${uid}_linen)" />
        <rect x="${o1}" y="${o1}" width="${W - o1 * 2}" height="${H - o1 * 2}" fill="none" stroke="${pal.ink(0.45)}" stroke-width="1.8" />
        <rect x="${o2}" y="${o2}" width="${W - o2 * 2}" height="${H - o2 * 2}" fill="none" stroke="${pal.accent(0.48)}" stroke-width="1.0" />
        ${[
          [o2, o2], [W - o2, o2], [o2, H - o2], [W - o2, H - o2],
        ].map(([cx, cy]) => `
          <polygon points="${cx},${cy - d} ${cx + d},${cy} ${cx},${cy + d} ${cx - d},${cy}" fill="${pal.accent(0.38)}" stroke="${pal.ink(0.52)}" stroke-width="1.1" />
        `).join('')}
        <polygon points="${mx},${o1 - 5} ${mx + 7},${o1} ${mx},${o1 + 5} ${mx - 7},${o1}" fill="${pal.accent(0.55)}" />
        <line x1="${mx - 42}" y1="${o1}" x2="${mx - 12}" y2="${o1}" stroke="${pal.accent(0.55)}" stroke-width="1.4" />
        <line x1="${mx + 12}" y1="${o1}" x2="${mx + 42}" y2="${o1}" stroke="${pal.accent(0.55)}" stroke-width="1.4" />
        <polygon points="${mx},${H - o1 - 5} ${mx + 7},${H - o1} ${mx},${H - o1 + 5} ${mx - 7},${H - o1}" fill="${pal.accent(0.55)}" />
        <line x1="${mx - 42}" y1="${H - o1}" x2="${mx - 12}" y2="${H - o1}" stroke="${pal.accent(0.55)}" stroke-width="1.4" />
        <line x1="${mx + 12}" y1="${H - o1}" x2="${mx + 42}" y2="${H - o1}" stroke="${pal.accent(0.55)}" stroke-width="1.4" />
      `;
    } else if (pattern === 'simple') {
      // 3) 심플: 균일 미니멀 파인 스트라이프 + 초슬림 단일 보더 + 절제된 L자 코너
      const m = 32;
      const cl = 22;
      inner = `
        <defs>
          <pattern id="${uid}_stripe" width="26" height="26" patternUnits="userSpaceOnUse">
            <line x1="0" y1="26" x2="26" y2="26" stroke="${pal.ink(0.14)}" stroke-width="0.9" />
          </pattern>
        </defs>
        <rect width="${W}" height="${H}" fill="url(#${uid}_stripe)" />
        <rect x="${m}" y="${m}" width="${W - m * 2}" height="${H - m * 2}" fill="none" stroke="${pal.ink(0.28)}" stroke-width="1.1" />
        <path d="M ${m} ${m + cl} L ${m} ${m} L ${m + cl} ${m}" fill="none" stroke="${pal.ink(0.55)}" stroke-width="2.0" />
        <path d="M ${W - m - cl} ${m} L ${W - m} ${m} L ${W - m} ${m + cl}" fill="none" stroke="${pal.ink(0.55)}" stroke-width="2.0" />
        <path d="M ${m} ${H - m - cl} L ${m} ${H - m} L ${m + cl} ${H - m}" fill="none" stroke="${pal.ink(0.55)}" stroke-width="2.0" />
        <path d="M ${W - m - cl} ${H - m} L ${W - m} ${H - m} L ${W - m} ${H - m - cl}" fill="none" stroke="${pal.ink(0.55)}" stroke-width="2.0" />
      `;
    }

    wrap.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${inner}</svg>`;
    return wrap;
  }

  function drawPagePatternOnCanvas(ctx, cw, ch, W, H, pattern, theme, opacityPct) {
    if (!pattern || pattern === 'none') return;
    const pal = getPatternPalette(theme, opacityPct);
    const sx = cw / W;
    const sy = ch / H;
    const sc = sx;

    ctx.save();
    if (pattern === 'modern') {
      // 미세 도트 그리드
      ctx.fillStyle = pal.ink(0.32);
      const step = 36;
      const r = 1.45 * sc;
      for (let y = 18; y < H; y += step) {
        for (let x = 18; x < W; x += step) {
          ctx.beginPath();
          ctx.arc(x * sx, y * sy, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      // 원호 3종
      ctx.strokeStyle = pal.accent(0.28);
      ctx.lineWidth = 1.4 * sc;
      ctx.beginPath();
      ctx.arc(W * 0.92 * sx, H * 0.11 * sy, W * 0.24 * sc, 0, Math.PI * 2);
      ctx.stroke();

      ctx.save();
      ctx.setLineDash([6 * sc, 7 * sc]);
      ctx.strokeStyle = pal.ink(0.16);
      ctx.lineWidth = 0.9 * sc;
      ctx.beginPath();
      ctx.arc(W * 0.92 * sx, H * 0.11 * sy, W * 0.16 * sc, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      ctx.strokeStyle = pal.accent(0.26);
      ctx.lineWidth = 1.3 * sc;
      ctx.beginPath();
      ctx.arc(W * 0.08 * sx, H * 0.89 * sy, W * 0.21 * sc, 0, Math.PI * 2);
      ctx.stroke();

      // 대각선 + 좌우 세로 가이드
      const m = 34;
      ctx.strokeStyle = pal.ink(0.18);
      ctx.lineWidth = 1.0 * sc;
      ctx.beginPath();
      ctx.moveTo(W * 0.64 * sx, 0); ctx.lineTo(W * sx, H * 0.25 * sy);
      ctx.moveTo(0, H * 0.76 * sy); ctx.lineTo(W * 0.36 * sx, H * sy);
      ctx.stroke();

      ctx.strokeStyle = pal.ink(0.22);
      ctx.beginPath();
      ctx.moveTo(m * sx, H * 0.18 * sy); ctx.lineTo(m * sx, H * 0.82 * sy);
      ctx.moveTo((W - m) * sx, H * 0.18 * sy); ctx.lineTo((W - m) * sx, H * 0.82 * sy);
      ctx.stroke();

      ctx.strokeStyle = pal.accent(0.45);
      ctx.lineWidth = 1.3 * sc;
      ctx.beginPath();
      ctx.moveTo((m - 6) * sx, H * 0.5 * sy); ctx.lineTo((m + 6) * sx, H * 0.5 * sy);
      ctx.moveTo((W - m - 6) * sx, H * 0.5 * sy); ctx.lineTo((W - m + 6) * sx, H * 0.5 * sy);
      ctx.stroke();

      // 4코너 크로스(+)
      ctx.strokeStyle = pal.ink(0.55);
      ctx.lineWidth = 1.4 * sc;
      [[m, m], [W - m, m], [m, H - m], [W - m, H - m]].forEach(([cx, cy]) => {
        ctx.beginPath();
        ctx.moveTo((cx - 9) * sx, cy * sy); ctx.lineTo((cx + 9) * sx, cy * sy);
        ctx.moveTo(cx * sx, (cy - 9) * sy); ctx.lineTo(cx * sx, (cy + 9) * sy);
        ctx.stroke();
      });
    } else if (pattern === 'classic') {
      // 다이아몬드 리넨 패턴
      const step = 44;
      ctx.strokeStyle = pal.ink(0.15);
      ctx.lineWidth = 0.9 * sc;
      ctx.fillStyle = pal.accent(0.24);
      for (let y = 0; y < H + step; y += step) {
        for (let x = 0; x < W + step; x += step) {
          ctx.beginPath();
          ctx.moveTo(x * sx, (y + 22) * sy);
          ctx.lineTo((x + 22) * sx, y * sy);
          ctx.lineTo((x + 44) * sx, (y + 22) * sy);
          ctx.lineTo((x + 22) * sx, (y + 44) * sy);
          ctx.closePath();
          ctx.stroke();
          ctx.beginPath();
          ctx.arc((x + 22) * sx, (y + 22) * sy, 1.1 * sc, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      // 더블 보더
      const o1 = 26, o2 = 38, d = 10, mx = W / 2;
      ctx.strokeStyle = pal.ink(0.45);
      ctx.lineWidth = 1.8 * sc;
      ctx.strokeRect(o1 * sx, o1 * sy, (W - o1 * 2) * sx, (H - o1 * 2) * sy);
      ctx.strokeStyle = pal.accent(0.48);
      ctx.lineWidth = 1.0 * sc;
      ctx.strokeRect(o2 * sx, o2 * sy, (W - o2 * 2) * sx, (H - o2 * 2) * sy);

      // 4코너 마름모 오너먼트
      [[o2, o2], [W - o2, o2], [o2, H - o2], [W - o2, H - o2]].forEach(([cx, cy]) => {
        ctx.beginPath();
        ctx.moveTo(cx * sx, (cy - d) * sy);
        ctx.lineTo((cx + d) * sx, cy * sy);
        ctx.lineTo(cx * sx, (cy + d) * sy);
        ctx.lineTo((cx - d) * sx, cy * sy);
        ctx.closePath();
        ctx.fillStyle = pal.accent(0.38);
        ctx.fill();
        ctx.strokeStyle = pal.ink(0.52);
        ctx.lineWidth = 1.1 * sc;
        ctx.stroke();
      });

      // 상하 중앙 마름모 디바이더
      [o1, H - o1].forEach((cy) => {
        ctx.fillStyle = pal.accent(0.55);
        ctx.beginPath();
        ctx.moveTo(mx * sx, (cy - 5) * sy);
        ctx.lineTo((mx + 7) * sx, cy * sy);
        ctx.lineTo(mx * sx, (cy + 5) * sy);
        ctx.lineTo((mx - 7) * sx, cy * sy);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = pal.accent(0.55);
        ctx.lineWidth = 1.4 * sc;
        ctx.beginPath();
        ctx.moveTo((mx - 42) * sx, cy * sy); ctx.lineTo((mx - 12) * sx, cy * sy);
        ctx.moveTo((mx + 12) * sx, cy * sy); ctx.lineTo((mx + 42) * sx, cy * sy);
        ctx.stroke();
      });
    } else if (pattern === 'simple') {
      // 미니멀 파인 수평 스트라이프
      ctx.strokeStyle = pal.ink(0.14);
      ctx.lineWidth = 0.9 * sc;
      for (let y = 26; y < H; y += 26) {
        ctx.beginPath();
        ctx.moveTo(0, y * sy);
        ctx.lineTo(cw, y * sy);
        ctx.stroke();
      }
      // 단일 슬림 프레임 + L자 코너
      const m = 32, cl = 22;
      ctx.strokeStyle = pal.ink(0.28);
      ctx.lineWidth = 1.1 * sc;
      ctx.strokeRect(m * sx, m * sy, (W - m * 2) * sx, (H - m * 2) * sy);

      ctx.strokeStyle = pal.ink(0.55);
      ctx.lineWidth = 2.0 * sc;
      ctx.beginPath();
      ctx.moveTo(m * sx, (m + cl) * sy); ctx.lineTo(m * sx, m * sy); ctx.lineTo((m + cl) * sx, m * sy);
      ctx.moveTo((W - m - cl) * sx, m * sy); ctx.lineTo((W - m) * sx, m * sy); ctx.lineTo((W - m) * sx, (m + cl) * sy);
      ctx.moveTo(m * sx, (H - m - cl) * sy); ctx.lineTo(m * sx, (H - m) * sy); ctx.lineTo((m + cl) * sx, (H - m) * sy);
      ctx.moveTo((W - m - cl) * sx, (H - m) * sy); ctx.lineTo((W - m) * sx, (H - m) * sy); ctx.lineTo((W - m) * sx, (H - m - cl) * sy);
      ctx.stroke();
    }
    ctx.restore();
  }

  // ==================== DOM 페이지 렌더링 ====================
  function buildPageElement(page, pageIdx, totalPages, isInteractive, isActivePage) {
    const spec = PAPER_SPECS[state.paperFormat];
    const W = spec.w;
    const H = spec.h;
    const hasPat = Boolean(state.bgPattern && state.bgPattern !== 'none' && !(page.type === 'cover' && isFullBleedCover(page)));

    const el = document.createElement('div');
    el.className = `album-page format-${state.paperFormat} theme-${state.theme} font-${state.fontStyle} ${hasPat ? 'has-pattern' : ''} ${isActivePage ? 'is-active-page' : ''}`;
    el.style.setProperty('--title-scale', (state.titleSize / 100).toFixed(2));
    el.style.setProperty('--track-scale', (state.tracking / 100).toFixed(2));

    if (hasPat) {
      el.appendChild(buildPatternLayer(state.bgPattern, W, H, state.theme, state.patternOpacity));
    }

    if (isInteractive && !isActivePage) {
      el.style.cursor = 'pointer';
      el.addEventListener('click', () => {
        state.activePageIdx = pageIdx;
        state.activeSlotIdx = 0;
        renderAll();
      });
    }

    // 1) 표지 페이지
    if (page.type === 'cover') {
      const { photoRect } = computeCoverLayout(page, W, H, state.padding);
      const slot = page.slots[0];
      const slotEl = createSlotElement(slot, photoRect, W, H, 0, isInteractive && isActivePage, isFullBleedCover(page) || page.coverStyle === 'editorial-min');
      el.appendChild(slotEl);

      if (isFullBleedCover(page) && hasCoverMetaText()) {
        const scrim = document.createElement('div');
        scrim.className = page.coverStyle === 'magazine' ? 'cover-scrim cover-scrim-mag' : 'cover-scrim';
        el.appendChild(scrim);
      }

      if (hasCoverMetaText()) {
        const c = state.coverMeta;
        const credits = getCoverCreditPairs();
        const title = (c.title || '').trim();
        const subtitle = (c.subtitle || '').trim();

        if (page.coverStyle === 'magazine') {
          // 패션 매거진: 상단 마스트헤드 + 하단 커버라인
          const metaBits = [(c.date || '').trim(), (c.location || '').trim()].filter(Boolean);
          const mast = document.createElement('div');
          mast.className = 'cover-mag-masthead';
          mast.innerHTML = `
            ${metaBits.length ? `<div class="cover-mag-meta"><span>${escapeHtml(metaBits[0])}</span>${metaBits[1] ? `<span>${escapeHtml(metaBits[1])}</span>` : ''}</div>` : ''}
            ${title ? `<div class="cover-mag-title">${escapeHtml(title)}</div>` : ''}
            <div class="cover-mag-rule"></div>
            ${subtitle ? `<div class="cover-mag-sub">${escapeHtml(subtitle)}</div>` : ''}
          `;
          el.appendChild(mast);

          const lines = getCoverLines();
          const bottom = document.createElement('div');
          bottom.className = 'cover-mag-bottom';
          bottom.innerHTML = `
            ${lines.length ? `<div class="cover-mag-lines">${lines.map((ln) => `<div class="cover-mag-line">${escapeHtml(ln)}</div>`).join('')}</div>` : ''}
            ${credits.length ? `<div class="cover-mag-credits">${credits.map(([k, v]) => `<span><em>${k}</em> ${escapeHtml(v)}</span>`).join('')}</div>` : ''}
          `;
          el.appendChild(bottom);
        } else if (page.coverStyle === 'editorial-min') {
          // 에디토리얼 미니멀: 여백 + 사진과 겹치는 큰 타이포 + 세로 모델명
          const metaBits = [(c.date || '').trim(), (c.location || '').trim()].filter(Boolean);
          const wrap = document.createElement('div');
          wrap.className = 'cover-ed-wrap';
          wrap.innerHTML = `
            ${metaBits.length ? `<div class="cover-ed-meta">${metaBits.map((x) => `<span>${escapeHtml(x)}</span>`).join('')}</div>` : ''}
            ${title ? `<div class="cover-ed-title" style="color:${getEditorialTitleColors(THEME_BG[state.theme] || THEME_BG.white).color};text-shadow:0 0 0.55cqw ${getEditorialTitleColors(THEME_BG[state.theme] || THEME_BG.white).halo},0 0 1.6cqw ${getEditorialTitleColors(THEME_BG[state.theme] || THEME_BG.white).halo}">${escapeHtml(title)}</div>` : ''}
            ${subtitle ? `<div class="cover-ed-sub">${escapeHtml(subtitle)}</div>` : ''}
            ${credits.length ? `<div class="cover-ed-credits">${credits.map(([k, v]) => `<div><span>${k}</span><strong>${escapeHtml(v)}</strong></div>`).join('')}</div>` : ''}
          `;
          el.appendChild(wrap);
          if ((c.model || '').trim()) {
            const vert = document.createElement('div');
            vert.className = 'cover-ed-vertical';
            vert.textContent = c.model.trim();
            el.appendChild(vert);
          }
        } else {
          const tb = document.createElement('div');
          const posCls = page.coverStyle === 'split' ? 'pos-top' : 'pos-bottom';
          const lightCls = page.coverStyle === 'bleed' ? 'is-light' : '';
          tb.className = `cover-text-block ${posCls} ${lightCls}`;
          tb.innerHTML = `
            ${title ? `<div class="cover-title">${escapeHtml(title)}</div>` : ''}
            ${subtitle ? `<div class="cover-sub">${escapeHtml(subtitle)}</div>` : ''}
            ${credits.length ? `<div class="cover-credits">${credits.map(([k, v]) => `<div><span>${k}</span><strong>${escapeHtml(v)}</strong></div>`).join('')}</div>` : ''}
          `;
          el.appendChild(tb);
        }
      }
      return el;
    }

    // 2) 선택적 뒷표지 페이지
    if (page.type === 'backcover') {
      const bs = state.backSpec;
      const c = state.coverMeta;
      const statsArr = [];
      if (bs.height && bs.height.trim()) statsArr.push(['HEIGHT', bs.height.trim()]);
      if (bs.bwh && bs.bwh.trim()) statsArr.push(['3-SIZE', bs.bwh.trim()]);
      if (bs.shoes && bs.shoes.trim()) statsArr.push(['SHOES', bs.shoes.trim()]);
      const credits = getCoverCreditPairs();
      const contactLines = [bs.insta, bs.contact].map((x) => (x || '').trim()).filter(Boolean);

      const inner = document.createElement('div');
      inner.className = 'backcover-inner';
      inner.innerHTML = `
        <div class="backcover-title">${escapeHtml((c.model || c.title || 'PORTFOLIO').trim())}</div>
        <div class="backcover-divider"></div>
        ${statsArr.length ? `<div class="backcover-stats">${statsArr.map(([k, v]) => `<div><span>${k}</span><strong>${escapeHtml(v)}</strong></div>`).join('')}</div>` : ''}
        <div class="backcover-credits">
          ${credits.map(([k, v]) => `<div>${k} · ${escapeHtml(v)}</div>`).join('')}
          ${contactLines.map((line) => `<div><strong>${escapeHtml(line)}</strong></div>`).join('')}
        </div>
      `;
      el.appendChild(inner);
      return el;
    }

    // 3) 내지 페이지 (1~4장 적응형 변형 레이아웃 + 페이지별 텍스트 캡션)
    const { rects, captionRect } = computeInnerPageLayout(page, W, H, state.padding, state.gap, state.showPageNum);
    rects.forEach((rect, sIdx) => {
      const slot = page.slots[sIdx];
      if (!slot) return;
      const isHeroZoom =
        page.slots.length === 3 &&
        ((page.layout3 === 'top1bot2' && sIdx === 0) || (page.layout3 === 'top2bot1' && sIdx === 2));
      const slotEl = createSlotElement(slot, rect, W, H, sIdx, isInteractive && isActivePage, false, isHeroZoom);
      el.appendChild(slotEl);
    });

    if (captionRect && page.caption && page.caption.text && page.caption.text.trim()) {
      const cap = ensurePageCaption(page);
      const capEl = document.createElement('div');
      const isOverlay = Boolean(captionRect.overlay);
      const colorCls = isOverlay ? `cap-color-${cap.color || 'auto'}` : '';
      const pillCls = isOverlay && cap.bgPill ? 'has-pill' : '';
      capEl.className = `page-caption-block cap-font-${cap.font || DEFAULT_CAPTION_FONT} align-${cap.align || 'center'} ${isOverlay ? 'is-overlay' : ''} ${colorCls} ${pillCls}`.trim();
      capEl.style.setProperty('--cap-scale', ((cap.fontSize || 100) / 100).toFixed(2));

      if (isOverlay) {
        capEl.style.left = `${clamp(cap.x, 8, 92)}%`;
        capEl.style.top = `${clamp(cap.y, 6, 94)}%`;
      } else {
        capEl.style.left = `${(captionRect.x / W) * 100}%`;
        capEl.style.top = `${(captionRect.y / H) * 100}%`;
        capEl.style.width = `${(captionRect.w / W) * 100}%`;
        capEl.style.height = `${(captionRect.h / H) * 100}%`;
      }

      const inner = document.createElement('div');
      inner.className = 'page-caption-inner';
      inner.textContent = cap.text.trim();
      capEl.appendChild(inner);
      if (isOverlay && isInteractive && isActivePage) {
        capEl.title = '드래그하여 사진 위 원하는 위치로 이동하세요';
        attachCaptionDrag(capEl, el, page);
      }
      el.appendChild(capEl);
    }

    // 추가 텍스트 필드 (여러 개, 개별 폰트/크기/색상, 드래그 이동)
    ensureTextFields(page).forEach((field) => {
      if (!field.text || !field.text.trim()) return;
      const tfEl = document.createElement('div');
      tfEl.className = `page-caption-block page-text-field is-overlay cap-font-${field.font} align-${field.align} ${field.bgPill ? 'has-pill' : ''}`.trim();
      tfEl.dataset.textFieldId = field.id;
      tfEl.style.setProperty('--cap-scale', (field.fontSize / 100).toFixed(2));
      tfEl.style.left = `${field.x}%`;
      tfEl.style.top = `${field.y}%`;
      tfEl.style.color = field.color;
      if (!field.bgPill) {
        tfEl.style.textShadow = isLightColor(field.color)
          ? '0 2px 10px rgba(0,0,0,0.58)'
          : '0 1px 6px rgba(255,255,255,0.55)';
      } else {
        tfEl.style.background = isLightColor(field.color) ? 'rgba(14,16,21,0.62)' : 'rgba(255,255,255,0.80)';
        tfEl.style.textShadow = 'none';
      }
      const tfInner = document.createElement('div');
      tfInner.className = 'page-caption-inner';
      tfInner.textContent = field.text.trim();
      tfEl.appendChild(tfInner);
      if (isInteractive && isActivePage) {
        tfEl.title = '드래그하여 원하는 위치로 이동하세요';
        attachTextFieldDrag(tfEl, el, field);
      }
      el.appendChild(tfEl);
    });

    if (state.showPageNum) {
      const foot = document.createElement('div');
      foot.className = 'page-number-foot';
      foot.textContent = `${String(pageIdx + 1).padStart(2, '0')} / ${String(totalPages).padStart(2, '0')}`;
      el.appendChild(foot);
    }

    return el;
  }

  function createSlotElement(slot, rect, W, H, sIdx, interactive, forceCover, isHeroZoom = false) {
    const div = document.createElement('div');
    const isCover = forceCover || slot.fitContain === false;
    div.className = `album-slot ${isCover ? 'fit-cover' : ''} ${interactive && state.activeSlotIdx === sIdx ? 'is-selected' : ''}`;
    div.style.left = `${(rect.x / W) * 100}%`;
    div.style.top = `${(rect.y / H) * 100}%`;
    div.style.width = `${(rect.w / W) * 100}%`;
    div.style.height = `${(rect.h / H) * 100}%`;

    const img = document.createElement('img');
    img.src = slot.src;
    img.alt = `사진 ${sIdx + 1}`;
    img.style.objectPosition = `${slot.panX}% ${slot.panY}%`;
    const sc = (slot.zoom || 100) / 100;
    const tx = (50 - slot.panX) * (sc - 1) * 0.65;
    const ty = (50 - slot.panY) * (sc - 1) * 0.65;
    img.style.transform = `translate(${tx}%, ${ty}%) scale(${sc})`;
    img.style.filter = `brightness(${slot.brightness}%) contrast(${slot.contrast}%) grayscale(${slot.grayscale ? 100 : 0}%)`;
    div.appendChild(img);

    if (interactive) {
      const pill = document.createElement('span');
      pill.className = 'slot-pill';
      pill.textContent = `사진 ${sIdx + 1} · ${orientLabel(getOrientation(slot.natW, slot.natH))}${isHeroZoom ? ' · 확대본' : ''}`;
      div.appendChild(pill);
      attachSlotDrag(div, sIdx);
    }
    return div;
  }

  function attachSlotDrag(el, sIdx) {
    let dragging = false, sx = 0, sy = 0, ox = 50, oy = 50, moved = false;
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      state.activeSlotIdx = sIdx;
      renderStage();
      syncInspector();
      const pg = getDisplayPages()[state.activePageIdx];
      const s = pg && pg.slots[sIdx];
      if (!s) return;
      dragging = true; moved = false;
      sx = e.clientX; sy = e.clientY; ox = s.panX; oy = s.panY;
      try { el.setPointerCapture(e.pointerId); } catch {}
    });
    el.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (Math.abs(dx) > 2 || Math.abs(dy) > 2) moved = true;
      if (!moved) return;
      const pg = getDisplayPages()[state.activePageIdx];
      const s = pg && pg.slots[sIdx];
      if (!s) return;
      const r = el.getBoundingClientRect();
      s.panX = clamp(Math.round(ox - (dx / r.width) * 90), 0, 100);
      s.panY = clamp(Math.round(oy - (dy / r.height) * 90), 0, 100);
      const img = el.querySelector('img');
      if (img) {
        img.style.objectPosition = `${s.panX}% ${s.panY}%`;
        const sc = (s.zoom || 100) / 100;
        img.style.transform = `translate(${(50 - s.panX) * (sc - 1) * 0.65}%, ${(50 - s.panY) * (sc - 1) * 0.65}%) scale(${sc})`;
      }
      syncPhotoSlidersOnly();
    });
    const end = () => {
      if (!dragging) return;
      dragging = false;
      saveState();
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }

  // 사진 위 자유 이동 오버레이 텍스트 드래그 핸들러
  function attachCaptionDrag(capEl, pageEl, page) {
    let dragging = false, sx = 0, sy = 0, ox = 50, oy = 80;
    capEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const cap = ensurePageCaption(page);
      dragging = true;
      sx = e.clientX; sy = e.clientY;
      ox = cap.x; oy = cap.y;
      capEl.classList.add('is-dragging');
      document.body.style.userSelect = 'none';
      try { window.getSelection && window.getSelection().removeAllRanges(); } catch {}
      try { capEl.setPointerCapture(e.pointerId); } catch {}
    });
    capEl.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      e.stopPropagation();
      const r = pageEl.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const cap = ensurePageCaption(page);
      cap.x = clamp(Math.round(ox + ((e.clientX - sx) / r.width) * 100), 8, 92);
      cap.y = clamp(Math.round(oy + ((e.clientY - sy) / r.height) * 100), 6, 94);
      capEl.style.left = `${cap.x}%`;
      capEl.style.top = `${cap.y}%`;
      const rx = document.getElementById('rangeCapX');
      const ry = document.getElementById('rangeCapY');
      if (rx) { rx.value = cap.x; document.getElementById('valCapX').textContent = `${cap.x}%`; }
      if (ry) { ry.value = cap.y; document.getElementById('valCapY').textContent = `${cap.y}%`; }
    });
    const end = (e) => {
      if (!dragging) return;
      if (e) e.stopPropagation();
      dragging = false;
      capEl.classList.remove('is-dragging');
      document.body.style.userSelect = '';
      saveState();
    };
    capEl.addEventListener('pointerup', end);
    capEl.addEventListener('pointercancel', end);
  }

  // 추가 텍스트 필드 드래그 이동
  function attachTextFieldDrag(tfEl, pageEl, field) {
    let dragging = false, sx = 0, sy = 0, ox = 50, oy = 50;
    tfEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      dragging = true;
      sx = e.clientX; sy = e.clientY;
      ox = field.x; oy = field.y;
      tfEl.classList.add('is-dragging');
      document.body.style.userSelect = 'none';
      try { tfEl.setPointerCapture(e.pointerId); } catch {}
    });
    tfEl.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      e.stopPropagation();
      const r = pageEl.getBoundingClientRect();
      if (!r.width || !r.height) return;
      field.x = clamp(Math.round(ox + ((e.clientX - sx) / r.width) * 100), 8, 92);
      field.y = clamp(Math.round(oy + ((e.clientY - sy) / r.height) * 100), 6, 94);
      tfEl.style.left = `${field.x}%`;
      tfEl.style.top = `${field.y}%`;
      const rx = document.querySelector(`[data-tf-x="${field.id}"]`);
      const ry = document.querySelector(`[data-tf-y="${field.id}"]`);
      if (rx) { rx.value = field.x; const v = document.querySelector(`[data-tf-xval="${field.id}"]`); if (v) v.textContent = `${field.x}%`; }
      if (ry) { ry.value = field.y; const v = document.querySelector(`[data-tf-yval="${field.id}"]`); if (v) v.textContent = `${field.y}%`; }
    });
    const end = (e) => {
      if (!dragging) return;
      if (e) e.stopPropagation();
      dragging = false;
      tfEl.classList.remove('is-dragging');
      document.body.style.userSelect = '';
      saveState();
    };
    tfEl.addEventListener('pointerup', end);
    tfEl.addEventListener('pointercancel', end);
  }

  // ==================== 스마트 자동 페이지 구성 (10장 내외 최적 배분) ====================
  // Fisher-Yates 셔플 (원본 배열은 건드리지 않고 섞인 복사본 반환)
  function shuffleArray(arr, rng = Math.random) {
    const out = [...arr];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  // 사진 배열을 표지 + 내지 페이지들로 구성 (순서 그대로 사용)
  function buildAutoPages(pool) {
    const pages = [
      {
        id: 'cover',
        type: 'cover',
        coverStyle: state.pages[0] ? state.pages[0].coverStyle : 'gallery',
        slots: [makeSlotFromPhoto(pool[0], 86)],
      },
    ];
    pages.push(...buildInnerPagesFromPhotos(pool.slice(1)));
    return pages;
  }

  // 사진 배열을 내지 페이지들로만 구성 (랜덤 배치의 신규 사진 추가용)
  function buildInnerPagesFromPhotos(photos) {
    const pages = [];
    let idx = 0;
    let patternStep = 0;
    // 리듬감 있는 화보 흐름: 11장 이상이면 4장 페이지도 자동 포함, 그 외 2->3->1->2...
    const pattern = photos.length >= 11 ? [2, 4, 1, 3, 2, 4] : [2, 3, 1, 2, 1, 2, 3];

    while (idx < photos.length) {
      const remain = photos.length - idx;
      let take = pattern[patternStep % pattern.length];
      if (remain <= take) take = remain;
      else if (remain - take === 1 && take === 3) take = 2; // 마지막 1장 고립 방지 균형
      const chunk = photos.slice(idx, idx + take);
      const slots = chunk.map((ph, ci) => {
        // 3장 중 가로 사진이 첫 번째면 강조(76)로 자동 연출!
        const isFirstLandHero = take === 3 && ci === 0 && getOrientation(ph.w, ph.h) === 'L';
        const defW = take === 1 ? 88 : isFirstLandHero ? 76 : 50;
        return makeSlotFromPhoto(ph, defW);
      });
      pages.push({
        id: `auto_${++pageIdSeq}`,
        type: 'inner',
        axis: 'auto',
        align: 'center',
        slots,
      });
      idx += take;
      patternStep++;
    }
    return pages;
  }

  function autoPaginateFromPool(pool) {
    if (!pool.length) return;

    if (state.randomPlace) {
      // 랜덤 배치: 기본 예시사진(samples)은 대상에서 제외하고, 사용자가 추가한 사진만 섞는다.
      const addedPool = pool.filter((ph) => ph && !ph.isSample && !String(ph.src || '').startsWith('samples/'));
      if (!addedPool.length) {
        showToast('랜덤 배치: 예시사진은 제외됩니다. 추가한 사진이 없어 기존 배치를 그대로 유지했습니다.');
        return;
      }
      // 새로 추가된(아직 배치되지 않은) 사진만 섞는다. 기존 배치는 건드리지 않는다.
      const placedSrcs = new Set();
      state.pages.forEach((pg) => (pg.slots || []).forEach((slot) => { if (slot && slot.src) placedSrcs.add(slot.src); }));
      const placedInPool = addedPool.filter((ph) => placedSrcs.has(ph.src));
      const unplaced = addedPool.filter((ph) => !placedSrcs.has(ph.src));

      if (!unplaced.length) {
        showToast('랜덤 배치: 새로 추가된 사진이 없어 기존 배치를 그대로 유지했습니다.');
        return;
      }
      const shuffled = shuffleArray(unplaced);

      if (!placedInPool.length) {
        // 아직 아무것도 배치되지 않은 새 앨범: 전체를 섞어 자동 구성
        state.pages = buildAutoPages(shuffled);
        state.activePageIdx = 0;
        state.activeSlotIdx = 0;
        saveState();
        renderAll();
        showToast(`랜덤 배치: 사진 ${shuffled.length}장을 무작위 순서로 섞어 ${state.pages.length}페이지 미니앨범을 자동 구성했습니다.`);
        return;
      }

      // 기존 페이지는 그대로 두고, 섞인 신규 사진만 뒤에 내지 페이지로 추가
      const addedPages = buildInnerPagesFromPhotos(shuffled);
      state.pages = [...state.pages, ...addedPages];
      saveState();
      renderAll();
      showToast(`랜덤 배치: 새로 추가된 사진 ${shuffled.length}장을 무작위 순서로 섞어 ${addedPages.length}페이지를 뒤에 추가했습니다. 기존 배치는 그대로입니다.`);
      return;
    }

    state.pages = buildAutoPages(pool);
    state.activePageIdx = 0;
    state.activeSlotIdx = 0;
    saveState();
    renderAll();
    showToast(`사진 ${pool.length}장의 가로·세로 비율을 분석해 ${state.pages.length}페이지 미니앨범을 자동 구성했습니다.`);
  }

  // ==================== 다중 사진 업로드 (자연 가로/세로 크기 자동 측정!) ====================
  function loadFileDimensions(file) {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        resolve({
          id: `u_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          src: url,
          file: file.name,
          tag: file.name.replace(/\.[^.]+$/, '').slice(0, 12) || '내 사진',
          w: img.naturalWidth || 800,
          h: img.naturalHeight || 1200,
          isSample: false,
        });
      };
      img.onerror = () => {
        resolve({ id: `u_${Date.now()}`, src: url, file: file.name, tag: file.name.slice(0, 12), w: 800, h: 1200, isSample: false });
      };
      img.src = url;
    });
  }

  async function handleUploadedFiles(fileList, autoBuild) {
    const files = Array.from(fileList || []).filter((f) => f.type && f.type.startsWith('image/'));
    if (!files.length) {
      showToast('이미지 파일(JPG, PNG, WebP)을 선택해 주세요.');
      return;
    }
    const wasEmpty = userUploads.length === 0;
    const loaded = await Promise.all(files.map(loadFileDimensions));
    userUploads = [...userUploads, ...loaded];

    if (autoBuild && (wasEmpty || loaded.length >= 3)) {
      autoPaginateFromPool(userUploads);
    } else if (loaded.length === 1) {
      const pg = getDisplayPages()[state.activePageIdx];
      if (pg && pg.slots && pg.slots[state.activeSlotIdx]) {
        applyPhotoToSlot(pg.slots[state.activeSlotIdx], loaded[0], isSlotZoomHero(pg, state.activeSlotIdx));
      }
      renderAll();
      showToast(`"${loaded[0].file}" (${orientLabel(getOrientation(loaded[0].w, loaded[0].h))}) 사진을 적용했습니다.`);
    } else {
      renderAll();
      showToast(`내 사진 ${loaded.length}장을 보관함에 추가했습니다.`);
    }
  }

  function applyPhotoToSlot(slot, photo, keepZoomHero = false) {
    slot.src = photo.src;
    slot.file = photo.file;
    slot.natW = photo.w;
    slot.natH = photo.h;
    slot.zoom = 100;
    slot.panX = 50;
    slot.panY = keepZoomHero ? 28 : 50;
    slot.fitContain = !keepZoomHero;
    saveState();
  }

  function isSlotZoomHero(pg, sIdx) {
    return Boolean(
      pg &&
      pg.type === 'inner' &&
      pg.slots &&
      pg.slots.length === 3 &&
      ((pg.layout3 === 'top1bot2' && sIdx === 0) || (pg.layout3 === 'top2bot1' && sIdx === 2))
    );
  }

  // ==================== 화면 전체 동기화 ====================
  function renderAll() {
    const pages = getDisplayPages();
    state.activePageIdx = clamp(state.activePageIdx, 0, pages.length - 1);
    const curPage = pages[state.activePageIdx];
    if (curPage.slots && curPage.slots.length > 0) {
      state.activeSlotIdx = clamp(state.activeSlotIdx, 0, curPage.slots.length - 1);
    } else {
      state.activeSlotIdx = 0;
    }

    renderPageRail(pages);
    renderStage();
    syncInspector();
  }

  function deletePageAt(idx) {
    const pages = getDisplayPages();
    const target = pages[idx];
    if (!target) return;

    if (target.type === 'backcover') {
      state.includeBackCover = false;
      state.activePageIdx = Math.min(state.activePageIdx, state.pages.length - 1);
      state.activeSlotIdx = 0;
      saveState();
      renderAll();
      showToast('뒷표지를 제거했습니다.');
      return;
    }

    if (idx <= 0 || state.pages.length <= 2) {
      showToast('표지와 최소 1개의 내지 페이지는 유지해야 합니다.');
      return;
    }

    state.pages.splice(idx, 1);
    if (state.activePageIdx > idx) {
      state.activePageIdx--;
    } else if (state.activePageIdx === idx) {
      state.activePageIdx = Math.min(idx, state.pages.length - 1);
      state.activeSlotIdx = 0;
    }
    saveState();
    renderAll();
    showToast(`P${idx + 1} 페이지를 삭제했습니다. (총 ${getDisplayPages().length}p)`);
  }

  function renderPageRail(pages) {
    document.getElementById('pageCountLabel').textContent = String(pages.length);
    document.getElementById('chkBackCover').checked = Boolean(state.includeBackCover);

    const pool = getAllPoolPhotos();
    const pCnt = pool.filter((x) => getOrientation(x.w, x.h) !== 'L').length;
    const lCnt = pool.length - pCnt;
    document.getElementById('photoPoolSummary').textContent = userUploads.length
      ? `내 사진 ${userUploads.length}장 + 예시 10장`
      : `무료 예시 10장 (세로 ${pCnt} · 가로 ${lCnt})`;

    const list = document.getElementById('pageList');
    list.innerHTML = '';
    const canDeleteInner = state.pages.length > 2;
    pages.forEach((pg, idx) => {
      const hasDel = pg.type === 'inner' || pg.type === 'backcover';
      const item = document.createElement('div');
      item.className = `page-thumb-item ${hasDel ? 'has-del' : ''} ${idx === state.activePageIdx ? 'active' : ''}`;
      item.dataset.pageIdx = String(idx);

      const mini = document.createElement('div');
      mini.className = `page-mini-preview ${pg.type === 'backcover' ? 'is-backcover' : ''}`;
      if (pg.type === 'backcover') {
        mini.textContent = 'END';
      } else {
        const cnt = pg.slots.length;
        mini.style.gridTemplateColumns = cnt === 1 ? '1fr' : '1fr 1fr';
        mini.style.gridTemplateRows = cnt >= 3 ? '1fr 1fr' : '1fr';
        pg.slots.forEach((s) => {
          const im = document.createElement('img');
          im.src = s.src;
          mini.appendChild(im);
        });
      }

      const meta = document.createElement('div');
      meta.className = 'page-thumb-meta';
      const title = pg.type === 'cover' ? `P1 · 표지` : pg.type === 'backcover' ? `P${idx + 1} · 뒷표지` : `P${idx + 1} · 내지`;
      const tfCount = pg.type === 'inner' ? ensureTextFields(pg).filter((f) => f.text && f.text.trim()).length : 0;
      const hasCap = pg.type === 'inner' && ((pg.caption && pg.caption.text && pg.caption.text.trim()) || tfCount > 0);
      const sub =
        pg.type === 'cover'
          ? '대표 1컷 + 메타'
          : pg.type === 'backcover'
          ? '스펙 · 연락처'
          : `${pg.slots.length}장 (${pg.slots.map((s) => orientLabel(getOrientation(s.natW, s.natH))).join('·')})${hasCap ? ` · T${tfCount ? `+${tfCount}` : ''}` : ''}`;
      meta.innerHTML = `<span class="page-thumb-title">${title}</span><span class="page-thumb-sub">${sub}</span>`;

      if (pg.type === 'inner') {
        const handle = document.createElement('span');
        handle.className = 'page-drag-handle';
        handle.textContent = '⠿';
        handle.title = '드래그하여 페이지 순서 변경';
        handle.setAttribute('aria-label', `${title} 순서 변경 핸들`);
        attachPageDrag(handle, item, idx);
        item.appendChild(handle);
      }
      item.appendChild(mini);
      item.appendChild(meta);

      if (hasDel) {
        const delBtn = document.createElement('button');
        const isDisabled = pg.type === 'inner' && !canDeleteInner;
        delBtn.type = 'button';
        delBtn.className = `page-thumb-del ${isDisabled ? 'is-disabled' : ''}`;
        delBtn.textContent = '×';
        delBtn.setAttribute('aria-label', `${title} 삭제`);
        delBtn.title = pg.type === 'backcover'
          ? '뒷표지 제거'
          : isDisabled
          ? '최소 1개의 내지 페이지는 유지해야 합니다'
          : `${title} 삭제`;
        delBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          deletePageAt(idx);
        });
        item.appendChild(delBtn);
      }

      item.addEventListener('click', () => {
        state.activePageIdx = idx;
        state.activeSlotIdx = 0;
        renderAll();
      });
      list.appendChild(item);
    });
  }

  // 페이지 리스트 드래그 순서 조정 (pointer events: 마우스·터치 공용, 표지/뒷표지 고정)
  function attachPageDrag(handle, item, fromIdx) {
    handle.addEventListener('click', (e) => e.stopPropagation());
    handle.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const list = document.getElementById('pageList');
      const items = [...list.querySelectorAll('.page-thumb-item')];
      const innerItems = items.filter((it) => {
        const i = Number(it.dataset.pageIdx);
        return i >= 1 && i < state.pages.length;
      });
      if (innerItems.length < 2) return;
      let insertPos = null;
      item.classList.add('is-dragging-page');
      document.body.style.userSelect = 'none';
      try { handle.setPointerCapture(e.pointerId); } catch {}

      const clearIndicator = () => items.forEach((it) => it.classList.remove('drop-before', 'drop-after'));
      const onMove = (ev) => {
        // 리스트 가장자리 자동 스크롤
        const lr = list.getBoundingClientRect();
        if (ev.clientY < lr.top + 36) list.scrollTop -= 10;
        else if (ev.clientY > lr.bottom - 36) list.scrollTop += 10;
        if (ev.clientX < lr.left + 36) list.scrollLeft -= 10;
        else if (ev.clientX > lr.right - 36) list.scrollLeft += 10;

        const horizontal = innerItems.length > 1 &&
          Math.abs(innerItems[0].getBoundingClientRect().top - innerItems[1].getBoundingClientRect().top) < 4;
        insertPos = state.pages.length; // 기본: 맨 뒤
        for (const it of innerItems) {
          const r = it.getBoundingClientRect();
          const mid = horizontal ? r.left + r.width / 2 : r.top + r.height / 2;
          const pos = horizontal ? ev.clientX : ev.clientY;
          if (pos < mid) { insertPos = Number(it.dataset.pageIdx); break; }
        }
        clearIndicator();
        const target = items.find((it) => Number(it.dataset.pageIdx) === insertPos);
        if (target) target.classList.add('drop-before');
        else innerItems[innerItems.length - 1].classList.add('drop-after');
      };
      const onUp = () => {
        handle.removeEventListener('pointermove', onMove);
        handle.removeEventListener('pointerup', onUp);
        handle.removeEventListener('pointercancel', onUp);
        clearIndicator();
        item.classList.remove('is-dragging-page');
        document.body.style.userSelect = '';
        const movedPage = state.pages[fromIdx];
        if (insertPos !== null && movePageTo(fromIdx, insertPos)) {
          saveState();
          renderAll();
          showToast(`페이지를 P${state.pages.indexOf(movedPage) + 1} 위치로 이동했습니다.`);
        }
      };
      handle.addEventListener('pointermove', onMove);
      handle.addEventListener('pointerup', onUp);
      handle.addEventListener('pointercancel', onUp);
      onMove(e);
    });
  }

  function renderStage() {
    const pages = getDisplayPages();
    const curIdx = state.activePageIdx;
    const curPage = pages[curIdx];
    const spec = PAPER_SPECS[state.paperFormat];

    // 상단 인디케이터 및 변형 레이아웃 배지
    const typeText = curPage.type === 'cover' ? '표지' : curPage.type === 'backcover' ? '뒷표지' : `내지 (${curPage.slots.length}장)`;
    document.getElementById('stagePageIndicator').textContent = `${curIdx + 1} / ${pages.length} · ${typeText}`;

    const badge = document.getElementById('adaptiveLayoutBadge');
    if (curPage.type === 'cover') {
      badge.textContent = computeCoverLayout(curPage, spec.w, spec.h, state.padding).label;
    } else if (curPage.type === 'backcover') {
      badge.textContent = '뒷표지 · 스펙 및 크레딧';
    } else {
      badge.textContent = computeInnerPageLayout(curPage, spec.w, spec.h, state.padding, state.gap, state.showPageNum).label;
    }

    document.getElementById('btnViewSingle').classList.toggle('active', state.viewMode === 'single');
    document.getElementById('btnViewSpread').classList.toggle('active', state.viewMode === 'spread');
    document.getElementById('selectPaperFormat').value = state.paperFormat;

    const vp = document.getElementById('stageViewport');
    const mLeft = document.getElementById('stageMountLeft');
    const mRight = document.getElementById('stageMountRight');
    mLeft.innerHTML = '';
    mRight.innerHTML = '';

    if (state.viewMode === 'spread' && pages.length >= 2) {
      vp.className = 'stage-viewport spread';
      // 펼침면: 표지(0)는 단독, 내지부터 (1,2), (3,4) 짝 표시
      let leftIdx = curIdx;
      let rightIdx = -1;
      if (curIdx === 0) {
        leftIdx = 0;
        rightIdx = 1;
      } else {
        leftIdx = curIdx % 2 === 1 ? curIdx : curIdx - 1;
        rightIdx = leftIdx + 1 < pages.length ? leftIdx + 1 : -1;
      }
      mLeft.appendChild(buildPageElement(pages[leftIdx], leftIdx, pages.length, true, leftIdx === curIdx));
      if (rightIdx >= 0) {
        mRight.style.display = 'block';
        mRight.appendChild(buildPageElement(pages[rightIdx], rightIdx, pages.length, true, rightIdx === curIdx));
      } else {
        mRight.style.display = 'none';
      }
    } else {
      vp.className = 'stage-viewport single';
      mLeft.appendChild(buildPageElement(curPage, curIdx, pages.length, true, true));
      mRight.style.display = 'none';
    }
  }

  function syncInspector() {
    const pages = getDisplayPages();
    const pg = pages[state.activePageIdx];
    const isCover = pg.type === 'cover';
    const isBack = pg.type === 'backcover';
    const isInner = pg.type === 'inner';

    // 탭 1: 페이지·변형
    document.getElementById('coverLayoutBox').style.display = isCover ? 'flex' : 'none';
    document.getElementById('innerLayoutBox').style.display = isInner ? 'flex' : 'none';
    document.getElementById('sizeMorphGroup').style.display = isBack ? 'none' : 'flex';
    document.getElementById('pageTextGroup').style.display = isInner ? 'flex' : 'none';
    document.getElementById('textFieldsGroup').style.display = isInner ? 'flex' : 'none';
    if (isInner) renderTextFieldEditor(pg);
    document.getElementById('pageOrderGroup').style.display = isInner ? 'flex' : 'none';

    if (isCover) {
      document.querySelectorAll('[data-cover-style]').forEach((b) => {
        b.classList.toggle('active', b.dataset.coverStyle === pg.coverStyle);
      });
    }

    if (isInner) {
      const cnt = pg.slots.length;
      document.querySelectorAll('[data-count]').forEach((b) => {
        b.classList.toggle('active', Number(b.dataset.count) === cnt);
      });
      document.querySelectorAll('[data-axis]').forEach((b) => {
        b.classList.toggle('active', b.dataset.axis === (pg.axis || 'auto'));
      });
      document.getElementById('alignRow').style.display = cnt === 1 ? 'flex' : 'none';
      document.getElementById('layout3Row').style.display = cnt === 3 ? 'flex' : 'none';
      document.querySelectorAll('[data-layout3]').forEach((b) => {
        b.classList.toggle('active', b.dataset.layout3 === (pg.layout3 || 'auto'));
      });
      document.querySelectorAll('[data-align]').forEach((b) => {
        b.classList.toggle('active', b.dataset.align === (pg.align || 'center'));
      });
      document.querySelectorAll('[data-valign]').forEach((b) => {
        b.classList.toggle('active', b.dataset.valign === (pg.valign || 'center'));
      });
      document.getElementById('slotSwapRow').style.display = cnt > 1 ? 'grid' : 'none';

      const oCounts = pg.slots.map((s) => orientLabel(getOrientation(s.natW, s.natH)));
      document.getElementById('pageOrientSummary').textContent = oCounts.join(' + ');

      // 페이지별 자유 텍스트 동기화
      const cap = ensurePageCaption(pg);
      const txtEl = document.getElementById('inPageText');
      if (document.activeElement !== txtEl) txtEl.value = cap.text || '';
      txtEl.dataset.font = cap.font || DEFAULT_CAPTION_FONT;
      document.querySelectorAll('[data-cap-font]').forEach((b) => {
        b.classList.toggle('active', b.dataset.capFont === (cap.font || DEFAULT_CAPTION_FONT));
      });
      document.getElementById('rangePageFontSize').value = cap.fontSize || 100;
      document.getElementById('valPageFontSize').textContent = `${cap.fontSize || 100}%`;
      document.querySelectorAll('[data-cap-pos]').forEach((b) => {
        b.classList.toggle('active', b.dataset.capPos === (cap.pos || 'bottom'));
      });
      document.querySelectorAll('[data-cap-align]').forEach((b) => {
        b.classList.toggle('active', b.dataset.capAlign === (cap.align || 'center'));
      });
      const isOv = cap.pos === 'overlay';
      const ovBox = document.getElementById('capOverlayControls');
      if (ovBox) ovBox.style.display = isOv ? 'flex' : 'none';
      document.getElementById('rangeCapX').value = cap.x;
      document.getElementById('valCapX').textContent = `${cap.x}%`;
      document.getElementById('rangeCapY').value = cap.y;
      document.getElementById('valCapY').textContent = `${cap.y}%`;
      document.querySelectorAll('[data-cap-color]').forEach((b) => {
        b.classList.toggle('active', b.dataset.capColor === (cap.color || 'auto'));
      });
      document.getElementById('chkCapBgPill').checked = Boolean(cap.bgPill);
    }

    // 사진 크기 조절 슬라이더(변형 엔진 직접 제어!)
    const wWrap = document.getElementById('weightSlidersWrap');
    wWrap.innerHTML = '';
    if (!isBack) {
      pg.slots.forEach((s, idx) => {
        const minV = pg.slots.length === 1 ? 50 : 30;
        const card = document.createElement('div');
        card.className = `weight-card ${idx === state.activeSlotIdx ? 'is-selected' : ''}`;
        const oText = orientLabel(getOrientation(s.natW, s.natH));
        card.innerHTML = `
          <div class="weight-head">
            <span><strong>사진 ${idx + 1}</strong><span class="w-tag">${oText}</span></span>
            <strong id="wVal_${idx}">${s.weight}%</strong>
          </div>
          <input type="range" min="${minV}" max="100" step="1" value="${s.weight}" />
        `;
        const rng = card.querySelector('input');
        rng.addEventListener('input', (e) => {
          const val = Number(e.target.value);
          s.weight = val;
          state.activeSlotIdx = idx;
          card.querySelector(`#wVal_${idx}`).textContent = `${val}%`;
          saveState();
          renderStage();
        });
        card.addEventListener('click', () => {
          if (state.activeSlotIdx !== idx) {
            state.activeSlotIdx = idx;
            renderStage();
            syncInspector();
          }
        });
        wWrap.appendChild(card);
      });
    }

    // 탭 2: 사진·미세조정
    const slotBtns = document.getElementById('slotSelectBtns');
    slotBtns.innerHTML = '';
    slotBtns.className = !isBack && pg.slots.length === 4 ? 'seg-2' : 'seg-3';
    if (!isBack) {
      pg.slots.forEach((s, idx) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `seg-btn ${idx === state.activeSlotIdx ? 'active' : ''}`;
        b.textContent = `사진 ${idx + 1} (${orientLabel(getOrientation(s.natW, s.natH))})`;
        b.addEventListener('click', () => {
          state.activeSlotIdx = idx;
          renderStage();
          syncInspector();
        });
        slotBtns.appendChild(b);
      });
      syncPhotoSlidersOnly();
    }

    // 사진 보관함 갤러리
    document.getElementById('poolActions').style.display = userUploads.length > 0 ? 'flex' : 'none';
    const poolGrid = document.getElementById('photoPoolGrid');
    poolGrid.innerHTML = '';
    const curSlot = !isBack ? pg.slots[state.activeSlotIdx] : null;
    const usageMap = getPhotoUsageMap();
    getAllPoolPhotos().forEach((ph) => {
      const o = getOrientation(ph.w, ph.h);
      const usedOn = usageMap.get(ph.src) || [];
      const usageLabel = usedOn.length ? usedOn.join(' · ') : '미사용';
      const el = document.createElement('div');
      el.className = `pool-item ${curSlot && curSlot.src === ph.src ? 'selected' : ''} ${usedOn.length ? 'is-used' : 'is-unused'}`;
      el.title = `${ph.file} (${ph.w}×${ph.h} · ${orientLabel(o)}) · 사용: ${usageLabel}`;
      el.innerHTML = `
        <span class="pool-badge ${o === 'L' ? 'is-land' : ''}">${orientLabel(o)}</span>
        <span class="pool-usage-badge ${usedOn.length ? '' : 'is-unused'}">${escapeHtml(usageLabel)}</span>
        <img src="${ph.src}" alt="${escapeHtml(ph.tag)}" loading="lazy" />
        <span class="pool-cap">${escapeHtml(ph.tag)}</span>
      `;
      el.addEventListener('click', () => {
        if (isBack) {
          showToast('뒷표지에는 사진이 들어가지 않습니다. 표지나 내지 페이지를 선택해 주세요.');
          return;
        }
        applyPhotoToSlot(pg.slots[state.activeSlotIdx], ph, isSlotZoomHero(pg, state.activeSlotIdx));
        renderAll();
        showToast(`사진 ${state.activeSlotIdx + 1}을 [${ph.tag}] (${orientLabel(o)}) 컷으로 교체했습니다.`);
      });
      poolGrid.appendChild(el);
    });

    // 탭 3: 표지·테마·스펙
    const c = state.coverMeta;
    document.getElementById('inCoverTitle').value = c.title || '';
    document.getElementById('inCoverSub').value = c.subtitle || '';
    document.getElementById('inCoverModel').value = c.model || '';
    document.getElementById('inCoverPhoto').value = c.photographer || '';
    document.getElementById('inCoverLoc').value = c.location || '';
    document.getElementById('inCoverDate').value = c.date || '';
    document.getElementById('inCoverLines').value = c.coverLines || '';

    document.querySelectorAll('[data-theme]').forEach((b) => b.classList.toggle('active', b.dataset.theme === state.theme));
    const curPat = state.bgPattern || 'none';
    document.querySelectorAll('[data-pattern]').forEach((b) => b.classList.toggle('active', b.dataset.pattern === curPat));
    const patBadge = document.getElementById('patternDescBadge');
    if (patBadge) patBadge.textContent = PATTERN_LABELS[curPat] || '없음';
    const patOpRow = document.getElementById('patternOpacityRow');
    if (patOpRow) patOpRow.style.display = curPat !== 'none' ? 'flex' : 'none';
    const patOpRange = document.getElementById('rangePatternOpacity');
    if (patOpRange) patOpRange.value = state.patternOpacity || 60;
    const patOpVal = document.getElementById('valPatternOpacity');
    if (patOpVal) patOpVal.textContent = `${state.patternOpacity || 60}%`;

    document.getElementById('selectFontStyle').value = state.fontStyle;
    document.getElementById('rangeTitleSize').value = state.titleSize;
    document.getElementById('valTitleSize').textContent = `${state.titleSize}%`;
    document.getElementById('rangeTracking').value = state.tracking;
    document.getElementById('valTracking').textContent = `${state.tracking}%`;
    document.getElementById('rangePadding').value = state.padding;
    document.getElementById('valPadding').textContent = `${state.padding}%`;
    document.getElementById('rangeGap').value = state.gap;
    document.getElementById('valGap').textContent = `${state.gap}%`;
    document.getElementById('chkPageNum').checked = Boolean(state.showPageNum);
    document.getElementById('chkRandomPlace').checked = Boolean(state.randomPlace);

    const bs = state.backSpec;
    document.getElementById('inSpecHeight').value = bs.height || '';
    document.getElementById('inSpecBwh').value = bs.bwh || '';
    document.getElementById('inSpecShoes').value = bs.shoes || '';
    document.getElementById('inSpecInsta').value = bs.insta || '';
    document.getElementById('inSpecContact').value = bs.contact || '';
  }

  // 추가 텍스트 필드 편집 카드 렌더링 (입력 중 포커스 보호)
  function renderTextFieldEditor(pg) {
    const wrap = document.getElementById('textFieldsWrap');
    if (!wrap) return;
    const fields = ensureTextFields(pg);
    const sig = `${pg.id || ''}:${fields.map((f) => f.id).join(',')}`;
    const focusInside = wrap.contains(document.activeElement);
    if (focusInside && wrap.dataset.sig === sig) return;
    wrap.dataset.sig = sig;
    wrap.innerHTML = '';
    if (!fields.length) {
      const empty = document.createElement('p');
      empty.className = 'helper-text';
      empty.textContent = '아직 추가 텍스트가 없습니다. [+ 텍스트 추가]를 눌러 제목·날짜·장소 등을 따로 올려보세요.';
      wrap.appendChild(empty);
      return;
    }
    const FONT_BTNS = [
      ['pretendard', '프리텐다드'],
      ['maruburi', '마루 부리'],
      ['gowun', '고운바탕'],
    ];
    fields.forEach((field, fi) => {
      const card = document.createElement('div');
      card.className = 'text-field-card';
      card.innerHTML = `
        <div class="weight-head">
          <strong>텍스트 ${fi + 1}</strong>
          <button type="button" class="btn-link tf-del">삭제</button>
        </div>
        <div class="field"><textarea rows="2" class="tf-text" placeholder="텍스트 입력 (빈칸이면 미표시)"></textarea></div>
        <div class="seg-3 tf-fonts">
          ${FONT_BTNS.map(([key, label]) => `<button type="button" class="seg-btn font-preview-${key} ${field.font === key ? 'active' : ''}" data-tf-font="${key}">${label}</button>`).join('')}
        </div>
        <div class="slider-field">
          <div class="slider-head"><span>크기</span><strong class="tf-size-val">${field.fontSize}%</strong></div>
          <input type="range" class="tf-size" min="60" max="220" step="5" value="${field.fontSize}" />
        </div>
        <div class="group-title-row">
          <label class="group-title">색상</label>
          <div class="tf-color-row">
            ${TEXT_FIELD_COLORS.map((c) => `<button type="button" class="tf-swatch ${field.color === c ? 'active' : ''}" data-tf-color="${c}" style="background:${c}" title="${c}" aria-label="색상 ${c}"></button>`).join('')}
            <input type="color" class="tf-color-input" value="${field.color}" title="직접 색상 선택" />
          </div>
        </div>
        <div class="group-title-row">
          <div class="mini-seg">
            ${['left', 'center', 'right'].map((a) => `<button type="button" class="mini-seg-btn ${field.align === a ? 'active' : ''}" data-tf-align="${a}">${a === 'left' ? '좌' : a === 'center' ? '중앙' : '우'}</button>`).join('')}
          </div>
          <label class="check-item"><input type="checkbox" class="tf-pill" ${field.bgPill ? 'checked' : ''} /> 배경 박스</label>
        </div>
        <div class="slider-field">
          <div class="slider-head"><span>가로 위치 (X)</span><strong data-tf-xval="${field.id}">${field.x}%</strong></div>
          <input type="range" data-tf-x="${field.id}" min="8" max="92" step="1" value="${field.x}" />
        </div>
        <div class="slider-field">
          <div class="slider-head"><span>세로 위치 (Y)</span><strong data-tf-yval="${field.id}">${field.y}%</strong></div>
          <input type="range" data-tf-y="${field.id}" min="6" max="94" step="1" value="${field.y}" />
        </div>
      `;
      const ta = card.querySelector('.tf-text');
      ta.value = field.text || '';
      ta.dataset.font = field.font;
      ta.addEventListener('input', (e) => {
        field.text = e.target.value;
        saveState();
        renderPageRail(getDisplayPages());
        renderStage();
      });
      card.querySelector('.tf-del').addEventListener('click', () => {
        const arr = ensureTextFields(pg);
        const i = arr.indexOf(field);
        if (i >= 0) arr.splice(i, 1);
        saveState();
        renderAll();
        showToast(`텍스트 ${fi + 1}을 삭제했습니다.`);
      });
      card.querySelectorAll('[data-tf-font]').forEach((b) => b.addEventListener('click', () => {
        field.font = CAPTION_FONTS[b.dataset.tfFont] ? b.dataset.tfFont : DEFAULT_CAPTION_FONT;
        ta.dataset.font = field.font;
        card.querySelectorAll('[data-tf-font]').forEach((x) => x.classList.toggle('active', x === b));
        saveState();
        renderStage();
      }));
      const sizeRng = card.querySelector('.tf-size');
      sizeRng.addEventListener('input', (e) => {
        field.fontSize = Number(e.target.value);
        card.querySelector('.tf-size-val').textContent = `${field.fontSize}%`;
        saveState();
        renderStage();
      });
      const applyColor = (c) => {
        if (!/^#[0-9a-fA-F]{6}$/.test(c || '')) return;
        field.color = c.toLowerCase();
        card.querySelector('.tf-color-input').value = field.color;
        card.querySelectorAll('[data-tf-color]').forEach((x) => x.classList.toggle('active', x.dataset.tfColor === field.color));
        saveState();
        renderStage();
      };
      card.querySelectorAll('[data-tf-color]').forEach((b) => b.addEventListener('click', () => applyColor(b.dataset.tfColor)));
      card.querySelector('.tf-color-input').addEventListener('input', (e) => applyColor(e.target.value));
      card.querySelectorAll('[data-tf-align]').forEach((b) => b.addEventListener('click', () => {
        field.align = b.dataset.tfAlign;
        card.querySelectorAll('[data-tf-align]').forEach((x) => x.classList.toggle('active', x === b));
        saveState();
        renderStage();
      }));
      card.querySelector('.tf-pill').addEventListener('change', (e) => {
        field.bgPill = e.target.checked;
        saveState();
        renderStage();
      });
      card.querySelector(`[data-tf-x="${field.id}"]`).addEventListener('input', (e) => {
        field.x = Number(e.target.value);
        card.querySelector(`[data-tf-xval="${field.id}"]`).textContent = `${field.x}%`;
        saveState();
        renderStage();
      });
      card.querySelector(`[data-tf-y="${field.id}"]`).addEventListener('input', (e) => {
        field.y = Number(e.target.value);
        card.querySelector(`[data-tf-yval="${field.id}"]`).textContent = `${field.y}%`;
        saveState();
        renderStage();
      });
      wrap.appendChild(card);
    });
  }

  function syncPhotoSlidersOnly() {
    const pg = getDisplayPages()[state.activePageIdx];
    const s = pg && pg.slots && pg.slots[state.activeSlotIdx];
    if (!s) return;
    document.getElementById('rangeZoom').value = s.zoom;
    document.getElementById('valZoom').textContent = `${s.zoom}%`;
    document.getElementById('rangePanX').value = s.panX;
    document.getElementById('valPanX').textContent = `${s.panX}%`;
    document.getElementById('rangePanY').value = s.panY;
    document.getElementById('valPanY').textContent = `${s.panY}%`;
    document.getElementById('rangeBright').value = s.brightness;
    document.getElementById('valBright').textContent = `${s.brightness}%`;
    document.getElementById('rangeContrast').value = s.contrast;
    document.getElementById('valContrast').textContent = `${s.contrast}%`;
    document.getElementById('chkGrayscale').checked = Boolean(s.grayscale);
    document.getElementById('chkFitContain').checked = s.fitContain !== false;

    // 프레임 내 좌우·상하 얼라인 버튼 활성 동기화
    document.querySelectorAll('[data-slot-align-x]').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.slotAlignX) === Number(s.panX));
    });
    document.querySelectorAll('[data-slot-align-y]').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.slotAlignY) === Number(s.panY));
    });
  }

  // ==================== 고화질 다중 페이지 PDF Canvas 렌더러 ====================
  function loadImageObj(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    });
  }

  function drawSlotOnCanvas(ctx, img, slot, x, y, w, h, slotBg, forceCover) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();

    if (slotBg) {
      ctx.fillStyle = slotBg;
      ctx.fillRect(x, y, w, h);
    }

    const imgRatio = img.naturalWidth / img.naturalHeight;
    const boxRatio = w / h;
    const isContain = !forceCover && slot.fitContain !== false;
    let bw, bh;
    if (isContain) {
      if (imgRatio > boxRatio) { bw = w; bh = w / imgRatio; }
      else { bh = h; bw = h * imgRatio; }
    } else {
      if (imgRatio > boxRatio) { bh = h; bw = h * imgRatio; }
      else { bw = w; bh = w / imgRatio; }
    }
    const ox = x + (w - bw) * (slot.panX / 100);
    const oy = y + (h - bh) * (slot.panY / 100);
    const sc = (slot.zoom || 100) / 100;
    const txPx = ((50 - slot.panX) / 100) * w * (sc - 1) * 0.65;
    const tyPx = ((50 - slot.panY) / 100) * h * (sc - 1) * 0.65;
    const cx = x + w / 2;
    const cy = y + h / 2;
    ctx.translate(cx + txPx, cy + tyPx);
    ctx.scale(sc, sc);
    ctx.translate(-cx, -cy);

    ctx.filter = `brightness(${slot.brightness}%) contrast(${slot.contrast}%) grayscale(${slot.grayscale ? 100 : 0}%)`;
    ctx.drawImage(img, ox, oy, bw, bh);
    ctx.restore();
  }

  function measureTracked(ctx, text, trackPx) {
    if (!text) return 0;
    const chars = Array.from(text);
    let tot = 0;
    for (let i = 0; i < chars.length; i++) {
      tot += ctx.measureText(chars[i]).width;
    }
    return tot + trackPx * Math.max(0, chars.length - 1);
  }

  function wrapTrackedText(ctx, text, maxW, trackPx) {
    const out = [];
    String(text || '').trim().split(/\r?\n/).forEach((para) => {
      if (!para.trim()) return;
      const words = para.trim().split(/\s+/);
      let line = '';
      words.forEach((word) => {
        const cand = line ? `${line} ${word}` : word;
        if (!line || measureTracked(ctx, cand, trackPx) <= maxW) {
          line = cand;
        } else {
          out.push(line);
          line = word;
        }
      });
      if (line) out.push(line);
    });
    return out;
  }

  function drawTracked(ctx, text, x, y, trackPx, align = 'center') {
    if (!text) return;
    const chars = Array.from(text);
    const widths = chars.map((ch) => ctx.measureText(ch).width);
    const tot = widths.reduce((a, b) => a + b, 0) + trackPx * Math.max(0, chars.length - 1);
    let cx = align === 'center' ? x - tot / 2 : align === 'right' ? x - tot : x;
    ctx.textAlign = 'left';
    chars.forEach((ch, idx) => {
      ctx.fillText(ch, cx, y);
      cx += widths[idx] + trackPx;
    });
  }


  // 폰트 크기를 maxW에 맞게 축소해 ctx.font에 적용하고 최종 px 반환
  function fitCoverFont(ctx, text, weight, px, family, maxW, trackRatio) {
    let size = px;
    ctx.font = `${weight} ${size}px ${family}`;
    const w = measureTracked(ctx, text, Math.round(size * trackRatio));
    if (w > maxW && w > 0) {
      size = Math.max(10, Math.round(size * Math.max(0.4, maxW / w)));
      ctx.font = `${weight} ${size}px ${family}`;
    }
    return size;
  }

  // 패션 매거진형 표지 Canvas (DOM .cover-mag-* 와 동일 구성)
  function drawCoverMagazine(ctx, cw, ch, scale, tScale, trScale) {
    const c = state.coverMeta;
    const credits = getCoverCreditPairs();
    const lines = getCoverLines();
    const marginX = Math.round(cw * 0.06);
    const safeW = cw - marginX * 2;
    ctx.textBaseline = 'top';
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = Math.round(cw * 0.014);
    ctx.shadowOffsetY = Math.round(cw * 0.002);

    let y = Math.round(ch * 0.042);
    const metaBits = [(c.date || '').trim(), (c.location || '').trim()].filter(Boolean);
    if (metaBits.length) {
      const metaPx = Math.round(cw * 0.02);
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.font = `600 ${metaPx}px ${COVER_SANS_FONT}`;
      drawTracked(ctx, metaBits[0].toUpperCase(), marginX, y, Math.round(metaPx * 0.28), 'left');
      if (metaBits[1]) drawTracked(ctx, metaBits[1].toUpperCase(), cw - marginX, y, Math.round(metaPx * 0.28), 'right');
      y += Math.round(metaPx * 1.7);
    }
    const title = (c.title || '').trim().toUpperCase();
    if (title) {
      let titlePx = Math.round(cw * 0.115 * tScale);
      ctx.font = `700 ${titlePx}px ${COVER_SERIF_FONT}`;
      let titleLines = wrapTrackedText(ctx, title, safeW, Math.round(titlePx * 0.04 * trScale));
      const maxTW = Math.max(...titleLines.map((ln) => measureTracked(ctx, ln, Math.round(titlePx * 0.04 * trScale))), 0);
      if (maxTW > safeW) {
        titlePx = Math.max(12, Math.round(titlePx * Math.max(0.4, safeW / maxTW)));
        ctx.font = `700 ${titlePx}px ${COVER_SERIF_FONT}`;
        titleLines = wrapTrackedText(ctx, title, safeW, Math.round(titlePx * 0.04 * trScale));
      }
      ctx.fillStyle = '#ffffff';
      titleLines.forEach((ln) => {
        drawTracked(ctx, ln, cw / 2, y, Math.round(titlePx * 0.04 * trScale), 'center');
        y += Math.round(titlePx * 1.04);
      });
      y += Math.round(cw * 0.011);
    }
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = Math.max(1, Math.round(scale * 1.2));
    ctx.beginPath(); ctx.moveTo(marginX, y); ctx.lineTo(cw - marginX, y); ctx.stroke();
    y += Math.round(cw * 0.014);
    const subtitle = (c.subtitle || '').trim().toUpperCase();
    if (subtitle) {
      const subPx = fitCoverFont(ctx, subtitle, '500', Math.round(cw * 0.023), COVER_SANS_FONT, safeW, 0.34);
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      drawTracked(ctx, subtitle, cw / 2, y, Math.round(subPx * 0.34), 'center');
    }

    // 하단: 커버라인(좌측) + 크레딧 룰/행 — 아래에서 위로 쌓음
    const credPx = Math.round(cw * 0.0195);
    const credLineH = Math.round(credPx * 1.6);
    let credLines = [];
    if (credits.length) {
      ctx.font = `600 ${credPx}px ${COVER_SANS_FONT}`;
      const items = credits.map(([k, v]) => `${k}  ${v}`);
      let cur = '';
      items.forEach((it) => {
        const cand = cur ? `${cur}   ·   ${it}` : it;
        if (!cur || measureTracked(ctx, cand, Math.round(credPx * 0.08)) <= safeW) cur = cand;
        else { credLines.push(cur); cur = it; }
      });
      if (cur) credLines.push(cur);
    }
    const lineSpecs = lines.map((ln, i) => {
      const isFirst = i === 0;
      const px = fitCoverFont(ctx, ln.toUpperCase(), isFirst ? '700' : '800',
        Math.round(cw * (isFirst ? 0.056 : 0.041)), isFirst ? COVER_SERIF_FONT : COVER_SANS_FONT, safeW, 0.01);
      return { text: ln.toUpperCase(), px, first: isFirst, h: Math.round(px * 1.16) };
    });
    const linesH = lineSpecs.reduce((a, l) => a + l.h, 0) + Math.max(0, lineSpecs.length - 1) * Math.round(cw * 0.015);
    const credH = credLines.length ? Math.round(cw * 0.016) + credLines.length * credLineH : 0;
    let by = Math.round(ch * 0.958) - credH - (linesH ? linesH + Math.round(cw * 0.022) : 0);
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = Math.round(cw * 0.012);
    ctx.fillStyle = '#ffffff';
    lineSpecs.forEach((l) => {
      ctx.font = `${l.first ? '700' : '800'} ${l.px}px ${l.first ? COVER_SERIF_FONT : COVER_SANS_FONT}`;
      drawTracked(ctx, l.text, marginX, by, Math.round(l.px * 0.01), 'left');
      by += l.h + Math.round(cw * 0.015);
    });
    if (credLines.length) {
      by += Math.round(cw * 0.007);
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.beginPath(); ctx.moveTo(marginX, by); ctx.lineTo(cw - marginX, by); ctx.stroke();
      by += Math.round(cw * 0.016);
      ctx.fillStyle = '#ffffff';
      credLines.forEach((ln) => {
        const px = fitCoverFont(ctx, ln, '600', credPx, COVER_SANS_FONT, safeW, 0.08);
        drawTracked(ctx, ln, marginX, by, Math.round(px * 0.08), 'left');
        by += credLineH;
      });
    }
    ctx.shadowBlur = 0;
  }

  // 에디토리얼 미니멀형 표지 Canvas (DOM .cover-ed-* 와 동일 구성)
  function drawCoverEditorialMin(ctx, cw, ch, scale, tScale, trScale, pal) {
    const c = state.coverMeta;
    const credits = getCoverCreditPairs();
    const marginX = Math.round(cw * 0.07);
    ctx.textBaseline = 'top';

    const metaBits = [(c.date || '').trim(), (c.location || '').trim()].filter(Boolean);
    if (metaBits.length) {
      const metaPx = Math.round(cw * 0.02);
      ctx.fillStyle = pal.muted;
      ctx.font = `600 ${metaPx}px ${COVER_SANS_FONT}`;
      let mx = marginX;
      metaBits.forEach((bit) => {
        const t = bit.toUpperCase();
        drawTracked(ctx, t, mx, Math.round(ch * 0.05), Math.round(metaPx * 0.3), 'left');
        mx += measureTracked(ctx, t, Math.round(metaPx * 0.3)) + Math.round(cw * 0.03);
      });
    }

    const title = (c.title || '').trim().toUpperCase();
    if (title) {
      let titlePx = Math.round(cw * 0.125 * tScale);
      ctx.font = `700 ${titlePx}px ${COVER_SERIF_FONT}`;
      let titleLines = wrapTrackedText(ctx, title, cw * 0.88, Math.round(titlePx * 0.01 * trScale));
      const maxTW = Math.max(...titleLines.map((ln) => measureTracked(ctx, ln, Math.round(titlePx * 0.01 * trScale))), 0);
      if (maxTW > cw * 0.88) {
        titlePx = Math.max(12, Math.round(titlePx * Math.max(0.4, (cw * 0.88) / maxTW)));
        ctx.font = `700 ${titlePx}px ${COVER_SERIF_FONT}`;
        titleLines = wrapTrackedText(ctx, title, cw * 0.88, Math.round(titlePx * 0.01 * trScale));
      }
      const lineH = Math.round(titlePx * 1.06);
      let ty = Math.round(ch * 0.85) - titleLines.length * lineH;
      const titleColors = getEditorialTitleColors(pal.bg);
      ctx.save();
      ctx.fillStyle = titleColors.color;
      ctx.shadowColor = titleColors.halo;
      ctx.shadowBlur = Math.round(cw * 0.016);
      titleLines.forEach((ln) => {
        drawTracked(ctx, ln, Math.round(cw * 0.065), ty, Math.round(titlePx * 0.01 * trScale), 'left');
        ty += lineH;
      });
      ctx.restore();
    }

    const subtitle = (c.subtitle || '').trim().toUpperCase();
    if (subtitle) {
      const subPx = fitCoverFont(ctx, subtitle, '500', Math.round(cw * 0.024), COVER_SANS_FONT, cw * 0.8, 0.26);
      ctx.fillStyle = pal.muted;
      drawTracked(ctx, subtitle, marginX, Math.round(ch * 0.872), Math.round(subPx * 0.26), 'left');
    }

    if (credits.length) {
      const credPx = Math.round(cw * 0.02);
      ctx.font = `600 ${credPx}px ${COVER_SANS_FONT}`;
      const items = credits.map(([k, v]) => `${k}  ${v}`);
      const credLines = [];
      let cur = '';
      items.forEach((it) => {
        const cand = cur ? `${cur}   ·   ${it}` : it;
        if (!cur || measureTracked(ctx, cand, Math.round(credPx * 0.08)) <= cw * 0.86) cur = cand;
        else { credLines.push(cur); cur = it; }
      });
      if (cur) credLines.push(cur);
      const credLineH = Math.round(credPx * 1.6);
      let by = Math.round(ch * 0.958) - credLines.length * credLineH;
      ctx.strokeStyle = pal.line;
      ctx.lineWidth = Math.max(1, Math.round(scale * 1.2));
      ctx.beginPath(); ctx.moveTo(marginX, by - Math.round(cw * 0.016)); ctx.lineTo(marginX + cw * 0.86, by - Math.round(cw * 0.016)); ctx.stroke();
      ctx.fillStyle = pal.fg;
      credLines.forEach((ln) => {
        const px = fitCoverFont(ctx, ln, '600', credPx, COVER_SANS_FONT, cw * 0.86, 0.08);
        drawTracked(ctx, ln, marginX, by, Math.round(px * 0.08), 'left');
        by += credLineH;
      });
    }

    const model = (c.model || '').trim().toUpperCase();
    if (model) {
      const vPx = Math.round(cw * 0.021);
      ctx.save();
      ctx.translate(Math.round(cw * 0.962), Math.round(ch / 2));
      ctx.rotate(Math.PI / 2);
      ctx.fillStyle = pal.muted;
      ctx.font = `700 ${vPx}px ${COVER_SANS_FONT}`;
      drawTracked(ctx, model, 0, -Math.round(vPx / 2), Math.round(vPx * 0.42), 'center');
      ctx.restore();
    }
  }

  async function renderPageToCanvas(page, pageIdx, totalPages, dpi) {
    const spec = PAPER_SPECS[state.paperFormat];
    const [cw, ch] = dpi === 300 ? spec.dpi300 : spec.dpi150;
    const scale = cw / spec.w;

    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d');

    const pal =
      state.theme === 'black'
        ? { bg: '#131316', fg: '#f4f3ef', muted: '#a2a09a', line: 'rgba(244,243,239,0.2)', soft: '#1d1e24' }
        : state.theme === 'ivory'
        ? { bg: '#f6f3ee', fg: '#1c1a18', muted: '#6d665d', line: 'rgba(28,26,24,0.16)', soft: '#ece6dc' }
        : { bg: '#ffffff', fg: '#141416', muted: '#666870', line: 'rgba(20,20,22,0.15)', soft: '#f3f3f5' };

    const dispFont =
      state.fontStyle === 'editorial'
        ? '"Palatino Linotype", "Book Antiqua", Georgia, serif'
        : '"Segoe UI", "Malgun Gothic", sans-serif';
    const bodyFont = '"Segoe UI", "Malgun Gothic", sans-serif';
    const dispWeight = state.fontStyle === 'modern' ? '700' : state.fontStyle === 'minimal' ? '300' : '500';
    const tScale = state.titleSize / 100;
    const trScale = state.tracking / 100;

    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, cw, ch);

    const hasPat = Boolean(state.bgPattern && state.bgPattern !== 'none' && !(page.type === 'cover' && isFullBleedCover(page)));
    if (hasPat) {
      drawPagePatternOnCanvas(ctx, cw, ch, spec.w, spec.h, state.bgPattern, state.theme, state.patternOpacity);
    }

    if (page.type === 'cover') {
      const { photoRect } = computeCoverLayout(page, spec.w, spec.h, state.padding);
      const slot = page.slots[0];
      const img = await loadImageObj(slot.src);
      drawSlotOnCanvas(
        ctx, img, slot,
        photoRect.x * scale, photoRect.y * scale, photoRect.w * scale, photoRect.h * scale,
        hasPat && !isFullBleedCover(page) && slot.fitContain !== false ? null : pal.soft,
        isFullBleedCover(page) || page.coverStyle === 'editorial-min'
      );

      if (isFullBleedCover(page) && hasCoverMetaText()) {
        const isMag = page.coverStyle === 'magazine';
        const grad = ctx.createLinearGradient(0, 0, 0, ch);
        grad.addColorStop(0, isMag ? 'rgba(0,0,0,0.68)' : 'rgba(0,0,0,0.42)');
        grad.addColorStop(0.35, isMag ? 'rgba(0,0,0,0.14)' : 'rgba(0,0,0,0.02)');
        grad.addColorStop(0.65, isMag ? 'rgba(0,0,0,0.10)' : 'rgba(0,0,0,0.06)');
        grad.addColorStop(1, isMag ? 'rgba(0,0,0,0.84)' : 'rgba(0,0,0,0.7)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, cw, ch);
      }

      if (hasCoverMetaText() && page.coverStyle === 'magazine') {
        drawCoverMagazine(ctx, cw, ch, scale, tScale, trScale);
        return canvas;
      }
      if (hasCoverMetaText() && page.coverStyle === 'editorial-min') {
        drawCoverEditorialMin(ctx, cw, ch, scale, tScale, trScale, pal);
        return canvas;
      }

      if (hasCoverMetaText()) {
        const c = state.coverMeta;
        const credits = getCoverCreditPairs();
        const isLight = page.coverStyle === 'bleed';
        const isTop = page.coverStyle === 'split';
        const fgCol = isLight ? '#ffffff' : pal.fg;
        const mutCol = isLight ? 'rgba(255,255,255,0.84)' : pal.muted;
        const lnCol = isLight ? 'rgba(255,255,255,0.34)' : pal.line;

        // 좌우 8.2% 안전 여백 (클래식 이중 보더 안쪽으로 넉넉히 수납)
        const marginX = Math.round(cw * 0.082);
        const safeW = cw - marginX * 2;
        const align = isTop ? 'left' : 'center';
        const anchorX = isTop ? marginX : cw / 2;

        // 1) 타이틀 줄바꿈/자동 맞춤 계산
        let titlePx = Math.round(cw * 0.066 * tScale);
        let titleTrack = Math.round(titlePx * 0.13 * trScale);
        let titleLines = [];
        if (c.title && c.title.trim()) {
          const upperTitle = c.title.trim().toUpperCase();
          ctx.font = `${dispWeight} ${titlePx}px ${dispFont}`;
          titleLines = wrapTrackedText(ctx, upperTitle, safeW, titleTrack);
          // 단일 줄(단어)이 safeW를 넘으면 폰트 크기 미세 축소로 잘림 원천 차단
          let maxTW = Math.max(...titleLines.map((ln) => measureTracked(ctx, ln, titleTrack)), 0);
          if (maxTW > safeW) {
            const ratio = Math.max(0.55, safeW / maxTW);
            titlePx = Math.round(titlePx * ratio);
            titleTrack = Math.round(titleTrack * ratio);
            ctx.font = `${dispWeight} ${titlePx}px ${dispFont}`;
            titleLines = wrapTrackedText(ctx, upperTitle, safeW, titleTrack);
          }
        }

        // 2) 부제 줄바꿈 계산
        const subPx = Math.round(cw * 0.023);
        const subTrack = Math.round(subPx * 0.1);
        let subLines = [];
        if (c.subtitle && c.subtitle.trim()) {
          ctx.font = `400 ${subPx}px ${bodyFont}`;
          subLines = wrapTrackedText(ctx, c.subtitle.trim(), safeW, subTrack);
        }

        // 3) 크레딧 항목 단위 자동 줄바꿈 계산 (MODEL / PHOTO / LOCATION / CREDIT 절대 잘리지 않도록!)
        let credPx = Math.round(cw * 0.0195);
        let credTrack = Math.round(credPx * 0.055);
        const sep = '   ·   ';
        const credLines = [];
        if (credits.length) {
          ctx.font = `600 ${credPx}px ${bodyFont}`;
          const items = credits.map(([k, v]) => `${k}  ${v}`);
          let cur = '';
          items.forEach((it) => {
            const cand = cur ? `${cur}${sep}${it}` : it;
            if (!cur || measureTracked(ctx, cand, credTrack) <= safeW) {
              cur = cand;
            } else {
              credLines.push(cur);
              cur = it;
            }
          });
          if (cur) credLines.push(cur);
        }

        // 전체 텍스트 블록 높이 사전 계산 -> 하단 여백에 균형 배치
        const titleLineH = Math.round(titlePx * 1.15);
        const subLineH = Math.round(subPx * 1.45);
        const credLineH = Math.round(credPx * 1.65);
        let totalH = 0;
        if (titleLines.length) totalH += titleLines.length * titleLineH + Math.round(cw * 0.014);
        if (subLines.length) totalH += subLines.length * subLineH + Math.round(cw * 0.016);
        if (credLines.length) totalH += Math.round(cw * 0.022) + credLines.length * credLineH;

        let baseY;
        if (isTop) {
          baseY = Math.round(ch * 0.055);
        } else {
          // 사진 하단(약 77%)과 하단 보더(약 95%) 사이에 중앙 정렬, 아래쪽 보더 침범 방지
          const zoneTop = Math.round(ch * 0.775);
          const zoneBot = Math.round(ch * 0.948);
          baseY = Math.min(zoneBot - totalH, Math.max(zoneTop, Math.round((zoneTop + zoneBot - totalH) / 2)));
        }

        ctx.textBaseline = 'top';

        if (titleLines.length) {
          ctx.fillStyle = fgCol;
          ctx.font = `${dispWeight} ${titlePx}px ${dispFont}`;
          titleLines.forEach((ln) => {
            drawTracked(ctx, ln, anchorX, baseY, titleTrack, align);
            baseY += titleLineH;
          });
          baseY += Math.round(cw * 0.014);
        }
        if (subLines.length) {
          ctx.fillStyle = mutCol;
          ctx.font = `400 ${subPx}px ${bodyFont}`;
          subLines.forEach((ln) => {
            const w = measureTracked(ctx, ln, subTrack);
            if (w > safeW) {
              const r = Math.max(0.65, safeW / w);
              ctx.font = `400 ${Math.round(subPx * r)}px ${bodyFont}`;
              drawTracked(ctx, ln, anchorX, baseY, Math.round(subTrack * r), align);
              ctx.font = `400 ${subPx}px ${bodyFont}`;
            } else {
              drawTracked(ctx, ln, anchorX, baseY, subTrack, align);
            }
            baseY += subLineH;
          });
          baseY += Math.round(cw * 0.016);
        }
        if (credLines.length) {
          ctx.strokeStyle = lnCol;
          ctx.lineWidth = Math.max(1, Math.round(scale * 1.5));
          ctx.beginPath();
          ctx.moveTo(marginX, baseY);
          ctx.lineTo(cw - marginX, baseY);
          ctx.stroke();
          baseY += Math.round(cw * 0.02);

          ctx.fillStyle = fgCol;
          credLines.forEach((ln) => {
            ctx.font = `600 ${credPx}px ${bodyFont}`;
            const w = measureTracked(ctx, ln, credTrack);
            if (w > safeW) {
              // 단일 항목 자체가 매우 길 경우 자동 축소하여 잘림 100% 방지
              const r = Math.max(0.65, safeW / w);
              ctx.font = `600 ${Math.round(credPx * r)}px ${bodyFont}`;
              drawTracked(ctx, ln, anchorX, baseY, Math.round(credTrack * r), align);
            } else {
              drawTracked(ctx, ln, anchorX, baseY, credTrack, align);
            }
            baseY += credLineH;
          });
        }
      }
      return canvas;
    }

    if (page.type === 'backcover') {
      const m = Math.round(cw * 0.1);
      ctx.strokeStyle = pal.line;
      ctx.lineWidth = Math.max(1, Math.round(scale * 1.5));
      ctx.strokeRect(m, m, cw - m * 2, ch - m * 2);

      const c = state.coverMeta;
      const bs = state.backSpec;
      const titlePx = Math.round(cw * 0.058 * tScale);
      let cy = Math.round(ch * 0.34);
      ctx.fillStyle = pal.fg;
      ctx.font = `${dispWeight} ${titlePx}px ${dispFont}`;
      ctx.textBaseline = 'top';
      drawTracked(ctx, (c.model || c.title || 'PORTFOLIO').trim().toUpperCase(), cw / 2, cy, Math.round(titlePx * 0.15 * trScale), 'center');
      cy += Math.round(titlePx * 1.6);

      ctx.strokeStyle = pal.fg;
      ctx.lineWidth = Math.max(2, Math.round(scale * 2));
      ctx.beginPath();
      ctx.moveTo(cw * 0.42, cy);
      ctx.lineTo(cw * 0.58, cy);
      ctx.stroke();
      cy += Math.round(cw * 0.05);

      const statsArr = [];
      if (bs.height && bs.height.trim()) statsArr.push(`HEIGHT  ${bs.height.trim()}`);
      if (bs.bwh && bs.bwh.trim()) statsArr.push(`3-SIZE  ${bs.bwh.trim()}`);
      if (bs.shoes && bs.shoes.trim()) statsArr.push(`SHOES  ${bs.shoes.trim()}`);
      if (statsArr.length) {
        ctx.fillStyle = pal.fg;
        ctx.font = `600 ${Math.round(cw * 0.022)}px ${bodyFont}`;
        ctx.textAlign = 'center';
        ctx.fillText(statsArr.join('     ·     '), cw / 2, cy);
        cy += Math.round(cw * 0.065);
      }

      const lines = [
        ...getCoverCreditPairs().map(([k, v]) => `${k} · ${v}`),
        ...[bs.insta, bs.contact].map((x) => (x || '').trim()).filter(Boolean),
      ];
      ctx.fillStyle = pal.muted;
      ctx.font = `400 ${Math.round(cw * 0.021)}px ${bodyFont}`;
      ctx.textAlign = 'center';
      lines.forEach((ln) => {
        ctx.fillText(ln, cw / 2, cy);
        cy += Math.round(cw * 0.038);
      });
      return canvas;
    }

    // 내지 페이지
    const { rects, captionRect } = computeInnerPageLayout(page, spec.w, spec.h, state.padding, state.gap, state.showPageNum);
    const imgs = await Promise.all(page.slots.map((s) => loadImageObj(s.src)));
    rects.forEach((r, idx) => {
      const slot = page.slots[idx];
      const slotBg = hasPat && slot.fitContain !== false ? null : pal.soft;
      drawSlotOnCanvas(ctx, imgs[idx], slot, r.x * scale, r.y * scale, r.w * scale, r.h * scale, slotBg, false);
    });

    // 페이지별 자유 텍스트(캡션) Canvas 1:1 렌더링 (상단/하단 + 사진 위 자유 이동 오버레이 지원)
    if (captionRect && page.caption && page.caption.text && page.caption.text.trim()) {
      const cap = ensurePageCaption(page);
      const fScale = clamp(Number(cap.fontSize || 100), 60, 180) / 100;
      const fontPx = Math.round(cw * 0.023 * fScale);
      const lineH = Math.round(fontPx * 1.38);
      const align = cap.align || 'center';
      const trackPx = Math.round(fontPx * 0.05);
      const isOverlay = Boolean(captionRect.overlay);

      const capFont = CAPTION_FONTS[cap.font] || CAPTION_FONTS[DEFAULT_CAPTION_FONT];
      ctx.save();
      ctx.font = `${capFont.weight} ${fontPx}px ${capFont.family}`;
      ctx.textBaseline = 'middle';

      const maxWrapW = isOverlay ? cw * 0.82 : captionRect.w * scale * 0.98;
      const wrapped = [];
      cap.text.trim().split(/\r?\n/).forEach((para) => {
        if (!para) { wrapped.push(''); return; }
        let line = '';
        for (const ch of Array.from(para)) {
          const test = line + ch;
          if (line && ctx.measureText(test).width + trackPx * test.length > maxWrapW) {
            wrapped.push(line);
            line = ch;
          } else {
            line = test;
          }
        }
        if (line) wrapped.push(line);
      });

      const totalTextH = wrapped.length * lineH;

      if (isOverlay) {
        // 오버레이 텍스트 폭·중심 계산
        let maxLineW = 0;
        wrapped.forEach((ln) => {
          const chars = Array.from(ln);
          const w = chars.reduce((s, ch) => s + ctx.measureText(ch).width, 0) + trackPx * Math.max(0, chars.length - 1);
          if (w > maxLineW) maxLineW = w;
        });
        const padX = Math.round(cw * 0.024);
        const padY = Math.round(cw * 0.012);
        const pillW = maxLineW + padX * 2;
        const pillH = totalTextH + padY * 2;
        const cx = clamp((cw * cap.x) / 100, pillW / 2 + cw * 0.02, cw - pillW / 2 - cw * 0.02);
        const cy = clamp((ch * cap.y) / 100, pillH / 2 + ch * 0.02, ch - pillH / 2 - ch * 0.02);

        const colMode = cap.color || 'auto';
        const fgColor =
          colMode === 'white' ? '#ffffff'
            : colMode === 'dark' ? '#141416'
            : colMode === 'gold' ? '#f0d39a'
            : pal.fg;

        if (cap.bgPill) {
          const isLightPill = colMode === 'dark' || (colMode === 'auto' && state.theme !== 'black');
          ctx.fillStyle = isLightPill ? 'rgba(255, 255, 255, 0.80)' : 'rgba(14, 16, 21, 0.64)';
          const rx = cx - pillW / 2;
          const ry = cy - pillH / 2;
          const rad = Math.round(cw * 0.011);
          ctx.beginPath();
          ctx.moveTo(rx + rad, ry);
          ctx.lineTo(rx + pillW - rad, ry);
          ctx.quadraticCurveTo(rx + pillW, ry, rx + pillW, ry + rad);
          ctx.lineTo(rx + pillW, ry + pillH - rad);
          ctx.quadraticCurveTo(rx + pillW, ry + pillH, rx + pillW - rad, ry + pillH);
          ctx.lineTo(rx + rad, ry + pillH);
          ctx.quadraticCurveTo(rx, ry + pillH, rx, ry + pillH - rad);
          ctx.lineTo(rx, ry + rad);
          ctx.quadraticCurveTo(rx, ry, rx + rad, ry);
          ctx.closePath();
          ctx.fill();
        } else if (colMode === 'white' || colMode === 'gold') {
          ctx.shadowColor = 'rgba(0, 0, 0, 0.62)';
          ctx.shadowBlur = Math.round(cw * 0.012);
          ctx.shadowOffsetY = Math.round(cw * 0.0025);
        } else if (colMode === 'dark') {
          ctx.shadowColor = 'rgba(255, 255, 255, 0.55)';
          ctx.shadowBlur = Math.round(cw * 0.008);
        }

        ctx.fillStyle = fgColor;
        let startY = cy - totalTextH / 2 + lineH / 2;
        const anchorX = align === 'left' ? cx - maxLineW / 2 : align === 'right' ? cx + maxLineW / 2 : cx;
        wrapped.forEach((ln) => {
          drawTracked(ctx, ln, anchorX, startY, trackPx, align);
          startY += lineH;
        });
      } else {
        const boxX = captionRect.x * scale;
        const boxY = captionRect.y * scale;
        const boxW = captionRect.w * scale;
        const boxH = captionRect.h * scale;
        ctx.beginPath();
        ctx.rect(boxX, boxY, boxW, boxH);
        ctx.clip();
        ctx.fillStyle = pal.fg;
        let startY = boxY + (boxH - totalTextH) / 2 + lineH / 2;
        const anchorX = align === 'left' ? boxX : align === 'right' ? boxX + boxW : boxX + boxW / 2;
        wrapped.forEach((ln) => {
          drawTracked(ctx, ln, anchorX, startY, trackPx, align);
          startY += lineH;
        });
      }
      ctx.restore();
    }

    // 추가 텍스트 필드 Canvas 렌더링 (개별 폰트/크기/색상/위치)
    ensureTextFields(page).forEach((field) => {
      if (!field.text || !field.text.trim()) return;
      const fScale = clamp(Number(field.fontSize || 100), 60, 220) / 100;
      const fontPx = Math.round(cw * 0.023 * fScale);
      const lineH = Math.round(fontPx * 1.38);
      const trackPx = Math.round(fontPx * 0.05);
      const tfFont = CAPTION_FONTS[field.font] || CAPTION_FONTS[DEFAULT_CAPTION_FONT];
      ctx.save();
      ctx.font = `${tfFont.weight} ${fontPx}px ${tfFont.family}`;
      ctx.textBaseline = 'middle';
      const maxWrapW = cw * 0.82;
      const wrapped = [];
      field.text.trim().split(/\r?\n/).forEach((para) => {
        if (!para) { wrapped.push(''); return; }
        let line = '';
        for (const ch of Array.from(para)) {
          const test = line + ch;
          if (line && ctx.measureText(test).width + trackPx * test.length > maxWrapW) {
            wrapped.push(line);
            line = ch;
          } else {
            line = test;
          }
        }
        if (line) wrapped.push(line);
      });
      const totalTextH = wrapped.length * lineH;
      let maxLineW = 0;
      wrapped.forEach((ln) => {
        const chars = Array.from(ln);
        const w = chars.reduce((sum, ch) => sum + ctx.measureText(ch).width, 0) + trackPx * Math.max(0, chars.length - 1);
        if (w > maxLineW) maxLineW = w;
      });
      const padX = Math.round(cw * 0.024);
      const padY = Math.round(cw * 0.012);
      const pillW = maxLineW + padX * 2;
      const pillH = totalTextH + padY * 2;
      const cx = clamp((cw * field.x) / 100, pillW / 2 + cw * 0.02, cw - pillW / 2 - cw * 0.02);
      const cy = clamp((ch * field.y) / 100, pillH / 2 + ch * 0.02, ch - pillH / 2 - ch * 0.02);
      if (field.bgPill) {
        ctx.fillStyle = isLightColor(field.color) ? 'rgba(14, 16, 21, 0.62)' : 'rgba(255, 255, 255, 0.80)';
        const rx = cx - pillW / 2;
        const ry = cy - pillH / 2;
        const rad = Math.round(cw * 0.011);
        ctx.beginPath();
        ctx.moveTo(rx + rad, ry);
        ctx.lineTo(rx + pillW - rad, ry);
        ctx.quadraticCurveTo(rx + pillW, ry, rx + pillW, ry + rad);
        ctx.lineTo(rx + pillW, ry + pillH - rad);
        ctx.quadraticCurveTo(rx + pillW, ry + pillH, rx + pillW - rad, ry + pillH);
        ctx.lineTo(rx + rad, ry + pillH);
        ctx.quadraticCurveTo(rx, ry + pillH, rx, ry + pillH - rad);
        ctx.lineTo(rx, ry + rad);
        ctx.quadraticCurveTo(rx, ry, rx + rad, ry);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.shadowColor = isLightColor(field.color) ? 'rgba(0, 0, 0, 0.58)' : 'rgba(255, 255, 255, 0.55)';
        ctx.shadowBlur = Math.round(cw * 0.012);
        ctx.shadowOffsetY = Math.round(cw * 0.0025);
      }
      ctx.fillStyle = field.color;
      const align = field.align || 'center';
      const anchorX = align === 'left' ? cx - maxLineW / 2 : align === 'right' ? cx + maxLineW / 2 : cx;
      let startY = cy - totalTextH / 2 + lineH / 2;
      wrapped.forEach((ln) => {
        drawTracked(ctx, ln, anchorX, startY, trackPx, align);
        startY += lineH;
      });
      ctx.restore();
    });

    if (state.showPageNum) {
      ctx.fillStyle = pal.muted;
      ctx.font = `500 ${Math.round(cw * 0.019)}px ${bodyFont}`;
      ctx.textBaseline = 'bottom';
      const txt = `${String(pageIdx + 1).padStart(2, '0')} / ${String(totalPages).padStart(2, '0')}`;
      drawTracked(ctx, txt, cw / 2, Math.round(ch * 0.976), Math.round(cw * 0.004), 'center');
    }

    return canvas;
  }

  async function exportAlbumPdf() {
    const pages = getDisplayPages();
    const dpi = Number(document.getElementById('selectPdfDpi').value || 150);
    const spec = PAPER_SPECS[state.paperFormat];
    const safeTitle = (state.coverMeta.model || state.coverMeta.title || 'Portfolio_MiniAlbum')
      .replace(/[^a-zA-Z0-9가-힣_-]+/g, '_')
      .slice(0, 32);
    const filename = `${safeTitle}_${state.paperFormat.toUpperCase()}_${dpi}DPI.pdf`;

    try {
      showToast(`총 ${pages.length}페이지 PDF (${dpi} DPI)를 생성하고 있습니다...`);
      // 웹폰트(한글 3종 포함) 로딩 완료 후 Canvas에 그려야 글자가 기본 폰트로 깨지지 않음
      if (document.fonts) {
        const fontSamples = new Map(); // fontKey -> sample text (캡션 + 추가 텍스트 필드)
        pages.forEach((pg) => {
          if (pg.caption && pg.caption.text && pg.caption.text.trim()) {
            const key = CAPTION_FONTS[pg.caption.font] ? pg.caption.font : DEFAULT_CAPTION_FONT;
            if (!fontSamples.has(key)) fontSamples.set(key, pg.caption.text);
          }
          ensureTextFields(pg).forEach((field) => {
            if (field.text && field.text.trim() && !fontSamples.has(field.font)) {
              fontSamples.set(field.font, field.text);
            }
          });
        });
        const coverPage = pages.find((pg) => pg.type === 'cover');
        if (coverPage && (coverPage.coverStyle === 'magazine' || coverPage.coverStyle === 'editorial-min')) {
          const coverText = [state.coverMeta.title, state.coverMeta.subtitle, state.coverMeta.coverLines, state.coverMeta.model]
            .filter(Boolean).join(' ') || '표지';
          if (!fontSamples.has('maruburi')) fontSamples.set('maruburi', coverText);
          if (!fontSamples.has('pretendard')) fontSamples.set('pretendard', coverText);
        }
        await Promise.all(
          [...fontSamples.entries()].map(([key, sample]) => {
            const f = CAPTION_FONTS[key] || CAPTION_FONTS[DEFAULT_CAPTION_FONT];
            return document.fonts.load(`${f.weight} 32px ${f.family.split(',')[0]}`, sample).catch(() => {});
          })
        );
        await document.fonts.ready;
      }
      const canvases = [];
      for (let i = 0; i < pages.length; i++) {
        canvases.push(await renderPageToCanvas(pages[i], i, pages.length, dpi));
      }
      const pdfBlob = window.MiniAlbumPdfExporter.buildPdfFromCanvases(canvases, {
        widthPt: spec.ptW,
        heightPt: spec.ptH,
        jpegQuality: dpi === 300 ? 0.93 : 0.88,
      });
      const url = URL.createObjectURL(pdfBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      const mb = (pdfBlob.size / (1024 * 1024)).toFixed(2);
      showToast(`PDF 저장 완료: ${filename} (${pages.length}p · ${mb} MB)`);
    } catch (err) {
      console.error(err);
      showToast('PDF 생성 중 오류가 발생했습니다.');
    }
  }

  function triggerNativePrint() {
    const pages = getDisplayPages();
    const container = document.getElementById('printAllPages');
    container.innerHTML = '';
    pages.forEach((pg, idx) => {
      container.appendChild(buildPageElement(pg, idx, pages.length, false, false));
    });
    window.print();
  }

  // ==================== 이벤트 바인딩 ====================
  function bindEvents() {
    // 다중 사진 업로드 & 자동 페이지 구성
    document.getElementById('inputTopUpload').addEventListener('change', (e) => {
      handleUploadedFiles(e.target.files, true);
      e.target.value = '';
    });
    document.getElementById('inputPoolUpload').addEventListener('change', (e) => {
      handleUploadedFiles(e.target.files, false);
      e.target.value = '';
    });
    const dz = document.getElementById('poolDropzone');
    ['dragenter', 'dragover'].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add('dragover'); }));
    ['dragleave', 'drop'].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.remove('dragover'); }));
    dz.addEventListener('drop', (e) => { if (e.dataTransfer && e.dataTransfer.files) handleUploadedFiles(e.dataTransfer.files, false); });

    document.getElementById('btnAutoPaginate').addEventListener('click', () => {
      autoPaginateFromPool(userUploads.length ? userUploads : SAMPLE_POOL);
    });
    document.getElementById('chkRandomPlace').addEventListener('change', (e) => {
      state.randomPlace = e.target.checked;
      saveState();
      showToast(state.randomPlace
        ? '랜덤 배치 ON: 예시사진을 제외하고, 새로 추가된 사진만 무작위 순서로 섞어 배치합니다.'
        : '랜덤 배치 OFF: 자동 배치 시 사진 순서대로 배치합니다.');
    });
    document.getElementById('btnAutoFromPool').addEventListener('click', () => {
      if (userUploads.length) autoPaginateFromPool(userUploads);
    });
    document.getElementById('btnClearUploads').addEventListener('click', () => {
      userUploads.forEach((u) => { try { URL.revokeObjectURL(u.src); } catch {} });
      userUploads = [];
      state.pages = createDefaultPages(SAMPLE_POOL);
      state.activePageIdx = 0;
      state.activeSlotIdx = 0;
      saveState();
      renderAll();
      showToast('업로드를 비우고 무료 예시 10장으로 되돌렸습니다.');
    });

    // PDF 저장 & 프린터 인쇄
    document.getElementById('btnExportPdf').addEventListener('click', exportAlbumPdf);
    document.getElementById('btnPrintNative').addEventListener('click', triggerNativePrint);

    // 페이지 추가 / 이전 / 다음 / 뒷표지
    document.getElementById('btnAddPage').addEventListener('click', () => {
      const pool = getAllPoolPhotos();
      const idxA = (state.pages.length * 2) % pool.length;
      const idxB = (idxA + 1) % pool.length;
      state.pages.push({
        id: `pg_${++pageIdSeq}`,
        type: 'inner',
        axis: 'auto',
        align: 'center',
        slots: [makeSlotFromPhoto(pool[idxA], 50), makeSlotFromPhoto(pool[idxB], 50)],
      });
      state.activePageIdx = state.pages.length - 1;
      state.activeSlotIdx = 0;
      saveState();
      renderAll();
      showToast(`새 내지 페이지(P${state.pages.length})를 추가했습니다.`);
    });

    document.getElementById('btnPrevPage').addEventListener('click', () => {
      if (state.activePageIdx > 0) { state.activePageIdx--; state.activeSlotIdx = 0; renderAll(); }
    });
    document.getElementById('btnNextPage').addEventListener('click', () => {
      const max = getDisplayPages().length - 1;
      if (state.activePageIdx < max) { state.activePageIdx++; state.activeSlotIdx = 0; renderAll(); }
    });

    document.getElementById('chkBackCover').addEventListener('change', (e) => {
      state.includeBackCover = e.target.checked;
      saveState();
      renderAll();
    });

    // 보기 모드 & 판형
    document.querySelectorAll('.sw-btn').forEach((b) => b.addEventListener('click', () => {
      state.viewMode = b.dataset.view;
      renderStage();
    }));
    document.getElementById('selectPaperFormat').addEventListener('change', (e) => {
      state.paperFormat = e.target.value;
      saveState();
      renderStage();
    });

    // 우측 3탭 전환
    document.querySelectorAll('.panel-tab').forEach((t) => t.addEventListener('click', () => {
      document.querySelectorAll('.panel-tab').forEach((x) => x.classList.toggle('active', x === t));
      document.getElementById('tabLayout').classList.toggle('active', t.dataset.tab === 'layout');
      document.getElementById('tabPhoto').classList.toggle('active', t.dataset.tab === 'photo');
      document.getElementById('tabCover').classList.toggle('active', t.dataset.tab === 'cover');
    }));

    // 표지 스타일
    document.querySelectorAll('[data-cover-style]').forEach((b) => b.addEventListener('click', () => {
      const pg = state.pages[0];
      pg.coverStyle = b.dataset.coverStyle;
      saveState();
      renderAll();
    }));

    // 페이지당 사진 장수 (1~3장)
    document.querySelectorAll('[data-count]').forEach((b) => b.addEventListener('click', () => {
      const pg = state.pages[state.activePageIdx];
      if (!pg || pg.type !== 'inner') return;
      const target = Number(b.dataset.count);
      const pool = getAllPoolPhotos();
      while (pg.slots.length < target) {
        const nextPh = pool[(state.activePageIdx * 3 + pg.slots.length) % pool.length];
        pg.slots.push(makeSlotFromPhoto(nextPh, 50));
      }
      if (pg.slots.length > target) {
        pg.slots = pg.slots.slice(0, target);
      }
      // 1장으로 줄이면 갤러리 여백 기본값(88)으로
      if (target === 1) pg.slots[0].weight = 88;
      state.activeSlotIdx = 0;
      saveState();
      renderAll();
    }));

    // 축 & 정렬
    document.querySelectorAll('[data-layout3]').forEach((b) => b.addEventListener('click', () => {
      const pg = state.pages[state.activePageIdx];
      if (!pg || pg.type !== 'inner' || pg.slots.length !== 3) return;
      const mode = b.dataset.layout3;
      pg.layout3 = mode;
      if (mode === 'top1bot2') {
        pg.slots[0].fitContain = false;
        if (pg.slots[0].panY === 50) pg.slots[0].panY = 28;
        if (pg.slots[0].weight <= 55) pg.slots[0].weight = 68;
        pg.slots[1].fitContain = true;
        pg.slots[2].fitContain = true;
        if (pg.slots[1].weight > 60) pg.slots[1].weight = 50;
        if (pg.slots[2].weight > 60) pg.slots[2].weight = 50;
        state.activeSlotIdx = 0;
        showToast('상단 1장 확대본 + 하단 2장 레이아웃을 적용했습니다.');
      } else if (mode === 'top2bot1') {
        pg.slots[2].fitContain = false;
        if (pg.slots[2].panY === 50) pg.slots[2].panY = 28;
        if (pg.slots[2].weight <= 55) pg.slots[2].weight = 68;
        pg.slots[0].fitContain = true;
        pg.slots[1].fitContain = true;
        if (pg.slots[0].weight > 60) pg.slots[0].weight = 50;
        if (pg.slots[1].weight > 60) pg.slots[1].weight = 50;
        state.activeSlotIdx = 2;
        showToast('상단 2장 + 하단 1장 확대본 레이아웃을 적용했습니다.');
      } else if (mode === 'left1right2') {
        pg.slots.forEach((s) => { s.fitContain = true; if (s.panY === 28) s.panY = 50; });
        if (pg.slots[0].weight <= 55) pg.slots[0].weight = 64;
        if (pg.slots[1].weight > 60) pg.slots[1].weight = 50;
        if (pg.slots[2].weight > 60) pg.slots[2].weight = 50;
        state.activeSlotIdx = 0;
        showToast('좌 1장 + 우 상하 2장 레이아웃을 적용했습니다.');
      } else if (mode === 'left2right1') {
        pg.slots.forEach((s) => { s.fitContain = true; if (s.panY === 28) s.panY = 50; });
        if (pg.slots[2].weight <= 55) pg.slots[2].weight = 64;
        if (pg.slots[0].weight > 60) pg.slots[0].weight = 50;
        if (pg.slots[1].weight > 60) pg.slots[1].weight = 50;
        state.activeSlotIdx = 2;
        showToast('좌 상하 2장 + 우 1장 레이아웃을 적용했습니다.');
      } else {
        pg.slots.forEach((s) => { s.fitContain = true; s.panY = 50; });
        showToast('3장 자동 변형 레이아웃으로 되돌렸습니다.');
      }
      saveState();
      renderAll();
    }));

    document.querySelectorAll('[data-axis]').forEach((b) => b.addEventListener('click', () => {
      const pg = state.pages[state.activePageIdx];
      if (!pg || pg.type !== 'inner') return;
      pg.axis = b.dataset.axis;
      saveState();
      renderAll();
    }));
    document.querySelectorAll('[data-align]').forEach((b) => b.addEventListener('click', () => {
      const pg = state.pages[state.activePageIdx];
      if (!pg || pg.type !== 'inner') return;
      pg.align = b.dataset.align;
      if (pg.slots.length === 1) {
        pg.slots[0].panX = pg.align === 'left' ? 0 : pg.align === 'right' ? 100 : 50;
      }
      saveState();
      renderAll();
    }));
    document.querySelectorAll('[data-valign]').forEach((b) => b.addEventListener('click', () => {
      const pg = state.pages[state.activePageIdx];
      if (!pg || pg.type !== 'inner') return;
      pg.valign = b.dataset.valign;
      if (pg.slots.length === 1) {
        pg.slots[0].panY = pg.valign === 'top' ? 0 : pg.valign === 'bottom' ? 100 : 50;
      }
      saveState();
      renderAll();
    }));

    // 프레임 내 슬롯 원클릭 좌우·상하 얼라인 (fitContain 여백 및 1장 페이지 모두 연동)
    document.querySelectorAll('[data-slot-align-x]').forEach((b) => b.addEventListener('click', () => {
      const pg = getDisplayPages()[state.activePageIdx];
      const s = pg && pg.slots && pg.slots[state.activeSlotIdx];
      if (!s) return;
      const px = Number(b.dataset.slotAlignX);
      s.panX = px;
      if (pg.type === 'inner' && pg.slots.length === 1) {
        pg.align = px === 0 ? 'left' : px === 100 ? 'right' : 'center';
      }
      saveState();
      renderStage();
      syncInspector();
    }));
    document.querySelectorAll('[data-slot-align-y]').forEach((b) => b.addEventListener('click', () => {
      const pg = getDisplayPages()[state.activePageIdx];
      const s = pg && pg.slots && pg.slots[state.activeSlotIdx];
      if (!s) return;
      const py = Number(b.dataset.slotAlignY);
      s.panY = py;
      if (pg.type === 'inner' && pg.slots.length === 1) {
        pg.valign = py === 0 ? 'top' : py === 100 ? 'bottom' : 'center';
      }
      saveState();
      renderStage();
      syncInspector();
    }));

    // 균등 크기 복원
    document.getElementById('btnEqualWeights').addEventListener('click', () => {
      const pg = state.pages[state.activePageIdx];
      if (!pg || !pg.slots) return;
      const val = pg.slots.length === 1 ? 88 : 50;
      pg.slots.forEach((s) => { s.weight = val; });
      saveState();
      renderAll();
    });

    // 페이지별 자유 텍스트(캡션) & 폰트 크기/위치/정렬
    document.getElementById('inPageText').addEventListener('input', (e) => {
      const pg = state.pages[state.activePageIdx];
      if (!pg || pg.type !== 'inner') return;
      const cap = ensurePageCaption(pg);
      cap.text = e.target.value;
      saveState();
      renderPageRail(getDisplayPages());
      renderStage();
    });
    document.getElementById('rangePageFontSize').addEventListener('input', (e) => {
      const pg = state.pages[state.activePageIdx];
      if (!pg || pg.type !== 'inner') return;
      const cap = ensurePageCaption(pg);
      cap.fontSize = Number(e.target.value);
      document.getElementById('valPageFontSize').textContent = `${cap.fontSize}%`;
      saveState();
      renderStage();
    });
    document.querySelectorAll('[data-cap-pos]').forEach((b) => b.addEventListener('click', () => {
      const pg = state.pages[state.activePageIdx];
      if (!pg || pg.type !== 'inner') return;
      const cap = ensurePageCaption(pg);
      const nextPos = b.dataset.capPos;
      if (nextPos === 'overlay' && cap.pos !== 'overlay' && cap.color === 'auto') {
        cap.color = 'white'; // 사진 위 최초 전환 시 가독성 좋은 화이트 기본 적용
      }
      cap.pos = nextPos;
      saveState();
      syncInspector();
      renderStage();
    }));
    document.querySelectorAll('[data-cap-font]').forEach((b) => b.addEventListener('click', () => {
      const pg = state.pages[state.activePageIdx];
      if (!pg || pg.type !== 'inner') return;
      const cap = ensurePageCaption(pg);
      cap.font = CAPTION_FONTS[b.dataset.capFont] ? b.dataset.capFont : DEFAULT_CAPTION_FONT;
      saveState();
      syncInspector();
      renderStage();
    }));
    document.querySelectorAll('[data-cap-align]').forEach((b) => b.addEventListener('click', () => {
      const pg = state.pages[state.activePageIdx];
      if (!pg || pg.type !== 'inner') return;
      const cap = ensurePageCaption(pg);
      cap.align = b.dataset.capAlign;
      saveState();
      syncInspector();
      renderStage();
    }));
    document.getElementById('rangeCapX').addEventListener('input', (e) => {
      const pg = state.pages[state.activePageIdx];
      if (!pg || pg.type !== 'inner') return;
      const cap = ensurePageCaption(pg);
      cap.x = Number(e.target.value);
      document.getElementById('valCapX').textContent = `${cap.x}%`;
      saveState();
      renderStage();
    });
    document.getElementById('rangeCapY').addEventListener('input', (e) => {
      const pg = state.pages[state.activePageIdx];
      if (!pg || pg.type !== 'inner') return;
      const cap = ensurePageCaption(pg);
      cap.y = Number(e.target.value);
      document.getElementById('valCapY').textContent = `${cap.y}%`;
      saveState();
      renderStage();
    });
    document.querySelectorAll('[data-cap-color]').forEach((b) => b.addEventListener('click', () => {
      const pg = state.pages[state.activePageIdx];
      if (!pg || pg.type !== 'inner') return;
      const cap = ensurePageCaption(pg);
      cap.color = b.dataset.capColor;
      saveState();
      syncInspector();
      renderStage();
    }));
    document.getElementById('chkCapBgPill').addEventListener('change', (e) => {
      const pg = state.pages[state.activePageIdx];
      if (!pg || pg.type !== 'inner') return;
      const cap = ensurePageCaption(pg);
      cap.bgPill = e.target.checked;
      saveState();
      renderStage();
    });
    document.getElementById('btnClearPageText').addEventListener('click', () => {
      const pg = state.pages[state.activePageIdx];
      if (!pg || pg.type !== 'inner') return;
      const cap = ensurePageCaption(pg);
      cap.text = '';
      document.getElementById('inPageText').value = '';
      saveState();
      renderAll();
    });

    document.getElementById('btnAddTextField').addEventListener('click', () => {
      const pg = state.pages[state.activePageIdx];
      if (!pg || pg.type !== 'inner') return;
      const fields = ensureTextFields(pg);
      const field = createTextField(fields.length);
      fields.push(field);
      saveState();
      renderAll();
      const ta = document.querySelectorAll('#textFieldsWrap .tf-text');
      if (ta.length) ta[ta.length - 1].focus();
      showToast(`텍스트 필드 ${fields.length}을 추가했습니다.`);
    });

    // 페이지 이동/삭제 & 슬롯 순서 교체
    document.getElementById('btnMovePageUp').addEventListener('click', () => {
      const i = state.activePageIdx;
      if (i <= 1 || i >= state.pages.length) return;
      [state.pages[i - 1], state.pages[i]] = [state.pages[i], state.pages[i - 1]];
      state.activePageIdx = i - 1;
      saveState();
      renderAll();
    });
    document.getElementById('btnMovePageDown').addEventListener('click', () => {
      const i = state.activePageIdx;
      if (i <= 0 || i >= state.pages.length - 1) return;
      [state.pages[i + 1], state.pages[i]] = [state.pages[i], state.pages[i + 1]];
      state.activePageIdx = i + 1;
      saveState();
      renderAll();
    });
    document.getElementById('btnDeletePage').addEventListener('click', () => {
      deletePageAt(state.activePageIdx);
    });

    const swapSlot = (dir) => {
      const pg = state.pages[state.activePageIdx];
      if (!pg || pg.type !== 'inner' || pg.slots.length < 2) return;
      const a = state.activeSlotIdx;
      const b = a + dir;
      if (b < 0 || b >= pg.slots.length) return;
      [pg.slots[a], pg.slots[b]] = [pg.slots[b], pg.slots[a]];
      // 3장 확대본 레이아웃(top1bot2/top2bot1)에서 순서를 바꾸면 새 확대본 슬롯에 확대 크롭 자동 맞춤
      if (pg.slots.length === 3 && (pg.layout3 === 'top1bot2' || pg.layout3 === 'top2bot1')) {
        pg.slots.forEach((sl, idx) => {
          const hero = isSlotZoomHero(pg, idx);
          sl.fitContain = !hero;
          if (hero && sl.panY === 50) sl.panY = 28;
          if (!hero && sl.panY === 28) sl.panY = 50;
        });
      }
      state.activeSlotIdx = b;
      saveState();
      renderAll();
    };
    document.getElementById('btnSwapSlotPrev').addEventListener('click', () => swapSlot(-1));
    document.getElementById('btnSwapSlotNext').addEventListener('click', () => swapSlot(1));

    // 사진 미세조정 슬라이더
    const bindSlotRange = (id, vid, key) => {
      document.getElementById(id).addEventListener('input', (e) => {
        const pg = getDisplayPages()[state.activePageIdx];
        const s = pg && pg.slots && pg.slots[state.activeSlotIdx];
        if (!s) return;
        const val = Number(e.target.value);
        s[key] = val;
        document.getElementById(vid).textContent = `${val}%`;
        saveState();
        renderStage();
      });
    };
    bindSlotRange('rangeZoom', 'valZoom', 'zoom');
    bindSlotRange('rangePanX', 'valPanX', 'panX');
    bindSlotRange('rangePanY', 'valPanY', 'panY');
    bindSlotRange('rangeBright', 'valBright', 'brightness');
    bindSlotRange('rangeContrast', 'valContrast', 'contrast');

    document.getElementById('chkGrayscale').addEventListener('change', (e) => {
      const pg = getDisplayPages()[state.activePageIdx];
      const s = pg && pg.slots && pg.slots[state.activeSlotIdx];
      if (!s) return;
      s.grayscale = e.target.checked;
      saveState();
      renderStage();
    });
    document.getElementById('chkFitContain').addEventListener('change', (e) => {
      const pg = getDisplayPages()[state.activePageIdx];
      const s = pg && pg.slots && pg.slots[state.activeSlotIdx];
      if (!s) return;
      s.fitContain = e.target.checked;
      saveState();
      renderStage();
    });
    document.getElementById('btnResetSlot').addEventListener('click', () => {
      const pg = getDisplayPages()[state.activePageIdx];
      const s = pg && pg.slots && pg.slots[state.activeSlotIdx];
      if (!s) return;
      const hero = isSlotZoomHero(pg, state.activeSlotIdx);
      s.zoom = 100; s.panX = 50; s.panY = hero ? 28 : 50; s.brightness = 100; s.contrast = 100; s.grayscale = false; s.fitContain = !hero;
      saveState();
      renderStage();
      syncPhotoSlidersOnly();
      showToast('선택한 사진의 미세조정 값을 초기화했습니다.');
    });

    // 표지 메타(생략가능) 입력
    const bindCover = (id, key) => {
      document.getElementById(id).addEventListener('input', (e) => {
        state.coverMeta[key] = e.target.value;
        saveState();
        renderStage();
      });
    };
    bindCover('inCoverTitle', 'title');
    bindCover('inCoverSub', 'subtitle');
    bindCover('inCoverModel', 'model');
    bindCover('inCoverPhoto', 'photographer');
    bindCover('inCoverLoc', 'location');
    bindCover('inCoverDate', 'date');
    bindCover('inCoverLines', 'coverLines');

    // 뒷표지 스펙 입력
    const bindSpec = (id, key) => {
      document.getElementById(id).addEventListener('input', (e) => {
        state.backSpec[key] = e.target.value;
        saveState();
        renderStage();
      });
    };
    bindSpec('inSpecHeight', 'height');
    bindSpec('inSpecBwh', 'bwh');
    bindSpec('inSpecShoes', 'shoes');
    bindSpec('inSpecInsta', 'insta');
    bindSpec('inSpecContact', 'contact');

    // 전체 디자인 미세조정
    document.querySelectorAll('[data-theme]').forEach((b) => b.addEventListener('click', () => {
      state.theme = b.dataset.theme;
      saveState();
      syncInspector();
      renderStage();
    }));
    // 여백 배경 패턴 선택 (없음 / 모던 / 클래식 / 심플) & 강도 조절
    document.querySelectorAll('[data-pattern]').forEach((b) => b.addEventListener('click', () => {
      state.bgPattern = b.dataset.pattern;
      saveState();
      syncInspector();
      renderStage();
      showToast(`여백 패턴을 [${PATTERN_LABELS[state.bgPattern] || '없음'}](으)로 적용했습니다.`);
    }));
    document.getElementById('rangePatternOpacity').addEventListener('input', (e) => {
      state.patternOpacity = Number(e.target.value);
      document.getElementById('valPatternOpacity').textContent = `${state.patternOpacity}%`;
      saveState();
      renderStage();
    });
    document.getElementById('selectFontStyle').addEventListener('change', (e) => {
      state.fontStyle = e.target.value;
      saveState();
      renderStage();
    });
    const bindGlobalRange = (id, vid, key) => {
      document.getElementById(id).addEventListener('input', (e) => {
        const val = Number(e.target.value);
        state[key] = val;
        document.getElementById(vid).textContent = `${val}%`;
        saveState();
        renderStage();
      });
    };
    bindGlobalRange('rangeTitleSize', 'valTitleSize', 'titleSize');
    bindGlobalRange('rangeTracking', 'valTracking', 'tracking');
    bindGlobalRange('rangePadding', 'valPadding', 'padding');
    bindGlobalRange('rangeGap', 'valGap', 'gap');

    document.getElementById('chkPageNum').addEventListener('change', (e) => {
      state.showPageNum = e.target.checked;
      saveState();
      renderStage();
    });

    document.getElementById('btnResetAlbum').addEventListener('click', () => {
      userUploads.forEach((u) => { try { URL.revokeObjectURL(u.src); } catch {} });
      userUploads = [];
      state = createDefaultState();
      saveState();
      renderAll();
      showToast('앨범 전체를 기본 예시 상태로 초기화했습니다.');
    });
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
  }
  function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }
  function isLightColor(hex) {
    const m = /^#([0-9a-fA-F]{6})$/.exec(hex || '');
    if (!m) return true;
    const n = parseInt(m[1], 16);
    const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    return (0.299 * r + 0.587 * g + 0.114 * b) > 150;
  }
  function escapeHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  bindEvents();
  renderAll();
})();
