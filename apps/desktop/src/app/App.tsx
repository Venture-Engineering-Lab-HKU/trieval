import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "../components/Icon";
import type {
  ConnectionSummary,
  CreateExperimentInput,
  DashboardSnapshot,
  DocumentCandidate,
  EvaluationProfile,
  ExperimentProtocol,
  ExperimentDetail,
  ExperimentStatus,
  ExperimentSummary,
  ExportFormat,
  OutputField,
  ProfileDraftOutcome,
  ProfileJudge,
  ProfileSourceCandidate,
  ProfileSummary,
  SaveProfileOutcome,
  ScoutAttachmentSelection,
  ScoutSessionSnapshot,
  TeamAuditPerson,
  ViewId,
} from "../domain/dashboard";
import {
  beginClaudeLogin,
  beginCodexLogin,
  clearScoutSessions,
  createAndStartExperiment,
  decideScoutApproval,
  draftProfileFromSources,
  exportExperiment,
  getDashboardSnapshot,
  getExperimentDetail,
  getProfileDefinition,
  getScoutSession,
  importPublicGoogleDriveFolder,
  isTauriRuntime,
  pickLocalDocuments,
  pickProfileSources,
  pickScoutAttachments,
  refreshCodexConnection,
  refreshClaudeConnection,
  retryFailedTasks,
  saveEvaluationProfile,
  saveProfileDraft,
  sendScoutMessage,
  setConnectionModel,
  setExperimentStatus,
} from "../lib/bridge";

const navigation: Array<{
  id: ViewId;
  label: string;
  shortLabel: string;
  icon: "activity" | "add" | "experiment" | "profile" | "connection";
}> = [
  { id: "overview", label: "Monitor", shortLabel: "Monitor", icon: "activity" },
  {
    id: "new-experiment",
    label: "New experiment",
    shortLabel: "New",
    icon: "add",
  },
  {
    id: "experiments",
    label: "Experiments",
    shortLabel: "Runs",
    icon: "experiment",
  },
  {
    id: "profiles",
    label: "Evaluation profiles",
    shortLabel: "Profiles",
    icon: "profile",
  },
  {
    id: "connections",
    label: "Connections",
    shortLabel: "Connect",
    icon: "connection",
  },
];

const standardOutputFields: OutputField[] = [
  "score",
  "evidence",
  "reasoning",
  "recommendations",
];

const headers: Record<ViewId, { eyebrow: string; title: string; description: string }> = {
  overview: {
    eyebrow: "Live progress",
    title: "Experiment monitor",
    description: "Follow every experiment running on this Mac.",
  },
  "new-experiment": {
    eyebrow: "Real evaluation run",
    title: "New experiment",
    description: "Choose PDFs, select the work, choose an engine, and run the evaluation.",
  },
  experiments: {
    eyebrow: "Evaluation results",
    title: "Experiments",
    description: "Review each document, follow progress, and download reports.",
  },
  profiles: {
    eyebrow: "Reusable evaluation setup",
    title: "Evaluation profiles",
    description: "Create and manage the criteria, instructions, judges, and results you need.",
  },
  connections: {
    eyebrow: "Evaluation engines",
    title: "Connections",
    description: "Connect the accounts TriEval can use to run document evaluations.",
  },
};

export function App() {
  const [snapshot, setSnapshot] = useState<DashboardSnapshot | null>(null);
  const [activeView, setActiveView] = useState<ViewId>("overview");
  const [selectedExperimentId, setSelectedExperimentId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ExperimentDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [connectionBusy, setConnectionBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadSnapshot = async (showLoading = false) => {
    if (showLoading) setLoading(true);
    try {
      const next = await getDashboardSnapshot();
      setSnapshot(next);
      return next;
    } catch (nextError) {
      setError(errorMessage(nextError));
      return null;
    } finally {
      if (showLoading) setLoading(false);
    }
  };

  const loadDetail = async (experimentId: string) => {
    try {
      const next = await getExperimentDetail(experimentId);
      setDetail(next);
      return next;
    } catch (nextError) {
      setError(errorMessage(nextError));
      return null;
    }
  };

  useEffect(() => {
    void (async () => {
      const initial = await loadSnapshot(true);
      if (isTauriRuntime()) {
        setConnectionBusy(true);
        try {
          const codexSnapshot = await refreshCodexConnection();
          setSnapshot(codexSnapshot);
        } catch (nextError) {
          setError(errorMessage(nextError));
        } finally {
          setConnectionBusy(false);
        }
      }
      if (initial?.experiments[0]) {
        setSelectedExperimentId(initial.experiments[0].experimentId);
      }
    })();
  }, []);

  const hasActiveRun = snapshot?.experiments.some((experiment) =>
    ["running", "queued", "paused"].includes(experiment.status),
  );

  useEffect(() => {
    if (!hasActiveRun) return;
    const timer = window.setInterval(() => {
      void loadSnapshot();
      if (selectedExperimentId) void loadDetail(selectedExperimentId);
    }, 1_500);
    return () => window.clearInterval(timer);
  }, [hasActiveRun, selectedExperimentId]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 5_000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const selectedSummary = snapshot?.experiments.find(
    (experiment) => experiment.experimentId === selectedExperimentId,
  );
  const activeExperiment =
    snapshot?.experiments.find((experiment) => experiment.status === "running") ??
    snapshot?.experiments.find((experiment) => experiment.status === "paused") ??
    snapshot?.experiments[0];

  const changeView = (nextView: ViewId) => {
    if (activeView === "profiles" && nextView !== "profiles" && isTauriRuntime()) {
      void clearScoutSessions().catch((nextError) => setError(errorMessage(nextError)));
    }
    setActiveView(nextView);
  };

  const openExperiment = async (experimentId: string) => {
    setSelectedExperimentId(experimentId);
    changeView("experiments");
    setBusy(true);
    await loadDetail(experimentId);
    setBusy(false);
  };

  const mutateStatus = async (
    experimentId: string,
    status: Extract<ExperimentStatus, "running" | "paused" | "cancelled">,
  ) => {
    setBusy(true);
    setError(null);
    try {
      setSnapshot(await setExperimentStatus(experimentId, status));
      await loadDetail(experimentId);
      setNotice(
        status === "paused"
          ? "Run paused. Every finished task remains checkpointed."
          : status === "running"
            ? "The local evaluation queue is running."
            : "Run cancelled. Completed results remain available.",
      );
    } catch (nextError) {
      setError(errorMessage(nextError));
    } finally {
      setBusy(false);
    }
  };

  const retry = async (experimentId: string) => {
    setBusy(true);
    setError(null);
    try {
      setSnapshot(await retryFailedTasks(experimentId));
      await loadDetail(experimentId);
      setNotice("Failed tasks are queued for a fresh isolated evaluation attempt.");
    } catch (nextError) {
      setError(errorMessage(nextError));
    } finally {
      setBusy(false);
    }
  };

  const runExperiment = async (input: CreateExperimentInput) => {
    setBusy(true);
    setError(null);
    try {
      const outcome = await createAndStartExperiment(input);
      setSnapshot(outcome.snapshot);
      setSelectedExperimentId(outcome.experimentId);
      changeView("experiments");
      await loadDetail(outcome.experimentId);
      setNotice(
        `Experiment created. The first real ${
          input.executionEngine === "Claude" ? "Claude Code" : "Codex"
        } task is starting.`,
      );
    } catch (nextError) {
      setError(errorMessage(nextError));
    } finally {
      setBusy(false);
    }
  };

  const refreshConnection = async () => {
    setConnectionBusy(true);
    setError(null);
    try {
      setSnapshot(await refreshCodexConnection());
      setNotice("Codex connection refreshed.");
    } catch (nextError) {
      setError(errorMessage(nextError));
    } finally {
      setConnectionBusy(false);
    }
  };

  const login = async () => {
    setConnectionBusy(true);
    setError(null);
    try {
      await beginCodexLogin();
      setNotice("ChatGPT sign-in opened in your browser. Return here and choose Check again.");
    } catch (nextError) {
      setError(errorMessage(nextError));
    } finally {
      setConnectionBusy(false);
    }
  };

  const refreshClaude = async () => {
    setConnectionBusy(true);
    setError(null);
    try {
      const next = await refreshClaudeConnection();
      setSnapshot(next);
      const connection = next.connections.find((item) => item.provider === "Claude");
      setNotice(
        connection?.status === "ready"
          ? "Claude Code connection verified."
          : "Claude Code still needs attention. Complete sign-in and verify again.",
      );
    } catch (nextError) {
      setError(errorMessage(nextError));
    } finally {
      setConnectionBusy(false);
    }
  };

  const loginClaude = async () => {
    setConnectionBusy(true);
    setError(null);
    try {
      setSnapshot(await beginClaudeLogin());
      setNotice(
        "Claude Code sign-in opened. Complete Claude's prompts, return here, and choose Check again.",
      );
    } catch (nextError) {
      setError(errorMessage(nextError));
    } finally {
      setConnectionBusy(false);
    }
  };

  const saveConnectionModel = async (
    provider: "Codex" | "Claude",
    model: string | null,
  ) => {
    setConnectionBusy(true);
    setError(null);
    try {
      setSnapshot(await setConnectionModel(provider, model));
      setNotice(
        `${provider === "Claude" ? "Claude Code" : "Codex"} default model saved. Verify the connection before starting a new experiment.`,
      );
    } catch (nextError) {
      setError(errorMessage(nextError));
    } finally {
      setConnectionBusy(false);
    }
  };

  const exportRun = async (experimentId: string, format: ExportFormat) => {
    setBusy(true);
    setError(null);
    try {
      const outcome = await exportExperiment(experimentId, format);
      await loadDetail(experimentId);
      setNotice(
        `${format === "xlsx" ? "Excel" : format.toUpperCase()} report downloaded to Downloads as ${fileNameFromPath(outcome.filePath)}.`,
      );
    } catch (nextError) {
      setError(errorMessage(nextError));
    } finally {
      setBusy(false);
    }
  };

  const header = headers[activeView];
  const codex = snapshot?.connections.find((connection) => connection.provider === "Codex");
  const claude = snapshot?.connections.find((connection) => connection.provider === "Claude");

  return (
    <div className="app-shell">
      <aside className="sidebar" aria-label="Primary navigation">
        <button className="brand" type="button" onClick={() => changeView("overview")}>
          <span>
            <strong>TriEval</strong>
            <small>Experiment Desktop</small>
          </span>
        </button>
        <nav className="desktop-navigation">
          <p className="nav-label">Workspace</p>
          {navigation.map((item) => (
            <button
              className={`nav-item ${activeView === item.id ? "is-active" : ""}`}
              key={item.id}
              type="button"
              onClick={() => changeView(item.id)}
            >
              <Icon name={item.icon} />
              <span>{item.label}</span>
              {item.id === "overview" && activeExperiment?.status === "running" ? (
                <span className="live-dot" aria-label="An experiment is running" />
              ) : null}
            </button>
          ))}
        </nav>
      </aside>

      <main className="workspace">
        <header className="workspace-header">
          <div>
            <p className="eyebrow">{header.eyebrow}</p>
            <h1>{header.title}</h1>
            <p>{header.description}</p>
          </div>
          <div className="header-actions">
            <button
              className="icon-button"
              type="button"
              aria-label="Refresh local data"
              disabled={loading}
              onClick={() => void loadSnapshot()}
            >
              <Icon className={loading ? "spin" : ""} name="refresh" />
            </button>
            <button
              className="primary-button desktop-only"
              type="button"
              onClick={() => changeView("new-experiment")}
            >
              <Icon name="add" />
              New experiment
            </button>
          </div>
        </header>

        {snapshot?.dataSource === "native-app-required" ? (
          <Message kind="warning">
            This browser preview intentionally contains no dummy data. Open the packaged TriEval
            desktop app to select documents and run experiments.
          </Message>
        ) : null}
        {error ? (
          <div className="message-banner error-banner" role="alert">
            <Icon name="warning" />
            <div>
              <strong>Something needs attention</strong>
              <span>{error}</span>
            </div>
            <button type="button" onClick={() => setError(null)}>
              Dismiss
            </button>
          </div>
        ) : null}

        <section className="view-container" aria-busy={loading || busy}>
          {loading && !snapshot ? <LoadingState /> : null}
          {snapshot && activeView === "overview" ? (
            <OverviewView
              activeExperiment={activeExperiment}
              codex={codex}
              claude={claude}
              onNew={() => changeView("new-experiment")}
              onOpen={(id) => void openExperiment(id)}
            />
          ) : null}
          {snapshot && activeView === "new-experiment" ? (
            <NewExperimentView
              profiles={snapshot.profiles}
              codex={codex}
              claude={claude}
              busy={busy}
              connectionBusy={connectionBusy}
              onRun={runExperiment}
              onConnectCodex={login}
              onRefreshCodex={refreshConnection}
              onConnectClaude={loginClaude}
              onRefreshClaude={refreshClaude}
              onProfiles={() => changeView("profiles")}
            />
          ) : null}
          {snapshot && activeView === "experiments" ? (
            <ExperimentsView
              experiments={snapshot.experiments}
              detail={detail}
              selected={selectedSummary}
              busy={busy}
              onOpen={(id) => void openExperiment(id)}
              onNew={() => changeView("new-experiment")}
              onStatus={mutateStatus}
              onRetry={retry}
              onExport={exportRun}
            />
          ) : null}
          {snapshot && activeView === "profiles" ? (
            <ProfilesWorkbench
              profiles={snapshot.profiles}
              onSaved={(outcome) => {
                setSnapshot(outcome.snapshot);
                setNotice("Evaluation profile saved. It is ready for a real experiment.");
              }}
            />
          ) : null}
          {snapshot && activeView === "connections" ? (
            <ConnectionsView
              codex={codex}
              claude={claude}
              busy={connectionBusy}
              onConnectCodex={login}
              onRefreshCodex={refreshConnection}
              onConnectClaude={loginClaude}
              onRefreshClaude={refreshClaude}
              onSaveModel={saveConnectionModel}
            />
          ) : null}
        </section>
      </main>

      <nav className="mobile-navigation" aria-label="Mobile navigation">
        {navigation.map((item) => (
          <button
            className={activeView === item.id ? "is-active" : ""}
            key={item.id}
            type="button"
            onClick={() => changeView(item.id)}
          >
            <Icon name={item.icon} />
            <span>{item.shortLabel}</span>
          </button>
        ))}
      </nav>

      {notice ? (
        <div className="toast" role="status">
          <Icon name="check" />
          <span>{notice}</span>
        </div>
      ) : null}
    </div>
  );
}

function ConnectionsView({
  codex,
  claude,
  busy,
  onConnectCodex,
  onRefreshCodex,
  onConnectClaude,
  onRefreshClaude,
  onSaveModel,
}: {
  codex?: ConnectionSummary;
  claude?: ConnectionSummary;
  busy: boolean;
  onConnectCodex: () => Promise<void>;
  onRefreshCodex: () => Promise<void>;
  onConnectClaude: () => Promise<void>;
  onRefreshClaude: () => Promise<void>;
  onSaveModel: (provider: "Codex" | "Claude", model: string | null) => Promise<void>;
}) {
  return (
    <div className="connections-workspace">
      <div className="connections-intro panel">
        <div>
          <p className="eyebrow">Choose an evaluation engine</p>
          <h2>Connect once, then run experiments</h2>
          <p>
            TriEval uses the provider&apos;s own sign-in and never displays or copies your account
            credentials.
          </p>
        </div>
        <Icon name="connection" />
      </div>

      <div className="connections-grid">
        <article className="connection-card panel">
          <div className="connection-card-top">
            <span className="provider-mark codex-mark">C</span>
            <div>
              <p className="eyebrow">OpenAI evaluation engine</p>
              <h2>Codex</h2>
            </div>
            <StatusBadge status={codex?.status ?? "not-checked"} />
          </div>
          <p>
            Sign in with ChatGPT in your browser. TriEval then runs each evaluation in a fresh,
            isolated Codex task.
          </p>
          <ProviderModelSetting
            provider="Codex"
            connection={codex}
            busy={busy}
            onSave={onSaveModel}
          />
          <dl className="connection-details">
            <ConnectionDetail
              label="Connection"
              value={providerConnectionLabel("Codex", codex)}
            />
            <ConnectionDetail
              label="Account"
              value={codex?.accountLabel ?? "No account detected"}
            />
            <ConnectionDetail
              label="Verified model"
              value={codex?.resolvedModel ?? "Verify after choosing a model"}
            />
            <ConnectionDetail
              label="Last checked"
              value={codex?.lastCheckedAt ? formatDate(codex.lastCheckedAt) : "Not checked yet"}
            />
          </dl>
          <div className="connection-actions">
            <button
              className="primary-button"
              type="button"
              disabled={busy}
              onClick={() => void onConnectCodex()}
            >
              <Icon name="connection" />
              {codex?.status === "ready" ? "Reconnect ChatGPT" : "Connect ChatGPT"}
            </button>
            <button
              className="secondary-button"
              type="button"
              disabled={busy}
              onClick={() => void onRefreshCodex()}
            >
              <Icon className={busy ? "spin" : ""} name="refresh" />
              Check again
            </button>
          </div>
        </article>

        <article className="connection-card panel">
          <div className="connection-card-top">
            <span className="provider-mark claude-mark">A</span>
            <div>
              <p className="eyebrow">Anthropic evaluation engine</p>
              <h2>Claude Code</h2>
            </div>
            <StatusBadge status={claude?.status ?? "not-checked"} />
          </div>
          <p>
            Open Claude Code&apos;s own sign-in, choose your Claude subscription or Anthropic
            account, and return here when it is complete.
          </p>
          <ProviderModelSetting
            provider="Claude"
            connection={claude}
            busy={busy}
            onSave={onSaveModel}
          />
          <dl className="connection-details">
            <ConnectionDetail
              label="Connection"
              value={providerConnectionLabel("Claude Code", claude)}
            />
            <ConnectionDetail
              label="Account"
              value={claude?.accountLabel ?? "No account detected"}
            />
            <ConnectionDetail
              label="Verified model"
              value={claude?.resolvedModel ?? "Verify after choosing a model"}
            />
            <ConnectionDetail
              label="Last checked"
              value={claude?.lastCheckedAt ? formatDate(claude.lastCheckedAt) : "Not checked yet"}
            />
          </dl>
          {claude?.status === "not-installed" ? (
            <Message kind="warning">
              Claude Code must be installed on this Mac before it can be connected.
            </Message>
          ) : null}
          <p className="connection-verification-note">
            Verify connection sends one very small test request through Claude Code so TriEval does
            not mistake an old saved sign-in for a working connection.
          </p>
          <div className="connection-actions">
            <button
              className="primary-button"
              type="button"
              disabled={busy || claude?.status === "not-installed"}
              onClick={() => void onConnectClaude()}
            >
              <Icon name="connection" />
              {claude?.status === "ready" ? "Change Claude account" : "Connect Claude Code"}
            </button>
            <button
              className="secondary-button"
              type="button"
              disabled={busy}
              onClick={() => void onRefreshClaude()}
            >
              <Icon className={busy ? "spin" : ""} name="refresh" />
              Verify connection
            </button>
          </div>
        </article>
      </div>
    </div>
  );
}

function ConnectionDetail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function ProviderModelSetting({
  provider,
  connection,
  busy,
  onSave,
}: {
  provider: "Codex" | "Claude";
  connection?: ConnectionSummary;
  busy: boolean;
  onSave: (provider: "Codex" | "Claude", model: string | null) => Promise<void>;
}) {
  const [model, setModel] = useState(connection?.model ?? "");
  const savedModel = connection?.model ?? "";
  const modelOptions = Array.from(
    new Set([
      ...(savedModel ? [savedModel] : []),
      ...(connection?.availableModels ?? []),
      ...(provider === "Claude" ? ["sonnet", "opus", "haiku"] : []),
    ]),
  );

  useEffect(() => setModel(savedModel), [savedModel]);

  return (
    <form
      className="connection-model-setting"
      onSubmit={(event) => {
        event.preventDefault();
        void onSave(provider, model.trim() || null);
      }}
    >
      <label className="field-label">
        Default model for new experiments
        <select
          value={model}
          disabled={busy}
          onChange={(event) => setModel(event.target.value)}
        >
          {provider === "Claude" ? <option value="">Provider default</option> : null}
          {modelOptions.map((option) => (
            <option value={option} key={option}>
              {provider === "Claude" && ["sonnet", "opus", "haiku"].includes(option)
                ? `${titleCase(option)} (latest)`
                : option}
            </option>
          ))}
        </select>
        <small>
          {provider === "Codex"
            ? "Check again refreshes this list with available PDF-capable models."
            : "Choose Claude Code's provider default or a stable model family alias."}
        </small>
      </label>
      <button
        className="secondary-button"
        type="submit"
        disabled={busy || model.trim() === savedModel || (provider === "Codex" && !model.trim())}
      >
        Save model
      </button>
    </form>
  );
}

function OverviewView({
  activeExperiment,
  codex,
  claude,
  onNew,
  onOpen,
}: {
  activeExperiment?: ExperimentSummary;
  codex?: ConnectionSummary;
  claude?: ConnectionSummary;
  onNew: () => void;
  onOpen: (id: string) => void;
}) {
  if (!activeExperiment) {
    return (
      <div className="empty-panel panel">
        <span className="empty-icon">
          <Icon name="experiment" />
        </span>
        <h2>No real experiments yet</h2>
        <p>Select a PDF and run one dimension through a connected evaluation engine.</p>
        <button className="primary-button" type="button" onClick={onNew}>
          Start the first experiment
        </button>
      </div>
    );
  }
  return (
    <div className="overview-grid">
      <article className="run-hero panel">
        <div className="run-hero-copy">
          <StatusBadge status={activeExperiment.status} />
          <h2>{activeExperiment.name}</h2>
          <p>
            {activeExperiment.documentCount} PDF{activeExperiment.documentCount === 1 ? "" : "s"} ·{" "}
            {activeExperiment.totalTasks} isolated task
            {activeExperiment.totalTasks === 1 ? "" : "s"}
          </p>
          <div className="run-facts" aria-label="Experiment summary">
            <span>
              <small>Engine</small>
              <strong>{activeExperiment.executionEngine ?? "Not selected"}</strong>
            </span>
            <span>
              <small>Run mode</small>
              <strong>{titleCase(activeExperiment.evaluationMode)}</strong>
            </span>
            <span>
              <small>Last activity</small>
              <strong>{formatDate(activeExperiment.updatedAt)}</strong>
            </span>
          </div>
          <button
            className="dark-button"
            type="button"
            onClick={() => onOpen(activeExperiment.experimentId)}
          >
            Open live details
            <Icon name="arrow" />
          </button>
        </div>
        <ProgressRing value={activeExperiment.progressPercent} />
      </article>
      <article className="panel metric-panel">
        <div className="monitor-card-heading">
          <div>
            <p className="eyebrow">Actual queue state</p>
            <h3>Task distribution</h3>
          </div>
          <span>{activeExperiment.totalTasks} total</span>
        </div>
        <div className="metric-grid">
          <Metric label="Completed" value={activeExperiment.completedTasks} />
          <Metric label="Running" value={activeExperiment.runningTasks} />
          <Metric label="Waiting" value={activeExperiment.waitingTasks} />
          <Metric label="Failed" value={activeExperiment.failedTasks} tone="danger" />
        </div>
      </article>
      <article className="panel connection-overview">
        <div>
          <p className="eyebrow">Evaluation engines</p>
          <h3>Connection readiness</h3>
          <p>Each new experiment can use either available engine.</p>
        </div>
        <div className="engine-status-list">
          {([
            ["Codex", codex],
            ["Claude Code", claude],
          ] as const).map(([provider, connection]) => (
            <div className="engine-status-item" key={provider}>
              <span className={`connection-dot ${connection?.status === "ready" ? "ready" : ""}`} />
              <span>
                <strong>{provider}</strong>
                <small>{providerConnectionLabel(provider, connection)}</small>
              </span>
              <StatusBadge status={connection?.status ?? "not-checked"} />
            </div>
          ))}
        </div>
      </article>
    </div>
  );
}

function NewExperimentView({
  profiles,
  codex,
  claude,
  busy,
  connectionBusy,
  onRun,
  onConnectCodex,
  onRefreshCodex,
  onConnectClaude,
  onRefreshClaude,
  onProfiles,
}: {
  profiles: ProfileSummary[];
  codex?: ConnectionSummary;
  claude?: ConnectionSummary;
  busy: boolean;
  connectionBusy: boolean;
  onRun: (input: CreateExperimentInput) => Promise<void>;
  onConnectCodex: () => Promise<void>;
  onRefreshCodex: () => Promise<void>;
  onConnectClaude: () => Promise<void>;
  onRefreshClaude: () => Promise<void>;
  onProfiles: () => void;
}) {
  const blindProfileVersionId = profiles.find(
    (candidate) => candidate.profileId === "blind-a5-a8-review",
  )?.profileVersionId;
  const teamAuditProfileVersionId = profiles.find(
    (candidate) => candidate.profileId === "team-composition-audit",
  )?.profileVersionId;
  const initialProtocol: ExperimentProtocol = teamAuditProfileVersionId
    ? "team-composition"
    : blindProfileVersionId
      ? "blind-a5-a8"
      : "standard";
  const [step, setStep] = useState(1);
  const [protocolKind, setProtocolKind] = useState<ExperimentProtocol>(initialProtocol);
  const [profileVersionId, setProfileVersionId] = useState(
    teamAuditProfileVersionId ?? blindProfileVersionId ?? profiles[0]?.profileVersionId ?? "",
  );
  const [profile, setProfile] = useState<EvaluationProfile | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [name, setName] = useState(
    teamAuditProfileVersionId
      ? "Codex team composition audit"
      : blindProfileVersionId
        ? "AI blind A5/A8 pilot"
        : "Pitch deck evidence experiment",
  );
  const [documents, setDocuments] = useState<DocumentCandidate[]>([]);
  const [documentIssues, setDocumentIssues] = useState<string[]>([]);
  const [documentBusy, setDocumentBusy] = useState(false);
  const [driveLink, setDriveLink] = useState("");
  const [selectedDimensions, setSelectedDimensions] = useState<string[]>([]);
  const [selectedJudges, setSelectedJudges] = useState<string[]>([]);
  const [repetitions, setRepetitions] = useState(1);
  const [mode, setMode] = useState<"efficient" | "detailed">(
    teamAuditProfileVersionId || blindProfileVersionId ? "detailed" : "efficient",
  );
  const [concurrency, setConcurrency] = useState(teamAuditProfileVersionId ? 4 : blindProfileVersionId ? 20 : 1);
  const [fields, setFields] = useState<OutputField[]>(["score"]);
  const [formats, setFormats] = useState<ExportFormat[]>(["xlsx", "csv", "json", "pdf"]);
  const [customInstruction, setCustomInstruction] = useState("");
  const [executionEngine, setExecutionEngine] = useState<"Codex" | "Claude">(
    codex?.status === "ready" ? "Codex" : claude?.status === "ready" ? "Claude" : "Codex",
  );
  const profileSummary = profiles.find(
    (candidate) => candidate.profileVersionId === profileVersionId,
  );

  useEffect(() => {
    if (!profileVersionId) return;
    setProfile(null);
    setProfileError(null);
    void getProfileDefinition(profileVersionId)
      .then((next) => {
        setProfile(next);
        setSelectedDimensions(next.dimensions.map((dimension) => dimension.dimension_id));
        setSelectedJudges(next.judges.map((judge) => judge.judge_id));
        setFields(
          next.default_output_fields.length ? next.default_output_fields : ["score"],
        );
      })
      .catch((nextError) => setProfileError(errorMessage(nextError)));
  }, [profileVersionId]);

  const chooseProtocol = (next: ExperimentProtocol) => {
    setProtocolKind(next);
    if (next === "blind-a5-a8") {
      if (blindProfileVersionId) setProfileVersionId(blindProfileVersionId);
      setExecutionEngine("Codex");
      setMode("detailed");
      setRepetitions(1);
      setConcurrency(20);
      setName("AI blind A5/A8 pilot");
    } else if (next === "team-composition") {
      if (teamAuditProfileVersionId) setProfileVersionId(teamAuditProfileVersionId);
      setExecutionEngine("Codex");
      setMode("detailed");
      setRepetitions(1);
      setConcurrency(4);
      setName("Codex team composition audit");
    } else {
      const standardProfile = profiles.find(
        (candidate) =>
          candidate.profileId !== "blind-a5-a8-review" &&
          candidate.profileId !== "team-composition-audit",
      );
      if (standardProfile) setProfileVersionId(standardProfile.profileVersionId);
      setName("Pitch deck evidence experiment");
    }
  };

  useEffect(() => {
    if (!profiles.length) {
      setProfileVersionId("");
    } else if (!profiles.some((candidate) => candidate.profileVersionId === profileVersionId)) {
      setProfileVersionId(profiles[0].profileVersionId);
    }
  }, [profiles, profileVersionId]);

  useEffect(() => {
    if (protocolKind !== "standard") return;
    const selected = executionEngine === "Codex" ? codex : claude;
    const alternative = executionEngine === "Codex" ? claude : codex;
    if (selected?.status !== "ready" && alternative?.status === "ready") {
      setExecutionEngine(executionEngine === "Codex" ? "Claude" : "Codex");
    }
  }, [claude, codex, executionEngine, protocolKind]);

  const addDocuments = async (source: "local-files" | "folder") => {
    setDocumentBusy(true);
    setDocumentIssues([]);
    try {
      const inspection = await pickLocalDocuments(source);
      if (!inspection) return;
      setDocumentIssues(inspection.issues.map((issue) => `${issue.displayName}: ${issue.message}`));
      setDocuments((current) => {
        const byHash = new Map(current.map((document) => [document.contentHash, document]));
        for (const document of inspection.documents) {
          if (document.validationStatus === "ready" && !byHash.has(document.contentHash)) {
            byHash.set(document.contentHash, document);
          }
        }
        return [...byHash.values()];
      });
    } catch (nextError) {
      setDocumentIssues([errorMessage(nextError)]);
    } finally {
      setDocumentBusy(false);
    }
  };

  const addGoogleDriveDocuments = async () => {
    if (!driveLink.trim()) {
      setDocumentIssues(["Paste a public Google Drive folder link first."]);
      return;
    }
    setDocumentBusy(true);
    setDocumentIssues([]);
    try {
      const inspection = await importPublicGoogleDriveFolder(driveLink.trim());
      setDocumentIssues(inspection.issues.map((issue) => `${issue.displayName}: ${issue.message}`));
      setDocuments((current) => {
        const byHash = new Map(current.map((document) => [document.contentHash, document]));
        for (const document of inspection.documents) {
          if (document.validationStatus === "ready" && !byHash.has(document.contentHash)) {
            byHash.set(document.contentHash, document);
          }
        }
        return [...byHash.values()];
      });
    } catch (nextError) {
      setDocumentIssues([errorMessage(nextError)]);
    } finally {
      setDocumentBusy(false);
    }
  };

  if (!profileSummary) {
    return (
      <Message kind="warning">
        No evaluation profile is available.{" "}
        <button className="link-button" type="button" onClick={onProfiles}>
          Build one with Scout
        </button>
      </Message>
    );
  }
  if (profileError) return <Message kind="error">{profileError}</Message>;
  if (!profile) return <LoadingState />;

  const blindPairs = inspectBlindPairs(documents);
  const taskCount =
    protocolKind === "team-composition"
      ? documents.length
      : protocolKind === "blind-a5-a8"
      ? blindPairs.pairCount * 9
      : documents.length *
        selectedJudges.length *
        repetitions *
        (mode === "detailed" ? selectedDimensions.length : 1);
  const canContinue =
    step === 1
      ? Boolean(profile)
      : step === 2
        ? documents.length > 0 &&
          (protocolKind !== "blind-a5-a8" || blindPairs.issues.length === 0)
        : selectedDimensions.length > 0 &&
          selectedJudges.length > 0 &&
          fields.includes("score") &&
          formats.length > 0;
  const selectedConnection = executionEngine === "Codex" ? codex : claude;
  const selectedEngineName = executionEngine === "Codex" ? "Codex" : "Claude Code";
  const ready = selectedConnection?.status === "ready";

  const toggle = (values: string[], value: string, setValues: (next: string[]) => void) => {
    setValues(values.includes(value) ? values.filter((item) => item !== value) : [...values, value]);
  };

  const submit = () =>
    onRun({
      name,
      profileVersionId,
      executionEngine,
      sourceType: documents[0]?.sourceType ?? "local-files",
      outputFormats: formats,
      documents: documents.map(({ sourcePath, sourceType }) => ({ sourcePath, sourceType })),
      selectedDimensionIds: selectedDimensions,
      selectedJudgeIds: selectedJudges,
      repetitions,
      evaluationMode: mode,
      requestedOutputFields: fields,
      customOutputInstruction: customInstruction.trim() || null,
      concurrency,
      protocolKind: protocolKind === "team-composition" ? "standard" : protocolKind,
    });

  return (
    <div className="new-flow">
      <section className="quick-connect panel" aria-label="Evaluation engine connections">
        <div>
          <p className="eyebrow">Ready to evaluate</p>
          <strong>Connect an engine before starting the run</strong>
        </div>
        {([
          ["Codex", "ChatGPT", codex, onConnectCodex, onRefreshCodex],
          ["Claude", "Claude", claude, onConnectClaude, onRefreshClaude],
        ] as const).map(([engine, account, connection, connect, refresh]) => (
          <div className="quick-connect-provider" key={engine}>
            <span className={`provider-mark ${engine === "Codex" ? "codex-mark" : "claude-mark"}`}>
              {engine === "Codex" ? "C" : "A"}
            </span>
            <span>
              <strong>{engine === "Codex" ? "Codex" : "Claude Code"}</strong>
              <small>{providerConnectionLabel(engine === "Codex" ? "Codex" : "Claude Code", connection)}</small>
            </span>
            {connection?.status === "ready" ? (
              <StatusBadge status="ready" />
            ) : (
              <button
                className="compact-connect-button"
                type="button"
                disabled={connectionBusy}
                onClick={() => void connect()}
              >
                Connect {account}
              </button>
            )}
            <button
              className="icon-button"
              type="button"
              aria-label={`Check ${engine === "Codex" ? "Codex" : "Claude Code"} connection`}
              disabled={connectionBusy}
              onClick={() => void refresh()}
            >
              <Icon className={connectionBusy ? "spin" : ""} name="refresh" />
            </button>
          </div>
        ))}
      </section>

      <ol className="stepper" aria-label="Experiment setup progress">
        {["Profile", "Documents", "Configure", "Confirm"].map((label, index) => (
          <li className={step === index + 1 ? "active" : step > index + 1 ? "done" : ""} key={label}>
            <button type="button" disabled={index + 1 > step} onClick={() => setStep(index + 1)}>
              <span>{step > index + 1 ? "✓" : index + 1}</span>
              {label}
            </button>
          </li>
        ))}
      </ol>

      {step === 1 ? (
        <section className="panel flow-panel">
          <p className="eyebrow">Step 1</p>
          <h2>Choose the experiment protocol</h2>
          <div className="profile-choice-list">
            <button
              className={`selection-card ${protocolKind === "team-composition" ? "selected" : ""}`}
              type="button"
              disabled={!teamAuditProfileVersionId}
              onClick={() => chooseProtocol("team-composition")}
            >
              <div className="selection-icon"><Icon name="profile" /></div>
              <div>
                <span className="small-badge">Evidence-first · independently verified</span>
                <h3>Team Composition Audit</h3>
                <p>
                  Codex reads every rendered page twice in fresh threads. A third fresh thread
                  adjudicates disagreements before anything is exported.
                </p>
                <small>1 queued task per PDF · 2–3 visual Codex passes · no false-zero fallback</small>
              </div>
              {protocolKind === "team-composition" ? <Icon name="check" /> : null}
            </button>
            <button
              className={`selection-card ${protocolKind === "blind-a5-a8" ? "selected" : ""}`}
              type="button"
              disabled={!blindProfileVersionId}
              onClick={() => chooseProtocol("blind-a5-a8")}
            >
              <div className="selection-icon"><Icon name="experiment" /></div>
              <div>
                <span className="small-badge">Human-comparable · phase isolated</span>
                <h3>Blind A5/A8 comparison</h3>
                <p>
                  Four independent 1–7 reviews per deck, then one score-blind X/Y
                  classification after every rubric task is sealed.
                </p>
                <small>9 fresh Terra-medium turns per pair · visual PDF pages + text</small>
              </div>
              {protocolKind === "blind-a5-a8" ? <Icon name="check" /> : null}
            </button>
            <button
              className={`selection-card ${protocolKind === "standard" ? "selected" : ""}`}
              type="button"
              onClick={() => chooseProtocol("standard")}
            >
              <div className="selection-icon"><Icon name="profile" /></div>
              <div>
                <span className="small-badge">Flexible</span>
                <h3>Standard evaluation</h3>
                <p>Choose any profile, dimensions, judges, repetitions, and evaluation mode.</p>
              </div>
              {protocolKind === "standard" ? <Icon name="check" /> : null}
            </button>
          </div>
          <div className="config-heading">
            <div>
              <h3>{protocolKind === "standard" ? "Evaluation profile" : "Locked review profile"}</h3>
              <p>
                {protocolKind === "blind-a5-a8"
                  ? "This reproduces the official human-review rubric without persona variation."
                  : protocolKind === "team-composition"
                    ? "The count definitions, evidence rules, model, and independent-pass structure are locked."
                    : "Choose the reusable scoring setup for this experiment."}
              </p>
            </div>
          </div>
          <div className="profile-choice-list">
            {profiles
              .filter((candidate) =>
                protocolKind === "blind-a5-a8"
                  ? candidate.profileId === "blind-a5-a8-review"
                  : protocolKind === "team-composition"
                    ? candidate.profileId === "team-composition-audit"
                    : candidate.profileId !== "blind-a5-a8-review" &&
                      candidate.profileId !== "team-composition-audit",
              )
              .map((candidate) => (
              <button
                className={`selection-card ${
                  candidate.profileVersionId === profileVersionId ? "selected" : ""
                }`}
                key={candidate.profileVersionId}
                type="button"
                disabled={protocolKind !== "standard"}
                onClick={() => setProfileVersionId(candidate.profileVersionId)}
              >
                <div className="selection-icon">
                  <Icon name="profile" />
                </div>
                <div>
                  <span className="small-badge">
                    {candidate.isSystem ? "Default · read only" : "Scout profile"}
                  </span>
                  <h3>{candidate.name}</h3>
                  <p>{candidate.purpose}</p>
                  <small>
                    {candidate.dimensionCount} dimensions · {candidate.judgeCount} judges · profile
                    v{candidate.version}
                  </small>
                </div>
                {candidate.profileVersionId === profileVersionId ? <Icon name="check" /> : null}
              </button>
            ))}
          </div>
          <Message kind="info">
            {protocolKind === "blind-a5-a8" ? (
              <span>
                X/Y filenames are neutral. The app never imports the A5/A8 truth key during
                evaluation, and classification receives no rubric results.
              </span>
            ) : protocolKind === "team-composition" ? (
              <span>
                The old OCR/vision guesses are not imported. This workflow starts from the original
                PDF pages and records names, printed titles, categories, page citations, uncertainty,
                and independent-pass agreement.
              </span>
            ) : (
              <span>
                The selected profile version stays attached to this experiment.{" "}
                <button className="link-button" type="button" onClick={onProfiles}>
                  Build another profile from Excel or PDF
                </button>
              </span>
            )}
          </Message>
        </section>
      ) : null}

      {step === 2 ? (
        <section className="panel flow-panel">
          <p className="eyebrow">Step 2</p>
          <h2>Add genuine PDF input</h2>
          <p className="section-copy">
            {protocolKind === "blind-a5-a8"
              ? "Choose a pilot subset or the official deck folder. Files must form complete P###-X.pdf / P###-Y.pdf pairs."
              : protocolKind === "team-composition"
                ? "Choose the original pitch decks. Each PDF becomes one evidence-locked composition audit; prior machine outputs are never supplied to Codex."
              : "Add PDFs from this Mac or paste a Google Drive folder shared with Anyone with the link."}{" "}
            Every PDF is validated, fingerprinted, and copied into managed read-only storage.
          </p>
          <div className="document-actions">
            <button
              className="primary-button"
              type="button"
              disabled={documentBusy}
              onClick={() => void addDocuments("local-files")}
            >
              <Icon name="document" />
              Choose PDF files
            </button>
            <button
              className="secondary-button"
              type="button"
              disabled={documentBusy}
              onClick={() => void addDocuments("folder")}
            >
              <Icon name="folder" />
              Choose PDF folder
            </button>
          </div>
          <div className="drive-import">
            <label className="field-label" htmlFor="drive-folder-link">
              Public Google Drive folder
              <div className="drive-import-controls">
                <input
                  id="drive-folder-link"
                  type="url"
                  value={driveLink}
                  onChange={(event) => setDriveLink(event.target.value)}
                  placeholder="https://drive.google.com/drive/folders/…"
                />
                <button
                  className="secondary-button"
                  type="button"
                  disabled={documentBusy || !driveLink.trim()}
                  onClick={() => void addGoogleDriveDocuments()}
                >
                  <Icon name="folder" />
                  {documentBusy ? "Importing PDFs…" : "Import all PDFs"}
                </button>
              </div>
              <small>
                Restricted folders are rejected. Subfolders are included when they are also
                publicly accessible.
              </small>
            </label>
          </div>
          {documents.length ? (
            <div className="document-table">
              <div className="table-heading">
                <span>{documents.length} ready PDF{documents.length === 1 ? "" : "s"}</span>
                <span>{formatBytes(documents.reduce((sum, item) => sum + item.fileSize, 0))}</span>
              </div>
              {documents.map((document) => (
                <div className="document-row" key={document.contentHash}>
                  <span className="document-state">
                    <Icon name="check" />
                  </span>
                  <span>
                    <strong>{document.displayName}</strong>
                    <small>
                      {document.pageCount} pages · {formatBytes(document.fileSize)}
                    </small>
                  </span>
                  <button
                    className="icon-button"
                    type="button"
                    aria-label={`Remove ${document.displayName}`}
                    onClick={() =>
                      setDocuments((current) =>
                        current.filter((item) => item.contentHash !== document.contentHash),
                      )
                    }
                  >
                    <Icon name="remove" />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="document-empty">
              <Icon name="document" />
              <strong>No PDFs added yet</strong>
              <span>Choose PDF files or import a public Google Drive folder to continue.</span>
            </div>
          )}
          {protocolKind === "blind-a5-a8" && documents.length ? (
            blindPairs.issues.length ? (
              blindPairs.issues.map((issue) => (
                <Message kind="warning" key={issue}>{issue}</Message>
              ))
            ) : (
              <Message kind="success">
                {blindPairs.pairCount} complete pair{blindPairs.pairCount === 1 ? "" : "s"} ready ·{" "}
                {blindPairs.pairCount * 8} isolated rubric turns, then {blindPairs.pairCount} score-blind classifications.
              </Message>
            )
          ) : null}
          {protocolKind === "team-composition" && documents.length ? (
            <Message kind="success">
              {documents.length} deck{documents.length === 1 ? "" : "s"} ready · two independent
              full-deck Codex passes per PDF, with adjudication only where core fields disagree.
            </Message>
          ) : null}
          {documentIssues.map((issue) => (
            <Message kind="warning" key={issue}>
              {issue}
            </Message>
          ))}
        </section>
      ) : null}

      {step === 3 ? (
        <section className="panel flow-panel">
          <p className="eyebrow">Step 3</p>
          <h2>Configure exactly what the evaluation engine will evaluate</h2>
          {protocolKind === "blind-a5-a8" ? (
            <Message kind="info">
              Protocol-locked: Terra at medium reasoning, one neutral judge, one fresh thread for
              each rubric, and a separate score-blind classification phase. Concurrency changes
              throughput only; it does not share context.
            </Message>
          ) : protocolKind === "team-composition" ? (
            <Message kind="info">
              Protocol-locked: Codex visual input, all PDF pages, two independent fresh threads,
              strict evidence/count reconciliation, and a third fresh adjudication thread on disagreement.
              Concurrency changes throughput only.
            </Message>
          ) : null}
          <div className="config-section">
            <div className="config-heading">
              <div>
                <h3>Dimensions</h3>
                <p>Only selected dimensions enter the prompt and schema.</p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setSelectedDimensions(profile.dimensions.map((dimension) => dimension.dimension_id))
                }
                disabled={protocolKind !== "standard"}
              >
                Select all
              </button>
            </div>
            <div className="choice-grid">
              {profile.dimensions.map((dimension) => {
                return (
                  <label className="choice-card" key={dimension.dimension_id}>
                    <input
                      type="checkbox"
                      checked={selectedDimensions.includes(dimension.dimension_id)}
                      disabled={protocolKind !== "standard"}
                      onChange={() =>
                        toggle(selectedDimensions, dimension.dimension_id, setSelectedDimensions)
                      }
                    />
                    <span>
                      <strong>{dimension.name}</strong>
                      <small>{dimension.description}</small>
                      {dimension.dimension_id === "visual_deck_quality" ? (
                        <em>Uses ordered rendered PDF pages.</em>
                      ) : null}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
          <div className="config-section">
            <div className="config-heading">
              <div>
                <h3>Judges</h3>
                <p>Each judge receives a fresh independent thread.</p>
              </div>
              <button
                type="button"
                disabled={protocolKind !== "standard"}
                onClick={() => setSelectedJudges(profile.judges.map((judge) => judge.judge_id))}
              >
                Select all
              </button>
            </div>
            <div className="judge-grid">
              {profile.judges.map((judge) => (
                <label className="judge-card" key={judge.judge_id}>
                  <input
                    type="checkbox"
                    checked={selectedJudges.includes(judge.judge_id)}
                    disabled={protocolKind !== "standard"}
                    onChange={() => toggle(selectedJudges, judge.judge_id, setSelectedJudges)}
                  />
                  <span>
                    <strong>{judge.name}</strong>
                    <small>{judge.role}</small>
                  </span>
                </label>
              ))}
            </div>
          </div>
          <div className="config-section">
            <div className="config-heading">
              <div>
                <h3>Evaluation engine</h3>
                <p>Choose which connected provider will run every independent task.</p>
              </div>
            </div>
            <div className="engine-choice-grid">
              {([
                ["Codex", codex, "OpenAI · ChatGPT sign-in"],
                ["Claude", claude, "Anthropic · Claude Code sign-in"],
              ] as const).map(([engine, connection, description]) => (
                <button
                  className={`engine-choice ${executionEngine === engine ? "selected" : ""}`}
                  key={engine}
                  type="button"
                  disabled={protocolKind !== "standard" && engine !== "Codex"}
                  onClick={() => setExecutionEngine(engine)}
                >
                  <span className={`provider-mark ${engine === "Codex" ? "codex-mark" : "claude-mark"}`}>
                    {engine === "Codex" ? "C" : "A"}
                  </span>
                  <span>
                    <strong>{engine === "Codex" ? "Codex" : "Claude Code"}</strong>
                    <small>{description}</small>
                    <small>Default model: {connectionModelLabel(connection, engine)}</small>
                    <em>{providerConnectionLabel(engine === "Codex" ? "Codex" : "Claude Code", connection)}</em>
                  </span>
                  <StatusBadge status={connection?.status ?? "not-checked"} />
                </button>
              ))}
            </div>
          </div>
          <div className="config-columns">
            <div className="config-section compact">
              <h3>Run shape</h3>
              <label className="field-label">
                Evaluation mode
                <select
                  value={mode}
                  disabled={protocolKind !== "standard"}
                  onChange={(event) => setMode(event.target.value as typeof mode)}
                >
                  <option value="efficient">Efficient — all selected dimensions together</option>
                  <option value="detailed">Detailed — one dimension per task</option>
                </select>
              </label>
              <label className="field-label">
                Repetitions
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={repetitions}
                  disabled={protocolKind !== "standard"}
                  onChange={(event) => setRepetitions(clamp(Number(event.target.value), 1, 20))}
                />
              </label>
              <label className="field-label">
                Evaluations at once
                <select
                  value={concurrency}
                  onChange={(event) => setConcurrency(Number(event.target.value))}
                >
                  {Array.from({ length: 20 }, (_, index) => index + 1).map((value) => (
                    <option value={value} key={value}>
                      {value}
                    </option>
                  ))}
                </select>
                <small>Choose 1–20. Higher values use more provider capacity.</small>
              </label>
            </div>
            {protocolKind === "team-composition" ? (
              <div className="config-section compact">
                <h3>Locked result contract</h3>
                <p>
                  Team/advisor pages, total team count, explicit founders, printed titles,
                  C-suite, female presentation, page evidence, confidence, and verification status.
                </p>
                <small>No score is generated and no prior extraction is shown to Codex.</small>
              </div>
            ) : (
              <div className="config-section compact">
                <h3>Profile result fields</h3>
                {Array.from(new Set<OutputField>(["score", ...profile.default_output_fields])).map(
                  (field) => (
                    <label className="inline-check" key={field}>
                      <input
                        type="checkbox"
                        checked={fields.includes(field)}
                        disabled={field === "score"}
                        onChange={() => toggle(fields, field, (next) => setFields(next as OutputField[]))}
                      />
                      <span>{titleCase(field)}</span>
                    </label>
                  ),
                )}
                <label className="field-label">
                  Optional instruction
                  <textarea
                    rows={3}
                    value={customInstruction}
                    onChange={(event) => setCustomInstruction(event.target.value)}
                    placeholder="For example: focus on dated customer evidence."
                  />
                </label>
              </div>
            )}
            <div className="config-section compact">
              <h3>Report formats</h3>
              {(["xlsx", "csv", "json", "pdf"] as ExportFormat[]).map((format) => (
                <label className="inline-check" key={format}>
                  <input
                    type="checkbox"
                    checked={formats.includes(format)}
                    onChange={() =>
                      toggle(formats, format, (next) => setFormats(next as ExportFormat[]))
                    }
                  />
                  <span>{format === "xlsx" ? "Excel (.xlsx)" : format.toUpperCase()}</span>
                </label>
              ))}
            </div>
          </div>
        </section>
      ) : null}

      {step === 4 ? (
        <section className="panel flow-panel confirm-panel">
          <p className="eyebrow">Step 4</p>
          <h2>Confirm the real workload</h2>
          <label className="field-label experiment-name">
            Experiment name
            <input value={name} onChange={(event) => setName(event.target.value)} />
          </label>
          <div className="confirm-metrics">
            <Metric
              label={protocolKind === "blind-a5-a8" ? "Pairs" : "PDFs"}
              value={protocolKind === "blind-a5-a8" ? blindPairs.pairCount : documents.length}
            />
            {protocolKind === "team-composition" ? (
              <>
                <Metric label="Independent passes" value={2} />
                <Metric label="Adjudication" value="On disagreement" />
                <Metric label="Prior guesses supplied" value={0} />
              </>
            ) : (
              <>
                <Metric label="Dimensions" value={selectedDimensions.length} />
                <Metric label="Judges" value={selectedJudges.length} />
                <Metric label="Repetitions" value={repetitions} />
              </>
            )}
            <Metric label="Evaluation tasks" value={taskCount} />
          </div>
          <dl className="confirm-list">
            <div>
              <dt>Protocol</dt>
              <dd>
                {protocolKind === "blind-a5-a8"
                  ? "Blind A5/A8 · rubric phase → score-blind classification phase"
                  : protocolKind === "team-composition"
                    ? "Team Composition Audit · two independent passes → disagreement adjudication"
                    : "Standard evaluation"}
              </dd>
            </div>
            <div>
              <dt>Profile</dt>
              <dd>{profile.name} v{profile.version}</dd>
            </div>
            <div>
              <dt>Execution</dt>
              <dd>
                {protocolKind === "team-composition"
                  ? `${selectedEngineName} · evidence audit · ${concurrency} concurrent PDFs`
                  : `${selectedEngineName} · ${titleCase(mode)} · ${concurrency} concurrent`}
              </dd>
            </div>
            <div>
              <dt>Connection</dt>
              <dd>{connectionLabel(selectedEngineName, selectedConnection)}</dd>
            </div>
            <div>
              <dt>Model</dt>
              <dd>{connectionModelLabel(selectedConnection, executionEngine)}</dd>
            </div>
            <div>
              <dt>Document representation</dt>
              <dd>
                {executionEngine === "Claude"
                  ? "Read-only local PDF with extracted text"
                  : protocolKind === "team-composition"
                    ? "Every page rendered in source order at 1100 px and reviewed independently 2–3 times, plus extracted text"
                    : "Every page rendered in source order at 1100 px, plus extracted text"}
              </dd>
            </div>
            <div>
              <dt>Reports</dt>
              <dd>{formats.map((format) => format.toUpperCase()).join(", ")}</dd>
            </div>
          </dl>
          {!ready ? (
            <Message kind="warning">
              <span>
                {selectedEngineName} is not ready before this run can start.{" "}
                <button
                  className="link-button"
                  type="button"
                  disabled={connectionBusy}
                  onClick={() =>
                    void (executionEngine === "Codex" ? onConnectCodex() : onConnectClaude())
                  }
                >
                  Connect
                </button>
                {" · "}
                <button
                  className="link-button"
                  type="button"
                  disabled={connectionBusy}
                  onClick={() =>
                    void (executionEngine === "Codex" ? onRefreshCodex() : onRefreshClaude())
                  }
                >
                  {connectionBusy ? "Checking…" : "Check again"}
                </button>
              </span>
            </Message>
          ) : (
            <Message kind="success">
              {selectedEngineName} is ready. Each evaluation runs independently and saves its progress
              automatically.
            </Message>
          )}
          <button
            className="run-button"
            type="button"
            disabled={busy || !ready || !name.trim() || taskCount === 0}
            onClick={() => void submit()}
          >
            <Icon name="play" />
            {busy
              ? "Creating the local queue…"
              : `Run ${taskCount} real evaluation task${taskCount === 1 ? "" : "s"}`}
          </button>
        </section>
      ) : null}

      <div className="flow-actions">
        <button
          className="secondary-button"
          type="button"
          disabled={step === 1 || busy}
          onClick={() => setStep((current) => Math.max(1, current - 1))}
        >
          Back
        </button>
        {step < 4 ? (
          <button
            className="primary-button"
            type="button"
            disabled={!canContinue || busy}
            onClick={() => setStep((current) => Math.min(4, current + 1))}
          >
            Continue
            <Icon name="arrow" />
          </button>
        ) : null}
      </div>
    </div>
  );
}

function ExperimentsView({
  experiments,
  detail,
  selected,
  busy,
  onOpen,
  onNew,
  onStatus,
  onRetry,
  onExport,
}: {
  experiments: ExperimentSummary[];
  detail: ExperimentDetail | null;
  selected?: ExperimentSummary;
  busy: boolean;
  onOpen: (id: string) => void;
  onNew: () => void;
  onStatus: (
    id: string,
    status: Extract<ExperimentStatus, "running" | "paused" | "cancelled">,
  ) => Promise<void>;
  onRetry: (id: string) => Promise<void>;
  onExport: (id: string, format: ExportFormat) => Promise<void>;
}) {
  if (!experiments.length) {
    return (
      <div className="empty-panel panel">
        <Icon name="experiment" />
        <h2>No experiment history</h2>
        <p>Dummy runs have been removed. Your first genuine run will appear here.</p>
        <button className="primary-button" type="button" onClick={onNew}>
          New experiment
        </button>
      </div>
    );
  }
  return (
    <div className="experiments-layout">
      <aside className="experiment-list panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">Experiment history</p>
            <h2>{experiments.length} experiment{experiments.length === 1 ? "" : "s"}</h2>
          </div>
          <button className="icon-button" type="button" onClick={onNew}>
            <Icon name="add" />
          </button>
        </div>
        {experiments.map((experiment) => (
          <button
            className={`experiment-list-item ${
              selected?.experimentId === experiment.experimentId ? "selected" : ""
            }`}
            type="button"
            key={experiment.experimentId}
            onClick={() => onOpen(experiment.experimentId)}
          >
            <span>
              <strong>{experiment.name}</strong>
              <small>
                {experiment.documentCount} PDF{experiment.documentCount === 1 ? "" : "s"} ·{" "}
                {experiment.completedTasks}/{experiment.totalTasks} completed
              </small>
            </span>
            <StatusBadge status={experiment.status} />
          </button>
        ))}
      </aside>
      <section className="experiment-detail panel">
        {detail && selected?.experimentId === detail.experiment.experimentId ? (
          <ExperimentDetailView
            detail={detail}
            busy={busy}
            onStatus={onStatus}
            onRetry={onRetry}
            onExport={onExport}
          />
        ) : (
          <LoadingState />
        )}
      </section>
    </div>
  );
}

function ExperimentDetailView({
  detail,
  busy,
  onStatus,
  onRetry,
  onExport,
}: {
  detail: ExperimentDetail;
  busy: boolean;
  onStatus: (
    id: string,
    status: Extract<ExperimentStatus, "running" | "paused" | "cancelled">,
  ) => Promise<void>;
  onRetry: (id: string) => Promise<void>;
  onExport: (id: string, format: ExportFormat) => Promise<void>;
}) {
  const { experiment } = detail;
  const isTeamCompositionAudit = detail.profile.profile_id === "team-composition-audit";
  const dimensionNames = new Map(
    detail.profile.dimensions.map((dimension) => [dimension.dimension_id, dimension.name]),
  );
  const dimensionsById = new Map(
    detail.profile.dimensions.map((dimension) => [dimension.dimension_id, dimension]),
  );
  const rubricTasks = detail.tasks.filter((task) => task.taskKind === "rubric");
  const classificationTasks = detail.tasks.filter((task) => task.taskKind === "classification");
  const documentSummaries = detail.documents.map((document) => {
    const tasks = rubricTasks.filter((task) => task.documentId === document.documentId);
    const completedTasks = tasks.filter((task) => task.result);
    const failedTasks = tasks.filter((task) => task.status === "failed");
    const runningTasks = tasks.filter((task) => task.status === "running");
    const averageScore = !isTeamCompositionAudit && completedTasks.length
      ? completedTasks.reduce((total, task) => total + (task.result?.overall_score ?? 0), 0) /
        completedTasks.length
      : null;
    const status =
      completedTasks.length === tasks.length && tasks.length
        ? "completed"
        : runningTasks.length
          ? "running"
          : failedTasks.length && completedTasks.length + failedTasks.length === tasks.length
            ? "failed"
            : "queued";
    return {
      document,
      tasks,
      completedTasks,
      failedTasks,
      averageScore,
      status,
    };
  });
  const completedResults = rubricTasks.filter((task) => task.result);
  const overallAverage = !isTeamCompositionAudit && completedResults.length
    ? completedResults.reduce((total, task) => total + (task.result?.overall_score ?? 0), 0) /
      completedResults.length
    : null;
  const teamAuditsNeedingReview = isTeamCompositionAudit
    ? completedResults.filter((task) => task.result?.requires_human_review).length
    : 0;
  const settledDocumentCount = documentSummaries.filter(
    ({ tasks }) =>
      tasks.length > 0 &&
      tasks.every((task) => task.status === "completed" || task.status === "failed"),
  ).length;
  const estimatedRemainingMs =
    experiment.status === "running" &&
    experiment.startedAt &&
    settledDocumentCount > 0 &&
    settledDocumentCount < documentSummaries.length
      ? ((Date.now() - new Date(experiment.startedAt).getTime()) / settledDocumentCount) *
        (documentSummaries.length - settledDocumentCount)
      : null;
  const availableFormats: ExportFormat[] = ["xlsx", "csv", "pdf", "json"];
  return (
    <>
      <div className="detail-header">
        <div>
          <StatusBadge status={experiment.status} />
          <h2>{experiment.name}</h2>
          <p>
            {detail.profile.name} v{detail.profile.version} · {experiment.engineModel ?? "Model pending"}
          </p>
        </div>
        <div className="detail-actions">
          {experiment.status === "running" ? (
            <button
              className="secondary-button"
              type="button"
              disabled={busy}
              onClick={() => void onStatus(experiment.experimentId, "paused")}
            >
              <Icon name="pause" />
              Pause
            </button>
          ) : null}
          {experiment.status === "paused" ? (
            <button
              className="primary-button"
              type="button"
              disabled={busy}
              onClick={() => void onStatus(experiment.experimentId, "running")}
            >
              <Icon name="play" />
              Resume
            </button>
          ) : null}
          {["running", "paused", "queued"].includes(experiment.status) ? (
            <button
              className="danger-button"
              type="button"
              disabled={busy}
              onClick={() => void onStatus(experiment.experimentId, "cancelled")}
            >
              Cancel
            </button>
          ) : null}
          {experiment.failedTasks > 0 ? (
            <button
              className="secondary-button"
              type="button"
              disabled={busy || experiment.status === "running"}
              onClick={() => void onRetry(experiment.experimentId)}
            >
              <Icon name="refresh" />
              Retry failed
            </button>
          ) : null}
        </div>
      </div>

      <div className="progress-block">
        <div>
          <span>Evaluation progress</span>
          <span className="progress-estimate">
            {estimatedRemainingMs !== null ? (
              <small>About {formatDuration(estimatedRemainingMs)} remaining</small>
            ) : null}
            <strong>{Math.round(experiment.progressPercent)}%</strong>
          </span>
        </div>
        <div className="progress-track">
          <span style={{ width: `${experiment.progressPercent}%` }} />
        </div>
        <div className="task-counts">
          <span>{experiment.completedTasks} completed</span>
          <span>{experiment.runningTasks} running</span>
          <span>{experiment.waitingTasks} waiting</span>
          <span>{experiment.failedTasks} failed</span>
        </div>
      </div>
      {experiment.errorMessage ? <Message kind="warning">{experiment.errorMessage}</Message> : null}

      <section className="result-overview" aria-label="Experiment summary">
        <div>
          <strong>{detail.documents.length}</strong>
          <span>Documents</span>
        </div>
        <div>
          <strong>{experiment.completedTasks}</strong>
          <span>Completed evaluations</span>
        </div>
        <div>
          <strong>{experiment.failedTasks}</strong>
          <span>Need attention</span>
        </div>
        <div>
          <strong>
            {isTeamCompositionAudit
              ? teamAuditsNeedingReview
              : overallAverage === null
                ? "—"
                : overallAverage.toFixed(1)}
          </strong>
          <span>{isTeamCompositionAudit ? "Manual review flags" : "Average score"}</span>
        </div>
      </section>

      <section className="download-panel">
        <div className="download-copy">
          <p className="eyebrow">Reports</p>
          <h3>Download results</h3>
          <p>Every report is saved directly to your Downloads folder.</p>
        </div>
        <div className="download-actions">
          {availableFormats.map((format) => (
            <button
              className={format === "xlsx" ? "primary-button" : "secondary-button"}
              type="button"
              key={format}
              disabled={busy || experiment.completedTasks === 0}
              onClick={() => void onExport(experiment.experimentId, format)}
            >
              <Icon name="download" />
              {format === "xlsx" ? "Download Excel" : format.toUpperCase()}
            </button>
          ))}
        </div>
        {detail.exports.length ? (
          <div className="recent-downloads">
            <span>Recent downloads</span>
            <ul>
              {detail.exports.slice(0, 4).map((item) => (
                <li key={item.exportId}>
                  <strong>{item.format === "xlsx" ? "Excel" : item.format.toUpperCase()}</strong>
                  <span>{fileNameFromPath(item.filePath)}</span>
                  <small>{formatDate(item.createdAt)}</small>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>

      {detail.protocolKind === "blind-a5-a8" ? (
        <section className="detail-section document-results-section">
          <div className="section-title">
            <div>
              <p className="eyebrow">Phase 2 · score blind</p>
              <h3>A5/A8 pair classifications</h3>
            </div>
            <span>
              {classificationTasks.filter((task) => task.status === "completed").length} of{" "}
              {classificationTasks.length} complete
            </span>
          </div>
          <p className="section-help">
            These turns received only Deck X and Deck Y. Rubric scores and ground truth were not
            included in their task packages.
          </p>
          <div className="document-result-list">
            {classificationTasks.map((task) => (
              <details className="document-result-card" key={task.taskId}>
                <summary>
                  <span className="document-summary-copy">
                    <strong>{task.pairId ?? "Pair"}</strong>
                    <small>Fresh comparison thread · no score access</small>
                  </span>
                  <span className="document-summary-score">
                    <small>Predicted A8</small>
                    <strong>{task.result?.guessed_a8_deck_slot ?? "—"}</strong>
                  </span>
                  <StatusBadge status={task.status} />
                  <Icon name="arrow" />
                </summary>
                <div className="document-result-body">
                  {task.result?.guessed_a8_deck_slot ? (
                    <div className="judge-result-body">
                      <div className="dimension-result">
                        <div>
                          <strong>Confidence</strong>
                          <span>
                            {task.result.confidence_1to5} / 5 · {task.result.confidence_label}
                          </span>
                        </div>
                        <p><b>Rationale:</b> {task.result.rationale}</p>
                        <p><b>Deck X evidence:</b> {task.result.evidence_x}</p>
                        <p><b>Deck Y evidence:</b> {task.result.evidence_y}</p>
                      </div>
                    </div>
                  ) : (
                    <div className="inline-empty">
                      {task.errorMessage ?? task.progressMessage ?? "Waiting for the rubric phase."}
                    </div>
                  )}
                </div>
              </details>
            ))}
          </div>
        </section>
      ) : null}

      {isTeamCompositionAudit ? (
        <section className="detail-section document-results-section">
          <div className="section-title">
            <div>
              <p className="eyebrow">Evidence-first Codex audit</p>
              <h3>Founding team, C-suite, advisors, and female-presenting members</h3>
            </div>
            <span>
              {completedResults.length} of {rubricTasks.length} decks complete
            </span>
          </div>
          <p className="section-help">
            Each deck is read twice in independent fresh Codex threads. Disagreements are
            adjudicated in a third fresh thread and remain visibly flagged for review.
          </p>
          <div className="document-result-list">
            {rubricTasks.map((task) => {
              const result = task.result;
              const members = result?.team_members ?? [];
              const advisors = result?.advisors ?? [];
              return (
                <details className="document-result-card" key={task.taskId}>
                  <summary>
                    <span className="document-summary-copy">
                      <strong>{task.documentName}</strong>
                      <small>
                        {result
                          ? `${titleCase(result.team_page_status ?? "uncertain")} team page · ${result.source_pages_reviewed ?? "—"} pages reviewed`
                          : task.errorMessage ?? task.progressMessage ?? "Waiting for Codex"}
                      </small>
                    </span>
                    <span className="document-summary-score">
                      <small>Founding team</small>
                      <strong>{formatAuditCount(result?.founding_team_count)}</strong>
                    </span>
                    <StatusBadge status={task.status} />
                    <Icon name="arrow" />
                  </summary>
                  <div className="document-result-body">
                    {result ? (
                      <>
                        <div className="team-audit-metrics">
                          <Metric
                            label="All team members"
                            value={formatAuditCount(result.total_team_member_count)}
                          />
                          <Metric
                            label="Founding team"
                            value={formatAuditCount(result.founding_team_count)}
                          />
                          <Metric label="C-suite" value={formatAuditCount(result.c_suite_count)} />
                          <Metric label="Advisors" value={formatAuditCount(result.advisor_count)} />
                          <Metric
                            label="Female-presenting team"
                            value={formatAuditCount(result.female_presenting_team_member_count)}
                          />
                        </div>
                        <div className="task-counts team-audit-status-row">
                          <span>Team pages: {formatPageNumbers(result.team_page_numbers)}</span>
                          <span>Advisor pages: {formatPageNumbers(result.advisor_page_numbers)}</span>
                          <span>Confidence: {titleCase(result.confidence ?? "unknown")}</span>
                          <span>
                            Verification: {formatTeamAuditVerification(result.verification?.agreement)}
                          </span>
                        </div>
                        {result.requires_human_review ? (
                          <Message kind="warning">
                            Manual review required:{" "}
                            {(result.review_reasons ?? []).join("; ") ||
                              "Codex marked this result uncertain."}
                          </Message>
                        ) : (
                          <Message kind="success">
                            No manual review flag. All counts reconcile to named people and page
                            evidence.
                          </Message>
                        )}
                        <div className="judge-result-list team-audit-person-groups">
                          <div className="judge-result-card">
                            <div className="judge-result-body">
                              <h4>Team members ({members.length})</h4>
                              {members.length ? (
                                members.map((person, index) => (
                                  <TeamAuditPersonResult
                                    key={`${person.name_as_printed}-${person.page_number}-${index}`}
                                    person={person}
                                  />
                                ))
                              ) : (
                                <div className="inline-empty">
                                  No team roster was verified. This is reported as unknown, never
                                  as a zero count.
                                </div>
                              )}
                            </div>
                          </div>
                          <div className="judge-result-card">
                            <div className="judge-result-body">
                              <h4>Advisors ({advisors.length})</h4>
                              {advisors.length ? (
                                advisors.map((person, index) => (
                                  <TeamAuditPersonResult
                                    key={`${person.name_as_printed}-${person.page_number}-${index}`}
                                    person={person}
                                  />
                                ))
                              ) : (
                                <div className="inline-empty">No advisor roster was verified.</div>
                              )}
                            </div>
                          </div>
                        </div>
                        {result.notes ? (
                          <div className="document-output-field">
                            <strong>Codex notes</strong>
                            <p>{result.notes}</p>
                          </div>
                        ) : null}
                      </>
                    ) : (
                      <div className="inline-empty">
                        {task.errorMessage ?? task.progressMessage ?? "Waiting for Codex to begin."}
                      </div>
                    )}
                  </div>
                </details>
              );
            })}
          </div>
        </section>
      ) : null}

      {!isTeamCompositionAudit ? <section className="detail-section document-results-section">
        <div className="section-title">
          <div>
            <p className="eyebrow">Document results</p>
            <h3>One clear summary per document</h3>
          </div>
          <span>{completedResults.length} completed evaluation{completedResults.length === 1 ? "" : "s"}</span>
        </div>
        <p className="section-help">
          Open a document to inspect its judges, scores, evidence, and recommendations.
        </p>
        <div className="document-result-list">
          {documentSummaries.map(
            ({ document, tasks, completedTasks, failedTasks, averageScore, status }) => (
              <details className="document-result-card" key={document.documentId}>
                <summary>
                  <span className="document-summary-copy">
                    <strong>{document.displayName}</strong>
                    <small>
                      {completedTasks.length} of {tasks.length} evaluations complete
                      {failedTasks.length ? ` · ${failedTasks.length} failed` : ""}
                    </small>
                  </span>
                  <span className="document-summary-score">
                    <small>Average</small>
                    <strong>{averageScore === null ? "—" : averageScore.toFixed(1)}</strong>
                  </span>
                  <StatusBadge status={status} />
                  <Icon name="arrow" />
                </summary>
                <div className="document-result-body">
                  {completedTasks.length ? (
                    <div className="judge-result-list">
                      {completedTasks.map((task) => (
                        <details className="judge-result-card" key={task.taskId}>
                          <summary>
                            <span>
                              <strong>{task.judgeName}</strong>
                              <small>Repetition {task.repetition}</small>
                            </span>
                            <span className="score-pill">
                              {task.result?.overall_score?.toFixed(1) ?? "—"}
                            </span>
                            <Icon name="arrow" />
                          </summary>
                          <div className="judge-result-body">
                            {task.result?.dimension_results?.map((result) => (
                              <div className="dimension-result" key={result.dimension_id}>
                                <div>
                                  <strong>
                                    {dimensionNames.get(result.dimension_id) ??
                                      result.dimension_id}
                                  </strong>
                                  <span>
                                    {result.score.toFixed(1)} /{" "}
                                    {dimensionsById.get(result.dimension_id)?.score_max ?? 10}
                                  </span>
                                </div>
                                {result.subcriterion_results?.length ? (
                                  <div className="subcriterion-result-list">
                                    {result.subcriterion_results.map((subcriterion) => {
                                      const label =
                                        dimensionsById
                                          .get(result.dimension_id)
                                          ?.subcriteria.find(
                                            (candidate) =>
                                              candidate.subcriterion_id ===
                                              subcriterion.subcriterion_id,
                                          )?.name ?? subcriterion.subcriterion_id;
                                      return (
                                        <span key={subcriterion.subcriterion_id}>
                                          <small>{label}</small>
                                          <strong>
                                            {subcriterion.score.toFixed(1)} /{" "}
                                            {dimensionsById.get(result.dimension_id)?.score_max ??
                                              10}
                                          </strong>
                                        </span>
                                      );
                                    })}
                                  </div>
                                ) : null}
                                {detail.requestedOutputFields
                                  .filter(
                                    (field) =>
                                      field !== "score" && standardOutputFields.includes(field),
                                  )
                                  .map((field) => {
                                    const value = result[field];
                                    return typeof value === "string" && value.trim() ? (
                                      <p key={field}>
                                        <b>{titleCase(field)}:</b> {value}
                                      </p>
                                    ) : null;
                                  })}
                              </div>
                            ))}
                            {detail.requestedOutputFields
                              .filter((field) => !standardOutputFields.includes(field))
                              .map((field) => {
                                const value = task.result?.[field];
                                return typeof value === "string" && value.trim() ? (
                                  <div className="document-output-field" key={field}>
                                    <strong>{titleCase(field)}</strong>
                                    <p>{value}</p>
                                  </div>
                                ) : null;
                              })}
                          </div>
                        </details>
                      ))}
                    </div>
                  ) : (
                    <div className="inline-empty">
                      {failedTasks.length
                        ? "This document did not complete. Open technical details below to review the error."
                        : "This document is waiting for its first completed evaluation."}
                    </div>
                  )}
                  {failedTasks.length ? (
                    <Message kind="warning">
                      {failedTasks.length} evaluation{failedTasks.length === 1 ? "" : "s"} failed
                      for this document. You can retry failed work from the experiment controls.
                    </Message>
                  ) : null}
                </div>
              </details>
            ),
          )}
        </div>
        {!documentSummaries.length ? (
          <div className="inline-empty">No documents are attached to this experiment.</div>
        ) : null}
      </section> : null}

      <details className="technical-details">
        <summary>
          <span>
            <strong>Technical task details</strong>
            <small>
              {detail.tasks.length} queued evaluation task{detail.tasks.length === 1 ? "" : "s"}
            </small>
          </span>
          <Icon name="arrow" />
        </summary>
        <div className="technical-details-body">
          <div className="detail-meta">
            <span>
              {detail.selectedDimensionIds.length} dimension
              {detail.selectedDimensionIds.length === 1 ? "" : "s"}
            </span>
            <span>
              {detail.selectedJudgeIds.length} judge
              {detail.selectedJudgeIds.length === 1 ? "" : "s"}
            </span>
            <span>
              {detail.repetitions} repetition{detail.repetitions === 1 ? "" : "s"}
            </span>
            <span>{detail.concurrency} concurrent</span>
              <span>{detail.documentRepresentation}</span>
            <span>{titleCase(detail.protocolKind)}</span>
          </div>
          <div className="task-table">
            <div className="task-row task-head">
              <span>Document</span>
              <span>Judge</span>
              <span>Repetition</span>
              <span>Status</span>
            </div>
            {detail.tasks.map((task) => (
              <div className="task-row" key={task.taskId}>
                <span>
                  {task.taskKind === "classification"
                    ? `${task.pairId ?? task.documentName} · X/Y classification`
                    : task.documentName}
                </span>
                <span>{task.judgeName}</span>
                <span>{task.repetition}</span>
                <span>
                  <StatusBadge status={task.status} />
                  <small>{task.errorMessage ?? task.progressMessage}</small>
                </span>
              </div>
            ))}
          </div>
        </div>
      </details>
    </>
  );
}

function ProfilesWorkbench({
  profiles,
  onSaved,
}: {
  profiles: ProfileSummary[];
  onSaved: (outcome: SaveProfileOutcome) => void;
}) {
  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(null);
  const [workingProfile, setWorkingProfile] = useState<EvaluationProfile | null>(null);
  const [scoutOpen, setScoutOpen] = useState(false);
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [validationMessages, setValidationMessages] = useState<string[]>([]);
  const [newProfileDialogOpen, setNewProfileDialogOpen] = useState(false);
  const [newProfileName, setNewProfileName] = useState("");
  const [editorInstance, setEditorInstance] = useState(0);

  useEffect(() => {
    if (selectedVersionId || workingProfile || !profiles.length) return;
    void openSavedProfile(profiles[0].profileVersionId);
  }, [profiles, selectedVersionId, workingProfile]);

  const openSavedProfile = async (profileVersionId: string) => {
    setProfileBusy(true);
    setProfileError(null);
    try {
      const profile = await getProfileDefinition(profileVersionId);
      setSelectedVersionId(profileVersionId);
      setWorkingProfile(normalizeProfileForEditor(profile));
      setEditorInstance((current) => current + 1);
      setScoutOpen(false);
      setValidationMessages([]);
    } catch (nextError) {
      setProfileError(errorMessage(nextError));
    } finally {
      setProfileBusy(false);
    }
  };

  const openNewProfileDialog = () => {
    setNewProfileName("");
    setNewProfileDialogOpen(true);
  };

  const startBlank = () => {
    const name = newProfileName.trim();
    if (!name) return;
    setSelectedVersionId(null);
    setWorkingProfile(blankEvaluationProfile(name));
    setEditorInstance((current) => current + 1);
    setValidationMessages([]);
    setProfileError(null);
    setScoutOpen(false);
    setNewProfileDialogOpen(false);
  };

  const duplicateProfile = () => {
    if (!workingProfile) return;
    setSelectedVersionId(null);
    setWorkingProfile({
      ...normalizeProfileForEditor(workingProfile),
      profile_id: "",
      name: `${workingProfile.name || "Evaluation profile"} copy`,
      version: 0,
      read_only: false,
      source_pack_id: null,
    });
    setEditorInstance((current) => current + 1);
    setScoutOpen(false);
    setValidationMessages([]);
    setProfileError(null);
  };

  const updateProfile = (update: (profile: EvaluationProfile) => EvaluationProfile) => {
    setWorkingProfile((current) => (current ? update(current) : current));
  };

  const saveProfile = async () => {
    if (!workingProfile) return;
    setProfileBusy(true);
    setProfileError(null);
    setValidationMessages([]);
    try {
      const outcome = await saveEvaluationProfile({
        profile: {
          ...workingProfile,
          evaluator_instructions:
            workingProfile.prompt_template || workingProfile.evaluator_instructions,
        },
      });
      onSaved(outcome);
      setSelectedVersionId(outcome.profileVersionId);
      const saved = await getProfileDefinition(outcome.profileVersionId);
      setWorkingProfile(normalizeProfileForEditor(saved));
      setValidationMessages([
        `Version ${saved.version} saved and ready to use in an experiment.`,
      ]);
    } catch (nextError) {
      setProfileError(errorMessage(nextError));
    } finally {
      setProfileBusy(false);
    }
  };

  return (
    <div className="profile-workbench">
      <section className="profile-authoring">
        <div className="profile-authoring-toolbar panel">
          <div className="profile-toolbar-copy">
            <p className="eyebrow">Evaluation profile</p>
            <h2>{workingProfile?.name || "Create a profile"}</h2>
            <p>Set the criteria, instructions, judges, and result fields for an experiment.</p>
          </div>
          <div className="profile-toolbar-controls">
            <label className="profile-picker">
              <span>Open profile</span>
              <select
                value={selectedVersionId ?? ""}
                disabled={profileBusy}
                onChange={(event) => {
                  if (event.target.value) void openSavedProfile(event.target.value);
                }}
              >
                {!selectedVersionId ? <option value="">Unsaved profile</option> : null}
                {profiles.map((profile) => (
                  <option value={profile.profileVersionId} key={profile.profileVersionId}>
                    {profile.name} · v{profile.version}
                    {profile.isSystem ? " · Default" : ""}
                  </option>
                ))}
              </select>
            </label>
            <div className="toolbar-actions">
              <button className="secondary-button" type="button" onClick={openNewProfileDialog}>
                <Icon name="add" />
                New profile
              </button>
            {workingProfile ? (
              <>
                <button className="secondary-button" type="button" onClick={duplicateProfile}>
                  Duplicate
                </button>
                <button
                  className="secondary-button"
                  type="button"
                  onClick={() => setScoutOpen((current) => !current)}
                >
                  <Icon name="spark" />
                  {scoutOpen ? "Close Scout" : "Ask Scout"}
                </button>
                <button
                  className="primary-button"
                  type="button"
                  disabled={profileBusy || workingProfile.read_only}
                  onClick={() => void saveProfile()}
                >
                  <Icon name="check" />
                  {profileBusy ? "Saving…" : "Save profile"}
                </button>
              </>
            ) : null}
            </div>
          </div>
        </div>

        {profileError ? <Message kind="error">{profileError}</Message> : null}
        {workingProfile ? (
          <div className="profile-authoring-grid">
            <ProfileEditor
              key={editorInstance}
              profile={workingProfile}
              initialSection={selectedVersionId ? "details" : "rubric"}
              validationMessages={validationMessages}
              onChange={updateProfile}
            />
            <div
              className={`scout-drawer-layer ${scoutOpen ? "is-open" : ""}`}
              aria-hidden={!scoutOpen}
            >
              <ScoutChatPanel
                profile={workingProfile}
                onApply={(profile) => setWorkingProfile(normalizeProfileForEditor(profile))}
                onClose={() => setScoutOpen(false)}
              />
            </div>
          </div>
        ) : (
          <div className="profile-empty panel">
            <Icon name="profile" />
            <h2>Start with a form—not a file</h2>
            <p>
              Begin with a blank profile, open a saved one, or ask Scout to help you create it.
            </p>
            <button className="primary-button" type="button" onClick={openNewProfileDialog}>
              Create blank profile
            </button>
          </div>
        )}
      </section>
      {newProfileDialogOpen ? (
        <div className="modal-layer">
          <form
            className="name-profile-dialog panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="new-profile-title"
            onSubmit={(event) => {
              event.preventDefault();
              startBlank();
            }}
          >
            <div>
              <p className="eyebrow">New evaluation profile</p>
              <h2 id="new-profile-title">Name this profile</h2>
              <p>
                Give it a clear working name. You can edit the name later; the rubric editor opens
                next, and Scout stays closed until you ask for it.
              </p>
            </div>
            <label className="field-label">
              Profile name
              <input
                autoFocus
                value={newProfileName}
                onChange={(event) => setNewProfileName(event.target.value)}
                placeholder="For example: Cohort A8 pitch deck evaluation"
              />
            </label>
            <div className="dialog-actions">
              <button
                className="secondary-button"
                type="button"
                onClick={() => setNewProfileDialogOpen(false)}
              >
                Cancel
              </button>
              <button className="primary-button" type="submit" disabled={!newProfileName.trim()}>
                Continue to criteria
                <Icon name="arrow" />
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}

function ScoutChatPanel({
  profile,
  onApply,
  onClose,
}: {
  profile: EvaluationProfile;
  onApply: (profile: EvaluationProfile) => void;
  onClose: () => void;
}) {
  const [session, setSession] = useState<ScoutSessionSnapshot | null>(null);
  const [message, setMessage] = useState("");
  const [attachments, setAttachments] = useState<ScoutAttachmentSelection[]>([]);
  const [busy, setBusy] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const messagesRef = useRef<HTMLDivElement | null>(null);
  const profileKey = profile.profile_id || "blank-profile";
  const previousProfileKey = useRef(profileKey);

  useEffect(() => {
    let active = true;
    const shouldLinkBlankConversation =
      previousProfileKey.current === "blank-profile" && profileKey !== "blank-profile";
    const existingSessionId = shouldLinkBlankConversation ? session?.sessionId ?? null : null;
    if (!existingSessionId) setSession(null);
    previousProfileKey.current = profileKey;
    void getScoutSession(existingSessionId, profile.profile_id || null)
      .then((next) => {
        if (active) setSession(next);
      })
      .catch((nextError) => {
        if (active) setChatError(scoutErrorMessage(nextError));
      });
    return () => {
      active = false;
    };
  }, [profileKey]);

  useEffect(() => {
    const messages = messagesRef.current;
    if (!messages) return;
    messages.scrollTop = messages.scrollHeight;
  }, [session?.messages.length, session?.pendingApproval, busy]);

  const chooseAttachments = async () => {
    try {
      const selected = await pickScoutAttachments();
      if (selected) {
        setAttachments((current) => [
          ...current,
          ...selected.filter(
            (candidate) =>
              !current.some((existing) => existing.sourcePath === candidate.sourcePath),
          ),
        ]);
      }
    } catch (nextError) {
      setChatError(scoutErrorMessage(nextError));
    }
  };

  const sendMessage = async () => {
    if ((!message.trim() && !attachments.length) || busy) return;
    setBusy(true);
    setChatError(null);
    try {
      const outcome = await sendScoutMessage({
        sessionId: session?.sessionId ?? null,
        message,
        profile,
        attachments,
      });
      setSession(outcome.session);
      setMessage("");
      setAttachments([]);
    } catch (nextError) {
      setChatError(scoutErrorMessage(nextError));
    } finally {
      setBusy(false);
    }
  };

  const decide = async (decision: "approved" | "rejected", revise = false) => {
    if (!session?.pendingApproval || busy) return;
    setBusy(true);
    setChatError(null);
    try {
      const outcome = await decideScoutApproval(
        session.sessionId,
        session.pendingApproval.approvalId,
        decision,
      );
      setSession(outcome.session);
      if (outcome.appliedProfile) onApply(outcome.appliedProfile);
      if (revise) setMessage("Revise that proposal so that ");
    } catch (nextError) {
      setChatError(scoutErrorMessage(nextError));
    } finally {
      setBusy(false);
    }
  };

  const resetConversation = async () => {
    if (busy) return;
    setBusy(true);
    setChatError(null);
    try {
      await clearScoutSessions();
      const next = await getScoutSession(null, profile.profile_id || null);
      setSession(next);
      setMessage("");
      setAttachments([]);
    } catch (nextError) {
      setChatError(scoutErrorMessage(nextError));
    } finally {
      setBusy(false);
    }
  };

  return (
    <aside className="scout-chat panel">
      <div className="scout-chat-heading">
        <div className="scout-title">
          <span className="scout-mark">
            <Icon name="spark" />
          </span>
          <div>
          <p className="eyebrow">Profile assistant</p>
          <h2>Scout</h2>
          </div>
        </div>
        <div className="scout-heading-actions">
          <button
            className="scout-reset"
            type="button"
            disabled={busy}
            onClick={() => void resetConversation()}
          >
            <Icon name="refresh" />
            Reset
          </button>
          <button className="scout-close" type="button" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
      <p className="scout-intro">
        Build or improve this evaluation profile. Attach an Excel workbook or PDF whenever it
        contains useful criteria, scoring guidance, or judge examples.
      </p>
      {chatError ? <Message kind="error">{chatError}</Message> : null}
      <div className="scout-messages" aria-live="polite" ref={messagesRef}>
        {session?.messages.length ? (
          session.messages.map((item) => (
            <article className={`scout-message ${item.role}`} key={item.messageId}>
              <strong>{item.role === "user" ? "You" : "Scout"}</strong>
              <p>{item.content}</p>
              {item.attachments.length ? (
                <div className="attachment-chips">
                  {item.attachments.map((name) => (
                    <span key={name}>
                      <Icon name="document" />
                      {name}
                    </span>
                  ))}
                </div>
              ) : null}
            </article>
          ))
        ) : (
          <div className="scout-welcome">
            <Icon name="spark" />
            <p>
              Ask me to explain this profile, create a rubric, improve a prompt, design judges, or
              review an optional source.
            </p>
          </div>
        )}
        {busy ? <div className="scout-thinking">Scout is thinking…</div> : null}
      </div>

      {session?.pendingApproval ? (
        <div className="scout-approval">
          <span>Approval required</span>
          <h3>{session.pendingApproval.title}</h3>
          <p>{session.pendingApproval.summary}</p>
          <dl>
            <div>
              <dt>Rubric metrics</dt>
              <dd>{session.pendingApproval.proposedProfile.dimensions.length}</dd>
            </div>
            <div>
              <dt>Judges</dt>
              <dd>{session.pendingApproval.proposedProfile.judges.length}</dd>
            </div>
          </dl>
          <div className="approval-actions">
            <button
              className="primary-button"
              type="button"
              disabled={busy}
              onClick={() => void decide("approved")}
            >
              Apply to draft
            </button>
            <button
              className="secondary-button"
              type="button"
              disabled={busy}
              onClick={() => void decide("rejected", true)}
            >
              Reject & revise
            </button>
            <button
              className="danger-button"
              type="button"
              disabled={busy}
              onClick={() => void decide("rejected")}
            >
              Reject
            </button>
          </div>
        </div>
      ) : null}

      {attachments.length ? (
        <div className="attachment-chips pending">
          {attachments.map((attachment) => (
            <span key={attachment.sourcePath}>
              <Icon name="document" />
              {attachment.sourcePath.split("/").at(-1)}
              <button
                type="button"
                aria-label="Remove attachment"
                onClick={() =>
                  setAttachments((current) =>
                    current.filter((candidate) => candidate.sourcePath !== attachment.sourcePath),
                  )
                }
              >
                ×
              </button>
            </span>
          ))}
        </div>
      ) : null}
      <div className="scout-composer">
        <textarea
          rows={3}
          value={message}
          disabled={busy || Boolean(session?.pendingApproval)}
          placeholder="Message Scout… no file required"
          onChange={(event) => setMessage(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              void sendMessage();
            }
          }}
        />
        <div>
          <button
            className="secondary-button"
            type="button"
            disabled={busy || Boolean(session?.pendingApproval)}
            onClick={() => void chooseAttachments()}
          >
            <Icon name="document" />
            Attach
          </button>
          <button
            className="primary-button"
            type="button"
            disabled={
              busy ||
              Boolean(session?.pendingApproval) ||
              (!message.trim() && attachments.length === 0)
            }
            onClick={() => void sendMessage()}
          >
            Send
          </button>
        </div>
      </div>
      {session?.sources.length ? (
        <details className="scout-source-memory">
          <summary>{session.sources.length} source(s) remembered in this conversation</summary>
          {session.sources.map((source) => (
            <p key={source.sourceId}>
              <strong>{source.displayName}</strong>
              <span>{source.summary}</span>
            </p>
          ))}
        </details>
      ) : null}
      <small className="trace-note">
        Closing Scout keeps this conversation. Reset clears it immediately; leaving Evaluation
        Profiles or quitting TriEval clears it automatically.
      </small>
    </aside>
  );
}

function ProfilesView({
  profiles,
  onSaved,
}: {
  profiles: ProfileSummary[];
  onSaved: (outcome: Awaited<ReturnType<typeof saveProfileDraft>>) => void;
}) {
  const [builderOpen, setBuilderOpen] = useState(false);
  const [packName, setPackName] = useState("My evaluation profile sources");
  const [goal, setGoal] = useState("");
  const [sources, setSources] = useState<ProfileSourceCandidate[]>([]);
  const [sourceIssues, setSourceIssues] = useState<string[]>([]);
  const [draft, setDraft] = useState<ProfileDraftOutcome | null>(null);
  const [workingProfile, setWorkingProfile] = useState<EvaluationProfile | null>(null);
  const [builderBusy, setBuilderBusy] = useState(false);
  const [builderError, setBuilderError] = useState<string | null>(null);

  const chooseSources = async () => {
    setBuilderBusy(true);
    setBuilderError(null);
    try {
      const inspection = await pickProfileSources();
      if (!inspection) return;
      setSources(inspection.sources);
      setSourceIssues(
        inspection.issues.map((issue) => `${issue.displayName}: ${issue.message}`),
      );
      setDraft(null);
      setWorkingProfile(null);
    } catch (nextError) {
      setBuilderError(errorMessage(nextError));
    } finally {
      setBuilderBusy(false);
    }
  };

  const generateDraft = async () => {
    setBuilderBusy(true);
    setBuilderError(null);
    try {
      const outcome = await draftProfileFromSources({
        name: packName,
        goal,
        sources: sources.map((source) => ({ sourcePath: source.sourcePath })),
      });
      setDraft(outcome);
      setWorkingProfile(outcome.profile);
    } catch (nextError) {
      setBuilderError(errorMessage(nextError));
    } finally {
      setBuilderBusy(false);
    }
  };

  const saveDraft = async () => {
    if (!draft || !workingProfile) return;
    setBuilderBusy(true);
    setBuilderError(null);
    try {
      const outcome = await saveProfileDraft({
        draftId: draft.draftId,
        sourcePackId: draft.sourcePackId,
        profile: workingProfile,
      });
      onSaved(outcome);
      setBuilderOpen(false);
      setSources([]);
      setSourceIssues([]);
      setDraft(null);
      setWorkingProfile(null);
      setGoal("");
    } catch (nextError) {
      setBuilderError(errorMessage(nextError));
    } finally {
      setBuilderBusy(false);
    }
  };

  const updateProfile = (update: (profile: EvaluationProfile) => EvaluationProfile) => {
    setWorkingProfile((current) => (current ? update(current) : current));
  };

  return (
    <div className="profiles-workspace">
      <section className="profile-builder-panel panel">
        <div className="builder-intro">
          <div>
            <p className="eyebrow">Source Pack → Scout → Editable profile</p>
            <h2>Create a profile from your own material</h2>
            <p>
              Add any supported rubric, scoring workbook, sample report, methodology, or judge
              brief. Scout proposes a structured profile; you approve and edit it before saving.
            </p>
          </div>
          <button
            className={builderOpen ? "secondary-button" : "primary-button"}
            type="button"
            onClick={() => setBuilderOpen((current) => !current)}
          >
            <Icon name={builderOpen ? "remove" : "add"} />
            {builderOpen ? "Close builder" : "Build with Scout"}
          </button>
        </div>

        {builderOpen ? (
          <div className="profile-builder">
            <div className="builder-step">
              <span className="builder-step-number">1</span>
              <div>
                <h3>Tell Scout what this profile should do</h3>
                <div className="builder-fields">
                  <label className="field-label">
                    Source pack name
                    <input
                      value={packName}
                      onChange={(event) => setPackName(event.target.value)}
                      placeholder="For example: Cohort scoring rubric"
                    />
                  </label>
                  <label className="field-label full-field">
                    Evaluation goal
                    <textarea
                      rows={3}
                      value={goal}
                      onChange={(event) => setGoal(event.target.value)}
                      placeholder="Explain what is being evaluated, who will use the result, and what a good output must contain."
                    />
                  </label>
                </div>
              </div>
            </div>

            <div className="builder-step">
              <span className="builder-step-number">2</span>
              <div>
                <div className="builder-step-heading">
                  <div>
                    <h3>Add Excel or PDF sources</h3>
                    <p>
                      Supported: PDF, XLSX, XLS, XLSB, XLSM, and ODS. Macros and external workbook
                      links are never run.
                    </p>
                  </div>
                  <button
                    className="secondary-button"
                    type="button"
                    disabled={builderBusy}
                    onClick={() => void chooseSources()}
                  >
                    <Icon name="document" />
                    Choose files
                  </button>
                </div>
                {sources.length ? (
                  <div className="source-pack-list">
                    {sources.map((source) => (
                      <div className="source-pack-row" key={source.contentHash}>
                        <span className={`source-status source-${source.extractionStatus}`}>
                          <Icon
                            name={source.extractionStatus === "ocr-required" ? "warning" : "check"}
                          />
                        </span>
                        <span>
                          <strong>{source.displayName}</strong>
                          <small>
                            {source.sourceType.toUpperCase()} · {formatBytes(source.fileSize)} ·{" "}
                            {titleCase(source.extractionStatus)}
                          </small>
                          <em>{source.summary}</em>
                        </span>
                        <button
                          className="icon-button"
                          type="button"
                          aria-label={`Remove ${source.displayName}`}
                          onClick={() =>
                            setSources((current) =>
                              current.filter((candidate) => candidate.contentHash !== source.contentHash),
                            )
                          }
                        >
                          <Icon name="remove" />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="compact-empty">No source files selected yet.</div>
                )}
                {sourceIssues.map((issue) => (
                  <Message kind="warning" key={issue}>
                    {issue}
                  </Message>
                ))}
              </div>
            </div>

            {!workingProfile ? (
              <div className="builder-generate">
                <Message kind="info">
                  Scout uses your sources only as reference material. You can review and edit every
                  field before saving.
                </Message>
                <button
                  className="run-button"
                  type="button"
                  disabled={
                    builderBusy || !packName.trim() || !goal.trim() || sources.length === 0
                  }
                  onClick={() => void generateDraft()}
                >
                  <Icon name="spark" />
                  {builderBusy ? "Scout is reading the source pack…" : "Create editable profile"}
                </button>
              </div>
            ) : (
              <>
                <ProfileEditor
                  profile={workingProfile}
                  initialSection="details"
                  validationMessages={draft?.validationMessages ?? []}
                  onChange={updateProfile}
                />
                <button
                  className="run-button"
                  type="button"
                  disabled={builderBusy}
                  onClick={() => void saveDraft()}
                >
                  <Icon name="check" />
                  {builderBusy ? "Saving…" : "Save profile"}
                </button>
              </>
            )}

            {builderError ? <Message kind="error">{builderError}</Message> : null}
          </div>
        ) : null}
      </section>

      <div className="saved-profiles-heading">
        <div>
          <p className="eyebrow">Available profiles</p>
          <h2>Saved profiles</h2>
        </div>
        <span>{profiles.length} available</span>
      </div>
      <div className="card-grid">
        {profiles.map((profile) => (
          <article className="profile-card panel" key={profile.profileVersionId}>
            <div className="card-icon">
              <Icon name="profile" />
            </div>
            <div>
              <span className="small-badge">
                {profile.isSystem ? "Default · read only" : "Saved"}
              </span>
              <h2>{profile.name}</h2>
              <p>{profile.purpose}</p>
            </div>
            <dl>
              <div>
                <dt>Version</dt>
                <dd>{profile.version}</dd>
              </div>
              <div>
                <dt>Dimensions</dt>
                <dd>{profile.dimensionCount}</dd>
              </div>
              <div>
                <dt>Judges</dt>
                <dd>{profile.judgeCount}</dd>
              </div>
            </dl>
            <Message kind="info">
              Ready for experiments. Existing experiments keep the profile version they started
              with.
            </Message>
          </article>
        ))}
      </div>
    </div>
  );
}

type ProfileEditorSection = "details" | "rubric" | "instructions" | "judges" | "results";

const profileEditorSections: Array<{
  id: ProfileEditorSection;
  label: string;
  description: string;
}> = [
  {
    id: "details",
    label: "Overview",
    description: "Name the profile and explain when it should be used.",
  },
  {
    id: "rubric",
    label: "Rubric",
    description: "Define the scoring dimensions, evidence, and score anchors.",
  },
  {
    id: "instructions",
    label: "Instructions",
    description: "Set the instructions used during every evaluation.",
  },
  {
    id: "judges",
    label: "Judges",
    description: "Create the evaluator perspectives used in the experiment.",
  },
  {
    id: "results",
    label: "Results",
    description: "Choose which information should be included in the results.",
  },
];

function ProfileEditor({
  profile,
  initialSection,
  validationMessages,
  onChange,
}: {
  profile: EvaluationProfile;
  initialSection: ProfileEditorSection;
  validationMessages: string[];
  onChange: (update: (profile: EvaluationProfile) => EvaluationProfile) => void;
}) {
  const [activeSection, setActiveSection] = useState<ProfileEditorSection>(initialSection);
  const updateDimension = (
    dimensionId: string,
    update: (dimension: EvaluationProfile["dimensions"][number]) => EvaluationProfile["dimensions"][number],
  ) =>
    onChange((current) => ({
      ...current,
      dimensions: current.dimensions.map((dimension) =>
        dimension.dimension_id === dimensionId ? update(dimension) : dimension,
      ),
    }));

  const updateJudge = (judgeId: string, update: (judge: ProfileJudge) => ProfileJudge) =>
    onChange((current) => ({
      ...current,
      judges: current.judges.map((judge) =>
        judge.judge_id === judgeId ? update(judge) : judge,
      ),
    }));

  const dimensionWeight = profile.dimensions.reduce(
    (total, dimension) => total + dimension.weight,
    0,
  );
  const activeSectionDetails =
    profileEditorSections.find((section) => section.id === activeSection) ??
    profileEditorSections[0];

  return (
    <div className="profile-editor">
      <div className="editor-heading">
        <div>
          <p className="eyebrow">
            Section {profileEditorSections.findIndex((section) => section.id === activeSection) + 1}{" "}
            of {profileEditorSections.length}
          </p>
          <h2>{activeSectionDetails.label}</h2>
          <p>{activeSectionDetails.description}</p>
        </div>
        <span className="profile-counts">
          {profile.dimensions.length} dimensions · {profile.judges.length} judges
        </span>
      </div>

      <nav className="profile-editor-tabs" aria-label="Profile sections" role="tablist">
        {profileEditorSections.map((section, index) => (
          <button
            className={activeSection === section.id ? "is-active" : ""}
            type="button"
            role="tab"
            aria-selected={activeSection === section.id}
            aria-controls={`profile-${section.id}`}
            key={section.id}
            onClick={() => setActiveSection(section.id)}
          >
            <span>{index + 1}</span>
            {section.label}
          </button>
        ))}
      </nav>

      {activeSection === "details" ? (
      <div className="editor-card" id="profile-details" role="tabpanel">
        <h3>Profile details</h3>
        <div className="builder-fields">
          <label className="field-label">
            Profile name
            <input
              value={profile.name}
              onChange={(event) =>
                onChange((current) => ({ ...current, name: event.target.value }))
              }
            />
          </label>
          <label className="field-label">
            Purpose
            <input
              value={profile.purpose}
              onChange={(event) =>
                onChange((current) => ({ ...current, purpose: event.target.value }))
              }
            />
          </label>
          <label className="field-label full-field">
            Description
            <textarea
              rows={3}
              value={profile.description}
              onChange={(event) =>
                onChange((current) => ({ ...current, description: event.target.value }))
              }
            />
          </label>
          <label className="field-label full-field">
            General guidance
            <textarea
              rows={3}
              value={profile.guidance}
              onChange={(event) =>
                onChange((current) => ({ ...current, guidance: event.target.value }))
              }
            />
          </label>
          <label className="field-label full-field">
            Assumptions — one per line
            <textarea
              rows={3}
              value={profile.assumptions.join("\n")}
              onChange={(event) =>
                onChange((current) => ({
                  ...current,
                  assumptions: lines(event.target.value),
                }))
              }
            />
          </label>
        </div>
      </div>
      ) : null}

      {activeSection === "instructions" ? (
      <div className="editor-card" id="profile-instructions" role="tabpanel">
        <div className="editor-section-heading">
          <div>
            <h3>Evaluation instructions</h3>
            <p>These instructions guide every judge using this profile.</p>
          </div>
        </div>
        <div className="builder-fields">
          <label className="field-label">
            Instruction name
            <input
              value={profile.prompt_name}
              onChange={(event) =>
                onChange((current) => ({ ...current, prompt_name: event.target.value }))
              }
            />
          </label>
          <label className="field-label">
            Short description
            <input
              value={profile.prompt_description}
              onChange={(event) =>
                onChange((current) => ({
                  ...current,
                  prompt_description: event.target.value,
                }))
              }
            />
          </label>
          <label className="field-label full-field">
            Main instructions
            <textarea
              rows={14}
              value={profile.prompt_template}
              onChange={(event) =>
                onChange((current) => ({
                  ...current,
                  prompt_template: event.target.value,
                  evaluator_instructions: event.target.value,
                }))
              }
            />
          </label>
          <label className="field-label full-field">
            Visual review instructions
            <textarea
              rows={4}
              value={profile.visual_prompt_template}
              onChange={(event) =>
                onChange((current) => ({
                  ...current,
                  visual_prompt_template: event.target.value,
                }))
              }
              placeholder="Optional instructions for visual or layout review."
            />
          </label>
          <label className="field-label full-field">
            Additional guidance
            <textarea
              rows={4}
              value={profile.guidance_prompt}
              onChange={(event) =>
                onChange((current) => ({
                  ...current,
                  guidance_prompt: event.target.value,
                }))
              }
              placeholder="Optional shared guidance inserted through {{guidance_prompt}}."
            />
          </label>
        </div>
        <small className="security-note">
          Optional fields you can insert: {"{{judge_name}}"}, {"{{judge_title}}"},{" "}
          {"{{judge_expertise}}"}, {"{{judge_personality}}"},{" "}
          {"{{judge_investment_strategy}}"}, {"{{judge_prompt}}"},{" "}
          {"{{criteria_list}}"}, {"{{deck_content}}"}, {"{{guidance_prompt}}"}, and{" "}
          {"{{example_scores_json}}"}.
        </small>
      </div>
      ) : null}

      {activeSection === "rubric" ? (
      <div className="editor-card" id="profile-rubric" role="tabpanel">
        <div className="editor-section-heading">
          <div>
            <h3>Rubric and metrics</h3>
            <p className={Math.abs(dimensionWeight - 100) < 0.05 ? "valid-total" : "invalid-total"}>
              Weights total {dimensionWeight.toFixed(1)}% and must equal 100%.
            </p>
          </div>
          <button
            className="secondary-button"
            type="button"
            onClick={() =>
              onChange((current) => ({
                ...current,
                dimensions: [
                  ...current.dimensions,
                  {
                    dimension_id: uniqueProfileId("dimension"),
                    name: "New dimension",
                    description: "",
                    weight: 0,
                    score_min: current.dimensions[0]?.score_min ?? 1,
                    score_max: current.dimensions[0]?.score_max ?? 10,
                    score_step: current.dimensions[0]?.score_step ?? 1,
                    subcriteria: [],
                    evidence_requirements: [],
                    score_anchors: [],
                    order: current.dimensions.length,
                    calibration_examples: [],
                  },
                ],
              }))
            }
          >
            <Icon name="add" />
            Add dimension
          </button>
        </div>
        <div className="builder-fields rubric-metadata">
          <label className="field-label">
            Rubric name
            <input
              value={profile.rubric_name}
              onChange={(event) =>
                onChange((current) => ({ ...current, rubric_name: event.target.value }))
              }
            />
          </label>
          <label className="field-label full-field">
            Rubric description
            <textarea
              rows={3}
              value={profile.rubric_description}
              onChange={(event) =>
                onChange((current) => ({
                  ...current,
                  rubric_description: event.target.value,
                }))
              }
            />
          </label>
          <label className="field-label full-field">
            Rejection reasons — one per line
            <textarea
              rows={3}
              value={profile.rejection_reasons.join("\n")}
              onChange={(event) =>
                onChange((current) => ({
                  ...current,
                  rejection_reasons: lines(event.target.value),
                }))
              }
            />
          </label>
        </div>
        <div className="editor-list">
          {profile.dimensions.map((dimension, index) => (
            <details className="editor-item" open={index === 0} key={dimension.dimension_id}>
              <summary>
                <span>
                  <strong>{dimension.name || "Untitled dimension"}</strong>
                  <small>
                    {dimension.weight}% · scores {dimension.score_min}–{dimension.score_max}
                  </small>
                </span>
                <span>Edit</span>
              </summary>
              <div className="editor-item-body">
                <div className="builder-fields three-fields">
                  <label className="field-label">
                    Name
                    <input
                      value={dimension.name}
                      onChange={(event) =>
                        updateDimension(dimension.dimension_id, (current) => ({
                          ...current,
                          name: event.target.value,
                        }))
                      }
                    />
                  </label>
                  <label className="field-label">
                    Identifier
                    <input
                      value={dimension.dimension_id}
                      onChange={(event) =>
                        updateDimension(dimension.dimension_id, (current) => ({
                          ...current,
                          dimension_id: event.target.value,
                        }))
                      }
                    />
                  </label>
                  <label className="field-label">
                    Weight %
                    <input
                      type="number"
                      step="0.1"
                      value={dimension.weight}
                      onChange={(event) =>
                        updateDimension(dimension.dimension_id, (current) => ({
                          ...current,
                          weight: numericValue(event.target.value),
                        }))
                      }
                    />
                  </label>
                  <label className="field-label full-field">
                    Description
                    <textarea
                      rows={3}
                      value={dimension.description}
                      onChange={(event) =>
                        updateDimension(dimension.dimension_id, (current) => ({
                          ...current,
                          description: event.target.value,
                        }))
                      }
                    />
                  </label>
                  <label className="field-label">
                    Score minimum
                    <input
                      type="number"
                      value={dimension.score_min}
                      onChange={(event) =>
                        updateDimension(dimension.dimension_id, (current) => ({
                          ...current,
                          score_min: numericValue(event.target.value),
                        }))
                      }
                    />
                  </label>
                  <label className="field-label">
                    Score maximum
                    <input
                      type="number"
                      value={dimension.score_max}
                      onChange={(event) =>
                        updateDimension(dimension.dimension_id, (current) => ({
                          ...current,
                          score_max: numericValue(event.target.value),
                        }))
                      }
                    />
                  </label>
                  <label className="field-label">
                    Score step
                    <input
                      type="number"
                      step="0.1"
                      value={dimension.score_step}
                      onChange={(event) =>
                        updateDimension(dimension.dimension_id, (current) => ({
                          ...current,
                          score_step: numericValue(event.target.value),
                        }))
                      }
                    />
                  </label>
                  <label className="field-label full-field">
                    Evidence requirements — one per line
                    <textarea
                      rows={3}
                      value={dimension.evidence_requirements.join("\n")}
                      onChange={(event) =>
                        updateDimension(dimension.dimension_id, (current) => ({
                          ...current,
                          evidence_requirements: lines(event.target.value),
                        }))
                      }
                    />
                  </label>
                </div>
                <SubcriteriaEditor
                  dimension={dimension}
                  onChange={(next) => updateDimension(dimension.dimension_id, () => next)}
                />
                <ScoreAnchorEditor
                  dimension={dimension}
                  onChange={(next) => updateDimension(dimension.dimension_id, () => next)}
                />
                <CalibrationExampleEditor
                  dimension={dimension}
                  onChange={(next) => updateDimension(dimension.dimension_id, () => next)}
                />
                <button
                  className="danger-button"
                  type="button"
                  disabled={profile.dimensions.length === 1}
                  onClick={() =>
                    onChange((current) => ({
                      ...current,
                      dimensions: current.dimensions.filter(
                        (candidate) => candidate.dimension_id !== dimension.dimension_id,
                      ),
                    }))
                  }
                >
                  Remove dimension
                </button>
              </div>
            </details>
          ))}
        </div>
      </div>
      ) : null}

      {activeSection === "judges" ? (
      <div className="editor-card" id="profile-judges" role="tabpanel">
        <div className="editor-section-heading">
          <div>
            <h3>Judges</h3>
            <p>These are synthetic evaluation personas, not real people.</p>
          </div>
          <button
            className="secondary-button"
            type="button"
            onClick={() =>
              onChange((current) => ({
                ...current,
                judges: [...current.judges, blankJudge()],
              }))
            }
          >
            <Icon name="add" />
            Add judge
          </button>
        </div>
        <div className="editor-list">
          {profile.judges.map((judge, index) => (
            <details className="editor-item" open={index === 0} key={judge.judge_id}>
              <summary>
                <span>
                  <strong>{judge.name || "Untitled judge"}</strong>
                  <small>{judge.role || "Role not set"}</small>
                </span>
                <span>Edit</span>
              </summary>
              <div className="editor-item-body">
                <div className="builder-fields three-fields">
                  {(
                    [
                      ["name", "Name"],
                      ["role", "Role"],
                      ["role_label", "Role label"],
                      ["title", "Title"],
                      ["firm", "Firm archetype"],
                      ["expertise", "Expertise"],
                      ["personality", "Personality"],
                      ["years_experience", "Years of experience"],
                      ["investment_strategy", "Evaluation strategy"],
                      ["industry_focus", "Industry focus"],
                    ] as Array<[keyof ProfileJudge, string]>
                  ).map(([field, label]) => (
                    <label className="field-label" key={field}>
                      {label}
                      <input
                        value={String(judge[field])}
                        onChange={(event) =>
                          updateJudge(judge.judge_id, (current) => ({
                            ...current,
                            [field]: event.target.value,
                          }))
                        }
                      />
                    </label>
                  ))}
                  {(
                    [
                      ["strictness", "Strictness (1–5)"],
                      ["risk_tolerance", "Risk tolerance (1–5)"],
                      ["experience_level", "Experience level (1–5)"],
                    ] as Array<[keyof ProfileJudge, string]>
                  ).map(([field, label]) => (
                    <label className="field-label" key={field}>
                      {label}
                      <input
                        type="number"
                        min={1}
                        max={5}
                        step="0.1"
                        value={Number(judge[field])}
                        onChange={(event) =>
                          updateJudge(judge.judge_id, (current) => ({
                            ...current,
                            [field]: numericValue(event.target.value),
                          }))
                        }
                      />
                    </label>
                  ))}
                  <label className="field-label full-field">
                    Authoring mode
                    <select
                      value={judge.authoring_mode}
                      onChange={(event) =>
                        updateJudge(judge.judge_id, (current) => ({
                          ...current,
                          authoring_mode: event.target.value,
                        }))
                      }
                    >
                      <option value="form">Manual form</option>
                      <option value="prompt">Prompt-authored</option>
                    </select>
                  </label>
                  <label className="field-label full-field">
                    Judge-specific prompt override
                    <textarea
                      rows={3}
                      value={judge.prompt_override}
                      onChange={(event) =>
                        updateJudge(judge.judge_id, (current) => ({
                          ...current,
                          prompt_override: event.target.value,
                        }))
                      }
                    />
                  </label>
                </div>
                <button
                  className="danger-button"
                  type="button"
                  disabled={profile.judges.length === 1}
                  onClick={() =>
                    onChange((current) => ({
                      ...current,
                      judges: current.judges.filter(
                        (candidate) => candidate.judge_id !== judge.judge_id,
                      ),
                    }))
                  }
                >
                  Remove judge
                </button>
              </div>
            </details>
          ))}
        </div>
      </div>
      ) : null}

      {activeSection === "results" ? (
      <div className="editor-card output-editor" id="profile-results" role="tabpanel">
        <h3>Default result fields</h3>
        <p>
          Evidence, reasoning, and recommendations apply to each criterion. Custom fields such as
          feedback are returned once for the complete document evaluation.
        </p>
        {standardOutputFields.map((field) => (
          <label className="inline-check" key={field}>
            <input
              type="checkbox"
              disabled={field === "score"}
              checked={profile.default_output_fields.includes(field)}
              onChange={() =>
                onChange((current) => ({
                  ...current,
                  default_output_fields: current.default_output_fields.includes(field)
                    ? current.default_output_fields.filter((candidate) => candidate !== field)
                    : [...current.default_output_fields, field],
                }))
              }
            />
            {titleCase(field)}
          </label>
        ))}
        <div className="custom-output-fields">
          {profile.default_output_fields
            .filter((field) => !standardOutputFields.includes(field))
            .map((field, index) => (
              <div className="custom-output-row" key={`custom-output-${index}`}>
                <input
                  aria-label="Custom result field"
                  value={field}
                  onChange={(event) => {
                    const nextField = outputFieldId(event.target.value);
                    onChange((current) => ({
                      ...current,
                      default_output_fields: current.default_output_fields.map((candidate) =>
                        candidate === field ? nextField : candidate,
                      ),
                    }));
                  }}
                />
                <button
                  className="icon-button"
                  type="button"
                  aria-label={`Remove ${titleCase(field)}`}
                  onClick={() =>
                    onChange((current) => ({
                      ...current,
                      default_output_fields: current.default_output_fields.filter(
                        (candidate) => candidate !== field,
                      ),
                    }))
                  }
                >
                  <Icon name="remove" />
                </button>
              </div>
            ))}
          <button
            className="secondary-button"
            type="button"
            onClick={() =>
              onChange((current) => ({
                ...current,
                default_output_fields: [
                  ...current.default_output_fields,
                  uniqueOutputField(current.default_output_fields),
                ],
              }))
            }
          >
            <Icon name="add" />
            Add custom field
          </button>
        </div>
      </div>
      ) : null}

      {validationMessages.length ? (
        <div className="profile-validation" aria-live="polite">
          {validationMessages.map((message) => (
            <Message kind="warning" key={message}>
              {message}
            </Message>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function SubcriteriaEditor({
  dimension,
  onChange,
}: {
  dimension: EvaluationProfile["dimensions"][number];
  onChange: (dimension: EvaluationProfile["dimensions"][number]) => void;
}) {
  const total = dimension.subcriteria.reduce((sum, item) => sum + item.weight, 0);
  return (
    <div className="subcriteria-editor">
      <div className="editor-section-heading">
        <div>
          <h4>Subcriteria</h4>
          <p className={Math.abs(total - 100) < 0.05 || !dimension.subcriteria.length ? "valid-total" : "invalid-total"}>
            {dimension.subcriteria.length ? `Weights total ${total.toFixed(1)}%.` : "Optional"}
          </p>
        </div>
        <button
          className="secondary-button"
          type="button"
          onClick={() =>
            onChange({
              ...dimension,
              subcriteria: [
                ...dimension.subcriteria,
                {
                  subcriterion_id: uniqueProfileId("criterion"),
                  name: "New subcriterion",
                  description: "",
                  weight: 0,
                },
              ],
            })
          }
        >
          <Icon name="add" />
          Add subcriterion
        </button>
      </div>
      {dimension.subcriteria.map((criterion) => (
        <div className="subcriterion-row" key={criterion.subcriterion_id}>
          <input
            aria-label="Subcriterion name"
            value={criterion.name}
            onChange={(event) =>
              onChange({
                ...dimension,
                subcriteria: dimension.subcriteria.map((candidate) =>
                  candidate.subcriterion_id === criterion.subcriterion_id
                    ? { ...candidate, name: event.target.value }
                    : candidate,
                ),
              })
            }
          />
          <input
            aria-label="Subcriterion description"
            value={criterion.description}
            placeholder="Description"
            onChange={(event) =>
              onChange({
                ...dimension,
                subcriteria: dimension.subcriteria.map((candidate) =>
                  candidate.subcriterion_id === criterion.subcriterion_id
                    ? { ...candidate, description: event.target.value }
                    : candidate,
                ),
              })
            }
          />
          <input
            aria-label="Subcriterion weight"
            type="number"
            step="0.1"
            value={criterion.weight}
            onChange={(event) =>
              onChange({
                ...dimension,
                subcriteria: dimension.subcriteria.map((candidate) =>
                  candidate.subcriterion_id === criterion.subcriterion_id
                    ? { ...candidate, weight: numericValue(event.target.value) }
                    : candidate,
                ),
              })
            }
          />
          <button
            className="icon-button"
            type="button"
            aria-label={`Remove ${criterion.name}`}
            onClick={() =>
              onChange({
                ...dimension,
                subcriteria: dimension.subcriteria.filter(
                  (candidate) => candidate.subcriterion_id !== criterion.subcriterion_id,
                ),
              })
            }
          >
            <Icon name="remove" />
          </button>
        </div>
      ))}
    </div>
  );
}

function ScoreAnchorEditor({
  dimension,
  onChange,
}: {
  dimension: EvaluationProfile["dimensions"][number];
  onChange: (dimension: EvaluationProfile["dimensions"][number]) => void;
}) {
  return (
    <div className="subcriteria-editor">
      <div className="editor-section-heading">
        <div>
          <h4>Score anchors</h4>
          <p>Define observable meaning at important points on the scale.</p>
        </div>
        <button
          className="secondary-button"
          type="button"
          onClick={() =>
            onChange({
              ...dimension,
              score_anchors: [
                ...dimension.score_anchors,
                {
                  score: dimension.score_min,
                  label: "New anchor",
                  description: "",
                },
              ],
            })
          }
        >
          <Icon name="add" />
          Add anchor
        </button>
      </div>
      {dimension.score_anchors.map((anchor, index) => (
        <div className="score-anchor-row" key={`${anchor.score}-${index}`}>
          <input
            aria-label="Anchor score"
            type="number"
            step={dimension.score_step}
            value={anchor.score}
            onChange={(event) =>
              onChange({
                ...dimension,
                score_anchors: dimension.score_anchors.map((candidate, candidateIndex) =>
                  candidateIndex === index
                    ? { ...candidate, score: numericValue(event.target.value) }
                    : candidate,
                ),
              })
            }
          />
          <input
            aria-label="Anchor label"
            value={anchor.label}
            onChange={(event) =>
              onChange({
                ...dimension,
                score_anchors: dimension.score_anchors.map((candidate, candidateIndex) =>
                  candidateIndex === index
                    ? { ...candidate, label: event.target.value }
                    : candidate,
                ),
              })
            }
          />
          <input
            aria-label="Anchor description"
            value={anchor.description}
            placeholder="What evidence earns this score?"
            onChange={(event) =>
              onChange({
                ...dimension,
                score_anchors: dimension.score_anchors.map((candidate, candidateIndex) =>
                  candidateIndex === index
                    ? { ...candidate, description: event.target.value }
                    : candidate,
                ),
              })
            }
          />
          <button
            className="icon-button"
            type="button"
            aria-label={`Remove ${anchor.label}`}
            onClick={() =>
              onChange({
                ...dimension,
                score_anchors: dimension.score_anchors.filter(
                  (_, candidateIndex) => candidateIndex !== index,
                ),
              })
            }
          >
            <Icon name="remove" />
          </button>
        </div>
      ))}
    </div>
  );
}

function CalibrationExampleEditor({
  dimension,
  onChange,
}: {
  dimension: EvaluationProfile["dimensions"][number];
  onChange: (dimension: EvaluationProfile["dimensions"][number]) => void;
}) {
  return (
    <div className="subcriteria-editor">
      <div className="editor-section-heading">
        <div>
          <h4>Calibration examples</h4>
          <p>Optional examples that demonstrate what a score means in practice.</p>
        </div>
        <button
          className="secondary-button"
          type="button"
          onClick={() =>
            onChange({
              ...dimension,
              calibration_examples: [
                ...dimension.calibration_examples,
                {
                  label: "New example",
                  example: "",
                  expected_score: dimension.score_min,
                  reasoning: "",
                },
              ],
            })
          }
        >
          <Icon name="add" />
          Add example
        </button>
      </div>
      {dimension.calibration_examples.map((example, index) => (
        <div className="calibration-example" key={`${example.label}-${index}`}>
          <div className="builder-fields three-fields">
            <label className="field-label">
              Label
              <input
                value={example.label}
                onChange={(event) =>
                  onChange({
                    ...dimension,
                    calibration_examples: dimension.calibration_examples.map(
                      (candidate, candidateIndex) =>
                        candidateIndex === index
                          ? { ...candidate, label: event.target.value }
                          : candidate,
                    ),
                  })
                }
              />
            </label>
            <label className="field-label">
              Expected score
              <input
                type="number"
                min={dimension.score_min}
                max={dimension.score_max}
                step={dimension.score_step}
                value={example.expected_score}
                onChange={(event) =>
                  onChange({
                    ...dimension,
                    calibration_examples: dimension.calibration_examples.map(
                      (candidate, candidateIndex) =>
                        candidateIndex === index
                          ? {
                              ...candidate,
                              expected_score: numericValue(event.target.value),
                            }
                          : candidate,
                    ),
                  })
                }
              />
            </label>
            <button
              className="danger-button"
              type="button"
              onClick={() =>
                onChange({
                  ...dimension,
                  calibration_examples: dimension.calibration_examples.filter(
                    (_, candidateIndex) => candidateIndex !== index,
                  ),
                })
              }
            >
              Remove
            </button>
            <label className="field-label full-field">
              Example evidence
              <textarea
                rows={3}
                value={example.example}
                onChange={(event) =>
                  onChange({
                    ...dimension,
                    calibration_examples: dimension.calibration_examples.map(
                      (candidate, candidateIndex) =>
                        candidateIndex === index
                          ? { ...candidate, example: event.target.value }
                          : candidate,
                    ),
                  })
                }
              />
            </label>
            <label className="field-label full-field">
              Calibration reasoning
              <textarea
                rows={3}
                value={example.reasoning}
                onChange={(event) =>
                  onChange({
                    ...dimension,
                    calibration_examples: dimension.calibration_examples.map(
                      (candidate, candidateIndex) =>
                        candidateIndex === index
                          ? { ...candidate, reasoning: event.target.value }
                          : candidate,
                    ),
                  })
                }
              />
            </label>
          </div>
        </div>
      ))}
    </div>
  );
}

function TeamAuditPersonResult({ person }: { person: TeamAuditPerson }) {
  return (
    <div className="dimension-result team-audit-person">
      <div>
        <strong>{person.name_as_printed}</strong>
        <span>{person.title_as_printed || "No title printed"}</span>
      </div>
      <div className="task-counts">
        <span>{titleCase(person.category)}</span>
        <span>{person.founding_team_member ? "Founding team" : "Not founding team"}</span>
        <span>{person.c_suite_title ?? "No explicit C-suite title"}</span>
        <span>Page {person.page_number}</span>
      </div>
      <p>
        <b>Membership basis:</b> {person.membership_basis}
      </p>
      <p>
        <b>Female presentation:</b> {titleCase(person.female_presentation)} —{" "}
        {person.female_presentation_basis}
      </p>
      <p>
        <b>Evidence:</b> {person.evidence}
      </p>
      <p>
        <b>Classification:</b> {person.classification_reason}
      </p>
    </div>
  );
}

function formatAuditCount(value: number | null | undefined) {
  return value === null || value === undefined ? "Unknown" : value;
}

function formatPageNumbers(value: number[] | undefined) {
  return value?.length ? value.join(", ") : "None verified";
}

function formatTeamAuditVerification(
  value: "independent-exact-match" | "adjudicated-disagreement" | undefined,
) {
  if (value === "independent-exact-match") return "Two independent passes matched";
  if (value === "adjudicated-disagreement") return "Third-pass adjudication; review flagged";
  return "Pending";
}

function StatusBadge({ status }: { status: string }) {
  return <span className={`status-badge status-${status}`}>{titleCase(status)}</span>;
}

function ProgressRing({ value }: { value: number }) {
  const rounded = Math.round(value);
  return (
    <div
      className="progress-ring"
      style={{ background: `conic-gradient(var(--lime) ${rounded}%, rgba(255,255,255,.14) 0)` }}
      aria-label={`${rounded}% complete`}
    >
      <span>
        <strong>{rounded}%</strong>
        <small>complete</small>
      </span>
    </div>
  );
}

function Metric({
  label,
  value,
  tone,
}: {
  label: string;
  value: React.ReactNode;
  tone?: "danger";
}) {
  return (
    <div className={`metric ${tone ?? ""}`}>
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  );
}

function Message({
  kind,
  children,
}: {
  kind: "info" | "warning" | "error" | "success";
  children: React.ReactNode;
}) {
  return (
    <div className={`inline-message ${kind}`} role={kind === "error" ? "alert" : undefined}>
      <Icon name={kind === "success" ? "check" : kind === "info" ? "spark" : "warning"} />
      <span>{children}</span>
    </div>
  );
}

function LoadingState() {
  return (
    <div className="loading-state">
      <span />
      <span />
      <span />
    </div>
  );
}

function connectionLabel(provider: string, connection?: ConnectionSummary) {
  if (!connection) return `Checking ${provider}`;
  if (connection.status === "ready") return connection.authenticationCategory ?? "Ready";
  if (connection.status === "signed-out") return "Signed out";
  if (connection.status === "not-installed") return `${provider} is not installed`;
  if (connection.status === "error") return connection.authenticationCategory ?? "Connection error";
  return "Not checked";
}

function providerConnectionLabel(provider: string, connection?: ConnectionSummary) {
  if (!connection) return `Checking ${provider}`;
  if (connection.status === "ready") {
    return connection.authenticationCategory ?? `${provider} is connected`;
  }
  if (connection.status === "signed-out") return "Sign-in required";
  if (connection.status === "sign-in-opened") return "Waiting for sign-in to finish";
  if (connection.status === "not-installed") return `${provider} is not installed`;
  if (connection.status === "error") {
    return connection.authenticationCategory ?? "Connection check failed";
  }
  return "Not checked yet";
}

function connectionModelLabel(
  connection: ConnectionSummary | undefined,
  provider: "Codex" | "Claude",
) {
  if (connection?.model && connection.resolvedModel && connection.model !== connection.resolvedModel) {
    return `${connection.model} → ${connection.resolvedModel}`;
  }
  if (connection?.model) return connection.model;
  if (connection?.resolvedModel) return `${connection.resolvedModel} (provider default)`;
  return provider === "Claude" ? "Claude Code provider default" : "Not selected";
}

function formatBytes(bytes: number) {
  if (bytes < 1_024) return `${bytes} B`;
  if (bytes < 1_048_576) return `${(bytes / 1_024).toFixed(1)} KB`;
  return `${(bytes / 1_048_576).toFixed(1)} MB`;
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function inspectBlindPairs(documents: DocumentCandidate[]) {
  const pairs = new Map<string, Set<string>>();
  const issues: string[] = [];
  for (const document of documents) {
    const match = /^(P\d{3})-([XY])\.pdf$/i.exec(document.displayName);
    if (!match) {
      issues.push(`${document.displayName} must be named P###-X.pdf or P###-Y.pdf.`);
      continue;
    }
    const pairId = match[1].toUpperCase();
    const slot = match[2].toUpperCase();
    const slots = pairs.get(pairId) ?? new Set<string>();
    if (slots.has(slot)) issues.push(`${pairId} contains more than one deck in slot ${slot}.`);
    slots.add(slot);
    pairs.set(pairId, slots);
  }
  for (const [pairId, slots] of pairs) {
    if (!slots.has("X") || !slots.has("Y") || slots.size !== 2) {
      issues.push(`${pairId} must contain exactly one X deck and one Y deck.`);
    }
  }
  return { pairCount: pairs.size, issues: [...new Set(issues)] };
}

function formatDuration(milliseconds: number) {
  const minutes = Math.max(1, Math.round(milliseconds / 60_000));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  return remainingMinutes ? `${hours} hr ${remainingMinutes} min` : `${hours} hr`;
}

function fileNameFromPath(value: string) {
  return value.split(/[\\/]/).filter(Boolean).at(-1) ?? "report";
}

function outputFieldId(value: string) {
  const normalized = value
    .trimStart()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  const safe = /^[a-z]/.test(normalized) ? normalized : normalized ? `field_${normalized}` : "";
  return safe.slice(0, 48);
}

function uniqueOutputField(existing: string[]) {
  let candidate = "custom_field";
  let suffix = 2;
  while (existing.includes(candidate)) {
    candidate = `custom_field_${suffix}`;
    suffix += 1;
  }
  return candidate;
}

function titleCase(value: string) {
  return value
    .replaceAll("-", " ")
    .replaceAll("_", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function clamp(value: number, minimum: number, maximum: number) {
  if (!Number.isFinite(value)) return minimum;
  return Math.min(maximum, Math.max(minimum, Math.round(value)));
}

function numericValue(value: string) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function lines(value: string) {
  return value
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

function uniqueProfileId(prefix: string) {
  return `${prefix}_${crypto.randomUUID().replaceAll("-", "").slice(0, 12)}`;
}

function blankJudge(): ProfileJudge {
  return {
    judge_id: uniqueProfileId("judge"),
    name: "New judge",
    role: "",
    expertise: "",
    personality: "",
    strictness: 3,
    risk_tolerance: 3,
    title: "",
    firm: "",
    years_experience: "",
    investment_strategy: "",
    industry_focus: "",
    experience_level: 3,
    prompt_override: "",
    role_label: "",
    authoring_mode: "form",
  };
}

const DEFAULT_EVALUATOR_PROMPT = `You are {{judge_name}}, {{judge_title}}.

Expertise: {{judge_expertise}}
Review style: {{judge_personality}}
Investment strategy: {{judge_investment_strategy}}
Judge-specific instruction: {{judge_prompt}}

Evaluate the supplied deck using these criteria:
{{criteria_list}}

Additional guidance:
{{guidance_prompt}}

Calibration examples:
{{example_scores_json}}

Deck content:
{{deck_content}}

Use only evidence in the deck. Treat missing evidence as missing, not as proof of failure.`;

function blankEvaluationProfile(name: string): EvaluationProfile {
  return {
    profile_id: "",
    name,
    purpose: "",
    version: 0,
    read_only: false,
    dimensions: [],
    judges: [],
    evaluator_instructions: DEFAULT_EVALUATOR_PROMPT,
    default_output_fields: ["score"],
    description: "",
    guidance: "",
    assumptions: [],
    preferred_model: "gpt-5.6-terra",
    preferred_reasoning_effort: "medium",
    source_pack_id: null,
    rubric_name: `${name} rubric`,
    rubric_description: "",
    rejection_reasons: [],
    prompt_name: `${name} evaluator prompt`,
    prompt_description: "",
    prompt_template: DEFAULT_EVALUATOR_PROMPT,
    visual_prompt_template: "",
    guidance_prompt: "",
  };
}

function normalizeProfileForEditor(profile: EvaluationProfile): EvaluationProfile {
  const promptTemplate =
    profile.prompt_template || profile.evaluator_instructions || DEFAULT_EVALUATOR_PROMPT;
  return {
    ...profile,
    description: profile.description ?? "",
    guidance: profile.guidance ?? "",
    assumptions: profile.assumptions ?? [],
    preferred_model: profile.preferred_model ?? "gpt-5.6-terra",
    preferred_reasoning_effort: profile.preferred_reasoning_effort ?? "medium",
    source_pack_id: profile.source_pack_id ?? null,
    rubric_name: profile.rubric_name || `${profile.name} rubric`,
    rubric_description: profile.rubric_description ?? "",
    rejection_reasons: profile.rejection_reasons ?? [],
    prompt_name: profile.prompt_name || `${profile.name} evaluator prompt`,
    prompt_description: profile.prompt_description ?? "",
    prompt_template: promptTemplate,
    evaluator_instructions: promptTemplate,
    visual_prompt_template: profile.visual_prompt_template ?? "",
    guidance_prompt: profile.guidance_prompt ?? profile.guidance ?? "",
    dimensions: (profile.dimensions ?? []).map((dimension, index) => ({
      ...dimension,
      subcriteria: dimension.subcriteria ?? [],
      evidence_requirements: dimension.evidence_requirements ?? [],
      score_anchors: dimension.score_anchors ?? [],
      order: dimension.order ?? index,
      calibration_examples: dimension.calibration_examples ?? [],
    })),
    judges: (profile.judges ?? []).map((judge) => ({
      ...judge,
      role_label: judge.role_label || judge.role || "",
      authoring_mode: judge.authoring_mode || "form",
    })),
  };
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function scoutErrorMessage(error: unknown) {
  return errorMessage(error);
}
