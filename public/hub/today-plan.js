// Share the same ordered writing steps and daily plan across Timeline, Today and the copilot.
(function (root) {
  const TL = root.cfTimelinePlan || require("./timeline-plan.js");
  const { writingSchedule } = root.cfWritingSchedule || require("./writing-schedule.js");
  const progressLink = app => "#progress/app-" + encodeURIComponent(app.id);
  const STEP_ORDER = { outline: 0, draft: 1, final: 2 };

  /** Every remaining writing step, soonest first: [{date, step, id, label, school, limit, unit, behind}]. */
  function planSteps(schedule) {
    return schedule.groups
      .flatMap((g) => g.essays.flatMap((e) => ["outline", "draft", "final"].filter((s) => e.targets[s]).map((s) => ({
        date: e.targets[s], step: s, id: e.id, label: e.label, school: g.title, limit: e.limit, unit: e.unit, behind: !!e.behind,
      }))))
      .sort((a, b) => a.date.localeCompare(b.date) || STEP_ORDER[a.step] - STEP_ORDER[b.step] || a.school.localeCompare(b.school));
  }

  function nextEvents(events, day) {
    return events.filter(e => e.date >= day).slice(0, 3);
  }

  function applicationSummary(apps) {
    const preview = [...apps]
      .sort((a, b) => Number(TL.isSubmitted(a)) - Number(TL.isSubmitted(b)) || (a.deadline || "9999").localeCompare(b.deadline || "9999"))
      .slice(0, 4)
      .map(a => ({
        id: a.id, name: a.name, round: a.round, deadline: a.deadline, submitted: TL.isSubmitted(a),
        statusLabel: a.decision?.state === "hidden" ? "Decision posted" : a.statusLabel,
      }));
    return { submitted: apps.filter(TL.isSubmitted).length, total: apps.length, preview };
  }

  function todayPlan(data, apps, today) {
    const schedule = writingSchedule(data, apps, today);
    const dates = TL.timeline(data, apps, today);
    const byEssay = new Map();
    for (const group of schedule.groups) {
      const college = group.slug && data.colleges.find(c => c.slug === group.slug);
      for (const essay of group.essays) byEssay.set(essay.id, college && TL.appFor(college, apps));
    }
    const steps = planSteps(schedule).map(s => ({
      key: "writing:" + s.step + ":" + s.id, date: s.date, appId: byEssay.get(s.id)?.id, school: byEssay.get(s.id)?.name || s.school,
      title: ({ outline: "Outline", draft: "Draft", final: "Review" })[s.step] + " · " + s.label,
      href: "#essays/" + encodeURIComponent(s.id), action: s.step === "outline" ? "Open outline" : s.step === "final" ? "Review" : "Continue draft",
    }));
    const events = dates.months.flatMap(m => m.events).filter(e => e.kind !== "other-round").map(e => {
      const app = apps.find(a => a.id === e.appId) || apps.find(a => (e.slug && a.slug === e.slug) || a.name === e.title);
      const title = e.kind === "decision" ? (e.sub.includes("estimated") ? "Estimated decision" : "Decision release")
        : e.kind === "deadline" ? "Application due" : app && e.sub ? e.sub : e.title;
      const href = e.kind === "decision" ? "#decisions" : app ? progressLink(app) : e.href || "#timeline/dates";
      return { kind: e.kind, date: e.date, title: (app ? title : e.title) + (e.est ? " (est.)" : ""), href, appId: app?.id, school: app?.name };
    });
    const active = apps.filter(a => a.stage !== "denied" && a.stage !== "closed");
    const followUps = active.flatMap(app => (app.followUps || []).filter(f => !f.done).map(f => ({
      key: app.id + "/" + f.id, appId: app.id, date: f.due, title: f.text, done: false, followUpId: f.id, school: app.name, href: progressLink(app), action: "Review",
    })));
    // Start with one writing step and every outstanding follow-up. Fill spare slots with
    // tomorrow’s follow-ups and this week's writing, keeping one step per essay.
    const next = steps.find(s => s.date <= schedule.thisWeek.end);
    const tasks = [...(next ? [next] : []), ...followUps.filter(t => !t.date || t.date <= today)];
    const tomorrow = TL.addDays(today, 1);
    tasks.push(...followUps.filter(t => t.date === tomorrow).slice(0, Math.max(0, 3 - tasks.length)));
    for (const step of steps) {
      if (tasks.length >= 3 || step.date > schedule.thisWeek.end) break;
      if (!tasks.some(t => t.href === step.href)) tasks.push(step);
    }
    for (const task of tasks) if (!task.followUpId) task.done = !!data.plannerDone?.[task.key];
    return {
      tasks, active: active.map(a => a.id), applications: applicationSummary(apps),
      events: events.concat(steps).sort((a, b) => a.date.localeCompare(b.date)),
    };
  }

  const api = { planSteps, todayPlan, nextEvents };
  root.cfTodayPlan = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
