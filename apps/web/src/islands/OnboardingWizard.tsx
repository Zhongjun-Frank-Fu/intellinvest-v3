import { useState } from 'react';
import { api, ApiError } from '../lib/api-client';

type Step = 1 | 2 | 3 | 4 | 5 | 6;

const STEP_TITLES: Record<Step, string> = {
  1: 'Welcome to IntelliInvest',
  2: 'Your Investment Profile',
  3: 'Set Your First Goal',
  4: 'Risk Tolerance',
  5: 'Connect Brokerage',
  6: 'All Set!',
};

const STEP_DESCRIPTIONS: Record<Step, string> = {
  1: 'Let\'s get you set up with your AI-powered investment advisor.',
  2: 'Help us understand your investment experience.',
  3: 'Define what you\'re investing toward.',
  4: 'How much risk are you comfortable with?',
  5: 'Link your brokerage for portfolio tracking.',
  6: 'You\'re ready to start your AI-driven investment journey.',
};

interface OnboardingWizardProps {
  demo?: boolean;
  onComplete?: () => void;
}

export default function OnboardingWizard({ demo = false, onComplete }: OnboardingWizardProps) {
  const [step, setStep] = useState<Step>(1);
  const [loading, setLoading] = useState(false);

  // Form data across steps
  const [experience, setExperience] = useState<string>('beginner');
  const [goalTitle, setGoalTitle] = useState('');
  const [goalAmount, setGoalAmount] = useState('');
  const [goalDate, setGoalDate] = useState('');
  const [riskTolerance, setRiskTolerance] = useState<string>('moderate');

  function nextStep() {
    if (step < 6) setStep((step + 1) as Step);
  }
  function prevStep() {
    if (step > 1) setStep((step - 1) as Step);
  }

  async function handleCreateGoal() {
    if (!goalTitle.trim()) {
      nextStep(); // skip if empty
      return;
    }
    setLoading(true);
    try {
      if (!demo) {
        const data: Record<string, unknown> = { title: goalTitle };
        if (goalAmount) data.target_amount = goalAmount;
        if (goalDate) data.target_date = goalDate;
        await api.goals.create(data as any);
      }
      (window as any).showToast?.('Goal created!', 'success');
      nextStep();
    } catch (err) {
      (window as any).showToast?.(
        err instanceof ApiError ? err.message : 'Failed to create goal',
        'error',
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleFinish() {
    setLoading(true);
    try {
      if (!demo) {
        await api.auth.updateProfile({ onboarding_status: 'completed' } as any);
      }
      (window as any).showToast?.('Welcome aboard! 🎉', 'success');
      if (onComplete) {
        onComplete();
      } else {
        window.location.href = '/dashboard';
      }
    } catch {
      window.location.href = '/dashboard';
    } finally {
      setLoading(false);
    }
  }

  const progressPct = Math.round((step / 6) * 100);

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--color-surface-alt)] px-4 py-8">
      <div className="w-full max-w-lg">
        {/* Progress */}
        <div className="mb-6">
          <div className="flex items-center justify-between text-xs text-[var(--color-text-muted)] mb-2">
            <span>Step {step} of 6</span>
            <span>{progressPct}%</span>
          </div>
          <div className="h-1.5 rounded-full bg-[var(--color-surface-inset)] overflow-hidden">
            <div
              className="h-full rounded-full bg-[var(--color-primary)] transition-all duration-500"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* Card */}
        <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-8 shadow-sm">
          {/* Header */}
          <div className="mb-6 text-center">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--color-primary)]/10">
              <span className="material-symbols-outlined text-2xl text-[var(--color-primary)]">
                {step === 1 ? 'waving_hand' : step === 2 ? 'person' : step === 3 ? 'flag' : step === 4 ? 'speed' : step === 5 ? 'link' : 'celebration'}
              </span>
            </div>
            <h2 className="text-xl font-bold text-[var(--color-heading)]">{STEP_TITLES[step]}</h2>
            <p className="mt-1 text-sm text-[var(--color-text-muted)]">{STEP_DESCRIPTIONS[step]}</p>
          </div>

          {/* Step Content */}
          <div className="mb-8">
            {step === 1 && (
              <div className="space-y-4 text-center">
                <div className="grid grid-cols-3 gap-3">
                  {[
                    { icon: 'auto_awesome', label: 'AI Strategy', desc: 'Personalized plans' },
                    { icon: 'monitoring', label: 'Smart Tasks', desc: 'Daily action items' },
                    { icon: 'shield', label: 'Risk Guard', desc: 'Automated protection' },
                  ].map((f) => (
                    <div key={f.label} className="rounded-xl bg-[var(--color-surface-inset)] p-3 border border-[var(--color-border)]">
                      <span className="material-symbols-outlined text-xl text-[var(--color-primary)]">{f.icon}</span>
                      <p className="mt-1 text-xs font-semibold text-[var(--color-heading)]">{f.label}</p>
                      <p className="text-[10px] text-[var(--color-text-muted)]">{f.desc}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-3">
                <p className="text-xs font-medium text-[var(--color-text)] mb-2">Investment experience level:</p>
                {[
                  { value: 'beginner', label: 'Beginner', desc: 'New to investing' },
                  { value: 'intermediate', label: 'Intermediate', desc: '1-5 years experience' },
                  { value: 'advanced', label: 'Advanced', desc: '5+ years experience' },
                  { value: 'professional', label: 'Professional', desc: 'Finance industry background' },
                ].map((opt) => (
                  <button
                    key={opt.value}
                    onClick={() => setExperience(opt.value)}
                    className={`w-full flex items-center gap-3 rounded-xl border p-3 text-left transition-colors ${
                      experience === opt.value
                        ? 'border-[var(--color-primary)] bg-[var(--color-primary)]/5'
                        : 'border-[var(--color-border)] hover:border-[var(--color-primary)]/50'
                    }`}
                  >
                    <div className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${
                      experience === opt.value ? 'border-[var(--color-primary)]' : 'border-[var(--color-border)]'
                    }`}>
                      {experience === opt.value && (
                        <div className="h-2.5 w-2.5 rounded-full bg-[var(--color-primary)]" />
                      )}
                    </div>
                    <div>
                      <p className="text-sm font-medium text-[var(--color-heading)]">{opt.label}</p>
                      <p className="text-xs text-[var(--color-text-muted)]">{opt.desc}</p>
                    </div>
                  </button>
                ))}
              </div>
            )}

            {step === 3 && (
              <div className="space-y-4">
                <div>
                  <label htmlFor="onb-goal" className="mb-1 block text-xs font-medium text-[var(--color-text)]">Goal name</label>
                  <input
                    id="onb-goal"
                    type="text"
                    value={goalTitle}
                    onChange={(e) => setGoalTitle(e.target.value)}
                    className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-inset)] px-3 py-2.5 text-sm text-[var(--color-text)] outline-none focus:border-[var(--color-primary)]"
                    placeholder="e.g., Retirement Fund, House Down Payment"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="onb-amount" className="mb-1 block text-xs font-medium text-[var(--color-text)]">Target ($)</label>
                    <input
                      id="onb-amount"
                      type="number"
                      min="1"
                      value={goalAmount}
                      onChange={(e) => setGoalAmount(e.target.value)}
                      className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-inset)] px-3 py-2.5 text-sm text-[var(--color-text)] outline-none focus:border-[var(--color-primary)]"
                      placeholder="100000"
                    />
                  </div>
                  <div>
                    <label htmlFor="onb-date" className="mb-1 block text-xs font-medium text-[var(--color-text)]">Target date</label>
                    <input
                      id="onb-date"
                      type="date"
                      value={goalDate}
                      onChange={(e) => setGoalDate(e.target.value)}
                      className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-inset)] px-3 py-2.5 text-sm text-[var(--color-text)] outline-none focus:border-[var(--color-primary)]"
                    />
                  </div>
                </div>
                <p className="text-[10px] text-[var(--color-text-muted)]">You can skip this and create goals later.</p>
              </div>
            )}

            {step === 4 && (
              <div className="space-y-3">
                <p className="text-xs font-medium text-[var(--color-text)] mb-2">Choose your risk profile:</p>
                {[
                  { value: 'conservative', label: 'Conservative', desc: 'Capital preservation, lower returns', icon: 'shield', color: 'var(--color-accent)' },
                  { value: 'moderate', label: 'Moderate', desc: 'Balanced growth and safety', icon: 'balance', color: 'var(--color-primary)' },
                  { value: 'aggressive', label: 'Aggressive', desc: 'Maximum growth, higher volatility', icon: 'rocket_launch', color: 'var(--color-warning)' },
                  { value: 'very-aggressive', label: 'Very Aggressive', desc: 'High risk, high reward strategies', icon: 'local_fire_department', color: 'var(--color-danger)' },
                ].map((opt) => (
                  <button
                    key={opt.value}
                    onClick={() => setRiskTolerance(opt.value)}
                    className={`w-full flex items-center gap-3 rounded-xl border p-3 text-left transition-colors ${
                      riskTolerance === opt.value
                        ? 'border-[var(--color-primary)] bg-[var(--color-primary)]/5'
                        : 'border-[var(--color-border)] hover:border-[var(--color-primary)]/50'
                    }`}
                  >
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg" style={{ background: `color-mix(in srgb, ${opt.color} 15%, transparent)` }}>
                      <span className="material-symbols-outlined text-lg" style={{ color: opt.color }}>{opt.icon}</span>
                    </div>
                    <div>
                      <p className="text-sm font-medium text-[var(--color-heading)]">{opt.label}</p>
                      <p className="text-xs text-[var(--color-text-muted)]">{opt.desc}</p>
                    </div>
                  </button>
                ))}
              </div>
            )}

            {step === 5 && (
              <div className="space-y-3">
                <p className="text-xs text-[var(--color-text-muted)] mb-3">Connect your brokerage to enable portfolio tracking and automated execution.</p>
                {[
                  { name: 'Interactive Brokers', icon: 'account_balance', connected: false },
                  { name: 'Alpaca', icon: 'pets', connected: false },
                  { name: 'TD Ameritrade', icon: 'storefront', connected: false },
                ].map((broker) => (
                  <div
                    key={broker.name}
                    className="flex items-center justify-between rounded-xl border border-[var(--color-border)] p-3"
                  >
                    <div className="flex items-center gap-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--color-surface-inset)]">
                        <span className="material-symbols-outlined text-lg text-[var(--color-text-muted)]">{broker.icon}</span>
                      </div>
                      <span className="text-sm font-medium text-[var(--color-heading)]">{broker.name}</span>
                    </div>
                    <button
                      onClick={() => (window as any).showToast?.(`${broker.name} connection coming soon`, 'info')}
                      className="rounded-lg border border-[var(--color-primary)] px-3 py-1.5 text-xs font-medium text-[var(--color-primary)] hover:bg-[var(--color-primary)]/10 transition-colors"
                    >
                      Connect
                    </button>
                  </div>
                ))}
                <p className="text-[10px] text-[var(--color-text-muted)] text-center mt-2">You can connect brokerages later in Settings.</p>
              </div>
            )}

            {step === 6 && (
              <div className="text-center space-y-4">
                <div className="grid grid-cols-2 gap-3 text-left">
                  <div className="rounded-xl bg-[var(--color-surface-inset)] p-3 border border-[var(--color-border)]">
                    <p className="text-[10px] text-[var(--color-text-muted)] uppercase tracking-wider">Experience</p>
                    <p className="text-sm font-semibold text-[var(--color-heading)] capitalize">{experience}</p>
                  </div>
                  <div className="rounded-xl bg-[var(--color-surface-inset)] p-3 border border-[var(--color-border)]">
                    <p className="text-[10px] text-[var(--color-text-muted)] uppercase tracking-wider">Risk Profile</p>
                    <p className="text-sm font-semibold text-[var(--color-heading)] capitalize">{riskTolerance.replace('-', ' ')}</p>
                  </div>
                  <div className="rounded-xl bg-[var(--color-surface-inset)] p-3 border border-[var(--color-border)] col-span-2">
                    <p className="text-[10px] text-[var(--color-text-muted)] uppercase tracking-wider">First Goal</p>
                    <p className="text-sm font-semibold text-[var(--color-heading)]">{goalTitle || 'Not set — you can create one later'}</p>
                  </div>
                </div>
                <p className="text-xs text-[var(--color-text-muted)]">
                  Your AI advisor will use these preferences to generate personalized strategies.
                </p>
              </div>
            )}
          </div>

          {/* Navigation */}
          <div className="flex items-center justify-between">
            {step > 1 ? (
              <button
                onClick={prevStep}
                className="flex items-center gap-1 rounded-lg border border-[var(--color-border)] px-4 py-2 text-sm text-[var(--color-text-muted)] hover:text-[var(--color-text)] transition-colors"
              >
                <span className="material-symbols-outlined text-sm">arrow_back</span>
                Back
              </button>
            ) : (
              <div />
            )}

            {step === 3 ? (
              <button
                onClick={handleCreateGoal}
                disabled={loading}
                className="flex items-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-5 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50 transition-opacity"
              >
                {loading ? 'Creating...' : goalTitle.trim() ? 'Create & Continue' : 'Skip'}
                <span className="material-symbols-outlined text-sm">arrow_forward</span>
              </button>
            ) : step === 6 ? (
              <button
                onClick={handleFinish}
                disabled={loading}
                className="flex items-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-5 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50 transition-opacity"
              >
                {loading ? 'Finishing...' : 'Go to Dashboard'}
                <span className="material-symbols-outlined text-sm">arrow_forward</span>
              </button>
            ) : (
              <button
                onClick={nextStep}
                className="flex items-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-5 py-2 text-sm font-medium text-white hover:opacity-90 transition-opacity"
              >
                {step === 5 ? 'Skip for now' : 'Continue'}
                <span className="material-symbols-outlined text-sm">arrow_forward</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
