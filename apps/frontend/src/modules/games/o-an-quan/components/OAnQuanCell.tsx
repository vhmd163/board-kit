'use client';

import { motion } from 'framer-motion';
import type { OAnQuanCell as OAnQuanCellModel } from '@board-kit/game-o-an-quan';

interface OAnQuanCellProps {
  cell: OAnQuanCellModel;
  selected: boolean;
  disabled: boolean;
  onClick: () => void;
  cellRef?: (node: HTMLButtonElement | null) => void;
  stoneCount?: number;
  freshStoneCount?: number;
  showQuanCore?: boolean;
  isLifting?: boolean;
  isCapturedQuan?: boolean;
  isCapturedDan?: boolean;
  isImpactedEmpty?: boolean;
  className?: string;
}

const DAN_STONE_SRC = '/assets/o-an-quan/stone-dan.svg';
const QUAN_STONE_SRC = '/assets/o-an-quan/stone-quan.svg';
const DAN_STONE_FRESH_SRC = '/assets/o-an-quan/stone-dan-fresh.svg';
const QUAN_STONE_FRESH_SRC = '/assets/o-an-quan/stone-quan-fresh.svg';
const QUAN_CORE_SRC = '/assets/o-an-quan/stone-quan-core.svg';

export function OAnQuanCell({
  cell,
  selected,
  disabled,
  onClick,
  cellRef,
  stoneCount,
  freshStoneCount,
  showQuanCore,
  isLifting,
  isCapturedQuan,
  isCapturedDan,
  isImpactedEmpty,
  className
}: OAnQuanCellProps) {
  const isQuanCell = cell.kind === 'quan';
  const stoneSrc = isQuanCell ? QUAN_STONE_SRC : DAN_STONE_SRC;
  const freshStoneSrc = isQuanCell ? QUAN_STONE_FRESH_SRC : DAN_STONE_FRESH_SRC;
  const previewLimit = isQuanCell ? 6 : 10;
  const visibleStoneCount = stoneCount ?? cell.stones;
  const visibleFreshStones = Math.max(0, freshStoneCount ?? 0);
  const previewCount = Math.min(visibleStoneCount, previewLimit);
  const freshPreviewCount = Math.min(visibleFreshStones, previewCount);
  const normalPreviewCount = Math.max(0, previewCount - freshPreviewCount);
  const shouldShowQuanCore = isQuanCell && (showQuanCore ?? false);

  return (
    <motion.button
      ref={cellRef}
      layout
      whileTap={{ scale: disabled ? 1 : 0.98 }}
      animate={{
        y: isLifting ? -2 : 0,
        scale: selected ? 1.04 : isCapturedQuan ? 1.03 : isCapturedDan ? 1.024 : isImpactedEmpty ? 1.018 : isLifting ? 1.015 : 1,
        borderColor: selected ? '#0891b2' : isCapturedQuan ? '#dc2626' : isCapturedDan ? '#ea580c' : isImpactedEmpty ? '#0ea5e9' : isLifting ? '#0284c7' : '#cbd5e1',
        boxShadow: selected
          ? '0 8px 20px rgba(8, 145, 178, 0.2)'
          : isCapturedQuan
            ? '0 10px 22px rgba(220, 38, 38, 0.28)'
          : isCapturedDan
            ? '0 9px 20px rgba(234, 88, 12, 0.24)'
          : isImpactedEmpty
            ? '0 9px 20px rgba(14, 165, 233, 0.22)'
          : isLifting
            ? '0 10px 20px rgba(2, 132, 199, 0.24)'
            : '0 1px 2px rgba(15, 23, 42, 0.12)'
      }}
      transition={{ duration: 0.2 }}
      disabled={disabled}
      onClick={onClick}
      className={`flex w-full flex-col items-center justify-between overflow-hidden rounded-xl border p-1.5 text-center ${
        isQuanCell ? 'h-full min-h-[256px] md:min-h-[280px]' : 'h-[124px] md:h-[136px]'
      } md:p-2 ${
        disabled ? 'cursor-not-allowed' : 'cursor-pointer'
      } ${isQuanCell ? 'bg-amber-50' : 'bg-white'} ${className ?? ''}`}
      type="button"
    >
      <span className="text-[11px] uppercase tracking-[0.15em] text-ink/60 md:text-xs">{isQuanCell ? 'quan' : 'dân'}</span>

      {shouldShowQuanCore && (
        <motion.img
          src={QUAN_CORE_SRC}
          alt=""
          aria-hidden
          initial={{ opacity: 0.7, scale: 0.9 }}
          animate={{ opacity: 1, scale: selected ? 1.04 : 1 }}
          transition={{ duration: 0.2 }}
          className="mt-1 h-9 w-9 drop-shadow-[0_4px_6px_rgba(161,98,7,0.35)] md:h-11 md:w-11"
        />
      )}

      <div className="mt-1 grid h-9 w-full grid-cols-5 place-items-start gap-1 md:h-10">
        {Array.from({ length: normalPreviewCount }, (_, stoneIndex) => (
          <motion.img
            key={`${cell.index}-n-${stoneIndex}`}
            src={stoneSrc}
            alt=""
            aria-hidden
            initial={{ opacity: 0, scale: 0.8, y: 2 }}
            animate={{ opacity: 1, scale: 1, y: 0, rotate: (stoneIndex % 4) * 8 - 12 }}
            transition={{ duration: 0.2, delay: stoneIndex * 0.015 }}
            className={isQuanCell ? 'h-3.5 w-3.5 md:h-4 md:w-4' : 'h-3 w-3 md:h-3.5 md:w-3.5'}
          />
        ))}
        {Array.from({ length: freshPreviewCount }, (_, stoneIndex) => (
          <motion.img
            key={`${cell.index}-f-${stoneIndex}`}
            src={freshStoneSrc}
            alt=""
            aria-hidden
            initial={{ opacity: 0, scale: 0.75, y: -3 }}
            animate={{ opacity: 1, scale: 1, y: 0, rotate: (stoneIndex % 3) * 9 - 8 }}
            transition={{ duration: 0.2, delay: stoneIndex * 0.015 }}
            className={`drop-shadow-[0_2px_4px_rgba(14,116,144,0.45)] ${
              isQuanCell ? 'h-3.5 w-3.5 md:h-4 md:w-4' : 'h-3 w-3 md:h-3.5 md:w-3.5'
            }`}
          />
        ))}
      </div>

      <motion.span
        key={visibleStoneCount}
        initial={{ y: -4, opacity: 0.2 }}
        animate={{ y: 0, opacity: 1 }}
        className={`mt-1 rounded-full px-2 py-0.5 text-sm font-bold leading-none md:text-base ${
          isQuanCell ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-ink'
        }`}
      >
        {visibleStoneCount}
      </motion.span>

      <span className="mt-1 text-[10px] text-ink/50 md:text-[11px]">Ô {cell.index + 1}</span>
    </motion.button>
  );
}
