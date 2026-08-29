/**
 * Resilify AI — CodeDiffViewer Component (Phase 3)
 * Custom side-by-side developer diff viewer with line numbers and line highlights.
 */
import React from 'react';

export default function CodeDiffViewer({ original = '', proposed = '', filename = 'index.js' }) {
  // Split content by lines
  const originalLines = original.split('\n');
  const proposedLines = proposed.split('\n');

  // Match lengths of both sides so lines align side-by-side
  const maxLines = Math.max(originalLines.length, proposedLines.length);
  const alignedOriginal = [...originalLines];
  const alignedProposed = [...proposedLines];

  while (alignedOriginal.length < maxLines) alignedOriginal.push('');
  while (alignedProposed.length < maxLines) alignedProposed.push('');

  return (
    <div className="border border-slate-800 rounded-lg overflow-hidden bg-[#050b18] w-full text-left font-mono">
      {/* Header Bar */}
      <div className="bg-[#0c1224] px-4 py-2 border-b border-slate-800 flex items-center justify-between text-xs text-slate-400">
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-blue-500/80"></span>
          <span className="font-semibold tracking-wide text-slate-300">{filename}</span>
        </div>
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1"><span className="w-2 h-2 bg-red-950 border border-red-700/50 rounded-sm"></span> deleted</span>
          <span className="flex items-center gap-1"><span className="w-2 h-2 bg-green-950 border border-green-700/50 rounded-sm"></span> added</span>
        </div>
      </div>

      {/* Side by Side Content */}
      <div className="grid md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-800 overflow-x-auto">
        
        {/* Left Side: Original Broken Code */}
        <div className="overflow-x-auto min-w-0">
          <div className="bg-[#090f20]/60 px-3 py-1.5 border-b border-slate-800 text-[10px] uppercase font-bold text-red-400/90 tracking-wider">
            Original Code (Broken)
          </div>
          <div className="py-2 overflow-y-auto max-h-[400px]">
            {alignedOriginal.map((line, index) => {
              const isEmpty = line.trim() === '';
              const isDiff = !isEmpty && proposedLines[index] !== line;
              const bgClass = isDiff ? 'bg-red-950/45 text-red-300 border-l-2 border-red-500' : 'text-slate-400 hover:bg-slate-900/40';

              return (
                <div key={`orig-${index}`} className={`flex items-start px-2 py-0.5 leading-relaxed text-xs ${bgClass}`}>
                  <span className="w-8 text-right pr-3 select-none text-slate-600 text-[10px] font-semibold">{index + 1}</span>
                  <pre className="flex-1 whitespace-pre truncate font-mono">{line || ' '}</pre>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Side: Proposed Fixed Code */}
        <div className="overflow-x-auto min-w-0">
          <div className="bg-[#090f20]/60 px-3 py-1.5 border-b border-slate-800 text-[10px] uppercase font-bold text-green-400/90 tracking-wider">
            Proposed Fix (Patched)
          </div>
          <div className="py-2 overflow-y-auto max-h-[400px]">
            {alignedProposed.map((line, index) => {
              const isEmpty = line.trim() === '';
              const isDiff = !isEmpty && originalLines[index] !== line;
              const bgClass = isDiff ? 'bg-green-955/25 text-green-300 border-l-2 border-green-500' : 'text-slate-400 hover:bg-slate-900/40';

              return (
                <div key={`prop-${index}`} className={`flex items-start px-2 py-0.5 leading-relaxed text-xs ${bgClass}`}>
                  <span className="w-8 text-right pr-3 select-none text-slate-600 text-[10px] font-semibold">{index + 1}</span>
                  <pre className="flex-1 whitespace-pre truncate font-mono">{line || ' '}</pre>
                </div>
              );
            })}
          </div>
        </div>

      </div>
    </div>
  );
}
