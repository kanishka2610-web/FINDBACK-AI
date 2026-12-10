import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { WorkflowProgressPanel } from '@/components/workflows/WorkflowProgressPanel';
import type { AgenticWorkflowState } from '@/types/workflow';

const SAMPLE_WORKFLOW: AgenticWorkflowState = {
  id: 'wf_test_1',
  report_id: 'lost_1',
  match_id: 'mat_1',
  lost_report_id: 'lost_1',
  found_report_id: 'found_1',
  claimant_uid: 'u_claimant',
  finder_uid: 'u_finder',
  item_title: 'Sony WH-1000XM5 Headphones',
  current_stage: 'OWNERSHIP_VERIFICATION',
  status: 'awaiting_human_approval',
  completed_stages: ['REPORT_ANALYSIS', 'MATCH_DISCOVERY', 'MATCH_NOTIFICATION'],
  advisory_score: 92,
  advisory_summary: 'Strong clue alignment; awaiting mandatory human approval.',
  attempt_count: 1,
  max_attempts: 2,
  human_approved: false,
  approved_by_uid: null,
  rejection_reason: null,
  recovery_case: null,
  events: [
    {
      stage: 'OWNERSHIP_VERIFICATION',
      agent: 'verification_assistant',
      action: 'verification_submitted',
      actor_uid: 'u_claimant',
      note: 'Queued for mandatory human approval.',
      timestamp: '2026-12-10T10:00:00Z',
    },
  ],
  created_at: '2026-12-10T09:00:00Z',
  updated_at: '2026-12-10T10:00:00Z',
};

describe('WorkflowProgressPanel', () => {
  it('renders all 6 workflow stages and invokes human approval callback', async () => {
    const onApprove = vi.fn().mockResolvedValue(undefined);
    const onReject = vi.fn().mockResolvedValue(undefined);

    render(
      <WorkflowProgressPanel
        workflow={SAMPLE_WORKFLOW}
        canApprove
        onApprove={onApprove}
        onReject={onReject}
      />
    );

    expect(screen.getByText('1. Report Analysis')).toBeInTheDocument();
    expect(screen.getByText('6. Case Closure')).toBeInTheDocument();
    expect(screen.getByText('92/100')).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', { name: /Approve Ownership & Open Recovery/i })
    );

    await waitFor(() => {
      expect(onApprove).toHaveBeenCalledWith('wf_test_1');
    });
  });
});
