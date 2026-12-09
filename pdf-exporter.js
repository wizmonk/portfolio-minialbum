/* ============================================================
   Pure JavaScript Multi-Page PDF 1.4 Generator (Zero Dependencies)
   - HTML5 Canvas 배열을 JPEG(/DCTDecode) 스트림으로 변환해
     완전 오프라인에서 표준 다중 페이지 PDF 바이너리를 직접 생성
   ============================================================ */

(function (global) {
  'use strict';

  function base64ToUint8(b64) {
    const bin = atob(b64);
    const len = bin.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  }

  function strToUint8(str) {
    const len = str.length;
    const out = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      out[i] = str.charCodeAt(i) & 0xff;
    }
    return out;
  }

  function concatChunks(chunks) {
    let total = 0;
    for (let i = 0; i < chunks.length; i++) total += chunks[i].length;
    const merged = new Uint8Array(total);
    let offset = 0;
    for (let i = 0; i < chunks.length; i++) {
      merged.set(chunks[i], offset);
      offset += chunks[i].length;
    }
    return merged;
  }

  /**
   * @param {HTMLCanvasElement[]} canvases - 페이지 순서별 Canvas 배열
   * @param {{ widthPt: number, heightPt: number, jpegQuality?: number }} options
   * @returns {Blob} application/pdf Blob
   */
  function buildPdfFromCanvases(canvases, options) {
    const widthPt = Number(options.widthPt || 419.53);   // A5 기본 (148mm)
    const heightPt = Number(options.heightPt || 595.28); // A5 기본 (210mm)
    const quality = Number(options.jpegQuality || 0.92);
    const pageCount = canvases.length;

    // PDF 객체 번호 설계:
    // 1: Catalog
    // 2: Pages
    // 페이지 i (0..N-1):
    //   Page obj    = 3 + i * 3
    //   Content obj = 4 + i * 3
    //   Image obj   = 5 + i * 3
    const chunks = [];
    const offsets = [0]; // obj 0 (free)
    let curLen = 0;

    function pushBytes(u8) {
      chunks.push(u8);
      curLen += u8.length;
    }
    function pushStr(s) {
      pushBytes(strToUint8(s));
    }

    // PDF 헤더 (바이너리 코멘트 포함)
    pushStr('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');

    // Obj 1: Catalog
    offsets.push(curLen);
    pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

    // Obj 2: Pages
    const kids = [];
    for (let i = 0; i < pageCount; i++) {
      kids.push(`${3 + i * 3} 0 R`);
    }
    offsets.push(curLen);
    pushStr(`2 0 obj\n<< /Type /Pages /Kids [ ${kids.join(' ')} ] /Count ${pageCount} >>\nendobj\n`);

    const wStr = widthPt.toFixed(2);
    const hStr = heightPt.toFixed(2);

    // 각 페이지 생성
    for (let i = 0; i < pageCount; i++) {
      const canvas = canvases[i];
      const pageObj = 3 + i * 3;
      const contentObj = 4 + i * 3;
      const imgObj = 5 + i * 3;
      const imgName = `/Im${i + 1}`;

      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      const b64 = dataUrl.split(',')[1];
      const jpgBytes = base64ToUint8(b64);

      // Page 객체
      offsets.push(curLen);
      pushStr(
        `${pageObj} 0 obj\n` +
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${wStr} ${hStr}] ` +
        `/Resources << /XObject << ${imgName} ${imgObj} 0 R >> >> ` +
        `/Contents ${contentObj} 0 R >>\nendobj\n`
      );

      // Content 스트림 (페이지 전체에 이미지 배치)
      const contentStream = `q\n${wStr} 0 0 ${hStr} 0 0 cm\n${imgName} Do\nQ\n`;
      offsets.push(curLen);
      pushStr(
        `${contentObj} 0 obj\n<< /Length ${contentStream.length} >>\nstream\n` +
        contentStream +
        `endstream\nendobj\n`
      );

      // Image XObject (/DCTDecode)
      offsets.push(curLen);
      pushStr(
        `${imgObj} 0 obj\n` +
        `<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpgBytes.length} >>\nstream\n`
      );
      pushBytes(jpgBytes);
      pushStr('\nendstream\nendobj\n');
    }

    // XRef 테이블
    const xrefStart = curLen;
    const totalObjs = offsets.length;
    pushStr(`xref\n0 ${totalObjs}\n`);
    pushStr('0000000000 65535 f \n');
    for (let i = 1; i < totalObjs; i++) {
      pushStr(String(offsets[i]).padStart(10, '0') + ' 00000 n \n');
    }

    // Trailer
    pushStr(
      `trailer\n<< /Size ${totalObjs} /Root 1 0 R >>\n` +
      `startxref\n${xrefStart}\n%%EOF\n`
    );

    const finalBytes = concatChunks(chunks);
    return new Blob([finalBytes], { type: 'application/pdf' });
  }

  global.MiniAlbumPdfExporter = {
    buildPdfFromCanvases,
  };
})(window);
