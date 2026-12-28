import React, { useEffect, useRef, useState } from 'react';
import {
  Circle,
  Download,
  Eraser,
  Highlighter,
  Minus,
  PenTool,
  Square,
  Trash2,
  Type,
  Undo2,
} from 'lucide-react';

export interface WhiteboardItem {
  id: string;
  type: 'stroke' | 'rect' | 'circle' | 'line' | 'text';
  color: string;
  size: number;
  points?: Array<{ x: number; y: number }>;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  text?: string;
  highlighter?: boolean;
}

type Tool = 'pen' | 'highlighter' | 'eraser' | 'rect' | 'circle' | 'line' | 'text';

const COLORS = ['#0F172A', '#1E3A8A', '#0F766E', '#B91C1C', '#D97706', '#6D28D9'];

interface WhiteboardCanvasProps {
  items: WhiteboardItem[];
  canEdit: boolean;
  isHost: boolean;
  onAddItem: (item: WhiteboardItem) => void;
  onUndo: () => void;
  onClear: () => void;
}

export const WhiteboardCanvas: React.FC<WhiteboardCanvasProps> = ({
  items,
  canEdit,
  isHost,
  onAddItem,
  onUndo,
  onClear,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [tool, setTool] = useState<Tool>('pen');
  const [color, setColor] = useState('#1E3A8A');
  const [brushSize, setBrushSize] = useState(3);
  const [draftItem, setDraftItem] = useState<WhiteboardItem | null>(null);
  const [textDraft, setTextDraft] = useState('');
  const [textPos, setTextPos] = useState<{ x: number; y: number } | null>(null);

  const redraw = (list: WhiteboardItem[], preview: WhiteboardItem | null) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle academic grid
    ctx.strokeStyle = '#F1F5F9';
    ctx.lineWidth = 1;
    for (let x = 32; x < canvas.width; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvas.height);
      ctx.stroke();
    }
    for (let y = 32; y < canvas.height; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(canvas.width, y);
      ctx.stroke();
    }

    const drawOne = (item: WhiteboardItem) => {
      ctx.save();
      ctx.strokeStyle = item.color;
      ctx.fillStyle = item.color;
      ctx.lineWidth = item.size;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.globalAlpha = item.highlighter ? 0.35 : 1;

      if (item.type === 'stroke' && item.points && item.points.length > 0) {
        ctx.beginPath();
        ctx.moveTo(item.points[0].x, item.points[0].y);
        for (let i = 1; i < item.points.length; i++) {
          ctx.lineTo(item.points[i].x, item.points[i].y);
        }
        ctx.stroke();
      } else if (item.type === 'rect' && item.x1 !== undefined && item.y1 !== undefined && item.x2 !== undefined && item.y2 !== undefined) {
        ctx.strokeRect(item.x1, item.y1, item.x2 - item.x1, item.y2 - item.y1);
      } else if (item.type === 'circle' && item.x1 !== undefined && item.y1 !== undefined && item.x2 !== undefined && item.y2 !== undefined) {
        const rx = Math.abs(item.x2 - item.x1) / 2;
        const ry = Math.abs(item.y2 - item.y1) / 2;
        const cx = (item.x1 + item.x2) / 2;
        const cy = (item.y1 + item.y2) / 2;
        ctx.beginPath();
        ctx.ellipse(cx, cy, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2);
        ctx.stroke();
      } else if (item.type === 'line' && item.x1 !== undefined && item.y1 !== undefined && item.x2 !== undefined && item.y2 !== undefined) {
        ctx.beginPath();
        ctx.moveTo(item.x1, item.y1);
        ctx.lineTo(item.x2, item.y2);
        ctx.stroke();
      } else if (item.type === 'text' && item.x1 !== undefined && item.y1 !== undefined && item.text) {
        ctx.font = `${Math.max(14, item.size * 5)}px "DM Sans", sans-serif`;
        ctx.fillText(item.text, item.x1, item.y1);
      }
      ctx.restore();
    };

    for (const item of list) drawOne(item);
    if (preview) drawOne(preview);
  };

  useEffect(() => {
    redraw(items, draftItem);
  }, [items, draftItem]);

  const getPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!canEdit) return;
    const pt = getPoint(e);
    if (tool === 'text') {
      setTextPos(pt);
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    const id = `wb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    if (tool === 'pen' || tool === 'highlighter' || tool === 'eraser') {
      setDraftItem({
        id,
        type: 'stroke',
        color: tool === 'eraser' ? '#FFFFFF' : color,
        size: tool === 'eraser' ? brushSize * 5 : tool === 'highlighter' ? brushSize * 4 : brushSize,
        highlighter: tool === 'highlighter',
        points: [pt],
      });
    } else {
      setDraftItem({
        id,
        type: tool,
        color,
        size: brushSize,
        x1: pt.x,
        y1: pt.y,
        x2: pt.x,
        y2: pt.y,
      });
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!draftItem) return;
    const pt = getPoint(e);
    if (draftItem.type === 'stroke') {
      setDraftItem({ ...draftItem, points: [...(draftItem.points ?? []), pt] });
    } else {
      setDraftItem({ ...draftItem, x2: pt.x, y2: pt.y });
    }
  };

  const handlePointerUp = () => {
    if (!draftItem) return;
    onAddItem(draftItem);
    setDraftItem(null);
  };

  const handlePlaceText = () => {
    if (!textPos || !textDraft.trim()) {
      setTextPos(null);
      setTextDraft('');
      return;
    }
    onAddItem({
      id: `wb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type: 'text',
      color,
      size: brushSize,
      x1: textPos.x,
      y1: textPos.y,
      text: textDraft.trim().slice(0, 120),
    });
    setTextPos(null);
    setTextDraft('');
  };

  const handleExport = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = `lectiva-whiteboard-${Date.now()}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  return (
    <div className="flex h-full flex-col rounded-xl border border-slate-200 bg-white overflow-hidden">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2">
        {canEdit ? (
          <div className="flex flex-wrap items-center gap-1">
            {[
              { id: 'pen' as const, label: 'Draw', icon: PenTool },
              { id: 'highlighter' as const, label: 'Highlight', icon: Highlighter },
              { id: 'eraser' as const, label: 'Erase', icon: Eraser },
              { id: 'line' as const, label: 'Line', icon: Minus },
              { id: 'rect' as const, label: 'Rectangle', icon: Square },
              { id: 'circle' as const, label: 'Circle', icon: Circle },
              { id: 'text' as const, label: 'Text', icon: Type },
            ].map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTool(t.id)}
                  aria-label={t.label}
                  title={t.label}
                  className={`inline-flex h-8 w-8 items-center justify-center rounded-md transition-colors ${
                    tool === t.id
                      ? 'bg-academic-blue text-white'
                      : 'text-slate-600 hover:bg-slate-200/70'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </button>
              );
            })}

            <span className="mx-1.5 h-5 w-px bg-slate-300" aria-hidden="true" />

            <div className="flex items-center gap-1">
              {COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  aria-label={`Color ${c}`}
                  className={`h-5 w-5 rounded-full border-2 transition-transform ${
                    color === c ? 'border-slate-900 scale-110' : 'border-white'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>

            <span className="mx-1.5 h-5 w-px bg-slate-300" aria-hidden="true" />

            <select
              aria-label="Brush size"
              value={brushSize}
              onChange={(e) => setBrushSize(Number(e.target.value))}
              className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-mono text-slate-700"
            >
              <option value={2}>2px</option>
              <option value={3}>3px</option>
              <option value={5}>5px</option>
              <option value={8}>8px</option>
            </select>
          </div>
        ) : (
          <p className="text-xs font-medium text-slate-600">
            View-only whiteboard — ask the teacher for editing permission to draw.
          </p>
        )}

        <div className="flex items-center gap-1.5">
          {canEdit && (
            <button
              type="button"
              onClick={onUndo}
              aria-label="Undo last stroke"
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              <Undo2 className="h-3.5 w-3.5" />
              Undo
            </button>
          )}
          {isHost && (
            <button
              type="button"
              onClick={onClear}
              aria-label="Clear whiteboard"
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear
            </button>
          )}
          <button
            type="button"
            onClick={handleExport}
            aria-label="Download whiteboard snapshot"
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            <Download className="h-3.5 w-3.5" />
            Snapshot
          </button>
        </div>
      </div>

      {/* Text input popover */}
      {textPos && (
        <div className="flex items-center gap-2 border-b border-slate-200 bg-blue-50 px-3 py-2">
          <input
            type="text"
            value={textDraft}
            onChange={(e) => setTextDraft(e.target.value)}
            placeholder="Enter label to place on whiteboard..."
            autoFocus
            className="flex-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs"
            onKeyDown={(e) => {
              if (e.key === 'Enter') handlePlaceText();
            }}
          />
          <button
            type="button"
            onClick={handlePlaceText}
            className="rounded-md bg-academic-blue px-3 py-1 text-xs font-medium text-white"
          >
            Place
          </button>
          <button
            type="button"
            onClick={() => {
              setTextPos(null);
              setTextDraft('');
            }}
            className="text-xs text-slate-600"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Canvas Surface */}
      <div className="relative flex-1 min-h-[340px] bg-white">
        <canvas
          ref={canvasRef}
          width={1280}
          height={720}
          data-testid="lectiva-whiteboard"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className={`h-full w-full touch-none object-contain ${canEdit ? 'cursor-crosshair' : 'cursor-default'}`}
        />
      </div>
    </div>
  );
};
