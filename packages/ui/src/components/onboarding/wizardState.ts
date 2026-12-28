/**
 * Onboarding wizard step state machine (spec §27–30) — pure, no I/O.
 *
 * The step sequence is dynamic: Connect AI is omitted when an LLM is already
 * configured. First-run detection decides whether the overlay opens:
 * `!completed && !llmConfigured && !providerConnected`.
 */

export type WizardStep = 'welcome' | 'connect-ai' | 'connect-data' | 'broker' | 'environment';

export interface WizardInputs {
  llmConfigured: boolean;
  providerConnected: boolean;
  completed: boolean;
}

/** First-run detection predicate (spec §27). */
export function shouldShowOnboarding(inputs: WizardInputs): boolean {
  return !inputs.completed && !inputs.llmConfigured && !inputs.providerConnected;
}

/** The ordered step list, omitting Connect AI when an LLM is already configured. */
export function buildWizardSteps(inputs: { llmConfigured: boolean }): WizardStep[] {
  const steps: WizardStep[] = ['welcome'];
  if (!inputs.llmConfigured) steps.push('connect-ai');
  steps.push('connect-data', 'broker', 'environment');
  return steps;
}

const STEP_ORDER: readonly WizardStep[] = ['welcome', 'connect-ai', 'connect-data', 'broker', 'environment'];

/**
 * Advance one step, clamping at the final step. A `current` that is no longer in
 * the sequence (Connect AI drops out once a model is chosen) advances to the step
 * that follows it in the full order, so the user is not sent back to the start.
 */
export function nextStep(steps: readonly WizardStep[], current: WizardStep): WizardStep {
  const index = steps.indexOf(current);
  if (index < 0) {
    const following = STEP_ORDER.slice(STEP_ORDER.indexOf(current) + 1).find((step) => steps.includes(step));
    return following ?? current;
  }
  if (index >= steps.length - 1) return current;
  return steps[index + 1];
}

/** Move back one step, clamping at the first step. */
export function prevStep(steps: readonly WizardStep[], current: WizardStep): WizardStep {
  const index = steps.indexOf(current);
  if (index <= 0) return steps[0];
  return steps[index - 1];
}

/** Zero-based index of the current step within the active sequence. */
export function stepIndex(steps: readonly WizardStep[], current: WizardStep): number {
  const index = steps.indexOf(current);
  return index < 0 ? 0 : index;
}
