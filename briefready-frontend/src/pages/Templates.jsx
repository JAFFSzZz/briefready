import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, ArrowRight, LayoutGrid, Loader2, Sparkles } from 'lucide-react';
import PageHeader from '../components/PageHeader';
import TiltCard from '../components/motion/TiltCard';
import { EXAMPLE_PRESETS } from '../data/samples';
import { useAuth } from '../hooks/AuthContext';
import { useProjects } from '../hooks/ProjectsContext';
import { useToast } from '../hooks/ToastContext';
import * as api from '../services/api';
import { createProject, detectVagueTerms } from '../utils/project';

export default function Templates() {
  const navigate = useNavigate();
  const { isDemo } = useAuth();
  const { addProject } = useProjects();
  const { toast } = useToast();
  const [busyId, setBusyId] = useState(null);

  async function launchTemplate(preset) {
    if (isDemo) return;
    setBusyId(preset.id);
    try {
      const start = performance.now();
      const { data, source, fallbackReason } = await api.analyzeRequest({
        text: preset.text,
        name: preset.name,
        category: preset.category,
        messageId: 'msg_1',
        persist: true,
        analysisDuration: `${Math.max(1.1, (performance.now() - start) / 1000).toFixed(1)}s`,
      });
      const elapsed = ((performance.now() - start) / 1000).toFixed(1);
      const proj = data.project
        ? await addProject(data.project, { alreadyPersisted: true })
        : await addProject({
            ...createProject({
              name: preset.name,
              category: preset.category,
              text: preset.text,
              data,
              source,
              fallbackReason,
            }),
            analysisDuration: `${Math.max(1.1, Number(elapsed)).toFixed(1)}s`,
          });
      toast(`Loaded "${preset.label}" into workspace`, { tone: 'success' });
      navigate(`/app/analysis/${proj.id}`);
    } catch (e) {
      toast('Could not run template', { description: e.message, tone: 'error' });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        badge={
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F21D36]/30 bg-[#F21D36]/10 px-2.5 py-0.5 text-[11px] font-medium text-[#FF6678]">
            <LayoutGrid className="h-3 w-3" />
            Starter Scenarios
          </span>
        }
        title="Scope analysis templates"
        subtitle="Launch realistic client requests to test quote-backed extraction, subjective wording detection, and ScopeGuard boundaries."
      />

      {isDemo && (
        <div
          role="status"
          className="rounded-xl border border-[#F4B544]/35 bg-[#F4B544]/10 px-4 py-3 text-xs text-[#F4B544]"
        >
          Shared UrbanCart demo — launching new template projects is disabled here. Sign up for a free workspace account to create separate projects.
        </div>
      )}

      <div className="grid gap-5 md:grid-cols-2">
        {EXAMPLE_PRESETS.map((preset) => {
          const words = preset.text.trim().split(/\s+/).length;
          const vagueWords = detectVagueTerms(preset.text, 5);
          const isBusy = busyId === preset.id;

          return (
            <TiltCard
              key={preset.id}
              maxTilt={2.8}
              className="card flex flex-col justify-between transition hover:border-[#F21D36]/50"
            >
              <div className="flex h-full flex-col justify-between p-5 sm:p-6">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F21D36]/30 bg-[#F21D36]/10 px-2.5 py-0.5 text-[11px] font-medium text-[#FF6678]">
                      {preset.category}
                    </span>
                    <span className="text-[11px] tabular-nums text-muted">
                      {words} words · {preset.text.length} chars
                    </span>
                  </div>

                  <h2 className="mt-3 text-base font-semibold tracking-tight text-ink">{preset.label}</h2>
                  <p className="mt-1 text-xs leading-relaxed text-muted">{preset.description}</p>

                  <blockquote className="surface-box mt-4 p-3.5 text-xs leading-relaxed text-ink/90">
                    “{preset.text}”
                  </blockquote>

                  {vagueWords.length > 0 && (
                    <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="inline-flex items-center gap-1 text-[#F4B544]">
                        <AlertTriangle className="h-3 w-3" />
                        Vague terms:
                      </span>
                      {vagueWords.map((w) => (
                        <span
                          key={w}
                          className="rounded-md bg-[#F4B544]/12 px-1.5 py-0.5 font-medium text-[#F4B544]"
                        >
                          “{w}”
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => launchTemplate(preset)}
                  disabled={busyId !== null || isDemo}
                  className="btn-primary mt-5 w-full !py-2.5"
                >
                  {isDemo ? (
                    <span>Create Account to Launch</span>
                  ) : isBusy ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Analyzing template…
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" />
                      Open in Analysis Workspace
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </button>
              </div>
            </TiltCard>
          );
        })}
      </div>
    </div>
  );
}
