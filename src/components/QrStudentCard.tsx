import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

interface QrStudentCardProps {
  studentName: string;
  cardNumber: number;
  className: string;
  qrToken: string;
  compact?: boolean;
  rotationDeg?: number; // 0 = A top, 270 = B top, 180 = C top, 90 = D top
}

export function QrStudentCard({
  studentName,
  cardNumber,
  className,
  qrToken,
  compact = false,
  rotationDeg = 0,
}: QrStudentCardProps) {
  const [svgMarkup, setSvgMarkup] = useState<string>('');

  useEffect(() => {
    let cancelled = false;
    QRCode.toString(qrToken, {
      type: 'svg',
      errorCorrectionLevel: 'M',
      margin: 2,
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    })
      .then((svg) => {
        if (!cancelled) setSvgMarkup(svg);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [qrToken]);

  return (
    <div
      className={`qr-card-print relative bg-white border-2 border-slate-800 rounded-2xl flex flex-col items-center justify-between select-none transition-transform duration-300 ${
        compact ? 'p-3 w-[230px] h-[250px]' : 'p-5 w-[320px] h-[350px]'
      }`}
      style={{ transform: `rotate(${rotationDeg}deg)` }}
    >
      {/* Top header info (A side) */}
      <div className="w-full flex items-center justify-between text-xs font-semibold text-slate-500">
        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-800 font-bold">
          Thẻ #{cardNumber}
        </span>
        <span className="truncate max-w-[140px]">{className}</span>
      </div>

      {/* Main 4-direction QR zone */}
      <div className="relative flex items-center justify-center my-auto">
        {/* TOP = A */}
        <div
          className={`absolute -top-6 left-1/2 -translate-x-1/2 flex flex-col items-center leading-none ${
            compact ? 'text-sm -top-5' : 'text-lg -top-7'
          }`}
        >
          <span className="font-black text-indigo-700 tracking-wider">▲ A</span>
        </div>

        {/* RIGHT = B (rotated +90deg so turning card CCW 90deg makes B upright at top) */}
        <div
          className={`absolute top-1/2 -translate-y-1/2 flex items-center leading-none ${
            compact ? '-right-6 text-sm' : '-right-8 text-lg'
          }`}
          style={{ transform: 'rotate(90deg)' }}
        >
          <span className="font-black text-emerald-700 tracking-wider">▲ B</span>
        </div>

        {/* BOTTOM = C (rotated 180deg) */}
        <div
          className={`absolute left-1/2 -translate-x-1/2 flex items-center leading-none ${
            compact ? '-bottom-5 text-sm' : '-bottom-7 text-lg'
          }`}
          style={{ transform: 'rotate(180deg)' }}
        >
          <span className="font-black text-amber-600 tracking-wider">▲ C</span>
        </div>

        {/* LEFT = D (rotated -90deg so turning card CW 90deg makes D upright at top) */}
        <div
          className={`absolute top-1/2 -translate-y-1/2 flex items-center leading-none ${
            compact ? '-left-6 text-sm' : '-left-8 text-lg'
          }`}
          style={{ transform: 'rotate(-90deg)' }}
        >
          <span className="font-black text-rose-600 tracking-wider">▲ D</span>
        </div>

        {/* QR SVG */}
        <div
          className={`bg-white rounded-lg border border-slate-200 overflow-hidden ${
            compact ? 'w-[126px] h-[126px]' : 'w-[180px] h-[180px]'
          }`}
          dangerouslySetInnerHTML={{ __html: svgMarkup }}
        />
      </div>

      {/* Bottom student name & token */}
      <div className="w-full text-center border-t border-slate-200 pt-1.5">
        <div className={`font-bold text-slate-900 truncate ${compact ? 'text-sm' : 'text-base'}`}>
          {studentName}
        </div>
        <div className="text-[10px] font-mono text-slate-400">
          Xoay chữ đáp án lên trên • {qrToken}
        </div>
      </div>
    </div>
  );
}
