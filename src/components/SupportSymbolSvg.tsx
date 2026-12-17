import React from 'react';
import type { SupportElement } from '../types/floorplan';

interface SupportSymbolSvgProps {
  item: SupportElement;
  pxPerMeter: number;
  isSelected: boolean;
  isHovered?: boolean;
}

export const SupportSymbolSvg: React.FC<SupportSymbolSvgProps> = ({
  item,
  pxPerMeter,
  isSelected,
  isHovered = false,
}) => {
  const cx = item.x * pxPerMeter;
  const cy = item.y * pxPerMeter;
  const w = Math.max(8, item.width * pxPerMeter);
  const h = Math.max(6, item.height * pxPerMeter);
  const hw = w / 2;
  const hh = h / 2;
  const strokeMain = isSelected ? '#2563EB' : isHovered ? '#1D4ED8' : '#0F172A';

  return (
    <g transform={`translate(${cx}, ${cy}) rotate(${item.rotation || 0})`}>
      {/* Generous invisible hit area for easy selection */}
      <rect
        x={-hw - 4}
        y={-hh - 4}
        width={w + 8}
        height={h + 8}
        fill="transparent"
      />

      {(isSelected || isHovered) && (
        <rect
          x={-hw - 3}
          y={-hh - 3}
          width={w + 6}
          height={h + 6}
          fill={isSelected ? 'rgba(37,99,235,0.08)' : 'rgba(37,99,235,0.04)'}
          stroke={isSelected ? '#2563EB' : '#60A5FA'}
          strokeWidth={1.2}
          strokeDasharray="3 2"
          rx={2}
        />
      )}

      {item.type === 'door' && (
        <g>
          {/* Door leaf */}
          <line
            x1={-hw}
            y1={hh}
            x2={-hw}
            y2={-hh}
            stroke={strokeMain}
            strokeWidth={2.4}
            strokeLinecap="round"
          />
          {/* Door threshold */}
          <line
            x1={-hw}
            y1={hh}
            x2={hw}
            y2={hh}
            stroke="#94A3B8"
            strokeWidth={1.2}
            strokeDasharray="2 2"
          />
          {/* Quarter-circle swing arc */}
          <path
            d={`M ${-hw} ${-hh} A ${w} ${h} 0 0 1 ${hw} ${hh}`}
            fill="rgba(255,255,255,0.65)"
            stroke={strokeMain}
            strokeWidth={1.3}
            strokeDasharray="3 2"
          />
        </g>
      )}

      {item.type === 'window' && (
        <g>
          <rect
            x={-hw}
            y={-hh}
            width={w}
            height={h}
            fill="#E0F2FE"
            stroke={strokeMain}
            strokeWidth={1.5}
          />
          <line
            x1={-hw}
            y1={0}
            x2={hw}
            y2={0}
            stroke="#0284C7"
            strokeWidth={1.4}
          />
        </g>
      )}

      {item.type === 'stairs' && (
        <g>
          <rect
            x={-hw}
            y={-hh}
            width={w}
            height={h}
            fill="#F8FAFC"
            stroke={strokeMain}
            strokeWidth={1.5}
          />
          {Array.from({ length: 7 }).map((_, idx) => {
            const ty = -hh + ((idx + 1) * h) / 8;
            return (
              <line
                key={idx}
                x1={-hw}
                y1={ty}
                x2={hw}
                y2={ty}
                stroke="#64748B"
                strokeWidth={1.1}
              />
            );
          })}
          {/* Direction arrow */}
          <path
            d={`M 0 ${hh - 4} L 0 ${-hh + 5} M -4 ${-hh + 10} L 0 ${-hh + 4} L 4 ${-hh + 10}`}
            fill="none"
            stroke={strokeMain}
            strokeWidth={1.4}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      )}

      {item.type === 'lift' && (
        <g>
          <rect
            x={-hw}
            y={-hh}
            width={w}
            height={h}
            fill="#F1F5F9"
            stroke={strokeMain}
            strokeWidth={1.6}
          />
          <line x1={-hw} y1={-hh} x2={hw} y2={hh} stroke="#64748B" strokeWidth={1.1} />
          <line x1={hw} y1={-hh} x2={-hw} y2={hh} stroke="#64748B" strokeWidth={1.1} />
          <rect x={-hw * 0.4} y={hh - 2} width={w * 0.4} height={2.5} fill={strokeMain} />
        </g>
      )}

      {item.type === 'rack' && (
        <g>
          <rect
            x={-hw}
            y={-hh}
            width={w}
            height={h}
            rx={2}
            fill="#1E293B"
            stroke={isSelected ? '#2563EB' : '#0F172A'}
            strokeWidth={1.5}
          />
          <line
            x1={-hw * 0.65}
            y1={-hh * 0.35}
            x2={hw * 0.65}
            y2={-hh * 0.35}
            stroke="#94A3B8"
            strokeWidth={1.4}
          />
          <line
            x1={-hw * 0.65}
            y1={0}
            x2={hw * 0.65}
            y2={0}
            stroke="#94A3B8"
            strokeWidth={1.4}
          />
          <line
            x1={-hw * 0.65}
            y1={hh * 0.35}
            x2={hw * 0.65}
            y2={hh * 0.35}
            stroke="#38BDF8"
            strokeWidth={1.4}
          />
        </g>
      )}

      {item.type === 'cctv' && (
        <g>
          <circle
            cx={0}
            cy={0}
            r={Math.min(hw, hh) * 0.72}
            fill="#FEF3C7"
            stroke="#D97706"
            strokeWidth={1.6}
          />
          {/* FOV cone */}
          <path
            d={`M 0 0 L ${hw * 1.15} ${-hh * 0.55} L ${hw * 1.15} ${hh * 0.55} Z`}
            fill="rgba(217,119,6,0.22)"
            stroke="#D97706"
            strokeWidth={1}
          />
          <circle cx={0} cy={0} r={2.5} fill="#0F172A" />
        </g>
      )}

      {item.type === 'power' && (
        <g>
          <rect
            x={-hw * 0.75}
            y={-hh * 0.75}
            width={w * 0.75}
            height={h * 0.75}
            rx={2}
            fill="#FEF2F2"
            stroke="#DC2626"
            strokeWidth={1.5}
          />
          <path
            d={`M 1 ${-hh * 0.45} L -3 1 L 0.5 1 L -1 ${hh * 0.45} L 3 -1 L -0.5 -1 Z`}
            fill="#DC2626"
          />
        </g>
      )}

      {item.type === 'desk' && (
        <g>
          <rect
            x={-hw}
            y={-hh}
            width={w}
            height={h}
            rx={3}
            fill="#FEFCE8"
            stroke="#CA8A04"
            strokeWidth={1.5}
          />
          <rect
            x={-hw * 0.75}
            y={-hh * 0.55}
            width={w * 0.75}
            height={h * 0.35}
            fill="#FEF08A"
            stroke="#CA8A04"
            strokeWidth={0.9}
          />
        </g>
      )}

      {item.label && item.label.trim() && (
        <text
          x={0}
          y={hh + 10}
          textAnchor="middle"
          fontSize={9.5}
          fontFamily="DM Sans, Arial, sans-serif"
          fontWeight={500}
          fill={isSelected ? '#2563EB' : '#475569'}
          style={{ pointerEvents: 'none' }}
        >
          {item.label}
        </text>
      )}
    </g>
  );
};
