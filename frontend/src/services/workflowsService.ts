import { env, isFirebaseConfigured } from '@/config/env';
import type { AgenticWorkflowState } from '@/types/workflow';
import { apiRequest } from './apiClient';

const DEMO_WORKFLOW_STORAGE_KEY = 'findback_demo_workflows_v1';

const DEMO_WORKFLOWS: AgenticWorkflowState[] = [
  {
    id: 'wf_demo_901',
    report_id: 'itm-lost-101',
    match_id: 'mat-901',
    lost_report_id: 'itm-lost-101',
    found_report_id: 'itm-found-202',
    claimant_uid: 'demo-user-alex',
    finder_uid: 'demo-finder-sam',
    item_title: 'Sony WH-1000XM5 Wireless Headphones',
    current_stage: 'OWNERSHIP_VERIFICATION',
    status: 'awaiting_human_approval',
    completed_stages: ['REPORT_ANALYSIS', 'MATCH_DISCOVERY', 'MATCH_NOTIFICATION'],
    advisory_score: 88,
    advisory_summary:
      'Advisory semantic alignment: 88/100 across 2 private clue(s). Awaiting mandatory human approval by finder or administrator.',
    attempt_count: 1,
    max_attempts: 2,
    human_approved: false,
    approved_by_uid: null,
    rejection_reason: null,
    recovery_case: null,
    events: [
      {
        stage: 'REPORT_ANALYSIS',
        agent: 'report_analysis_agent',
        action: 'report_analyzed',
        actor_uid: 'demo-user-alex',
        note: 'Report analysis completed (status=completed).',
        timestamp: '2026-12-09T17:10:00Z',
      },
      {
        stage: 'MATCH_DISCOVERY',
        agent: 'match_discovery_agent',
        action: 'matches_discovered',
        actor_uid: 'demo-user-alex',
        note: 'Discovered 1 candidate match(es) >= 50.0 (score=91/100).',
        timestamp: '2026-12-09T17:12:00Z',
      },
      {
        stage: 'MATCH_NOTIFICATION',
        agent: 'notification_agent',
        action: 'match_notified',
        actor_uid: 'demo-user-alex',
        note: 'Notified both parties for match mat-901 without leaking contact details.',
        timestamp: '2026-12-09T17:13:00Z',
      },
      {
        stage: 'OWNERSHIP_VERIFICATION',
        agent: 'verification_assistant',
        action: 'verification_submitted',
        actor_uid: 'demo-user-alex',
        note: 'Attempt 1/2 scored advisory 88/100; queued for mandatory human approval.',
        timestamp: '2026-12-09T17:20:00Z',
      },
    ],
    created_at: '2026-12-09T17:10:00Z',
    updated_at: '2026-12-09T17:20:00Z',
  },
];

function useLiveWorkflowApi(): boolean {
  return isFirebaseConfigured || env.useLiveBackend;
}

function loadDemoWorkflows(): AgenticWorkflowState[] {
  try {
    const raw = localStorage.getItem(DEMO_WORKFLOW_STORAGE_KEY);
    if (raw) return JSON.parse(raw) as AgenticWorkflowState[];
  } catch {
    // ignore
  }
  return [...DEMO_WORKFLOWS];
}

function saveDemoWorkflows(items: AgenticWorkflowState[]): void {
  try {
    localStorage.setItem(DEMO_WORKFLOW_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore
  }
}

export const workflowsService = {
  async listWorkflows(): Promise<AgenticWorkflowState[]> {
    if (useLiveWorkflowApi()) {
      return apiRequest<AgenticWorkflowState[]>('/api/workflows', {}, env.apiOrigin);
    }
    return loadDemoWorkflows();
  },

  async getWorkflow(workflowId: string): Promise<AgenticWorkflowState> {
    if (useLiveWorkflowApi()) {
      return apiRequest<AgenticWorkflowState>(
        `/api/workflows/${workflowId}`,
        {},
        env.apiOrigin
      );
    }
    const found = loadDemoWorkflows().find((w) => w.id === workflowId);
    if (!found) throw new Error('Workflow not found');
    return found;
  },

  async approveWorkflow(workflowId: string, note = ''): Promise<AgenticWorkflowState> {
    if (useLiveWorkflowApi()) {
      return apiRequest<AgenticWorkflowState>(
        `/api/workflows/${workflowId}/approve`,
        { method: 'POST', body: JSON.stringify({ note }) },
        env.apiOrigin
      );
    }

    const updated = loadDemoWorkflows().map((wf) => {
      if (wf.id !== workflowId) return wf;
      return {
        ...wf,
        human_approved: true,
        current_stage: 'RECOVERY_COORDINATION' as const,
        status: 'recovery_active' as const,
        completed_stages: [...new Set([...wf.completed_stages, 'OWNERSHIP_VERIFICATION' as const])],
        recovery_case: {
          id: `rec_${wf.id}`,
          handover_location: null,
          handover_scheduled_at: null,
          handover_status: 'awaiting_plan',
          claimant_contact_consent: false,
          finder_contact_consent: false,
          contact_unlocked: false,
          claimant_confirmed: false,
          finder_confirmed: false,
          status: 'open',
        },
        events: [
          ...wf.events,
          {
            stage: 'RECOVERY_COORDINATION' as const,
            agent: 'recovery_coordination_agent',
            action: 'human_approved_and_recovery_opened',
            actor_uid: 'human-reviewer',
            note: note || 'Ownership approved by human reviewer; recovery case opened.',
            timestamp: new Date().toISOString(),
          },
        ],
        updated_at: new Date().toISOString(),
      };
    });
    saveDemoWorkflows(updated);
    return updated.find((w) => w.id === workflowId)!;
  },

  async rejectWorkflow(workflowId: string, reason: string): Promise<AgenticWorkflowState> {
    if (useLiveWorkflowApi()) {
      return apiRequest<AgenticWorkflowState>(
        `/api/workflows/${workflowId}/reject`,
        { method: 'POST', body: JSON.stringify({ reason }) },
        env.apiOrigin
      );
    }

    const updated = loadDemoWorkflows().map((wf) =>
      wf.id === workflowId
        ? {
            ...wf,
            status: 'rejected' as const,
            rejection_reason: reason,
            events: [
              ...wf.events,
              {
                stage: wf.current_stage,
                agent: 'human_reviewer',
                action: 'workflow_rejected',
                actor_uid: 'human-reviewer',
                note: reason,
                timestamp: new Date().toISOString(),
              },
            ],
            updated_at: new Date().toISOString(),
          }
        : wf
    );
    saveDemoWorkflows(updated);
    return updated.find((w) => w.id === workflowId)!;
  },

  async confirmRecovery(workflowId: string): Promise<AgenticWorkflowState> {
    if (useLiveWorkflowApi()) {
      return apiRequest<AgenticWorkflowState>(
        `/api/workflows/${workflowId}/confirm-recovery`,
        { method: 'POST' },
        env.apiOrigin
      );
    }

    const updated = loadDemoWorkflows().map((wf) =>
      wf.id === workflowId
        ? {
            ...wf,
            current_stage: 'CASE_CLOSURE' as const,
            status: 'closed_recovered' as const,
            completed_stages: [
              ...new Set([
                ...wf.completed_stages,
                'RECOVERY_COORDINATION' as const,
                'CASE_CLOSURE' as const,
              ]),
            ],
            recovery_case: wf.recovery_case
              ? {
                  ...wf.recovery_case,
                  claimant_confirmed: true,
                  finder_confirmed: true,
                  handover_status: 'completed',
                  status: 'recovered',
                }
              : null,
            updated_at: new Date().toISOString(),
          }
        : wf
    );
    saveDemoWorkflows(updated);
    return updated.find((w) => w.id === workflowId)!;
  },
};
