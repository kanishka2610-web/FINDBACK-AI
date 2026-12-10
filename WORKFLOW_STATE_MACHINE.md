# FindBack AI — Agentic Workflow State Machine

## Stages (Ordered)
1. `REPORT_ANALYSIS` (**Report Analysis Agent**)
2. `MATCH_DISCOVERY` (**Match Discovery Agent**)
3. `MATCH_NOTIFICATION` (**Notification Agent**)
4. `OWNERSHIP_VERIFICATION` (**Verification Assistant** + **Mandatory Human Approval**)
5. `RECOVERY_COORDINATION` (**Recovery Coordination Agent**)
6. `CASE_CLOSURE` (**Recovery Coordination Agent** + **Notification Agent**)

---

## State Transition Diagram

```mermaid
stateDiagram-v2
    [*] --> in_progress: Start workflow (Stage 1 REPORT_ANALYSIS -> Stage 2 MATCH_DISCOVERY)
    in_progress --> awaiting_match_decision: Stage 3 MATCH_NOTIFICATION (deduplicated alerts sent)
    in_progress --> rejected: No viable match / aborted
    awaiting_match_decision --> awaiting_verification_answers: Owner accepts match -> Stage 4 questions generated
    awaiting_match_decision --> rejected: Owner dismisses match
    awaiting_verification_answers --> awaiting_human_approval: Claimant submits answers (rate-limited)
    awaiting_verification_answers --> rejected: Max attempts exceeded / cancelled
    awaiting_human_approval --> recovery_active: Finder or Admin calls /approve (Stage 5 RECOVERY_COORDINATION)
    awaiting_human_approval --> awaiting_verification_answers: Human requests retry (if attempts remain)
    awaiting_human_approval --> rejected: Finder or Admin calls /reject
    recovery_active --> closed_recovered: Dual recovery confirmation complete (Stage 6 CASE_CLOSURE)
    recovery_active --> rejected: Handover cancelled / disputed
    closed_recovered --> [*]
    rejected --> [*]
```

---

## Non-Bypassable Safety Invariants
1. **No Autonomous Ownership Decisions:** Neither Gemini nor `VerificationAssistant` can transition `awaiting_human_approval -> recovery_active`. Only an authorized human (`finder_uid` or `admin`) via `POST /api/workflows/{id}/approve` can approve verification.
2. **Zero-Leakage Verification Questions:** Expected private clues (`value`) are stripped from client-facing `questions[]`.
3. **Rate Limiting:** Verification submissions enforce `attempt_count < max_attempts` (default `2`).
4. **Contact Consent Gate:** Contact information is withheld until `claimant_contact_consent && finder_contact_consent` are both explicitly granted in Stage 5.
5. **Dual Confirmation Closure:** Reports are marked `recovered` only after `claimant_confirmed && finder_confirmed` (or explicit authorized `admin` closure).
6. **Idempotency & Deduplication:** Stage steps check `completed_steps[]` before re-running, and notifications enforce deterministic `dedup_key` checks.
