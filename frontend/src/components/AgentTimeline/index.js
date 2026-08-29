/**
 * Resilify AI — Agent Timeline Component (Phase 2)
 * Displays the 4-stage pipeline execution state in real-time.
 */
import React from 'react';

const STEP_LABELS = {
  LLM_CHECK: 'Local LLM Health Check',
  PARSER: 'Log Parser Agent (Stage 1)',
  RCA: 'Root Cause Analysis Agent (Stage 2)',
  PATCH: 'Patch Synthesis Agent (Stage 3)',
  PERSISTENCE: 'Persistence & Logging Agent (Stage 4)',
};

const STEP_DESCRIPTIONS = {
  LLM_CHECK: 'Verifying if local Ollama/LM Studio is online...',
  PARSER: 'Extracting error type and defining severity levels...',
  RCA: 'Analyzing stack trace frames to identify logic failure...',
  PATCH: 'Generating code-level diff patch with qwen2.5-coder...',
  PERSISTENCE: 'Saving incident report to MongoDB Atlas...',
};

export default function AgentTimeline({ steps = {} }) {
  const stepKeys = ['LLM_CHECK', 'PARSER', 'RCA', 'PATCH', 'PERSISTENCE'];

  const getStepStatus = (key) => {
    return steps[key]?.status || 'pending'; // 'pending' | 'active' | 'done' | 'error'
  };

  const getStatusIcon = (status) => {
    switch (status) {
      case 'active':
        return (
          <span className="relative flex h-3 w-3">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-3 w-3 bg-blue-500"></span>
          </span>
        );
      case 'done':
        return <span className="text-green-400">✓</span>;
      case 'error':
        return <span className="text-red-400">✗</span>;
      case 'pending':
      default:
        return <span className="w-1.5 h-1.5 rounded-full bg-slate-600"></span>;
    }
  };

  const getStatusClass = (status) => {
    switch (status) {
      case 'active':
        return 'border-blue-500/50 bg-blue-950/30 text-blue-300';
      case 'done':
        return 'border-green-500/50 bg-green-950/20 text-green-400';
      case 'error':
        return 'border-red-500/50 bg-red-950/20 text-red-400';
      case 'pending':
      default:
        return 'border-slate-800 bg-slate-900/20 text-slate-500';
    }
  };

  return (
    <div className="glass-card p-5 border-blue-500/10">
      <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-800">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">⚡ Agent Pipeline Execution</h3>
        {Object.values(steps).some(s => s.status === 'active') && (
          <span className="text-[10px] bg-blue-900/40 text-blue-300 border border-blue-800/40 px-2 py-0.5 rounded animate-pulse">
            Processing...
          </span>
        )}
      </div>
      <div className="space-y-4">
        {stepKeys.map((key, index) => {
          const status = getStepStatus(key);
          const detail = steps[key];
          
          return (
            <div 
              key={key} 
              className={`border rounded-lg p-3.5 transition-all duration-300 ${getStatusClass(status)}`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold border border-current">
                    {index + 1}
                  </div>
                  <span className="text-xs font-semibold">{STEP_LABELS[key]}</span>
                </div>
                <div className="flex items-center justify-center w-5 h-5">
                  {getStatusIcon(status)}
                </div>
              </div>
              <p className="text-[11px] text-slate-400 mt-1.5 leading-relaxed">
                {status === 'active' && detail.message ? detail.message : STEP_DESCRIPTIONS[key]}
              </p>
              
              {/* Conditional outputs for each agent step */}
              {status === 'done' && key === 'LLM_CHECK' && (
                <div className="mt-2 text-[10px] text-slate-500">
                  Status: <span className={detail.online ? 'text-green-400' : 'text-amber-400'}>
                    {detail.online ? 'Ollama Online' : 'Offline (Rule-based Fallback Active)'}
                  </span>
                </div>
              )}
              {status === 'done' && key === 'PARSER' && detail.parsedData && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <span className="text-[9px] bg-slate-800 text-slate-300 px-2 py-0.5 rounded border border-slate-700">
                    Type: {detail.parsedData.errorType}
                  </span>
                  <span className="text-[9px] bg-slate-800 text-slate-300 px-2 py-0.5 rounded border border-slate-700">
                    Severity: {detail.parsedData.severity}
                  </span>
                </div>
              )}
              {status === 'done' && key === 'RCA' && detail.rcaResult && (
                <div className="mt-2 text-[10px] text-slate-500 bg-slate-950/40 p-2 rounded border border-slate-800/40">
                  <div className="text-slate-400 font-medium">Confidence: {detail.rcaResult.confidenceScore}%</div>
                  <div className="text-slate-500 italic mt-0.5 truncate">{detail.rcaResult.rootCause}</div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
