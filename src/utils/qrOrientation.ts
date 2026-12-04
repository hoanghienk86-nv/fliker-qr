import jsQR from 'jsqr';
import type { AnswerOption } from '../types';

export interface QrPoint {
  x: number;
  y: number;
}

export interface DetectedQrCard {
  token: string;
  option: AnswerOption;
  angleDeg: number;
  corners: [QrPoint, QrPoint, QrPoint, QrPoint]; // TL, TR, BR, BL in image coordinates
  center: QrPoint;
}

/**
 * Determine which option (A, B, C, D) is held at the TOP of the card.
 * Card layout in canonical 0-deg orientation:
 * - Top edge (TL -> TR): A
 * - Right edge (TR -> BR): B (rotated +90deg on paper so turning card CCW 90deg puts B upright at top)
 * - Bottom edge (BR -> BL): C (rotated 180deg on paper)
 * - Left edge (BL -> TL): D (rotated -90deg on paper so turning card CW 90deg puts D upright at top)
 */
export function detectOptionFromCorners(location: {
  topLeftCorner: QrPoint;
  topRightCorner: QrPoint;
  bottomRightCorner: QrPoint;
  bottomLeftCorner: QrPoint;
}): { option: AnswerOption; angleDeg: number; center: QrPoint } {
  const { topLeftCorner: tl, topRightCorner: tr, bottomRightCorner: br, bottomLeftCorner: bl } =
    location;

  const cx = (tl.x + tr.x + br.x + bl.x) / 4;
  const cy = (tl.y + tr.y + br.y + bl.y) / 4;

  const edges: Array<{ option: AnswerOption; mid: QrPoint }> = [
    { option: 'A', mid: { x: (tl.x + tr.x) / 2, y: (tl.y + tr.y) / 2 } },
    { option: 'B', mid: { x: (tr.x + br.x) / 2, y: (tr.y + br.y) / 2 } },
    { option: 'C', mid: { x: (br.x + bl.x) / 2, y: (br.y + bl.y) / 2 } },
    { option: 'D', mid: { x: (bl.x + tl.x) / 2, y: (bl.y + tl.y) / 2 } },
  ];

  // Pick edge whose normalized vector from center has the smallest Y (points most strongly UP = (0, -1))
  let bestOption: AnswerOption = 'A';
  let bestUpScore = -Infinity;

  for (const edge of edges) {
    const dx = edge.mid.x - cx;
    const dy = edge.mid.y - cy;
    const len = Math.hypot(dx, dy) || 1;
    const upScore = -dy / len; // +1 when pointing straight up in image coords
    if (upScore > bestUpScore) {
      bestUpScore = upScore;
      bestOption = edge.option;
    }
  }

  const angleRad = Math.atan2(tr.y - tl.y, tr.x - tl.x);
  const angleDeg = (angleRad * 180) / Math.PI;

  return {
    option: bestOption,
    angleDeg,
    center: { x: cx, y: cy },
  };
}

/**
 * Scan multiple QR codes from an ImageData buffer by masking out each found QR polygon
 * and re-running jsQR up to maxCards times.
 */
export function scanMultipleQrCards(
  sourceCanvas: HTMLCanvasElement,
  maxCards = 10
): DetectedQrCard[] {
  const ctx = sourceCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return [];

  const width = sourceCanvas.width;
  const height = sourceCanvas.height;
  if (width === 0 || height === 0) return [];

  const results: DetectedQrCard[] = [];
  const seenTokens = new Set<string>();

  for (let pass = 0; pass < maxCards; pass++) {
    const imageData = ctx.getImageData(0, 0, width, height);
    const code = jsQR(imageData.data, width, height, {
      inversionAttempts: 'dontInvert',
    });

    if (!code || !code.data) break;

    const { topLeftCorner: tl, topRightCorner: tr, bottomRightCorner: br, bottomLeftCorner: bl } =
      code.location;

    if (!seenTokens.has(code.data)) {
      seenTokens.add(code.data);
      const { option, angleDeg, center } = detectOptionFromCorners(code.location);
      results.push({
        token: code.data,
        option,
        angleDeg,
        corners: [tl, tr, br, bl],
        center,
      });
    }

    // Mask out the detected QR polygon (slightly padded) with solid white so next pass finds other cards
    const cx = (tl.x + tr.x + br.x + bl.x) / 4;
    const cy = (tl.y + tr.y + br.y + bl.y) / 4;
    const pad = 1.15;
    const expand = (p: QrPoint) => ({
      x: cx + (p.x - cx) * pad,
      y: cy + (p.y - cy) * pad,
    });
    const p1 = expand(tl);
    const p2 = expand(tr);
    const p3 = expand(br);
    const p4 = expand(bl);

    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.lineTo(p3.x, p3.y);
    ctx.lineTo(p4.x, p4.y);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  return results;
}
