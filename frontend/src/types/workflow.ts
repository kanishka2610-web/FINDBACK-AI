export type WorkflowStage =
  | 'REPORT_ANALYSIS'
  | 'MATCH_DISCOVERY'
  | 'MATCH_NOTIFICATION'
  | 'OWNERSHIP_VERIFICATION'
  | 'RECOVERY_COORDINATION'
  | 'CASE_CLOSURE';

export type WorkflowStatus =
  | 'in_progress'
  | 'awaiting_match_decision'
  | 'awaiting_verification_answers'
  | 'awaiting_human_approval'
  | 'recovery_active'
  | 'closed_recovered'
  | 'rejected';

export interface WorkflowEvent {
  stage: WorkflowStage;
  agent: string;
  action: string;
  actor_uid: string;
  note: string;
  timestamp: string;
}

export interface WorkflowRecoveryCase {
  id: string;
  handover_location: string | null;
  handover_scheduled_at: string | null;
  handover_status: string;
  claimant_contact_consent: boolean;
  finder_contact_consent: boolean;
  contact_unlocked?: boolean;
  claimant_confirmed: boolean;
  finder_confirmed: boolean;
  status: string;
}

export interface AgenticWorkflowState {
  id: string;
  report_id: string;
  match_id: string | null;
  lost_report_id: string | null;
  found_report_id: string | null;
  claimant_uid: string;
  finder_uid: string | null;
  item_title: string;
  current_stage: WorkflowStage;
  status: WorkflowStatus;
  completed_stages: WorkflowStage[];
  advisory_score: number | null;
  advisory_summary: string | null;
  attempt_count: number;
  max_attempts: number;
  human_approved: boolean;
  approved_by_uid: string | null;
  rejection_reason: string | null;
  recovery_case: WorkflowRecoveryCase | null;
  events: WorkflowEvent[];
  created_at: string;
  updated_at: string;
}
