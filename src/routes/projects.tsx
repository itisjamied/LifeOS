import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { format } from "date-fns";
import { PageHeader } from "@/components/page-header";
import { ThemeToggle } from "@/components/theme-toggle";
import { useAuth } from "@/lib/auth-context";
import { records, putRecord, removeRecord, reportError, type LifeRecord } from "@/lib/lifeos-data";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

type ProjectTask = { text: string; done: boolean; date: string | null; url: string };
type Project = {
  name: string;
  tasks: ProjectTask[];
  notes: string;
  archived: boolean;
  quarter?: number;
  month?: number;
};
type Subject = {
  name: string;
  quarter: number;
  active: boolean;
  notes: string;
  sessions: { date: string; notes: string }[];
};
export const Route = createFileRoute("/projects")({ component: ProjectsPage });
function ProjectsPage() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const [projects, setProjects] = useState<LifeRecord<Project>[]>([]);
  const [subjects, setSubjects] = useState<LifeRecord<Subject>[]>([]);
  const [maxActive, setMaxActive] = useState(2);
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!loading && !user) void navigate({ to: "/auth" });
  }, [user, loading, navigate]);
  useEffect(() => {
    if (!user) return;
    let active = true;
    void Promise.all([
      records<Project>(user.id, "project"),
      records<Subject>(user.id, "curriculum"),
      records<{ maxActive: number }>(user.id, "preferences"),
    ])
      .then(([p, s, prefs]) => {
        if (active) {
          setProjects(p);
          setSubjects(s);
          setMaxActive(prefs.find((r) => r.key === "curriculum")?.payload.maxActive ?? 2);
        }
      })
      .catch((e) => setError(reportError(e)));
    return () => {
      active = false;
    };
  }, [user, refresh]);
  const run = async (fn: () => Promise<unknown>) => {
    if (busy || !user) return;
    setBusy(true);
    try {
      await fn();
      setRefresh((n) => n + 1);
    } catch (e) {
      toast.error(reportError(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="px-5 pt-8">
      <PageHeader title="🪴 projects & curriculum" actions={<ThemeToggle />} />
      {error && <p role="alert">{error}</p>}
      <fieldset disabled={busy} className="space-y-4">
        <section className="surface space-y-3 p-4">
          <h2>🎀 finite projects</h2>
          <p className="text-xs text-muted-foreground">
            hairstyles for may–december stay unplanned. dates below are optional planning dates, not
            appointments.
          </p>
          <button
            className="calendar-button"
            onClick={() =>
              void run(() =>
                putRecord(
                  user!.id,
                  "project",
                  crypto.randomUUID(),
                  { name: "🌱 new project", tasks: [], notes: "", archived: false },
                  format(new Date(), "yyyy-MM-dd"),
                ),
              )
            }
          >
            add project
          </button>
          {projects.map((row) => (
            <ProjectEditor
              key={row.id + row.updated_at}
              project={row.payload}
              onSave={(p) => void run(() => putRecord(user!.id, "project", row.key, p, row.date))}
              onDelete={() => void run(() => removeRecord(row.id))}
            />
          ))}
        </section>
        <section className="surface space-y-3 p-4">
          <h2>📚 personal curriculum</h2>
          <p className="text-xs text-muted-foreground">
            {subjects.filter((s) => s.payload.active).length} active elective subjects. archived
            subjects keep their sessions and notes.
          </p>
          <label className="calendar-field">
            maximum active electives
            <input
              type="number"
              min={1}
              max={12}
              value={maxActive}
              onChange={(e) => setMaxActive(Number(e.target.value))}
            />
          </label>
          <button
            className="calendar-button"
            onClick={() =>
              void run(async () => {
                if (
                  !Number.isInteger(maxActive) ||
                  maxActive < 1 ||
                  maxActive < subjects.filter((s) => s.payload.active).length
                )
                  throw new Error("deactivate subjects before reducing the limit");
                return putRecord(user!.id, "preferences", "curriculum", { maxActive });
              })
            }
          >
            save elective limit
          </button>
          <button
            className="calendar-button ml-2"
            onClick={() =>
              void run(() =>
                putRecord(
                  user!.id,
                  "curriculum",
                  crypto.randomUUID(),
                  { name: "🪴 new subject", quarter: 1, active: false, notes: "", sessions: [] },
                  "2027-01-01",
                ),
              )
            }
          >
            add subject
          </button>
          {[1, 2, 3, 4].map((q) => (
            <div key={q}>
              <h3 className="my-3">quarter {q}</h3>
              {projects
                .filter((p) => p.payload.quarter === q)
                .map((p) => (
                  <p className="mb-2 text-xs" key={p.id}>
                    {p.payload.name} · finite project above
                  </p>
                ))}
              {subjects
                .filter((r) => r.payload.quarter === q)
                .map((row) => (
                  <SubjectEditor
                    key={row.id + row.updated_at}
                    subject={row.payload}
                    onSave={(p) =>
                      void run(() => putRecord(user!.id, "curriculum", row.key, p, row.date))
                    }
                    onActivate={() =>
                      void run(async () => {
                        const { error } = await supabase.rpc("set_curriculum_active", {
                          record_id: row.id,
                          enabled: !row.payload.active,
                        });
                        if (error) throw error;
                      })
                    }
                  />
                ))}
            </div>
          ))}
        </section>
      </fieldset>
    </div>
  );
}
function ProjectEditor({
  project,
  onSave,
  onDelete,
}: {
  project: Project;
  onSave: (p: Project) => void;
  onDelete: () => void;
}) {
  const [p, setP] = useState(project);
  const [newTask, setNewTask] = useState("");
  return (
    <details className="rounded-xl border border-border p-3">
      <summary>
        {project.name} · {project.tasks.filter((t) => t.done).length}/{project.tasks.length}
        {project.month ? ` · month ${project.month}` : ""}
        {project.archived ? " · archived" : ""}
      </summary>
      <div className="mt-3 space-y-3">
        <label className="calendar-field">
          name
          <input value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} />
        </label>
        {p.tasks.map((t, i) => (
          <div className="space-y-2 rounded-lg bg-muted/40 p-2" key={i}>
            <label className="flex gap-2 text-sm">
              <input
                type="checkbox"
                checked={t.done}
                onChange={(e) =>
                  setP({
                    ...p,
                    tasks: p.tasks.map((x, j) => (j === i ? { ...x, done: e.target.checked } : x)),
                  })
                }
              />
              <input
                className="min-w-0 flex-1 bg-transparent"
                aria-label="task name"
                value={t.text}
                onChange={(e) =>
                  setP({
                    ...p,
                    tasks: p.tasks.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)),
                  })
                }
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="calendar-field">
                optional date
                <input
                  type="date"
                  value={t.date ?? ""}
                  onChange={(e) =>
                    setP({
                      ...p,
                      tasks: p.tasks.map((x, j) =>
                        j === i ? { ...x, date: e.target.value || null } : x,
                      ),
                    })
                  }
                />
              </label>
              <label className="calendar-field">
                optional link
                <input
                  type="url"
                  value={t.url}
                  onChange={(e) =>
                    setP({
                      ...p,
                      tasks: p.tasks.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)),
                    })
                  }
                />
              </label>
            </div>
            <button
              className="text-xs underline"
              onClick={() => setP({ ...p, tasks: p.tasks.filter((_, j) => j !== i) })}
            >
              remove task
            </button>
          </div>
        ))}
        <label className="calendar-field">
          new task
          <input value={newTask} onChange={(e) => setNewTask(e.target.value)} />
        </label>
        <button
          className="calendar-button"
          onClick={() => {
            if (newTask.trim()) {
              setP({
                ...p,
                tasks: [...p.tasks, { text: newTask.trim(), done: false, date: null, url: "" }],
              });
              setNewTask("");
            }
          }}
        >
          add task
        </button>
        <label className="calendar-field">
          notes
          <textarea value={p.notes} onChange={(e) => setP({ ...p, notes: e.target.value })} />
        </label>
        <label className="flex gap-2 text-xs">
          <input
            type="checkbox"
            checked={p.archived}
            onChange={(e) => setP({ ...p, archived: e.target.checked })}
          />
          archive project
        </label>
        <button className="calendar-button" onClick={() => onSave(p)}>
          save project
        </button>
        <button className="calendar-button ml-2" onClick={onDelete}>
          delete project
        </button>
      </div>
    </details>
  );
}
function SubjectEditor({
  subject,
  onSave,
  onActivate,
}: {
  subject: Subject;
  onSave: (s: Subject) => void;
  onActivate: () => void;
}) {
  const [s, setS] = useState(subject);
  const [notes, setNotes] = useState("");
  const [date, setDate] = useState(() => format(new Date(), "yyyy-MM-dd"));
  return (
    <details className="mb-2 rounded-xl border border-border p-3">
      <summary>
        {subject.name} · {subject.active ? "active" : "parked"} · {subject.sessions.length} sessions
      </summary>
      <div className="mt-3 space-y-3">
        <button className="calendar-button" onClick={onActivate}>
          {subject.active ? "park subject" : "activate elective"}
        </button>
        <label className="calendar-field">
          name
          <input value={s.name} onChange={(e) => setS({ ...s, name: e.target.value })} />
        </label>
        <label className="calendar-field">
          quarter
          <select
            value={s.quarter}
            onChange={(e) => setS({ ...s, quarter: Number(e.target.value) })}
          >
            {[1, 2, 3, 4].map((q) => (
              <option key={q}>{q}</option>
            ))}
          </select>
        </label>
        <label className="calendar-field">
          progress & notes
          <textarea value={s.notes} onChange={(e) => setS({ ...s, notes: e.target.value })} />
        </label>
        <button className="calendar-button" onClick={() => onSave(s)}>
          save subject
        </button>
        <label className="calendar-field">
          session date
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label className="calendar-field">
          what i learned
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
        </label>
        <button
          className="calendar-button"
          onClick={() => {
            if (notes.trim()) onSave({ ...s, sessions: [...s.sessions, { date, notes }] });
          }}
        >
          record session
        </button>
        {s.sessions.map((x, i) => (
          <p className="text-xs" key={i}>
            {x.date} · {x.notes}
          </p>
        ))}
      </div>
    </details>
  );
}
