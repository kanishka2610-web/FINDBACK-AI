import { useState } from 'react';
import {
  Bot,
  CheckCircle2,
  Clock,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { StatusBadge } from '@/components/common/StatusBadge';
import type { AgenticWorkflowState, WorkflowStage } from '@/types/workflow';

const WORKFLOW_STAGES: Array<{
  stage: WorkflowStage;
  label: string;
  agent: string;
}> = [
  { stage: 'REPORT_ANALYSIS', label: '1. Report Analysis', agent: 'Report Analysis Agent' },
  { stage: 'MATCH_DISCOVERY', label: '2. Match Discovery', agent: 'Match Discovery Agent' },
  { stage: 'MATCH_NOTIFICATION', label: '3. Match Notification', agent: 'Notification Agent' },
  { stage: 'OWNERSHIP_VERIFICATION', label: '4. Verification', agent: 'Verification Assistant' },
  { stage: 'RECOVERY_COORDINATION', label: '5. Recovery Case', agent: 'Recovery Agent' },
  { stage: 'CASE_CLOSURE', label: '6. Case Closure', agent: 'Audit & Closure' },
];

interface WorkflowProgressPanelProps {
  workflow: AgenticWorkflowState;
  canApprove?: boolean;
  onApprove?: (workflowId: string) => Promise<void>;
  onReject?: (workflowId: string, reason: string) => Promise<void>;
  onConfirmRecovery?: (workflowId: string) => Promise<void>;
}

export function WorkflowProgressPanel({
  workflow,
  canApprove = false,
  onApprove,
  onReject,
  onConfirmRecovery,
}: WorkflowProgressPanelProps) {
  const [busy, setBusy] = useState(false);

  const handleAction = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      aria-label={`Agentic recovery workflow ${workflow.id}`}
      className="surface-card space-y-5 rounded-2xl p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-violet-700 dark:text-violet-300">
            <Bot className="h-4 w-4" aria-hidden="true" />
            <span className="font-mono-tabular">Workflow #{workflow.id}</span>
          </div>
          <h3 className="mt-1 text-lg font-bold text-slate-900 dark:text-white">
            {workflow.item_title}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Current stage: <span className="font-semibold">{workflow.current_stage}</span> &bull; Status:{' '}
            <span className="font-semibold">{workflow.status.replace(/_/g, ' ')}</span>
          </p>
        </div>

        <StatusBadge
          status={
            workflow.status === 'closed_recovered'
              ? 'recovered'
              : workflow.status === 'rejected'
                ? 'rejected'
                : workflow.status === 'recovery_active'
                  ? 'approved'
                  : 'verification_pending'
          }
          label={workflow.status.replace(/_/g, ' ')}
        />
      </div>

      {/* 6-Stage Progress Stepper */}
      <ol className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
        {WORKFLOW_STAGES.map((item) => {
          const isCompleted = workflow.completed_stages.includes(item.stage);
          const isCurrent = workflow.current_stage === item.stage && workflow.status !== 'closed_recovered';
          return (
            <li
              key={item.stage}
              className={`rounded-xl border p-3 text-xs transition-colors ${
                isCompleted
                  ? 'border-emerald-300 bg-emerald-50/80 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
                  : isCurrent
                    ? 'border-blue-400 bg-blue-50/80 text-blue-900 ring-1 ring-blue-400/40 dark:border-blue-700 dark:bg-blue-950/50 dark:text-blue-200'
                    : 'border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-semibold">{item.label}</span>
                {isCompleted ? (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                ) : isCurrent ? (
                  <Clock className="h-3.5 w-3.5 shrink-0 text-blue-600" aria-hidden="true" />
                ) : null}
              </div>
              <p className="mt-1 text-[11px] opacity-80">{item.agent}</p>
            </li>
          );
        })}
      </ol>

      {/* Advisory Summary & Mandatory Human Approval Gate */}
      {workflow.advisory_summary && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          <div className="flex items-center gap-2 font-semibold">
            <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Verification Advisory Score:{' '}
              <span className="font-mono-tabular">
                {workflow.advisory_score !== null ? `${workflow.advisory_score}/100` : 'Pending'}
              </span>{' '}
              (Human Approval Required)
            </span>
          </div>
          <p className="mt-1">{workflow.advisory_summary}</p>
        </div>
      )}

      {workflow.status === 'awaiting_human_approval' && canApprove && onApprove && onReject && (
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleAction(() => onApprove(workflow.id))}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            Approve Ownership &amp; Open Recovery
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void handleAction(() =>
                onReject(workflow.id, 'Verification responses did not satisfy ownership review.')
              )
            }
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-4 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300"
          >
            <XCircle className="h-4 w-4" aria-hidden="true" />
            Reject Verification
          </button>
        </div>
      )}

      {workflow.status === 'recovery_active' && onConfirmRecovery && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-900 dark:bg-emerald-950/40">
          <div className="text-xs text-emerald-900 dark:text-emerald-200">
            <p className="font-semibold">Recovery Case Active</p>
            <p>
              Contact consent unlocked:{' '}
              {workflow.recovery_case?.contact_unlocked ? 'Yes' : 'Awaiting mutual consent'}
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleAction(() => onConfirmRecovery(workflow.id))}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            Confirm Item Recovered
          </button>
        </div>
      )}

      {/* Immutable Audit Trail Preview */}
      {workflow.events.length > 0 && (
        <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
          <p className="mb-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
            Agent Execution &amp; Audit Log
          </p>
          <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400">
            {workflow.events.map((ev, idx) => (
              <li key={idx} className="flex flex-wrap items-baseline justify-between gap-2">
                <span>
                  <span className="font-mono-tabular font-semibold text-slate-800 dark:text-slate-200">
                    [{ev.stage}]
                  </span>{' '}
                  {ev.note}
                </span>
                <span className="font-mono-tabular text-[11px] opacity-75">
                  {ev.agent}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
